/**
 * Writes one audit_event row inside the caller's transaction (audit_event is append-only, migration 0001).
 * Must never: be called outside the transaction of the change it records, or store passwords or tokens in details.
 * Consumers: IdentityService and every later module that changes protected records.
 */
import type { PoolClient } from 'pg';

export interface AuditEntry {
  actorType: 'user' | 'system' | 'provider';
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  requestId?: string | null;
  reason?: string | null;
  details?: Record<string, unknown>;
}

export async function audit(client: PoolClient, e: AuditEntry): Promise<void> {
  await client.query(
    `INSERT INTO audit_event (actor_type, actor_id, action, entity_type, entity_id, request_id, reason, details)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [e.actorType, e.actorId ?? null, e.action, e.entityType, e.entityId ?? null, e.requestId ?? null, e.reason ?? null, JSON.stringify(e.details ?? {})],
  );
}
