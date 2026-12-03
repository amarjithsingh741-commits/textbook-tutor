import { createHash, randomBytes } from "node:crypto";
import { pool } from "../db.js";

const SESSION_TTL_MINUTES = 60;

function hashSessionToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function validateTokenFormat(token) {
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/i.test(token)) {
    throw new Error("Invalid session token");
  }
}

// Create a new independent browser-tab session.
export async function createDocumentSession() {
  const token = randomBytes(32).toString("hex");
  const tokenHash = hashSessionToken(token);

  const result = await pool.query(
    `INSERT INTO public.document_sessions
       (token_hash, expires_at)
     VALUES
       ($1, NOW() + ($2 * INTERVAL '1 minute'))
     RETURNING id, status, created_at, last_activity_at, expires_at`,
    [tokenHash, SESSION_TTL_MINUTES]
  );

  return {
    session: result.rows[0],
    token,
  };
}

// Validate a session without extending its expiry.
export async function validateDocumentSession(token) {
  validateTokenFormat(token);

  const tokenHash = hashSessionToken(token);

  const result = await pool.query(
    `SELECT id, status, created_at, last_activity_at, expires_at
     FROM public.document_sessions
     WHERE token_hash = $1
       AND status = 'active'
       AND expires_at > NOW()`,
    [tokenHash]
  );

  return result.rows[0] ?? null;
}

// Extend an active session by 60 minutes from the current time.
export async function heartbeatDocumentSession(token) {
  validateTokenFormat(token);

  const tokenHash = hashSessionToken(token);

  const result = await pool.query(
    `UPDATE public.document_sessions
     SET last_activity_at = NOW(),
         expires_at = NOW() + ($2 * INTERVAL '1 minute')
     WHERE token_hash = $1
       AND status = 'active'
       AND expires_at > NOW()
     RETURNING id, status, last_activity_at, expires_at`,
    [tokenHash, SESSION_TTL_MINUTES]
  );

  return result.rows[0] ?? null;
}

// Mark a session as closed when its browser tab closes.
export async function closeDocumentSession(token) {
  validateTokenFormat(token);

  const tokenHash = hashSessionToken(token);

  const result = await pool.query(
    `UPDATE public.document_sessions
     SET status = 'closed',
         closed_at = NOW()
     WHERE token_hash = $1
       AND status = 'active'
     RETURNING id, status, closed_at`,
    [tokenHash]
  );

  return result.rows[0] ?? null;
}

// Mark sessions that have passed their inactivity expiry.
export async function expireInactiveDocumentSessions() {
  const result = await pool.query(
    `UPDATE public.document_sessions
     SET status = 'expired'
     WHERE status = 'active'
       AND expires_at <= NOW()
     RETURNING id`
  );

  return result.rowCount;
}
