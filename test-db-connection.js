import { pool } from "./db.js";

try {
  const result = await pool.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name LIKE 'document_%'
    ORDER BY table_name;
  `);

  console.table(result.rows);
} catch (error) {
  console.error("Database connection failed:", error.message);
} finally {
  await pool.end();
}
