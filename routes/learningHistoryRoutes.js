import express from "express";
import { pool } from "../db.js";

const router = express.Router();

// Save a learning activity
router.post("/", async (req, res) => {
  try {
    const {
      studentId,
      activityType,
      topic,
      question,
      studentAnswer,
      referenceAnswer,
      score,
      feedback,
      sourcePages,
    } = req.body;

    if (!studentId || !activityType) {
      return res.status(400).json({
        error: "studentId and activityType are required",
      });
    }

    if (
      score !== undefined &&
      score !== null &&
      (!Number.isInteger(score) || score < 0 || score > 10)
    ) {
      return res.status(400).json({
        error: "score must be an integer between 0 and 10",
      });
    }

    const result = await pool.query(
      `INSERT INTO learning_history (
        student_id,
        activity_type,
        topic,
        question,
        student_answer,
        reference_answer,
        score,
        feedback,
        source_pages
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      RETURNING *`,
      [
        studentId,
        activityType,
        topic ?? null,
        question ?? null,
        studentAnswer ?? null,
        referenceAnswer ?? null,
        score ?? null,
        feedback ?? null,
        sourcePages == null ? null : JSON.stringify(sourcePages),
      ]
    );

    res.status(201).json({
      message: "Learning activity saved successfully",
      activity: result.rows[0],
    });
  } catch (error) {
    console.error("Save learning history error:", error);
    res.status(500).json({
      error: "Failed to save learning history",
    });
  }
});

// Get a student's learning history
router.get("/:studentId", async (req, res) => {
  try {
    const { studentId } = req.params;

    const result = await pool.query(
      `SELECT *
       FROM learning_history
       WHERE student_id = $1
       ORDER BY created_at DESC, id DESC
       LIMIT 50`,
      [studentId]
    );

    res.json({
      studentId,
      count: result.rowCount,
      history: result.rows,
    });
  } catch (error) {
    console.error("Fetch learning history error:", error);
    res.status(500).json({
      error: "Failed to fetch learning history",
    });
  }
});

export default router;