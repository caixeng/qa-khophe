-- =============================================================================
-- Migration: Add contact_id to grinding for supplier-level grinding without FIFO split
-- =============================================================================
-- Nghiệp vụ:
--   - Cho phép gắn phiếu xay trực tiếp theo Nhà cung cấp (contact_id) mà không
--     bắt buộc tách thành nhiều dòng theo từng lô nhập (import_id).
--   - Giữ tương thích ngược với các phiếu cũ đã gắn import_id (backfill contact_id
--     từ imports.contact_id).
--   - Cập nhật get_reconciliation_status() để không báo phiếu đã gắn contact_id
--     là "chưa gắn nguồn/lô".
-- =============================================================================

ALTER TABLE public.grinding
  ADD COLUMN IF NOT EXISTS contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS grinding_contact_id_idx ON public.grinding(contact_id);

UPDATE public.grinding g
   SET contact_id = i.contact_id
  FROM public.imports i
 WHERE g.import_id = i.id
   AND g.contact_id IS NULL
   AND i.contact_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.get_reconciliation_status()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path TO ''
AS $function$
DECLARE v jsonb; BEGIN
  IF NOT public.has_any_role() THEN RAISE EXCEPTION 'Không có quyền đối soát' USING ERRCODE='42501'; END IF;
  v:=jsonb_build_object('inventory',public.get_inventory_summary(),
    'rawImported',(SELECT coalesce(sum(quantity_kg),0) FROM public.imports WHERE deleted_at IS NULL AND coalesce(import_type,'nvl')='nvl'),
    'rawExported',(SELECT coalesce(sum(total_kg),0) FROM public.exports WHERE deleted_at IS NULL AND export_type='nvl'),
    'grindingInput',(SELECT coalesce(sum(input_qty_kg),0) FROM public.grinding WHERE deleted_at IS NULL),
    'unlinkedLots',(SELECT count(*) FROM public.grinding WHERE deleted_at IS NULL AND import_id IS NULL AND contact_id IS NULL),
    'zeroLossLots',(SELECT count(*) FROM public.grinding WHERE deleted_at IS NULL AND input_qty_kg=output_qty_kg),
    'lossUnclassified',(SELECT count(*) FROM public.grinding WHERE deleted_at IS NULL AND input_qty_kg>output_qty_kg AND loss_category='unclassified'));
  IF public.is_manager_or_admin() THEN
    v:=v||jsonb_build_object('unclassifiedAdvances',(SELECT coalesce(sum(outstanding_amount),0) FROM public.v_advance_balances WHERE purpose='unclassified' AND type IN ('advance','ung')),
      'advanceOutstanding',(SELECT coalesce(sum(outstanding_amount),0) FROM public.v_advance_balances WHERE type IN ('advance','ung')),
      'employeesWithoutSalary',(SELECT count(*) FROM public.employees WHERE status='active' AND daily_salary<=0));
  END IF; RETURN v;
END $function$;
