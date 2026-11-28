import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { assertNoAdministrator } from "../scripts/bootstrapAdmin";

describe("initial administrator bootstrap", () => {
  it("refuses to create an administrator when one already exists", async () => {
    await assert.rejects(
      assertNoAdministrator(async () => true),
      /An administrator already exists; initial bootstrap is one-time/
    );
  });

  it("continues when the administrator table is empty", async () => {
    await assert.doesNotReject(assertNoAdministrator(async () => false));
  });
});
