
import dotenv from "dotenv";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

dotenv.config();

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error("DATABASE_URL is missing from .env");
  process.exit(1);
}

const dbUrl = new URL(connectionString);

const backupDirectory = path.resolve("backups");

fs.mkdirSync(backupDirectory, { recursive: true });

const timestamp = new Date()
  .toISOString()
  .replace(/[:.]/g, "-");

const backupFile = path.join(
  backupDirectory,
  `textbook-tutor-${timestamp}.dump`
);

const pgDumpPath =
  "C:\\Program Files\\PostgreSQL\\18\\bin\\pg_dump.exe";

const env = { ...process.env };

if (dbUrl.password) {
  env.PGPASSWORD = decodeURIComponent(dbUrl.password);
}

if (dbUrl.searchParams.has("sslmode")) {
  env.PGSSLMODE = dbUrl.searchParams.get("sslmode");
}

const args = [
  "--host", dbUrl.hostname,
  "--port", dbUrl.port || "5432",
  "--username", decodeURIComponent(dbUrl.username),
  "--dbname", decodeURIComponent(dbUrl.pathname.slice(1)),
  "--format=custom",
  "--no-owner",
  "--no-acl",
  "--file", backupFile
];

console.log("Creating PostgreSQL backup...");

const result = spawnSync(pgDumpPath, args, {
  env,
  encoding: "utf8"
});

delete env.PGPASSWORD;

if (result.status !== 0) {
  console.error("Backup failed:");
  console.error(result.stderr || result.error?.message);
  process.exit(1);
}

if (!fs.existsSync(backupFile) || fs.statSync(backupFile).size === 0) {
  console.error("Backup file is missing or empty.");
  process.exit(1);
}

console.log("Backup completed successfully!");
console.log("File:", backupFile);
console.log("Size:", fs.statSync(backupFile).size, "bytes");
