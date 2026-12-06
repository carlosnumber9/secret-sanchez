import assert from "node:assert/strict";
import test from "node:test";
import { logger, type LogFields } from "../src/lib/logger";

for (const scenario of [
  { name: "local development", nodeEnv: "development", appEnv: "development", vercel: "", vercelEnv: "", pretty: true },
  { name: "local development with production app context", nodeEnv: "development", appEnv: "production", vercel: "", vercelEnv: "", pretty: true },
  { name: "production runtime", nodeEnv: "production", appEnv: "production", vercel: "", vercelEnv: "", pretty: false },
  { name: "test runtime", nodeEnv: "test", appEnv: "test", vercel: "", vercelEnv: "", pretty: false },
  { name: "Vercel development", nodeEnv: "development", appEnv: "development", vercel: "1", vercelEnv: "development", pretty: false },
  { name: "Vercel preview", nodeEnv: "development", appEnv: "development", vercel: "", vercelEnv: "preview", pretty: false },
  { name: "Vercel production", nodeEnv: "production", appEnv: "production", vercel: "1", vercelEnv: "production", pretty: false }
]) {
  test(`logs use the expected JSON format in ${scenario.name}`, (t) => {
    const values = {
      NODE_ENV: scenario.nodeEnv, APP_ENV: scenario.appEnv, VERCEL: scenario.vercel,
      VERCEL_ENV: scenario.vercelEnv, LOG_LEVEL: "info"
    };
    const previous = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
    const capture = t.mock.method(console, "log", () => undefined);
    try {
      Object.assign(process.env, values);
      logger.info("notification.job", { result: "rejected", reason: "provider_rejected" });
      const output = String(capture.mock.calls[0].arguments[0]);
      assert.equal(output.includes("\n"), scenario.pretty);
      if (scenario.pretty) assert.match(output, /\n  "schemaVersion": 1/);
      assert.equal(JSON.parse(output).result, "rejected");
      assert.ok(Buffer.byteLength(output) <= 8192);
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
}

test("error logs include sanitized cause diagnostics", () => {
  const credential = "abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG";
  const cause = Object.assign(
    new Error(
      `Connection failed for postgresql://user:password@example.invalid/database, admin@example.com and ${credential}`
    ),
    { code: "ENOTFOUND" }
  );
  const error = new Error("Authentication failed during session_lookup.", { cause });
  const originalConsoleError = console.error;
  let output = "";

  console.error = (message) => {
    output = String(message);
  };

  try {
    logger.error("auth.middleware_failed", error, {
      authStage: "session_lookup"
    });
  } finally {
    console.error = originalConsoleError;
  }

  const payload = JSON.parse(output) as Record<string, unknown>;
  assert.equal(payload.errorType, "Error");
  assert.equal(payload.errorMessage, undefined);
  assert.equal(payload.causeType, "Error");
  assert.equal(payload.causeCode, "ENOTFOUND");
  assert.equal(payload.causeMessage, undefined);
  assert.doesNotMatch(output, /password|admin@example\.com|abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG/);
});


test("diagnostics never serialize arbitrary messages, names or credentials", (t) => {
  const capture = t.mock.method(console, "error", () => undefined);
  const secret = "short-pass";
  const error = Object.assign(new Error(`Persona Ficticia +34000000000 ${secret}`), {
    name: "Persona Ficticia", code: secret,
    cause: new Error("SQL parameters contain private contacts")
  });
  logger.error("health.failed", error, { password: secret, authorization: secret } as LogFields);
  const output = String(capture.mock.calls[0].arguments[0]);
  assert.doesNotMatch(output, /Persona|34000000000|short-pass|SQL parameters/);
  assert.equal(JSON.parse(output).errorType, "UnknownError");
});
