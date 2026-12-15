BEGIN;
-- Duplicate open drawers must be reconciled before rollout. Never close them silently.
CREATE UNIQUE INDEX one_open_drawer ON shifts (venue_id) WHERE status='open';
CREATE INDEX payments_by_center_day ON counter_payments (venue_id,collected_at);
CREATE INDEX audit_by_center_day ON audit_events (venue_id,created_at);
CREATE FUNCTION log_financial_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  prev jsonb := to_jsonb(OLD);
  curr jsonb := to_jsonb(NEW);
  r jsonb := coalesce(curr, prev);
  before_values jsonb;
  after_values jsonb;
  flagged boolean;
BEGIN
  -- Capture monetary and status fields only. Never copy PINs or customer information.
  SELECT jsonb_object_agg(key,value) INTO before_values FROM jsonb_each(prev)
    WHERE key LIKE '%paise' OR key IN ('status','payment_status','payment_method','is_refund','quantity','deleted_at','amount','kind','shift_id','bill_id');
  SELECT jsonb_object_agg(key,value) INTO after_values FROM jsonb_each(curr)
    WHERE key LIKE '%paise' OR key IN ('status','payment_status','payment_method','is_refund','quantity','deleted_at','amount','kind','shift_id','bill_id');
  IF TG_OP='UPDATE' AND before_values IS NOT DISTINCT FROM after_values THEN RETURN NEW; END IF;
  flagged := TG_OP='DELETE' OR coalesce((r->>'is_refund')::boolean,false)
    OR coalesce((r->>'cash_diff_paise')::bigint,0)<>0 OR r->>'deleted_at' IS NOT NULL
    OR (TG_OP='UPDATE' AND prev->>'payment_status'='paid' AND prev->>'total_paise' IS DISTINCT FROM curr->>'total_paise')
    OR (coalesce((r->>'discount_paise')::bigint,0)>0 AND (r->>'discount_paise')::bigint*4>=coalesce((r->>'subtotal_paise')::bigint,0));
  INSERT INTO audit_events(id,actor_email,actor_role,venue_id,action,entity_type,entity_id,details,created_at)
    VALUES(gen_random_uuid()::text,coalesce(r->>'collected_by',r->>'actor_email',r->>'closed_by_email',r->>'opened_by_email',r->>'actor','database'),
      'Ledger',r->>'venue_id',CASE WHEN flagged THEN 'review.' ELSE 'ledger.' END||TG_TABLE_NAME||'.'||lower(TG_OP),
      TG_TABLE_NAME,r->>'id',jsonb_build_object('before',before_values,'after',after_values)::text,now());
  RETURN NULL;
END $$;
DO $$
DECLARE target text;
BEGIN
  FOREACH target IN ARRAY ARRAY['billing_slips','bill_line_items','counter_payments','cash_movements','shifts','expenses','membership_entries','sessions']
  LOOP
    EXECUTE format('CREATE TRIGGER financial_history AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION log_financial_change()', target);
  END LOOP;
END $$;
CREATE FUNCTION protect_financial_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.actor_role='Ledger' OR OLD.action LIKE 'bill.%' OR OLD.action LIKE 'shift.%' THEN
    RAISE EXCEPTION 'Financial history is append only';
  END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER protect_history BEFORE UPDATE OR DELETE ON audit_events FOR EACH ROW EXECUTE FUNCTION protect_financial_history();
COMMIT;
