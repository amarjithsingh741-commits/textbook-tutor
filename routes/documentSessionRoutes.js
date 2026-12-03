import express from "express";

import {
  createDocumentSession,
  validateDocumentSession,
  heartbeatDocumentSession,
  closeDocumentSession,
} from "../services/documentSessionService.js";

const router = express.Router();

function getSessionToken(req) {
  return req.get("X-Document-Session-Token");
}

// Create a new browser-tab session.
router.post("/", async (req, res) => {
  try {
    const { session, token } = await createDocumentSession();

    res.status(201).json({
      success: true,
      session,
      token,
    });
  } catch (error) {
    console.error("Session creation failed:", error.message);

    res.status(500).json({
      success: false,
      message: "Could not create document session",
    });
  }
});

// Validate the current browser-tab session.
router.get("/current", async (req, res) => {
  try {
    const token = getSessionToken(req);

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Session token required",
      });
    }

    const session = await validateDocumentSession(token);

    if (!session) {
      return res.status(401).json({
        success: false,
        message: "Session is invalid, expired, or closed",
      });
    }

    res.json({
      success: true,
      session,
    });
  } catch (error) {
    console.error("Session validation failed:", error.message);

    res.status(400).json({
      success: false,
      message: "Could not validate document session",
    });
  }
});

// Extend session expiry through a heartbeat.
router.post("/heartbeat", async (req, res) => {
  try {
    const token = getSessionToken(req);

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Session token required",
      });
    }

    const session = await heartbeatDocumentSession(token);

    if (!session) {
      return res.status(401).json({
        success: false,
        message: "Session is invalid, expired, or closed",
      });
    }

    res.json({
      success: true,
      message: "Session activity updated",
      session,
    });
  } catch (error) {
    console.error("Session heartbeat failed:", error.message);

    res.status(400).json({
      success: false,
      message: "Could not update session activity",
    });
  }
});

// Close the current browser-tab session.
router.delete("/current", async (req, res) => {
  try {
    const token = getSessionToken(req);

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Session token required",
      });
    }

    const session = await closeDocumentSession(token);

    if (!session) {
      return res.status(401).json({
        success: false,
        message: "Session is invalid or already closed",
      });
    }

    res.json({
      success: true,
      message: "Document session closed",
    });
  } catch (error) {
    console.error("Session closure failed:", error.message);

    res.status(400).json({
      success: false,
      message: "Could not close document session",
    });
  }
});

export default router;
