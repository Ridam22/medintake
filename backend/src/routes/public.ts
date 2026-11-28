import { Router } from "express";
import { safeJsonParse } from "../middleware/errorHandler";
import { DEFAULT_QUESTIONNAIRE_STEPS } from "../db/seedData";

const router = Router();

router.get("/departments", async (req, res, next) => {
  try {
    const rows = await req.db.find("departments", { is_active: true }, { sort: { name: 1 } });
    res.json({ departments: rows });
  } catch (err) {
    next(err);
  }
});

router.get("/doctors", async (req, res, next) => {
  try {
    const departmentId = typeof req.query.departmentId === "string" ? req.query.departmentId : null;
    const doctors = await req.db.find(
      "doctors",
      departmentId ? { is_active: true, department_id: departmentId } : { is_active: true },
      { sort: { full_name: 1 } }
    );
    const departments = await req.db.find("departments");
    const departmentNames = new Map(departments.map((department) => [department.id, department.name]));
    const rows = doctors
      .filter((doctor) => departmentNames.has(String(doctor.department_id)))
      .map((doctor) => ({
        id: doctor.id,
        full_name: doctor.full_name,
        specialty: doctor.specialty,
        department_id: doctor.department_id,
        department_name: departmentNames.get(String(doctor.department_id)),
      }));
    res.json({ doctors: rows });
  } catch (err) {
    next(err);
  }
});

router.get("/questionnaire", async (req, res, next) => {
  try {
    const departmentId = typeof req.query.departmentId === "string" ? req.query.departmentId : null;
    let row = departmentId
      ? (
          await req.db.find<Record<string, unknown>>(
            "questionnaire_configs",
            { is_active: true, department_id: departmentId },
            { sort: { version: -1 }, limit: 1 }
          )
        )[0] ?? null
      : null;

    if (!row) {
      const defaults = await req.db.find<Record<string, unknown>>(
        "questionnaire_configs",
        { is_active: true, department_id: null },
        { sort: { version: -1 }, limit: 1 }
      );
      row = defaults[0] ?? null;
    }

    if (!row) {
      res.json({
        questionnaire: {
          id: "default",
          version: 1,
          title: "Standard Outpatient Pre-Visit Intake (v1)",
          steps: DEFAULT_QUESTIONNAIRE_STEPS,
        },
      });
      return;
    }

    res.json({
      questionnaire: {
        id: row.id,
        version: row.version,
        title: row.title,
        steps: safeJsonParse(row.steps_config, DEFAULT_QUESTIONNAIRE_STEPS),
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
