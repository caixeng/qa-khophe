import type { Import } from '../types';

export interface LotAvailability {
  totalKg: number;
  usedKg: number;
  remainingKg: number;
}

export interface SupplierLotGroup {
  key: string;
  contactId?: string;
  name: string;
  lots: Import[];
  totalKg: number;
  usedKg: number;
  remainingKg: number;
  latestDate: string;
  materialTypes: string[];
}

export interface FifoGrindingChunk {
  importId: string;
  importDate: string;
  inputQtyKg: number;
  outputQtyKg: number;
  bagsCount: number;
}

export function getSupplierGroupKey(imp: Pick<Import, 'contact_id' | 'contact_name'>): string {
  if (imp.contact_id) return imp.contact_id;
  const name = imp.contact_name?.trim() || 'Khách lẻ';
  return `name:${name}`;
}

/**
 * Gom các lô NVL còn khả dụng (hoặc đang xay) theo từng Nhà cung cấp,
 * sắp xếp các lô bên trong theo thứ tự FIFO (ngày nhập cũ nhất trước).
 */
export function groupAvailableImportsBySupplier(
  imports: readonly Import[],
  lotAvailabilityMap: Record<string, LotAvailability>,
): SupplierLotGroup[] {
  const map = new Map<string, SupplierLotGroup>();

  for (const imp of imports) {
    if (imp.import_type === 'thanh_pham') continue;
    if (imp.processing_status === 'done') continue;

    const avail = lotAvailabilityMap[imp.id];
    const totalKg = avail ? avail.totalKg : Number(imp.actual_quantity_kg || imp.quantity_kg) || 0;
    const usedKg = avail ? avail.usedKg : 0;
    const remainingKg = avail ? avail.remainingKg : totalKg;

    if (remainingKg <= 0 && imp.processing_status !== 'grinding') continue;

    const key = getSupplierGroupKey(imp);
    const existing = map.get(key) ?? {
      key,
      contactId: imp.contact_id,
      name: imp.contact_name?.trim() || 'Khách lẻ',
      lots: [],
      totalKg: 0,
      usedKg: 0,
      remainingKg: 0,
      latestDate: imp.date,
      materialTypes: [],
    };

    existing.lots.push(imp);
    existing.totalKg = Number((existing.totalKg + totalKg).toFixed(2));
    existing.usedKg = Number((existing.usedKg + usedKg).toFixed(2));
    existing.remainingKg = Number((existing.remainingKg + remainingKg).toFixed(2));
    if (imp.date > existing.latestDate) existing.latestDate = imp.date;
    if (imp.material_type && !existing.materialTypes.includes(imp.material_type)) {
      existing.materialTypes.push(imp.material_type);
    }

    map.set(key, existing);
  }

  return Array.from(map.values())
    .filter((group) => group.remainingKg > 0 || group.lots.some((l) => l.processing_status === 'grinding'))
    .map((group) => ({
      ...group,
      // Sắp xếp lô trong cùng NCC theo FIFO (nhập trước xay trước)
      lots: [...group.lots].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)),
    }))
    .sort((a, b) => b.latestDate.localeCompare(a.latestDate) || b.remainingKg - a.remainingKg);
}

/**
 * Phân bổ khối lượng đầu vào xay (và chia tỷ lệ đầu ra + số bao) qua các lô còn lại
 * của một nhà cung cấp theo thứ tự FIFO (ngày nhập cũ nhất trước).
 * Đảm bảo bất biến 0 <= chunk.outputQtyKg <= chunk.inputQtyKg cho mọi lô.
 */
export function allocateGrindingFifo(
  lots: readonly Import[],
  lotAvailabilityMap: Record<string, LotAvailability>,
  totalInputKg: number,
  totalOutputKg: number,
  totalBagsCount: number,
): FifoGrindingChunk[] {
  const inputTarget = Number(totalInputKg.toFixed(2));
  if (inputTarget <= 0) return [];

  const fifoLots = [...lots]
    .filter((l) => (lotAvailabilityMap[l.id]?.remainingKg ?? 0) > 0)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  const rawTakes: { lot: Import; takeKg: number }[] = [];
  let leftToTake = inputTarget;

  for (const lot of fifoLots) {
    if (leftToTake <= 0) break;
    const rem = lotAvailabilityMap[lot.id]?.remainingKg ?? 0;
    if (rem <= 0) continue;
    const takeKg = Number(Math.min(rem, leftToTake).toFixed(2));
    if (takeKg <= 0) continue;
    rawTakes.push({ lot, takeKg });
    leftToTake = Number((leftToTake - takeKg).toFixed(2));
  }

  if (leftToTake > 0.01) {
    return [];
  }

  const clampedOutput = Math.min(Math.max(0, Number(totalOutputKg.toFixed(2))), inputTarget);
  let remInput = rawTakes.reduce((s, r) => Number((s + r.takeKg).toFixed(2)), 0);
  let remOutput = clampedOutput;
  let remBags = Math.max(0, Math.round(totalBagsCount));

  return rawTakes.map((item, idx) => {
    const isLast = idx === rawTakes.length - 1;
    const chunkInput = item.takeKg;
    const remInputAfter = Number(Math.max(0, remInput - chunkInput).toFixed(2));

    let chunkOutput: number;
    let chunkBags: number;
    if (isLast) {
      chunkOutput = Number(Math.min(chunkInput, Math.max(0, remOutput)).toFixed(2));
      chunkBags = remBags;
    } else {
      const minOut = Math.max(0, Number((remOutput - remInputAfter).toFixed(2)));
      const maxOut = Math.min(chunkInput, remOutput);
      const idealOut = Number(((clampedOutput * chunkInput) / inputTarget).toFixed(2));
      chunkOutput = Number(Math.min(maxOut, Math.max(minOut, idealOut)).toFixed(2));
      chunkBags = Math.min(remBags, Math.round((totalBagsCount * chunkInput) / inputTarget));
    }

    remInput = remInputAfter;
    remOutput = Number(Math.max(0, remOutput - chunkOutput).toFixed(2));
    remBags = Math.max(0, remBags - chunkBags);

    return {
      importId: item.lot.id,
      importDate: item.lot.date,
      inputQtyKg: chunkInput,
      outputQtyKg: chunkOutput,
      bagsCount: chunkBags,
    };
  });
}
