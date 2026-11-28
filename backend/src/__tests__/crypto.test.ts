import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword } from "../utils/crypto";

describe("password hashing", () => {
  it("preserves the scrypt hash format and verifies passwords asynchronously", async () => {
    const hash = await hashPassword("test-password-with-sufficient-length");

    assert.match(hash, /^scrypt:[\da-f]{32}:[\da-f]{128}$/i);
    assert.equal(await verifyPassword("test-password-with-sufficient-length", hash), true);
    assert.equal(await verifyPassword("incorrect-password", hash), false);
    assert.equal(await verifyPassword("anything", "invalid-hash"), false);
  });
});
