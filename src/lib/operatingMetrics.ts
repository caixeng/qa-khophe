import type { Attendance, Expense, Export, Grinding, Import } from '../types';
import { calculateAttendancePay } from './payroll';

export interface SupplierImportDiscrepancy {
  key: string;
  contactId?: string;
  name: string;
  lotsCount: number;
  discrepancyLotsCount: number;
  billedKg: number;
  actualKg: number;
  diffKg: number;
  diffPct: number | null;
}

export interface ImportWeightDiscrepancySummary {
  totalLots: number;
  discrepancyLotsCount: number;
  totalBilledKg: number;
  totalActualKg: number;
  totalDiffKg: number;
  totalDiffPct: number | null;
  bySupplier: SupplierImportDiscrepancy[];
}

/**
 * Chuẩn hoá cặp số liệu khối lượng của 1 phiếu nhập:
 * - billedKg: khối lượng ghi công nợ (họ cân)
 * - actualKg: khối lượng thực nhận tại kho (mình cân; mặc định = billedKg nếu chưa cân lại)
 * - diffKg: chênh lệch (Mình cân − Họ cân)
 */
export function getImportWeightStats(
  item: Pick<Import, 'quantity_kg' | 'actual_quantity_kg'>,
): { billedKg: number; actualKg: number; diffKg: number } {
  const billedKg = Number(item.quantity_kg) || 0;
  const rawActual = Number(item.actual_quantity_kg);
  const actualKg = rawActual > 0 ? rawActual : billedKg;
  const diffKg = Number((actualKg - billedKg).toFixed(2));
  return { billedKg, actualKg, diffKg };
}

/**
 * Tổng hợp chênh lệch giữa khối lượng ghi công nợ (họ cân) và khối lượng thực nhận
 * tại kho (mình cân lại) trong kỳ, có bóc tách theo từng đơn vị cung cấp.
 */
export function summarizeImportWeightDiscrepancy(
  imports: readonly Pick<Import, 'contact_id' | 'contact_name' | 'quantity_kg' | 'actual_quantity_kg'>[],
): ImportWeightDiscrepancySummary {
  const bySupplierMap = new Map<
    string,
    {
      key: string;
      contactId?: string;
      name: string;
      lotsCount: number;
      discrepancyLotsCount: number;
      billedKg: number;
      actualKg: number;
    }
  >();

  let totalBilledKg = 0;
  let totalActualKg = 0;
  let discrepancyLotsCount = 0;

  for (const row of imports) {
    const { billedKg, actualKg, diffKg: lotDiff } = getImportWeightStats(row);

    totalBilledKg += billedKg;
    totalActualKg += actualKg;
    if (lotDiff !== 0) discrepancyLotsCount += 1;

    const name = row.contact_name?.trim() || 'Khách lẻ';
    const key = row.contact_id || `name:${name}`;
    const existing = bySupplierMap.get(key) ?? {
      key,
      contactId: row.contact_id,
      name,
      lotsCount: 0,
      discrepancyLotsCount: 0,
      billedKg: 0,
      actualKg: 0,
    };

    existing.lotsCount += 1;
    if (lotDiff !== 0) existing.discrepancyLotsCount += 1;
    existing.billedKg += billedKg;
    existing.actualKg += actualKg;
    bySupplierMap.set(key, existing);
  }

  const roundedBilledKg = Number(totalBilledKg.toFixed(2));
  const roundedActualKg = Number(totalActualKg.toFixed(2));
  const totalDiffKg = Number((roundedActualKg - roundedBilledKg).toFixed(2));
  const totalDiffPct =
    roundedBilledKg > 0 ? Number(((totalDiffKg / roundedBilledKg) * 100).toFixed(2)) : null;

  const bySupplier: SupplierImportDiscrepancy[] = Array.from(bySupplierMap.values())
    .map((entry) => {
      const billedKg = Number(entry.billedKg.toFixed(2));
      const actualKg = Number(entry.actualKg.toFixed(2));
      const diffKg = Number((actualKg - billedKg).toFixed(2));
      const diffPct = billedKg > 0 ? Number(((diffKg / billedKg) * 100).toFixed(2)) : null;
      return {
        ...entry,
        billedKg,
        actualKg,
        diffKg,
        diffPct,
      };
    })
    .sort((a, b) => Math.abs(b.diffKg) - Math.abs(a.diffKg) || b.billedKg - a.billedKg);

  return {
    totalLots: imports.length,
    discrepancyLotsCount,
    totalBilledKg: roundedBilledKg,
    totalActualKg: roundedActualKg,
    totalDiffKg,
    totalDiffPct,
    bySupplier,
  };
}

