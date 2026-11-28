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
  await db.insertOne("audit_logs", {
    id: newUuid(),
    actor_user_id: input.actorUserId ?? null,
    actor_role: input.actorRole,
    action: input.action,
    entity_type: input.entityType,
    entity_id: input.entityId ?? null,
    details: input.details ?? {},
    created_at: now,
    updated_at: now,
  });
}
