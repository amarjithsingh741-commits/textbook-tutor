import { pool } from "./db.js";

try {
  const columns = await pool.query(`
    SELECT
      table_name,
      column_name,
      data_type,
      is_nullable
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name IN (
        'boards', 'chapters', 'classes',
        'exercises', 'subjects', 'textbooks',
        'textbook_chunks'
      )
    ORDER BY table_name, ordinal_position;
  `);

  console.log("\n=== TABLE COLUMNS ===");
  console.table(columns.rows);

  const relationships = await pool.query(`
    SELECT
      tc.table_name,
      kcu.column_name,
      ccu.table_name AS referenced_table,
      ccu.column_name AS referenced_column
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
      AND tc.constraint_schema = kcu.constraint_schema
    JOIN information_schema.constraint_column_usage ccu
      ON ccu.constraint_name = tc.constraint_name
      AND ccu.constraint_schema = tc.constraint_schema
    WHERE tc.constraint_type = 'FOREIGN KEY'
      AND tc.table_schema = 'public'
    ORDER BY tc.table_name, kcu.column_name;
  `);

  console.log("\n=== FOREIGN KEY RELATIONSHIPS ===");
  console.table(relationships.rows);
} catch (error) {
  console.error("Schema inspection failed:", error.message);
} finally {
  await pool.end();
}
