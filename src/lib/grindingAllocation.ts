import type { Contact, Grinding, Import } from '../types';

export interface LotAvailability {
  totalKg: number;
  usedKg: number;
  remainingKg: number;
}

export interface SupplierGrindingOption {
  contactId: string;
  name: string;
  lotsCount: number;
  totalImportedKg: number;
  totalGroundKg: number;
  remainingKg: number;
  latestDate?: string;
  materialTypes: string[];
}

/**
 * Tổng hợp tồn nguyên liệu theo từng Nhà cung cấp để chọn nhanh khi ghi phiếu xay:
 * - Cộng toàn bộ khối lượng thực nhận (actual_quantity_kg || quantity_kg) của các lô NVL thuộc NCC
 * - Trừ toàn bộ đầu vào đã xay gắn với NCC đó (cả phiếu gắn trực tiếp contact_id lẫn phiếu gắn import_id)
 * - Trả về tất cả NCC có lô nhập NVL hoặc đang hoạt động trong danh bạ (ưu tiên NCC còn tồn lên đầu)
 */
export function buildSupplierGrindingOptions(
  imports: readonly Import[],
  grindings: readonly Grinding[],
  contacts: readonly Contact[],
  editingGrindingId?: string,
): SupplierGrindingOption[] {
  const importContactMap = new Map<string, string>();
  const map = new Map<string, SupplierGrindingOption>();

  for (const c of contacts) {
    if (c.type && c.type !== 'supplier') continue;
    if (c.is_active === false || c.status === 'inactive') continue;
    map.set(c.id, {
      contactId: c.id,
      name: c.name,
      lotsCount: 0,
      totalImportedKg: 0,
      totalGroundKg: 0,
      remainingKg: 0,
      latestDate: undefined,
      materialTypes: c.main_material_type ? [c.main_material_type] : [],
    });
  }

  for (const imp of imports) {
    if (imp.import_type === 'thanh_pham') continue;
    if (!imp.contact_id) continue;
    importContactMap.set(imp.id, imp.contact_id);

    const existing = map.get(imp.contact_id) ?? {
      contactId: imp.contact_id,
      name: imp.contact_name?.trim() || 'Nhà cung cấp',
      lotsCount: 0,
      totalImportedKg: 0,
      totalGroundKg: 0,
      remainingKg: 0,
      latestDate: undefined,
      materialTypes: [],
    };

    const lotKg = Number(imp.actual_quantity_kg || imp.quantity_kg) || 0;
    existing.lotsCount += 1;
    existing.totalImportedKg = Number((existing.totalImportedKg + lotKg).toFixed(2));
    if (!existing.latestDate || imp.date > existing.latestDate) existing.latestDate = imp.date;
    if (imp.material_type && !existing.materialTypes.includes(imp.material_type)) {
      existing.materialTypes.push(imp.material_type);
    }
    map.set(imp.contact_id, existing);
  }

  for (const g of grindings) {
    if (editingGrindingId && g.id === editingGrindingId) continue;
    const contactId = g.contact_id || (g.import_id ? importContactMap.get(g.import_id) : undefined);
    if (!contactId) continue;

    const existing = map.get(contactId);
    if (!existing) continue;
    existing.totalGroundKg = Number((existing.totalGroundKg + (Number(g.input_qty_kg) || 0)).toFixed(2));
  }

  return Array.from(map.values())
    .map((entry) => ({
      ...entry,
      remainingKg: Math.max(0, Number((entry.totalImportedKg - entry.totalGroundKg).toFixed(2))),
    }))
    .sort((a, b) => {
      const aHasStock = a.remainingKg > 0 ? 0 : 1;
      const bHasStock = b.remainingKg > 0 ? 0 : 1;
      if (aHasStock !== bHasStock) return aHasStock - bHasStock;
      if (a.latestDate && b.latestDate && a.latestDate !== b.latestDate) {
        return b.latestDate.localeCompare(a.latestDate);
      }
      if (a.latestDate && !b.latestDate) return -1;
      if (!a.latestDate && b.latestDate) return 1;
      return a.name.localeCompare(b.name, 'vi');
    });
}
