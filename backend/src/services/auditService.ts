import { DbClient } from "../db/types";
import { newUuid } from "../utils/crypto";

export interface AuditInput {
  actorUserId?: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
}

export async function recordAuditLog(db: DbClient, input: AuditInput): Promise<void> {
  const now = new Date().toISOString();
  await db.execute(
    `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, entity_type, entity_id, details, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      newUuid(),
      input.actorUserId ?? null,
      input.actorRole,
      input.action,
      input.entityType,
      input.entityId ?? null,
      JSON.stringify(input.details ?? {}),
      now,
      now,
    ]
  );
}
