import * as React from 'react';
import { useState, useMemo } from 'react';
import {
  DollarSign,
  ArrowUpRight,
  ArrowDownLeft,
  Wallet,
  Layers,
  CheckCircle2,
  Scale,
  Eye,
} from 'lucide-react';
import { cn, formatTien, formatNgay, formatKg } from '../lib/utils';
import { PageHeader } from '../components/PageHeader';
import { KpiCard } from '../components/KpiCard';
import { DataState } from '../components/DataState';
import { StatusBadge } from '../components/StatusBadge';
import { Modal, FormField } from '../components/Modal';
import { MobileCardList } from '../components/mobile/MobileCardList';
import { PeriodFilter } from '../components/PeriodFilter';
import { useAsyncData, useAsyncList } from '../hooks/useAsyncData';
import { useDateRange } from '../hooks/useDateRange';
import { useAuth } from '../contexts/auth';
import { useToast } from '../contexts/toast';
import { importsService } from '../services/importsService';
import { exportsService } from '../services/exportsService';
import { paymentsService, type PaymentRefType } from '../services/paymentsService';
import { computeRemainingWithLegacyStatus } from '../lib/calc';
import { today } from '../lib/date';
import type { Import, Export } from '../types';

export const CongNoPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'netting' | 'receivables' | 'payables'>('netting');
  const { range, setRange } = useDateRange();
  const { can } = useAuth();
  const { toast } = useToast();
  const canRecordPayment = can('finance.record_payment');
  const [selectedNettingKey, setSelectedNettingKey] = useState<string | null>(null);

  // Công nợ cần TOÀN BỘ lịch sử — một khoản nợ phát sinh 3 tháng trước vẫn
  // phải hiện ở đây, nên không lọc theo kỳ như các trang danh sách khác.
  const {
    data: imports,
    loading: impLoading,
    error: impError,
    refetch: refetchImports,
  } = useAsyncList(() => importsService.getAll({ all: true }), []);
  const {
    data: exports,
    loading: expLoading,
    error: expError,
    refetch: refetchExports,
  } = useAsyncList(() => exportsService.getAll({ all: true }), []);
  const {
    data: paidImports,
    loading: paidImportsLoading,
    error: paidImportsError,
    refetch: refetchPaidImports,
  } = useAsyncData(() => paymentsService.getPaidByRefType('import'), []);
  const {
    data: paidExports,
    loading: paidExportsLoading,
    error: paidExportsError,
    refetch: refetchPaidExports,
  } = useAsyncData(() => paymentsService.getPaidByRefType('export'), []);

  // Tham chiếu ổn định để useMemo bên dưới không tính lại ở mỗi lần render.
  const paidByImport = useMemo(() => paidImports ?? {}, [paidImports]);
  const paidByExport = useMemo(() => paidExports ?? {}, [paidExports]);

  const [paymentTarget, setPaymentTarget] = useState<{
    refType: PaymentRefType;
    refId: string;
    label: string;
    remaining: number;
  } | null>(null);
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'transfer' | 'other'>('cash');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Bulk FIFO payment modal state
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkPartnerKey, setBulkPartnerKey] = useState<string>('');
  const [bulkAmount, setBulkAmount] = useState<number>(0);
  const [bulkDate, setBulkDate] = useState<string>(today());
  const [bulkMethod, setBulkMethod] = useState<'cash' | 'transfer' | 'other'>('transfer');
  const [bulkNotes, setBulkNotes] = useState<string>('');
  const [savingBulk, setSavingBulk] = useState(false);

  const openPaymentModal = (refType: PaymentRefType, refId: string, label: string, remaining: number) => {
    setPaymentTarget({ refType, refId, label, remaining });
    setPaymentAmount(remaining);
    setPaymentMethod('cash');
    setPaymentNotes('');
  };

  const reloadAll = () => {
    refetchImports();
    refetchExports();
    refetchPaidImports();
    refetchPaidExports();
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentTarget) return;
    if (paymentAmount <= 0) {
      toast.warning('Số tiền thanh toán phải lớn hơn 0');
      return;
    }
    setSaving(true);
    try {
      await paymentsService.recordPayment({
        ref_type: paymentTarget.refType,
        ref_id: paymentTarget.refId,
        amount: paymentAmount,
        method: paymentMethod,
        notes: paymentNotes,
      });
      toast.success('Đã ghi nhận thanh toán');
      setPaymentTarget(null);
      reloadAll();
    } catch (err) {
      toast.error('Lỗi khi ghi nhận thanh toán');
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  // Lọc theo kỳ thời gian người dùng chọn
  const importsInPeriod = useMemo(
    () => imports.filter((i) => i.date >= range.from && i.date <= range.to),
    [imports, range.from, range.to],
  );
  const exportsInPeriod = useMemo(
    () => exports.filter((e) => e.date >= range.from && e.date <= range.to),
    [exports, range.from, range.to],
  );

  // Payables: Imports còn nợ trong kỳ đang chọn
  const payables = useMemo(() => {
    return importsInPeriod
      .map((i) => ({
        item: i,
        remaining: computeRemainingWithLegacyStatus(
          i.total_amount,
          paidByImport[i.id] || 0,
          i.payment_status,
        ),
      }))
      .filter((x) => x.remaining > 0);
  }, [importsInPeriod, paidByImport]);

  // Receivables: Exports còn nợ trong kỳ đang chọn
  const receivables = useMemo(() => {
    return exportsInPeriod
      .map((e) => ({
        item: e,
        remaining: computeRemainingWithLegacyStatus(
          e.total_amount,
          paidByExport[e.id] || 0,
          e.payment_status,
        ),
      }))
      .filter((x) => x.remaining > 0);
  }, [exportsInPeriod, paidByExport]);

  // Bảng Đối trừ Công nợ 2 chiều theo từng Đối tác trong kỳ:
  // Công thức: Số cuối = Khoản tiền Xuất (Bán cho đối tác) − Khoản tiền Nhập (Mua của đối tác)
  const partnerNettingRows = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        contactId: string | null;
        name: string;
        exportCount: number;
        exportKg: number;
        exportTotal: number;
        unpaidExport: number;
        importCount: number;
        importKg: number;
        importTotal: number;
        unpaidImport: number;
        netTotal: number;
        netUnpaid: number;
        exportItems: { item: Export; remaining: number }[];
        importItems: { item: Import; remaining: number }[];
      }
    >();

    for (const e of exportsInPeriod) {
      const name = e.contact_name || 'Khách mua';
      const key = e.contact_id || `name:${name}`;
      const rem = computeRemainingWithLegacyStatus(e.total_amount, paidByExport[e.id] || 0, e.payment_status);
      const entry = map.get(key) ?? {
        key,
        contactId: e.contact_id || null,
        name,
        exportCount: 0,
        exportKg: 0,
        exportTotal: 0,
        unpaidExport: 0,
        importCount: 0,
        importKg: 0,
        importTotal: 0,
        unpaidImport: 0,
        netTotal: 0,
        netUnpaid: 0,
        exportItems: [],
        importItems: [],
      };
      entry.exportCount += 1;
      entry.exportKg += Number(e.total_kg) || 0;
      entry.exportTotal += Number(e.total_amount) || 0;
      entry.unpaidExport += rem;
      entry.exportItems.push({ item: e, remaining: rem });
      map.set(key, entry);
    }

    for (const i of importsInPeriod) {
      const name = i.contact_name || 'Khách vãng lai';
      const key = i.contact_id || `name:${name}`;
      const rem = computeRemainingWithLegacyStatus(i.total_amount, paidByImport[i.id] || 0, i.payment_status);
      const entry = map.get(key) ?? {
        key,
        contactId: i.contact_id || null,
        name,
        exportCount: 0,
        exportKg: 0,
        exportTotal: 0,
        unpaidExport: 0,
        importCount: 0,
        importKg: 0,
        importTotal: 0,
        unpaidImport: 0,
        netTotal: 0,
        netUnpaid: 0,
        exportItems: [],
        importItems: [],
      };
      entry.importCount += 1;
      entry.importKg += Number(i.quantity_kg) || 0;
      entry.importTotal += Number(i.total_amount) || 0;
      entry.unpaidImport += rem;
      entry.importItems.push({ item: i, remaining: rem });
      map.set(key, entry);
    }

    return Array.from(map.values())
      .map((row) => ({
        ...row,
        netTotal: row.exportTotal - row.importTotal,
        netUnpaid: row.unpaidExport - row.unpaidImport,
      }))
      .sort((a, b) => Math.abs(b.netTotal) - Math.abs(a.netTotal));
  }, [exportsInPeriod, importsInPeriod, paidByExport, paidByImport]);

  const nettingTotals = useMemo(
    () =>
      partnerNettingRows.reduce(
        (acc, r) => ({
          exportTotal: acc.exportTotal + r.exportTotal,
          importTotal: acc.importTotal + r.importTotal,
          netTotal: acc.netTotal + r.netTotal,
          unpaidExport: acc.unpaidExport + r.unpaidExport,
          unpaidImport: acc.unpaidImport + r.unpaidImport,
          netUnpaid: acc.netUnpaid + r.netUnpaid,
        }),
        {
          exportTotal: 0,
          importTotal: 0,
          netTotal: 0,
          unpaidExport: 0,
          unpaidImport: 0,
          netUnpaid: 0,
        },
      ),
    [partnerNettingRows],
  );

  const selectedNettingPartner = useMemo(
    () => partnerNettingRows.find((r) => r.key === selectedNettingKey) ?? null,
    [partnerNettingRows, selectedNettingKey],
  );

  // Nhóm các khoản nợ theo đối tác để phục vụ Gạch nợ gộp FIFO
  const partnerGroups = useMemo(() => {
    const source = activeTab === 'payables' ? payables : receivables;
    const map = new Map<
      string,
      {
        key: string;
        contactId: string | null;
        name: string;
        totalRemaining: number;
        items: { id: string; date: string; totalAmount: number; remaining: number }[];
      }
    >();

    for (const row of source) {
      const name = row.item.contact_name || (activeTab === 'receivables' ? 'Khách mua' : 'Khách vãng lai');
      const key = row.item.contact_id || name;
      const existing = map.get(key) ?? {
        key,
        contactId: row.item.contact_id || null,
        name,
        totalRemaining: 0,
        items: [],
      };
      existing.totalRemaining += row.remaining;
      existing.items.push({
        id: row.item.id,
        date: row.item.date,
        totalAmount: row.item.total_amount,
        remaining: row.remaining,
      });
      map.set(key, existing);
    }

    return Array.from(map.values())
      .map((g) => ({
        ...g,
        items: g.items.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)),
      }))
      .sort((a, b) => b.totalRemaining - a.totalRemaining);
  }, [activeTab, receivables, payables]);

  const selectedPartnerGroup = useMemo(
    () => partnerGroups.find((g) => g.key === bulkPartnerKey) ?? partnerGroups[0] ?? null,
    [partnerGroups, bulkPartnerKey],
  );

  // Preview phân bổ FIFO
  const fifoPreview = useMemo(() => {
    if (!selectedPartnerGroup) return [];
    let budget = Math.max(0, Number(bulkAmount) || 0);
    return selectedPartnerGroup.items.map((inv) => {
      const alloc = Math.min(inv.remaining, budget);
      budget = Math.max(0, budget - alloc);
      const afterRemaining = inv.remaining - alloc;
      return {
        ...inv,
        allocated: alloc,
        afterRemaining,
        status: alloc === 0 ? 'unpaid' : afterRemaining === 0 ? 'paid' : 'partial',
      };
    });
  }, [selectedPartnerGroup, bulkAmount]);

  const openBulkModal = () => {
    const first = partnerGroups[0];
    setBulkPartnerKey(first?.key || '');
    setBulkAmount(first?.totalRemaining || 0);
    setBulkDate(today());
    setBulkMethod('transfer');
    setBulkNotes('');
    setBulkModalOpen(true);
  };

  const handlePartnerSelectChange = (newKey: string) => {
    setBulkPartnerKey(newKey);
    const found = partnerGroups.find((g) => g.key === newKey);
    if (found) {
      setBulkAmount(found.totalRemaining);
    }
  };

  const handleRecordBulkFifo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPartnerGroup || savingBulk) return;
    if (bulkAmount <= 0) {
      toast.warning('Vui lòng nhập tổng số tiền lớn hơn 0');
      return;
    }
    setSavingBulk(true);
    try {
      const res = await paymentsService.recordBulkFifoPayment({
        contact_id: selectedPartnerGroup.contactId,
        ref_type: activeTab === 'receivables' ? 'export' : 'import',
        items: selectedPartnerGroup.items,
        totalAmount: bulkAmount,
        date: bulkDate,
        method: bulkMethod,
        notes: bulkNotes || `Thanh toán gộp ${selectedPartnerGroup.name}`,
      });
      toast.success(
        `Đã phân bổ ${formatTien(res.allocatedAmount)}đ vào ${res.settledCount} phiếu của ${selectedPartnerGroup.name}`,
      );
      setBulkModalOpen(false);
      reloadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi khi ghi nhận thanh toán gộp');
      console.error(err);
    } finally {
      setSavingBulk(false);
    }
  };

  const totalReceivableAmount = useMemo(
    () => receivables.reduce((sum, x) => sum + x.remaining, 0),
    [receivables],
  );
  const totalPayableAmount = useMemo(() => payables.reduce((sum, x) => sum + x.remaining, 0), [payables]);

  const totalsLoading = impLoading || expLoading || paidImportsLoading || paidExportsLoading;
  const totalsError = impError || expError || paidImportsError || paidExportsError;
  if (totalsLoading || totalsError) {
    return (
      <div className="page-shell">
        <PageHeader title="Công Nợ Đối Tác" subtitle="Đối chiếu đầy đủ phiếu và sổ thanh toán" />
        <DataState loading={totalsLoading} error={totalsError} isEmpty={false} onRetry={reloadAll}>
          <div />
        </DataState>
      </div>
    );
  }

  return (
    <div className="space-y-3 sm:space-y-5 animate-fade-in">
      <PageHeader
        title="Công Nợ Đối Tác"
        subtitle="Đối trừ 2 chiều (Khoản tiền Xuất − Khoản tiền Nhập) và theo dõi công nợ phải thu / phải trả theo khoảng thời gian"
      />

      {/* Bộ lọc khoảng thời gian */}
      <PeriodFilter range={range} onChange={setRange} />

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
        <KpiCard
          title="Tổng tiền Xuất trong kỳ (1)"
          value={formatTien(nettingTotals.exportTotal)}
          subtitle={`Chưa thu: ${formatTien(totalReceivableAmount)}`}
          icon={ArrowUpRight}
          color="info"
        />
        <KpiCard
          title="Tổng tiền Nhập trong kỳ (2)"
          value={formatTien(nettingTotals.importTotal)}
          subtitle={`Chưa trả: ${formatTien(totalPayableAmount)}`}
          icon={ArrowDownLeft}
          color="warning"
        />
        <KpiCard
          title="Chốt đối trừ (= Xuất − Nhập)"
          value={formatTien(nettingTotals.netTotal)}
          subtitle={
            nettingTotals.netTotal >= 0
              ? 'Dương (+): Đối tác nợ Xưởng'
              : 'Âm (−): Xưởng nợ Đối tác'
          }
          icon={Scale}
          color="primary"
        />
        <KpiCard
          title="Nợ chưa TT ròng (Xuất − Nhập)"
          value={formatTien(totalReceivableAmount - totalPayableAmount)}
          subtitle="Chỉ tính các phiếu Chưa TT"
          icon={DollarSign}
          color="danger"
        />
      </div>

      {/* Tabs + Bulk FIFO Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 border-b border-[var(--border-color)] pb-2">
        <div className="grid grid-cols-3 sm:flex sm:space-x-2">
          <button
            onClick={() => setActiveTab('netting')}
            className={cn(
              'py-2 px-2.5 sm:px-4 text-xs font-bold transition-all border-b-2 cursor-pointer',
              activeTab === 'netting'
                ? 'border-[var(--primary-500)] text-[var(--primary-500)] bg-[var(--primary-50)]/40 rounded-t-xl'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]',
            )}
          >
            Đối trừ Xuất − Nhập ({partnerNettingRows.length})
          </button>
          <button
            onClick={() => setActiveTab('receivables')}
            className={cn(
              'py-2 px-2.5 sm:px-4 text-xs font-bold transition-all border-b-2 cursor-pointer',
              activeTab === 'receivables'
                ? 'border-[var(--primary-500)] text-[var(--primary-500)] bg-[var(--primary-50)]/40 rounded-t-xl'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]',
            )}
          >
            Nợ phải thu ({receivables.length})
          </button>
          <button
            onClick={() => setActiveTab('payables')}
            className={cn(
              'py-2 px-2.5 sm:px-4 text-xs font-bold transition-all border-b-2 cursor-pointer',
              activeTab === 'payables'
                ? 'border-[var(--primary-500)] text-[var(--primary-500)] bg-[var(--primary-50)]/40 rounded-t-xl'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]',
            )}
          >
            Nợ phải trả ({payables.length})
          </button>
        </div>

        {canRecordPayment && activeTab !== 'netting' && partnerGroups.length > 0 && (
          <button
            type="button"
            onClick={openBulkModal}
            className="btn-primary text-xs flex items-center justify-center gap-1.5 py-2 px-3.5 cursor-pointer"
          >
            <Layers size={15} />
            <span>
              {activeTab === 'receivables' ? 'Thu nợ gộp theo Khách (FIFO)' : 'Trả nợ gộp theo NCC (FIFO)'}
            </span>
          </button>
        )}
      </div>

      {/* Tab 1: Đối trừ Công nợ 2 chiều (Khoản tiền Xuất − Khoản tiền Nhập) */}
      {activeTab === 'netting' && (
        <DataState
          loading={expLoading || impLoading}
          error={expError || impError}
          isEmpty={partnerNettingRows.length === 0}
          emptyTitle="Không có giao dịch Xuất / Nhập nào trong khoảng thời gian này"
        >
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-color)] text-xs flex flex-wrap items-center justify-between gap-2">
              <span>
                📌 <b>Công thức tính theo từng đối tác trong kỳ ({formatNgay(range.from)} – {formatNgay(range.to)}):</b>{' '}
                <code className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] font-mono font-bold text-[var(--primary-600)]">
                  Số cuối = Khoản tiền Xuất (1) − Khoản tiền ta Nhập (2)
                </code>
              </span>
              <span className="text-[var(--text-muted)]">
                Bấm vào <b>tên đối tác</b> để xem bảng kê đối chiếu chi tiết từng phiếu Xuất & Nhập
              </span>
            </div>

            {/* Desktop Table */}
            <div className="erp-table-container hidden lg:block">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <caption className="sr-only">Bảng đối trừ công nợ Xuất - Nhập theo đối tác</caption>
                  <thead>
                    <tr>
                      <th scope="col" className="th-cell">
                        Đối tác / Nhà máy (Bấm xem chi tiết)
                      </th>
                      <th scope="col" className="th-cell text-right">
                        (1) Khoản tiền Xuất
                      </th>
                      <th scope="col" className="th-cell text-right">
                        (2) Khoản tiền ta Nhập
                      </th>
                      <th scope="col" className="th-cell text-right font-extrabold text-[var(--primary-600)]">
                        <div>Số cuối (= Xuất − Nhập)</div>
                        <div className="text-[10px] font-normal text-[var(--text-muted)]">
                          Tổng phát sinh trong kỳ
                        </div>
                      </th>
                      <th scope="col" className="th-cell text-right">
                        <div>Còn nợ chưa TT</div>
                        <div className="text-[10px] font-normal text-[var(--text-muted)]">
                          (Xuất chưa thu − Nhập chưa trả)
                        </div>
                      </th>
                      <th scope="col" className="th-cell text-right">
                        Chi tiết
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {partnerNettingRows.map((row) => (
                      <tr
                        key={row.key}
                        onClick={() => setSelectedNettingKey(row.key)}
                        className="tr-hover cursor-pointer"
                        title={`Bấm để xem chi tiết phiếu Xuất & Nhập của ${row.name}`}
                      >
                        <td className="td-cell">
                          <div className="font-extrabold text-xs text-[var(--primary-600)] hover:underline flex items-center gap-1.5">
                            <span>{row.name}</span>
                            <Eye size={12} className="text-[var(--text-muted)]" />
                          </div>
                          <span className="text-[11px] text-[var(--text-muted)]">
                            Xuất: {row.exportCount} chuyến ({formatKg(row.exportKg)}) • Nhập: {row.importCount}{' '}
                            chuyến ({formatKg(row.importKg)})
                          </span>
                        </td>
                        <td className="td-cell text-right font-mono text-xs">
                          <div className="font-bold text-blue-600">{formatTien(row.exportTotal)}</div>
                          {row.unpaidExport > 0 && (
                            <span className="text-[10px] text-rose-600 block">
                              Chưa thu: {formatTien(row.unpaidExport)}
                            </span>
                          )}
                        </td>
                        <td className="td-cell text-right font-mono text-xs">
                          <div className="font-bold text-amber-600">{formatTien(row.importTotal)}</div>
                          {row.unpaidImport > 0 && (
                            <span className="text-[10px] text-amber-700 block">
                              Chưa trả: {formatTien(row.unpaidImport)}
                            </span>
                          )}
                        </td>
                        <td className="td-cell text-right font-mono text-xs font-black">
                          <span
                            className={cn(
                              'px-2.5 py-1 rounded-lg border inline-block',
                              row.netTotal > 0
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-300'
                                : row.netTotal < 0
                                  ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:border-amber-800 dark:text-amber-300'
                                  : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-color)]',
                            )}
                          >
                            {row.netTotal > 0
                              ? `+${formatTien(row.netTotal)} (Họ nợ mình)`
                              : row.netTotal < 0
                                ? `-${formatTien(Math.abs(row.netTotal))} (Mình nợ họ)`
                                : '0 đ'}
                          </span>
                        </td>
                        <td className="td-cell text-right font-mono text-xs font-bold">
                          <span
                            className={cn(
                              row.netUnpaid > 0
                                ? 'text-rose-600'
                                : row.netUnpaid < 0
                                  ? 'text-amber-600'
                                  : 'text-[var(--text-muted)]',
                            )}
                          >
                            {row.netUnpaid > 0
                              ? `+${formatTien(row.netUnpaid)}`
                              : row.netUnpaid < 0
                                ? `-${formatTien(Math.abs(row.netUnpaid))}`
                                : '0 đ'}
                          </span>
                        </td>
                        <td className="td-cell text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedNettingKey(row.key);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[var(--bg-subtle)] hover:bg-[var(--primary-50)] text-[var(--primary-600)] cursor-pointer"
                          >
                            <Eye size={13} /> Đối chiếu
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[var(--bg-subtle)] font-extrabold text-xs">
                      <td className="td-cell uppercase">CHỐT TỔNG TRONG KỲ</td>
                      <td className="td-cell text-right font-mono text-blue-600">
                        {formatTien(nettingTotals.exportTotal)}
                      </td>
                      <td className="td-cell text-right font-mono text-amber-600">
                        {formatTien(nettingTotals.importTotal)}
                      </td>
                      <td className="td-cell text-right font-mono text-sm font-black text-[var(--primary-600)]">
                        {formatTien(nettingTotals.netTotal)}
                      </td>
                      <td className="td-cell text-right font-mono text-sm font-black text-rose-600">
                        {formatTien(nettingTotals.netUnpaid)}
                      </td>
                      <td className="td-cell" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Mobile Card List */}
            <MobileCardList
              items={partnerNettingRows.map((row) => ({
                id: row.key,
                title: row.name,
                subtitle: `Xuất ${row.exportCount} chuyến • Nhập ${row.importCount} chuyến (Bấm xem chi tiết)`,
                onClick: () => setSelectedNettingKey(row.key),
                badge: (
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded-full text-[11px] font-bold',
                      row.netTotal >= 0
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800',
                    )}
                  >
                    {row.netTotal >= 0 ? 'Phải thu ròng' : 'Phải trả ròng'}
                  </span>
                ),
                accentColor: row.netTotal >= 0 ? '#10b981' : '#f59e0b',
                fields: [
                  {
                    label: '(1) Khoản tiền Xuất',
                    value: (
                      <span className="font-mono font-bold text-blue-600">
                        {formatTien(row.exportTotal)} ({formatKg(row.exportKg)})
                      </span>
                    ),
                  },
                  {
                    label: '(2) Khoản tiền ta Nhập',
                    value: (
                      <span className="font-mono font-bold text-amber-600">
                        {formatTien(row.importTotal)} ({formatKg(row.importKg)})
                      </span>
                    ),
                  },
                  {
                    label: 'SỐ CUỐI (= XUẤT − NHẬP)',
                    value: (
                      <span
                        className={cn(
                          'font-mono font-black text-sm',
                          row.netTotal >= 0 ? 'text-emerald-600' : 'text-amber-700',
                        )}
                      >
                        {row.netTotal >= 0
                          ? `+${formatTien(row.netTotal)} (Họ nợ mình)`
                          : `-${formatTien(Math.abs(row.netTotal))} (Mình nợ họ)`}
                      </span>
                    ),
                  },
                  {
                    label: 'Còn nợ chưa TT (Xuất − Nhập)',
                    value: (
                      <span className="font-mono font-bold text-rose-600">
                        {formatTien(row.netUnpaid)}
                      </span>
                    ),
                  },
                ],
              }))}
              emptyMessage="Chưa có dữ liệu đối trừ trong kỳ này"
            />
          </div>
        </DataState>
      )}

      {/* Receivables Tab */}
      {activeTab === 'receivables' && (
        <DataState
          loading={expLoading || paidExportsLoading}
          error={expError || paidExportsError}
          isEmpty={receivables.length === 0}
          emptyTitle="Không có công nợ phải thu"
        >
          {/* Desktop Table */}
          <div className="erp-table-container hidden lg:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <caption className="sr-only">Danh sách công nợ phải thu từ khách hàng</caption>
                <thead>
                  <tr>
                    <th scope="col" className="th-cell">
                      Ngày phát sinh
                    </th>
                    <th scope="col" className="th-cell">
                      Khách hàng
                    </th>
                    <th scope="col" className="th-cell text-right">
                      Tổng giá trị đơn
                    </th>
                    <th scope="col" className="th-cell text-right">
                      Đã thu
                    </th>
                    <th scope="col" className="th-cell">
                      Trạng thái
                    </th>
                    <th scope="col" className="th-cell text-right">
                      Còn phải thu
                    </th>
                    {canRecordPayment && (
                      <th scope="col" className="th-cell text-right">
                        Thao tác
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {receivables.map(({ item, remaining }: { item: Export; remaining: number }) => (
                    <tr key={item.id} className="tr-hover">
                      <td className="td-cell font-mono text-xs text-[var(--text-secondary)]">
                        {formatNgay(item.date)}
                      </td>
                      <td className="td-cell font-bold text-xs text-[var(--text-primary)]">
                        {item.contact_name || 'Khách mua'}
                      </td>
                      <td className="td-cell text-right font-mono text-xs text-[var(--text-secondary)]">
                        {formatTien(item.total_amount)}
                      </td>
                      <td className="td-cell text-right font-mono text-xs text-emerald-600">
                        {formatTien(paidByExport[item.id] || 0)}
                      </td>
                      <td className="td-cell">
                        <StatusBadge status={item.payment_status} />
                      </td>
                      <td className="td-cell text-right font-mono font-black text-xs text-rose-600">
                        {formatTien(remaining)}
                      </td>
                      {canRecordPayment && (
                        <td className="td-cell text-right">
                          <button
                            onClick={() =>
                              openPaymentModal('export', item.id, item.contact_name || 'Khách mua', remaining)
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold text-[var(--primary-600)] bg-[var(--primary-50)] hover:bg-[var(--primary-100)] transition-colors cursor-pointer"
                          >
                            <Wallet size={13} /> Ghi thu
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card List */}
          <MobileCardList
            items={receivables.map(({ item, remaining }) => ({
              id: item.id,
              title: item.contact_name || 'Khách mua phế',
              subtitle: `Ngày xuất: ${formatNgay(item.date)}`,
              badge: <StatusBadge status={item.payment_status} />,
              accentColor: '#e11d48',
              fields: [
                { label: 'Tổng đơn hàng', value: formatTien(item.total_amount) },
                {
                  label: 'Đã thu',
                  value: (
                    <span className="text-emerald-600 font-bold">
                      {formatTien(paidByExport[item.id] || 0)}
                    </span>
                  ),
                },
                {
                  label: 'Còn nợ phải thu',
                  value: <span className="text-rose-600 font-black text-sm">{formatTien(remaining)}</span>,
                },
              ],
              actions: canRecordPayment ? (
                <button
                  onClick={() =>
                    openPaymentModal('export', item.id, item.contact_name || 'Khách mua', remaining)
                  }
                  className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-[var(--primary-500)] text-white text-xs font-bold shadow-xs active:scale-95 transition-transform cursor-pointer"
                >
                  <Wallet size={14} /> Ghi nhận khoản thu
                </button>
              ) : undefined,
            }))}
          />
        </DataState>
      )}

      {/* Payables Tab */}
      {activeTab === 'payables' && (
        <DataState
          loading={impLoading || paidImportsLoading}
          error={impError || paidImportsError}
          isEmpty={payables.length === 0}
          emptyTitle="Không có công nợ phải trả"
        >
          {/* Desktop Table */}
          <div className="erp-table-container hidden lg:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <caption className="sr-only">Danh sách công nợ phải trả cho nhà cung cấp</caption>
                <thead>
                  <tr>
                    <th scope="col" className="th-cell">
                      Ngày nhập
                    </th>
                    <th scope="col" className="th-cell">
                      Nhà cung cấp
                    </th>
                    <th scope="col" className="th-cell text-right">
                      Tổng tiền phiếu
                    </th>
                    <th scope="col" className="th-cell text-right">
                      Đã trả
                    </th>
                    <th scope="col" className="th-cell">
                      Trạng thái
                    </th>
                    <th scope="col" className="th-cell text-right">
                      Còn phải trả
                    </th>
                    {canRecordPayment && (
                      <th scope="col" className="th-cell text-right">
                        Thao tác
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {payables.map(({ item, remaining }: { item: Import; remaining: number }) => (
                    <tr key={item.id} className="tr-hover">
                      <td className="td-cell font-mono text-xs text-[var(--text-secondary)]">
                        {formatNgay(item.date)}
                      </td>
                      <td className="td-cell font-bold text-xs text-[var(--text-primary)]">
                        {item.contact_name || 'Khách vãng lai'}
                      </td>
                      <td className="td-cell text-right font-mono text-xs text-[var(--text-secondary)]">
                        {formatTien(item.total_amount)}
                      </td>
                      <td className="td-cell text-right font-mono text-xs text-emerald-600">
                        {formatTien(paidByImport[item.id] || 0)}
                      </td>
                      <td className="td-cell">
                        <StatusBadge status={item.payment_status} />
                      </td>
                      <td className="td-cell text-right font-mono font-black text-xs text-amber-600">
                        {formatTien(remaining)}
                      </td>
                      {canRecordPayment && (
                        <td className="td-cell text-right">
                          <button
                            onClick={() =>
                              openPaymentModal(
                                'import',
                                item.id,
                                item.contact_name || 'Khách vãng lai',
                                remaining,
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold text-[var(--primary-600)] bg-[var(--primary-50)] hover:bg-[var(--primary-100)] transition-colors cursor-pointer"
                          >
                            <Wallet size={13} /> Ghi trả
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card List */}
          <MobileCardList
            items={payables.map(({ item, remaining }) => ({
              id: item.id,
              title: item.contact_name || 'Nhà cung cấp phế',
              subtitle: `Ngày nhập: ${formatNgay(item.date)}`,
              badge: <StatusBadge status={item.payment_status} />,
              accentColor: '#d97706',
              fields: [
                { label: 'Tổng phiếu nhập', value: formatTien(item.total_amount) },
                {
                  label: 'Đã thanh toán',
                  value: (
                    <span className="text-emerald-600 font-bold">
                      {formatTien(paidByImport[item.id] || 0)}
                    </span>
                  ),
                },
                {
                  label: 'Còn nợ phải trả',
                  value: <span className="text-amber-600 font-black text-sm">{formatTien(remaining)}</span>,
                },
              ],
              actions: canRecordPayment ? (
                <button
                  onClick={() =>
                    openPaymentModal('import', item.id, item.contact_name || 'Khách vãng lai', remaining)
                  }
                  className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-amber-600 text-white text-xs font-bold shadow-xs active:scale-95 transition-transform cursor-pointer"
                >
                  <Wallet size={14} /> Ghi nhận khoản trả
                </button>
              ) : undefined,
            }))}
          />
        </DataState>
      )}

      {/* Single Invoice Payment Modal */}
      <Modal
        isOpen={!!paymentTarget}
        onClose={() => setPaymentTarget(null)}
        title={`Ghi nhận thanh toán — ${paymentTarget?.label || ''}`}
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-color)] flex justify-between items-center text-xs">
            <span className="text-[var(--text-muted)] font-semibold">Còn lại trước khi ghi:</span>
            <span className="font-mono font-black text-sm text-rose-600">
              {formatTien(paymentTarget?.remaining || 0)}
            </span>
          </div>

          <FormField label="Số tiền thanh toán" required>
            <input
              type="number"
              inputMode="decimal"
              required
              min="1"
              className="input-field font-mono font-bold"
              value={paymentAmount || ''}
              onChange={(e) => setPaymentAmount(Number(e.target.value))}
            />
          </FormField>

          <FormField label="Hình thức">
            <select
              className="input-field"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as 'cash' | 'transfer' | 'other')}
            >
              <option value="cash">Tiền mặt</option>
              <option value="transfer">Chuyển khoản</option>
              <option value="other">Khác</option>
            </select>
          </FormField>

          <FormField label="Ghi chú">
            <textarea
              className="input-field"
              rows={2}
              value={paymentNotes}
              onChange={(e) => setPaymentNotes(e.target.value)}
            />
          </FormField>

          <div className="flex justify-end space-x-3 pt-4 border-t border-[var(--border-color)]">
            <button type="button" onClick={() => setPaymentTarget(null)} className="btn-secondary">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="btn-primary disabled:opacity-60">
              {saving ? 'Đang lưu...' : 'Xác nhận thanh toán'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Bulk FIFO Partner Payment Modal */}
      <Modal
        isOpen={bulkModalOpen}
        onClose={() => setBulkModalOpen(false)}
        title={
          activeTab === 'receivables'
            ? 'Thu công nợ gộp theo Khách hàng (FIFO)'
            : 'Trả công nợ gộp theo Nhà cung cấp (FIFO)'
        }
      >
        <form onSubmit={handleRecordBulkFifo} className="space-y-4">
          <FormField label={activeTab === 'receivables' ? 'Chọn Khách hàng' : 'Chọn Nhà cung cấp'} required>
            <select
              className="input-field font-bold"
              value={selectedPartnerGroup?.key || ''}
              onChange={(e) => handlePartnerSelectChange(e.target.value)}
            >
              {partnerGroups.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.name} — {g.items.length} phiếu ({formatTien(g.totalRemaining)}đ)
                </option>
              ))}
            </select>
          </FormField>

          {selectedPartnerGroup && (
            <div className="p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-color)] flex justify-between items-center text-xs">
              <span className="text-[var(--text-muted)] font-semibold">
                Tổng dư nợ ({selectedPartnerGroup.items.length} phiếu):
              </span>
              <span className="font-mono font-black text-sm text-rose-600">
                {formatTien(selectedPartnerGroup.totalRemaining)}đ
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Tổng số tiền thanh toán (VNĐ)" required>
              <input
                type="number"
                inputMode="decimal"
                required
                min="1"
                max={selectedPartnerGroup?.totalRemaining}
                className="input-field font-mono font-bold text-emerald-600"
                value={bulkAmount || ''}
                onChange={(e) => setBulkAmount(Number(e.target.value))}
              />
            </FormField>

            <FormField label="Ngày thanh toán" required>
              <input
                type="date"
                required
                className="input-field"
                value={bulkDate}
                onChange={(e) => setBulkDate(e.target.value)}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Hình thức">
              <select
                className="input-field"
                value={bulkMethod}
                onChange={(e) => setBulkMethod(e.target.value as 'cash' | 'transfer' | 'other')}
              >
                <option value="transfer">Chuyển khoản ngân hàng</option>
                <option value="cash">Tiền mặt</option>
                <option value="other">Khác</option>
              </select>
            </FormField>

            <FormField label="Ghi chú chứng từ / Ủy nhiệm chi">
              <input
                type="text"
                className="input-field"
                placeholder="VD: UNC Vietcombank đợt 1..."
                value={bulkNotes}
                onChange={(e) => setBulkNotes(e.target.value)}
              />
            </FormField>
          </div>

          {/* Bảng xem trước phân bổ FIFO */}
          {fifoPreview.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                <CheckCircle2 size={13} className="text-emerald-600" />
                Dự kiến phân bổ tự động từ phiếu cũ nhất (FIFO):
              </p>
              <div className="max-h-44 overflow-y-auto rounded-xl border border-[var(--border-color)] divide-y divide-[var(--border-color)] text-xs">
                {fifoPreview.map((row) => (
                  <div
                    key={row.id}
                    className="px-3 py-2 flex items-center justify-between gap-2 bg-[var(--bg-surface)]"
                  >
                    <div>
                      <span className="font-mono font-bold text-[var(--text-primary)]">
                        {formatNgay(row.date)}
                      </span>
                      <span className="text-[var(--text-muted)] ml-2">Nợ: {formatTien(row.remaining)}đ</span>
                    </div>
                    <div className="text-right font-mono">
                      {row.allocated > 0 ? (
                        <span className="font-bold text-emerald-600">
                          Gạch {formatTien(row.allocated)}đ{' '}
                          {row.afterRemaining === 0 ? '(Đủ)' : `(Còn ${formatTien(row.afterRemaining)}đ)`}
                        </span>
                      ) : (
                        <span className="text-[var(--text-muted)]">Chưa phân bổ</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end space-x-3 pt-4 border-t border-[var(--border-color)]">
            <button type="button" onClick={() => setBulkModalOpen(false)} className="btn-secondary">
              Hủy
            </button>
            <button type="submit" disabled={savingBulk} className="btn-primary disabled:opacity-60">
              {savingBulk ? 'Đang phân bổ...' : 'Xác nhận gạch nợ FIFO'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Chi tiết Đối trừ Công nợ 2 chiều (Xuất - Nhập) theo Đối tác */}
      <Modal
        isOpen={Boolean(selectedNettingPartner)}
        onClose={() => setSelectedNettingKey(null)}
        title={`Đối trừ Xuất − Nhập: ${selectedNettingPartner?.name || ''}`}
      >
        {selectedNettingPartner && (
          <div className="space-y-4 text-xs">
            <div className="p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-color)] space-y-2.5">
              <div className="text-[11px] font-bold text-[var(--text-muted)] uppercase">
                Kỳ đối chiếu: {formatNgay(range.from)} – {formatNgay(range.to)}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)]">
                  <span className="text-[var(--text-muted)] block">(1) Tổng khoản tiền Xuất</span>
                  <b className="font-mono text-sm text-blue-600">
                    {formatTien(selectedNettingPartner.exportTotal)}
                  </b>
                  <span className="block text-[11px] text-[var(--text-muted)]">
                    {selectedNettingPartner.exportCount} chuyến • {formatKg(selectedNettingPartner.exportKg)}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)]">
                  <span className="text-[var(--text-muted)] block">(2) Tổng khoản tiền Nhập</span>
                  <b className="font-mono text-sm text-amber-600">
                    {formatTien(selectedNettingPartner.importTotal)}
                  </b>
                  <span className="block text-[11px] text-[var(--text-muted)]">
                    {selectedNettingPartner.importCount} chuyến • {formatKg(selectedNettingPartner.importKg)}
                  </span>
                </div>
              </div>
              <div className="pt-2 border-t border-[var(--border-color)] flex items-center justify-between">
                <span className="font-extrabold uppercase text-[var(--text-secondary)]">
                  SỐ CUỐI (= TIỀN XUẤT − TIỀN NHẬP):
                </span>
                <b
                  className={cn(
                    'font-mono text-base font-black',
                    selectedNettingPartner.netTotal >= 0 ? 'text-emerald-600' : 'text-amber-600',
                  )}
                >
                  {selectedNettingPartner.netTotal >= 0
                    ? `+${formatTien(selectedNettingPartner.netTotal)}`
                    : `-${formatTien(Math.abs(selectedNettingPartner.netTotal))}`}
                </b>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <span>Còn nợ chưa TT (= Xuất chưa thu − Nhập chưa trả):</span>
                <b className="font-mono text-rose-600">{formatTien(selectedNettingPartner.netUnpaid)}</b>
              </div>
            </div>

            {selectedNettingPartner.exportItems.length > 0 && (
              <div className="space-y-1.5">
                <h4 className="font-extrabold text-blue-700 dark:text-blue-400 uppercase tracking-wider">
                  1. Các khoản Xuất bán cho đối tác ({selectedNettingPartner.exportItems.length} phiếu)
                </h4>
                <div className="max-h-44 overflow-y-auto rounded-xl border border-[var(--border-color)] divide-y divide-[var(--border-color)]">
                  {selectedNettingPartner.exportItems.map(({ item }) => (
                    <div
                      key={item.id}
                      className="px-3 py-2 flex items-center justify-between gap-2 bg-[var(--bg-surface)]"
                    >
                      <div>
                        <span className="font-mono font-bold">{formatNgay(item.date)}</span>
                        <span className="text-[var(--text-muted)] ml-2">
                          {formatKg(item.total_kg || 0)} × {formatTien(item.price_per_kg)}/kg
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-blue-600">
                          {formatTien(item.total_amount)}
                        </span>
                        <StatusBadge status={item.payment_status} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedNettingPartner.importItems.length > 0 && (
              <div className="space-y-1.5">
                <h4 className="font-extrabold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                  2. Các khoản Nhập mua từ đối tác ({selectedNettingPartner.importItems.length} phiếu)
                </h4>
                <div className="max-h-44 overflow-y-auto rounded-xl border border-[var(--border-color)] divide-y divide-[var(--border-color)]">
                  {selectedNettingPartner.importItems.map(({ item }) => (
                    <div
                      key={item.id}
                      className="px-3 py-2 flex items-center justify-between gap-2 bg-[var(--bg-surface)]"
                    >
                      <div>
                        <span className="font-mono font-bold">{formatNgay(item.date)}</span>
                        <span className="text-[var(--text-muted)] ml-2">
                          {formatKg(item.quantity_kg)} × {formatTien(item.price_per_kg)}/kg
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-amber-600">
                          {formatTien(item.total_amount)}
                        </span>
                        <StatusBadge status={item.payment_status} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
