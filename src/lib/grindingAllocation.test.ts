import { describe, expect, it } from 'vitest';
import type { Contact, Grinding, Import } from '../types';
import { buildSupplierGrindingOptions } from './grindingAllocation';

function makeImport(overrides: Partial<Import>): Import {
  return {
    id: 'imp-1',
    date: '2026-12-01',
    contact_id: 'sup-sh',
    contact_name: 'Nhà máy SH',
    quantity_kg: 10000,
    actual_quantity_kg: 10000,
    material_type: 'Tấm nhựa nano',
    import_type: 'nvl',
    price_per_kg: 4500,
    total_amount: 45000000,
    payment_status: 'paid',
    processing_status: 'pending',
    ...overrides,
  };
}

describe('buildSupplierGrindingOptions', () => {
  it('computes supplier remaining NVL stock across both contact_id and import_id grindings', () => {
    const contacts: Contact[] = [
      { id: 'sup-sh', name: 'Nhà máy SH', type: 'supplier', is_active: true },
      { id: 'sup-danh', name: 'A Danh', type: 'supplier', is_active: true },
      { id: 'cust-1', name: 'Khách mua', type: 'customer', is_active: true },
    ];
    const imports = [
      makeImport({ id: 'imp-1', date: '2026-12-01', contact_id: 'sup-sh', quantity_kg: 10000, actual_quantity_kg: 10000 }),
      makeImport({ id: 'imp-2', date: '2026-12-02', contact_id: 'sup-sh', quantity_kg: 15000, actual_quantity_kg: 15000 }),
      makeImport({ id: 'imp-tp', date: '2026-12-03', contact_id: 'sup-sh', import_type: 'thanh_pham', quantity_kg: 5000 }),
    ];
    const grindings: Grinding[] = [
      // Linked via import_id only (legacy)
      { id: 'g-1', date: '2026-12-01', import_id: 'imp-1', input_qty_kg: 8000, output_qty_kg: 8000 },
      // Linked directly via contact_id (no import_id split)
      { id: 'g-2', date: '2026-12-02', contact_id: 'sup-sh', input_qty_kg: 10272, output_qty_kg: 10272 },
    ];

    const options = buildSupplierGrindingOptions(imports, grindings, contacts);
    expect(options).toHaveLength(2);
    expect(options[0]).toMatchObject({
      contactId: 'sup-sh',
      name: 'Nhà máy SH',
      lotsCount: 2,
      totalImportedKg: 25000,
      totalGroundKg: 18272,
      remainingKg: 6728,
    });
    expect(options[1]).toMatchObject({
      contactId: 'sup-danh',
      name: 'A Danh',
      remainingKg: 0,
    });
  });

  it('excludes the currently edited grinding slip from used total', () => {
    const imports = [makeImport({ id: 'imp-1', contact_id: 'sup-sh', quantity_kg: 10000, actual_quantity_kg: 10000 })];
    const grindings: Grinding[] = [
      { id: 'g-1', date: '2026-12-01', contact_id: 'sup-sh', input_qty_kg: 6000, output_qty_kg: 6000 },
    ];

    const options = buildSupplierGrindingOptions(imports, grindings, [], 'g-1');
    expect(options[0].totalGroundKg).toBe(0);
    expect(options[0].remainingKg).toBe(10000);
  });
});
