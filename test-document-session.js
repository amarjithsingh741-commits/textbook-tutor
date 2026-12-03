import {
  createDocumentSession,
  validateDocumentSession,
  heartbeatDocumentSession,
  closeDocumentSession,
} from "./services/documentSessionService.js";

try {
  console.log("\n1. Creating session...");
  const { session, token } = await createDocumentSession();
  console.log("Created:", session);

  console.log("\n2. Validating session...");
  const validated = await validateDocumentSession(token);
  console.log("Valid:", validated !== null);

  console.log("\n3. Testing heartbeat...");
  const heartbeat = await heartbeatDocumentSession(token);
  console.log("Heartbeat successful:", heartbeat !== null);

  console.log("\n4. Closing session...");
  const closed = await closeDocumentSession(token);
  console.log("Closed:", closed);

  console.log("\n5. Confirming closed session cannot be validated...");
  const afterClose = await validateDocumentSession(token);
  console.log("Validation after close:", afterClose === null);

} catch (error) {
  console.error("Session service test failed:", error.message);
  process.exitCode = 1;
}
