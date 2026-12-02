import { describe, expect, it } from 'vitest';
import {
  summarizeOperations,
  calculateUnitCostMetrics,
  summarizeImportWeightDiscrepancy,
} from './operatingMetrics';

describe('operating metrics', () => {
  it('matches the independently queried 09/09–08/10 report totals', () => {
    const result = summarizeOperations({
      imports: [{ quantity_kg: 265248, total_amount: 1275652500 }],
      exports: [{ total_kg: 195496.5, total_amount: 1151090000 }],
      expenses: [{ amount: 1707000 }],
      attendance: [{ work_shift: 1, daily_pay: 5080000 }],
    });
    expect(result.totalOperatingCost).toBe(6787000);
    expect(result.estimatedProfit).toBe(-131349500);
  });

  it('counts earned wages including overtime; advances do not reduce operating cost', () => {
    const result = summarizeOperations({
      imports: [],
      exports: [],
      expenses: [{ amount: 100000 }],
      attendance: [
        { work_shift: 1, daily_pay: 400000, overtime_hours: 2, advance_pay: 600000, net_pay: 0 },
        { work_shift: 0, daily_pay: 400000, advance_pay: 200000, net_pay: 0 },
      ],
    });
    expect(result.totalPayrollCost).toBe(550000);
    expect(result.totalOperatingCost).toBe(650000);
  });

  it('has zero totals for an empty period', () => {
    const result = summarizeOperations({ imports: [], exports: [], expenses: [], attendance: [] });
    expect(Object.values(result).every((value) => value === 0)).toBe(true);
  });

  it('calculates unit cost breakdown per kg of finished scrap accurately', () => {
    const cost = calculateUnitCostMetrics({
      totalImportKg: 100000,
      totalImportCost: 450000000, // 4,500 đ/kg
      totalExportKg: 95000,
      totalRevenue: 570000000, // 6,000 đ/kg
      totalExpenseCost: 19000000, // 200 đ/kg
      totalPayrollCost: 28500000, // 300 đ/kg
      grinding: [{ input_qty_kg: 100000, output_qty_kg: 95000 }],
    });
    expect(cost.avgImportPricePerKg).toBe(4500);
    expect(cost.avgExportPricePerKg).toBe(6000);
    expect(cost.lossCostPerKg).toBe(237);
    expect(cost.laborCostPerKg).toBe(300);
    expect(cost.workshopCostPerKg).toBe(200);
    expect(cost.totalUnitCostPerKg).toBe(5237);
    expect(cost.netMarginPerKg).toBe(763);
  });

  it('summarizes supplier vs actual received weight discrepancy across suppliers', () => {
    const result = summarizeImportWeightDiscrepancy([
      {
        contact_id: 'fac-1',
        contact_name: 'Nhà máy A',
        quantity_kg: 31000,
        actual_quantity_kg: 21857,
      },
      {
        contact_id: 'fac-1',
        contact_name: 'Nhà máy A',
        quantity_kg: 10000,
        actual_quantity_kg: 10200,
      },
      {
        contact_id: 'vua-1',
        contact_name: 'Vựa B',
        quantity_kg: 5000,
      },
    ]);

    expect(result.totalLots).toBe(3);
    expect(result.discrepancyLotsCount).toBe(2);
    expect(result.totalBilledKg).toBe(46000);
    expect(result.totalActualKg).toBe(37057);
    expect(result.totalDiffKg).toBe(-8943);
    expect(result.totalDiffPct).toBe(-19.44);
    expect(result.bySupplier).toHaveLength(2);
    expect(result.bySupplier[0]).toEqual({
      key: 'fac-1',
      contactId: 'fac-1',
      name: 'Nhà máy A',
      lotsCount: 2,
      discrepancyLotsCount: 2,
      billedKg: 41000,
      actualKg: 32057,
      diffKg: -8943,
      diffPct: -21.81,
    });
    expect(result.bySupplier[1]).toEqual({
      key: 'vua-1',
      contactId: 'vua-1',
      name: 'Vựa B',
      lotsCount: 1,
      discrepancyLotsCount: 0,
      billedKg: 5000,
      actualKg: 5000,
      diffKg: 0,
      diffPct: 0,
    });
  });

  it('returns zeroed discrepancy summary when there are no imports', () => {
    expect(summarizeImportWeightDiscrepancy([])).toEqual({
      totalLots: 0,
      discrepancyLotsCount: 0,
      totalBilledKg: 0,
      totalActualKg: 0,
      totalDiffKg: 0,
      totalDiffPct: null,
      bySupplier: [],
    });
  });
});
