import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(
  new URL("../src/app/(auth)/reset-password/resetPassword.tsx", import.meta.url),
  "utf8",
);

test("password recovery UI uses token-only reset links and the strict password policy", () => {
  assert.match(source, /const token = searchParams\.get\("token"\)/);
  assert.doesNotMatch(source, /searchParams\.get\("id"\)/);
  assert.doesNotMatch(source, /user_id/);
  assert.match(source, /body: JSON\.stringify\(\{\s*token,\s*new_password: password,\s*\}\)/s);
  assert.match(source, /minLength=\{10\}/);
  assert.match(source, /maxLength=\{1024\}/);
});

test("recovery request copy remains enumeration-safe", () => {
  assert.match(
    source,
    /If an account with that email exists, a reset link has been generated\./,
  );
  assert.doesNotMatch(source, /Password reset token generated/);
});
