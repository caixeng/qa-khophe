import { describe, expect, it } from 'vitest';
import type { Import } from '../types';
import {
  allocateGrindingFifo,
  groupAvailableImportsBySupplier,
  type LotAvailability,
} from './grindingAllocation';

function makeImport(overrides: Partial<Import>): Import {
  return {
    id: 'imp-1',
    date: '2026-12-01',
    contact_id: 'sup-1',
    contact_name: 'E Hồ',
    quantity_kg: 1000,
    actual_quantity_kg: 1000,
    material_type: 'Tấm nhựa nano',
    import_type: 'nvl',
    price_per_kg: 4500,
    total_amount: 4500000,
    payment_status: 'paid',
    processing_status: 'pending',
    ...overrides,
  };
}

describe('grindingAllocation', () => {
  it('groups available NVL lots by supplier and sorts lots FIFO inside each group', () => {
    const imports = [
      makeImport({ id: 'imp-2', date: '2026-12-28', contact_id: 'sup-ho', contact_name: 'E Hồ', quantity_kg: 7350, actual_quantity_kg: 7350 }),
      makeImport({ id: 'imp-1', date: '2026-12-24', contact_id: 'sup-ho', contact_name: 'E Hồ', quantity_kg: 2520, actual_quantity_kg: 2520 }),
      makeImport({ id: 'imp-3', date: '2026-12-26', contact_id: 'sup-danh', contact_name: 'A Danh', quantity_kg: 2250, actual_quantity_kg: 2250 }),
      makeImport({ id: 'imp-done', date: '2026-12-20', contact_id: 'sup-ho', contact_name: 'E Hồ', processing_status: 'done' }),
      makeImport({ id: 'imp-tp', date: '2026-12-29', contact_id: 'sup-ho', contact_name: 'E Hồ', import_type: 'thanh_pham' }),
    ];

    const availability: Record<string, LotAvailability> = {
      'imp-1': { totalKg: 2520, usedKg: 0, remainingKg: 2520 },
      'imp-2': { totalKg: 7350, usedKg: 0, remainingKg: 7350 },
      'imp-3': { totalKg: 2250, usedKg: 0, remainingKg: 2250 },
      'imp-done': { totalKg: 1000, usedKg: 1000, remainingKg: 0 },
      'imp-tp': { totalKg: 1000, usedKg: 0, remainingKg: 1000 },
    };

    const groups = groupAvailableImportsBySupplier(imports, availability);
    expect(groups).toHaveLength(2);
    expect(groups[0].name).toBe('E Hồ');
    expect(groups[0].remainingKg).toBe(9870);
    expect(groups[0].lots.map((l) => l.id)).toEqual(['imp-1', 'imp-2']);
    expect(groups[1].name).toBe('A Danh');
    expect(groups[1].remainingKg).toBe(2250);
  });

  it('allocates grinding input FIFO across multiple lots while preserving output <= input per lot', () => {
    const lots = [
      makeImport({ id: 'imp-1', date: '2026-12-24', quantity_kg: 2520, actual_quantity_kg: 2520 }),
      makeImport({ id: 'imp-2', date: '2026-12-28', quantity_kg: 7350, actual_quantity_kg: 7350 }),
    ];
    const availability: Record<string, LotAvailability> = {
      'imp-1': { totalKg: 2520, usedKg: 0, remainingKg: 2520 },
      'imp-2': { totalKg: 7350, usedKg: 0, remainingKg: 7350 },
    };

    const chunks = allocateGrindingFifo(lots, availability, 6000, 5850, 7);
    expect(chunks).toHaveLength(2);
    expect(chunks[0].importId).toBe('imp-1');
    expect(chunks[0].inputQtyKg).toBe(2520);
    expect(chunks[1].importId).toBe('imp-2');
    expect(chunks[1].inputQtyKg).toBe(3480);

    const sumInput = chunks.reduce((s, c) => s + c.inputQtyKg, 0);
    const sumOutput = chunks.reduce((s, c) => s + c.outputQtyKg, 0);
    const sumBags = chunks.reduce((s, c) => s + c.bagsCount, 0);
    expect(sumInput).toBe(6000);
    expect(sumOutput).toBe(5850);
    expect(sumBags).toBe(7);
    for (const c of chunks) {
      expect(c.outputQtyKg).toBeLessThanOrEqual(c.inputQtyKg);
      expect(c.outputQtyKg).toBeGreaterThanOrEqual(0);
    }
  });

  it('returns empty allocation when input exceeds supplier remaining stock', () => {
    const lots = [makeImport({ id: 'imp-1', date: '2026-12-24', quantity_kg: 2520 })];
    const availability: Record<string, LotAvailability> = {
      'imp-1': { totalKg: 2520, usedKg: 0, remainingKg: 2520 },
    };

    expect(allocateGrindingFifo(lots, availability, 3000, 2900, 3)).toEqual([]);
  });
});