/** Values recorded in the period, irrespective of payment dates. Not accounting profit. */
export function summarizeOperations(data: {
  imports: readonly Pick<Import, 'quantity_kg' | 'total_amount'>[];
  exports: readonly Pick<Export, 'total_kg' | 'total_amount'>[];
  expenses: readonly Pick<Expense, 'amount'>[];
  attendance: readonly Partial<Attendance>[];
}) {
  const totalImportKg = data.imports.reduce((sum, row) => sum + (Number(row.quantity_kg) || 0), 0);
  const totalImportCost = data.imports.reduce((sum, row) => sum + (Number(row.total_amount) || 0), 0);
  const totalExportKg = data.exports.reduce((sum, row) => sum + (Number(row.total_kg) || 0), 0);
  const totalRevenue = data.exports.reduce((sum, row) => sum + (Number(row.total_amount) || 0), 0);
  const totalExpenseCost = data.expenses.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  const totalPayrollCost = data.attendance.reduce((sum, row) => sum + calculateAttendancePay(row).gross, 0);
  const totalOperatingCost = totalExpenseCost + totalPayrollCost;
  return {
    totalImportKg,
    totalImportCost,
    totalExportKg,
    totalRevenue,
    totalExpenseCost,
    totalPayrollCost,
    totalOperatingCost,
    estimatedProfit: totalRevenue - totalImportCost - totalOperatingCost,
  };
}

/**
 * Phân tích cấu thành giá vốn 1 kg phế thành phẩm trong kỳ:
 * Giá thành 1 kg = Giá mua NVL bình quân + Chi phí hao hụt xay + Nhân công/kg + Chi phí xưởng/kg
 */
export function calculateUnitCostMetrics(data: {
  totalImportKg: number;
  totalImportCost: number;
  totalExportKg: number;
  totalRevenue: number;
  totalExpenseCost: number;
  totalPayrollCost: number;
  grinding: readonly Pick<Grinding, 'input_qty_kg' | 'output_qty_kg'>[];
}) {
  const avgImportPricePerKg =
    data.totalImportKg > 0 ? Math.round(data.totalImportCost / data.totalImportKg) : 0;
  const avgExportPricePerKg = data.totalExportKg > 0 ? Math.round(data.totalRevenue / data.totalExportKg) : 0;

  const grindingInputKg = data.grinding.reduce((s, g) => s + (Number(g.input_qty_kg) || 0), 0);
  const grindingOutputKg = data.grinding.reduce((s, g) => s + (Number(g.output_qty_kg) || 0), 0);

  const lossRatio =
    grindingInputKg > 0 && grindingOutputKg > 0 && grindingInputKg >= grindingOutputKg
      ? (grindingInputKg - grindingOutputKg) / grindingOutputKg
      : 0;

  const lossCostPerKg = Math.round(avgImportPricePerKg * lossRatio);
  const baseProdKg = grindingOutputKg > 0 ? grindingOutputKg : data.totalExportKg;

  const laborCostPerKg = baseProdKg > 0 ? Math.round(data.totalPayrollCost / baseProdKg) : 0;
  const workshopCostPerKg = baseProdKg > 0 ? Math.round(data.totalExpenseCost / baseProdKg) : 0;

  const totalUnitCostPerKg = avgImportPricePerKg + lossCostPerKg + laborCostPerKg + workshopCostPerKg;
  const netMarginPerKg = avgExportPricePerKg > 0 ? avgExportPricePerKg - totalUnitCostPerKg : 0;
  const netMarginPct =
    avgExportPricePerKg > 0 ? Number(((netMarginPerKg / avgExportPricePerKg) * 100).toFixed(1)) : 0;

  return {
    avgImportPricePerKg,
    avgExportPricePerKg,
    lossCostPerKg,
    laborCostPerKg,
    workshopCostPerKg,
    totalUnitCostPerKg,
    netMarginPerKg,
    netMarginPct,
    baseProdKg,
  };
}
