-- 0001_foundation: shared building blocks every later module uses.
-- Rules (AGENTS.md): never edit this file after merge; add a new numbered file instead.

-- Append-only audit trail. Every protected change writes one row in the same transaction as the change.
CREATE TABLE audit_event (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at  timestamptz NOT NULL DEFAULT now(),  -- stored in UTC; shown in Asia/Kolkata by the UI
  actor_type   text NOT NULL CHECK (actor_type IN ('user', 'system', 'provider')),
  actor_id     text,
  action       text NOT NULL,
  entity_type  text NOT NULL,
  entity_id    text,
  request_id   text,
  reason       text,
  details      jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX audit_event_entity_idx ON audit_event (entity_type, entity_id, occurred_at);

-- Append-only guard, reusable by later ledger and journal tables: corrections are new rows, never edits.
CREATE FUNCTION forbid_update_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER audit_event_append_only
  BEFORE UPDATE OR DELETE ON audit_event
  FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
CREATE TRIGGER audit_event_no_truncate
  BEFORE TRUNCATE ON audit_event
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_update_delete();
