import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createMemoryClient } from "../db/memoryAdapter";

describe("MongoDB document database contract", () => {
  it("supports document filters, ordering, and updates", async () => {
    const db = createMemoryClient();
    await db.insertMany("appointments", [
      { id: "one", patient_id: "patient-one", appointment_date: "2026-01-01", status: "scheduled" },
      { id: "two", patient_id: "patient-one", appointment_date: "2026-02-01", status: "completed" },
      { id: "three", patient_id: "patient-two", appointment_date: "2026-03-01", status: "scheduled" },
    ]);

    const appointments = await db.find(
      "appointments",
      { patient_id: "patient-one", status: { $ne: "cancelled" } },
      { sort: { appointment_date: -1 } }
    );
    assert.deepEqual(appointments.map((appointment) => appointment.id), ["two", "one"]);

    await db.updateOne("appointments", { id: "one" }, { status: "checked_in" });
    assert.equal(
      (await db.findOne("appointments", { id: "one" }))?.status,
      "checked_in"
    );
  });

  it("rolls back a failed transaction", async () => {
    const db = createMemoryClient();
    await assert.rejects(
      db.transaction(async (tx) => {
        await tx.insertOne("departments", { id: "temporary", name: "Temporary" });
        throw new Error("abort");
      }),
      /abort/
    );
    assert.equal(await db.count("departments"), 0);
  });
});
