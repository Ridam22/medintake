import { Router } from "express";
import { safeJsonParse } from "../middleware/errorHandler";
import { DEFAULT_QUESTIONNAIRE_STEPS } from "../db/seedData";

const router = Router();

router.get("/departments", async (req, res, next) => {
  try {
    const rows = await req.db.query(
      `SELECT id, name, code, description FROM departments WHERE is_active = TRUE ORDER BY name ASC`
    );
    res.json({ departments: rows });
  } catch (err) {
    next(err);
  }
});

router.get("/doctors", async (req, res, next) => {
  try {
    const departmentId = typeof req.query.departmentId === "string" ? req.query.departmentId : null;
    const sql = departmentId
      ? `SELECT d.id, d.full_name, d.specialty, d.department_id, dep.name as department_name
         FROM doctors d
         JOIN departments dep ON dep.id = d.department_id
         WHERE d.is_active = TRUE AND d.department_id = $1
         ORDER BY d.full_name ASC`
      : `SELECT d.id, d.full_name, d.specialty, d.department_id, dep.name as department_name
         FROM doctors d
         JOIN departments dep ON dep.id = d.department_id
         WHERE d.is_active = TRUE
         ORDER BY d.full_name ASC`;

    const rows = await req.db.query(sql, departmentId ? [departmentId] : []);
    res.json({ doctors: rows });
  } catch (err) {
    next(err);
  }
});

router.get("/questionnaire", async (req, res, next) => {
  try {
    const departmentId = typeof req.query.departmentId === "string" ? req.query.departmentId : null;
    let row = departmentId
      ? await req.db.queryOne<Record<string, unknown>>(
          `SELECT * FROM questionnaire_configs WHERE is_active = TRUE AND department_id = $1 ORDER BY version DESC LIMIT 1`,
          [departmentId]
        )
      : null;

    if (!row) {
      row = await req.db.queryOne<Record<string, unknown>>(
        `SELECT * FROM questionnaire_configs WHERE is_active = TRUE AND department_id IS NULL ORDER BY version DESC LIMIT 1`
      );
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
