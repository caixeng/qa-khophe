-- =============================================================================
-- Migration: Add actual_quantity_kg to imports for tracking actual received weight
-- =============================================================================
-- Nghiệp vụ:
--   - quantity_kg: Khối lượng ghi nhận công nợ / thanh toán với NCC (total_amount = quantity_kg * price_per_kg)
--   - actual_quantity_kg: Khối lượng phế thực tế nhận về kho (thường >= quantity_kg)
--   - Tồn kho vật lý và hạn mức đưa vào xay của lô dùng COALESCE(actual_quantity_kg, quantity_kg)
-- =============================================================================

ALTER TABLE public.imports
  ADD COLUMN IF NOT EXISTS actual_quantity_kg NUMERIC
  CHECK (actual_quantity_kg IS NULL OR actual_quantity_kg > 0);

UPDATE public.imports
   SET actual_quantity_kg = quantity_kg
 WHERE actual_quantity_kg IS NULL;

CREATE OR REPLACE FUNCTION public.validate_grinding_lot()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_qty numeric;
  v_used numeric;
BEGIN
  PERFORM 1
    FROM public.imports
   WHERE id IN (NEW.import_id, CASE WHEN TG_OP = 'UPDATE' THEN OLD.import_id ELSE NEW.import_id END)
   ORDER BY id
   FOR UPDATE;

  IF NEW.deleted_at IS NOT NULL OR NEW.import_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT coalesce(actual_quantity_kg, quantity_kg)
    INTO v_qty
    FROM public.imports
   WHERE id = NEW.import_id
     AND deleted_at IS NULL
     AND coalesce(import_type, 'nvl') = 'nvl';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lô xay phải là phiếu nhập nguyên liệu còn hiệu lực' USING ERRCODE = '23514';
  END IF;

  SELECT coalesce(sum(input_qty_kg), 0)
    INTO v_used
    FROM public.grinding
   WHERE import_id = NEW.import_id
     AND deleted_at IS NULL
     AND id IS DISTINCT FROM NEW.id;

  IF v_used + NEW.input_qty_kg > v_qty THEN
    RAISE EXCEPTION 'Tổng lượng đưa vào xay vượt khối lượng thực nhận của lô nhập' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION public.sync_import_processing_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_id UUID;
  v_total_kg NUMERIC;
  v_used_kg NUMERIC;
BEGIN
  FOR target_id IN
    SELECT DISTINCT id FROM (
      SELECT NEW.import_id AS id WHERE TG_OP IN ('INSERT', 'UPDATE') AND NEW.import_id IS NOT NULL
      UNION
      SELECT OLD.import_id AS id WHERE TG_OP IN ('UPDATE', 'DELETE') AND OLD.import_id IS NOT NULL
    ) affected
  LOOP
    SELECT coalesce(actual_quantity_kg, quantity_kg, 0)
      INTO v_total_kg
      FROM public.imports
     WHERE id = target_id
       AND deleted_at IS NULL;

    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    SELECT coalesce(sum(input_qty_kg), 0)
      INTO v_used_kg
      FROM public.grinding
     WHERE import_id = target_id
       AND deleted_at IS NULL;

    IF v_used_kg <= 0 THEN
      UPDATE public.imports
         SET processing_status = 'pending'
       WHERE id = target_id
         AND processing_status = 'done';
    ELSIF v_total_kg > 0 AND v_used_kg < v_total_kg THEN
      UPDATE public.imports
         SET processing_status = 'grinding'
       WHERE id = target_id
         AND processing_status IN ('pending', 'done');
    ELSE
      UPDATE public.imports
         SET processing_status = 'done'
       WHERE id = target_id
         AND processing_status IN ('pending', 'grinding');
    END IF;
  END LOOP;

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_import_processing_status_on_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_used_kg NUMERIC;
  v_total_kg NUMERIC;
BEGIN
  IF NEW.deleted_at IS NOT NULL OR COALESCE(NEW.import_type, 'nvl') = 'thanh_pham' THEN
    RETURN NEW;
  END IF;

  v_total_kg := COALESCE(NEW.actual_quantity_kg, NEW.quantity_kg, 0);

  SELECT COALESCE(SUM(input_qty_kg), 0)
    INTO v_used_kg
    FROM public.grinding
   WHERE import_id = NEW.id
     AND deleted_at IS NULL;

  IF v_total_kg > 0 AND v_used_kg >= v_total_kg THEN
    NEW.processing_status := 'done';
  ELSIF v_used_kg > 0 AND v_used_kg < v_total_kg AND NEW.processing_status = 'pending' THEN
    NEW.processing_status := 'grinding';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_inventory_summary()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path TO ''
AS $function$
DECLARE
  v_open numeric;
  v_raw_open numeric;
  v_bag numeric;
  v_ground numeric;
  v_input numeric;
  v_imported numeric;
  v_exported numeric;
  v_raw_imported numeric;
  v_raw_exported numeric;
BEGIN
  IF NOT public.has_any_role() THEN
    RAISE EXCEPTION 'Không có quyền xem tồn kho' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(max(value::numeric) FILTER (WHERE key = 'opening_stock_kg'), 0),
         coalesce(max(value::numeric) FILTER (WHERE key = 'opening_raw_stock_kg'), 0),
         coalesce(max(value::numeric) FILTER (WHERE key = 'kg_per_bag'), 900)
    INTO v_open, v_raw_open, v_bag
    FROM public.settings
   WHERE key IN ('opening_stock_kg', 'opening_raw_stock_kg', 'kg_per_bag');

  SELECT coalesce(sum(output_qty_kg), 0), coalesce(sum(input_qty_kg), 0)
    INTO v_ground, v_input
    FROM public.grinding
   WHERE deleted_at IS NULL;

  SELECT coalesce(sum(coalesce(actual_quantity_kg, quantity_kg)) FILTER (WHERE import_type = 'thanh_pham'), 0),
         coalesce(sum(coalesce(actual_quantity_kg, quantity_kg)) FILTER (WHERE coalesce(import_type, 'nvl') = 'nvl'), 0)
    INTO v_imported, v_raw_imported
    FROM public.imports
   WHERE deleted_at IS NULL;

  SELECT coalesce(sum(total_kg) FILTER (WHERE coalesce(export_type, 'thanh_pham') = 'thanh_pham'), 0),
         coalesce(sum(total_kg) FILTER (WHERE export_type = 'nvl'), 0)
    INTO v_exported, v_raw_exported
    FROM public.exports
   WHERE deleted_at IS NULL;

  RETURN jsonb_build_object(
    'currentStockKg', v_open + v_imported + v_ground - v_exported,
    'currentBags', CASE WHEN v_bag > 0 THEN greatest(0, round((v_open + v_imported + v_ground - v_exported) / v_bag)) ELSE 0 END,
    'rawStockKg', v_raw_open + v_raw_imported - v_input - v_raw_exported,
    'totalGround', v_ground,
    'totalImported', v_imported,
    'totalExported', v_exported,
    'openingStock', v_open,
    'kgPerBag', v_bag
  );
END;
$function$;
