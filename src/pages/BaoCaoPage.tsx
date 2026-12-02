import * as React from 'react';
import { useEffect, useState, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Package, TrendingUp, DollarSign, Scale } from 'lucide-react';
import { cn, formatTien, formatKg } from '../lib/utils';
import { PageHeader } from '../components/PageHeader';
import { KpiCard } from '../components/KpiCard';
import { CashFlowPanel } from '../components/CashFlowPanel';
import { AdvanceSummary } from '../components/AdvanceSummary';
import { advancePurposeLabels } from '../lib/advances';
import { DataState } from '../components/DataState';
import { MobileCardList } from '../components/mobile/MobileCardList';
import { useAsyncList } from '../hooks/useAsyncData';
import { useDateRange } from '../hooks/useDateRange';
import { PeriodFilter } from '../components/PeriodFilter';
import { useAuth } from '../contexts/auth';
import { calculateAttendancePay } from '../lib/payroll';
import {
  summarizeOperations,
  calculateUnitCostMetrics,
  summarizeImportWeightDiscrepancy,
  getImportWeightStats,
} from '../lib/operatingMetrics';
import { computeMassDifference } from '../lib/calc';
import { importsService } from '../services/importsService';
import { exportsService } from '../services/exportsService';
import { grindingService } from '../services/grindingService';
import { expensesService } from '../services/expensesService';
import { attendanceService } from '../services/employeesService';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { today, toISODate } from '../lib/date';

const COLORS = ['#00668c', '#059669', '#d97706', '#64748b', '#7c3aed', '#e11d48'];

export const BaoCaoPage: React.FC = () => {
  type ReportTab = 'tongquan' | 'nhapxuat' | 'hieusuat' | 'taichinh';
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const initialTab: ReportTab =
    requestedTab === 'nhapxuat' || requestedTab === 'hieusuat' || requestedTab === 'taichinh'
      ? requestedTab
      : 'tongquan';
  const [activeTab, setActiveTab] = useState<ReportTab>(initialTab);
  const { can } = useAuth();
  const canSeeFinance = can('dashboard.finance.view');

  useEffect(() => {
    const tab = searchParams.get('tab');
    const next: ReportTab =
      tab === 'nhapxuat' || tab === 'hieusuat' || (tab === 'taichinh' && canSeeFinance) ? tab : 'tongquan';
    if (next !== activeTab) setActiveTab(next);
  }, [searchParams, activeTab, canSeeFinance]);

  const handleTabChange = (tab: ReportTab) => {
    const next = new URLSearchParams(searchParams);
    if (tab === 'tongquan') next.delete('tab');
    else next.set('tab', tab);
    setSearchParams(next);
  };

  const { range, setRange } = useDateRange();

  // Toàn bộ báo cáo tính theo kỳ đang chọn — trước đây mọi con số đều cộng dồn
  // toàn bộ lịch sử, nên "lãi ước tính" không gắn với khoảng thời gian nào cả
  // và không dùng được để so sánh tháng này với tháng trước.
  const {
    data: imports,
    loading: impLoading,
    error: impError,
    refetch: refetchImp,
  } = useAsyncList(
    () => importsService.getAll({ from: range.from, to: range.to, all: true }),
    [range.from, range.to],
  );
  const {
    data: exports,
    loading: expLoading,
    error: expError,
    refetch: refetchExp,
  } = useAsyncList(
    () => exportsService.getAll({ from: range.from, to: range.to, all: true }),
    [range.from, range.to],
  );
  const {
    data: grinding,
    loading: grindLoading,
    error: grindError,
    refetch: refetchGrind,
  } = useAsyncList(
    () => grindingService.getAll({ from: range.from, to: range.to, all: true }),
    [range.from, range.to],
  );
  const {
    data: expenses,
    loading: expesLoading,
    error: expesError,
    refetch: refetchExpes,
  } = useAsyncList(
    canSeeFinance
      ? () => expensesService.getExpenses({ from: range.from, to: range.to, all: true })
      : async () => [],
    [canSeeFinance, range.from, range.to],
  );
  // Lương công nhân là chi phí vận hành thật — thiếu khoản này thì "lợi nhuận"
  // trên báo cáo luôn cao hơn thực tế đúng bằng tổng quỹ lương trong kỳ.
  const {
    data: attendance,
    loading: attLoading,
    error: attError,
    refetch: refetchAtt,
  } = useAsyncList(
    canSeeFinance
      ? () => attendanceService.getAttendance({ from: range.from, to: range.to, all: true })
      : async () => [],
    [canSeeFinance, range.from, range.to],
  );

  const {
    data: advances,
    loading: advLoading,
    error: advError,
    refetch: refetchAdv,
  } = useAsyncList(
    canSeeFinance
      ? () => expensesService.getAdvances({ from: range.from, to: range.to, all: true })
      : async () => [],
    [canSeeFinance, range.from, range.to],
  );

  /**
   * Kỳ liền trước, CÙNG ĐỘ DÀI với kỳ đang xem — để "% so với kỳ trước" so
   * sánh đúng nghĩa (7 ngày so với 7 ngày liền trước, không phải so với cả
   * tháng trước). Không dùng số tuyệt đối một mình: quản lý cần biết đang đi
   * lên hay đi xuống, chứ một con số đơn lẻ không nói lên điều đó.
   */
  const previousRange = useMemo(() => {
    const from = new Date(range.from);
    const to = new Date(range.to);
    const lengthDays = Math.max(1, Math.round((to.getTime() - from.getTime()) / 86400000) + 1);
    const prevTo = new Date(from);
    prevTo.setDate(prevTo.getDate() - 1);
    const prevFrom = new Date(prevTo);
    prevFrom.setDate(prevFrom.getDate() - lengthDays + 1);
    return { from: toISODate(prevFrom), to: toISODate(prevTo) };
  }, [range.from, range.to]);

  const {
    data: prevImports,
    loading: prevImpLoading,
    error: prevImpError,
    refetch: refetchPrevimp,
  } = useAsyncList(
    () => importsService.getAll({ from: previousRange.from, to: previousRange.to, all: true }),
    [previousRange.from, previousRange.to],
  );
  const {
    data: prevExports,
    loading: prevExpLoading,
    error: prevExpError,
    refetch: refetchPrevexp,
  } = useAsyncList(
    () => exportsService.getAll({ from: previousRange.from, to: previousRange.to, all: true }),
    [previousRange.from, previousRange.to],
  );
  const {
    data: prevExpenses,
    loading: prevExpenseLoading,
    error: prevExpenseError,
    refetch: refetchPrevexpense,
  } = useAsyncList(
    canSeeFinance
      ? () => expensesService.getExpenses({ from: previousRange.from, to: previousRange.to, all: true })
      : async () => [],
    [canSeeFinance, previousRange.from, previousRange.to],
  );
  const {
    data: prevAttendance,
    loading: prevAttLoading,
    error: prevAttError,
    refetch: refetchPrevatt,
  } = useAsyncList(
    canSeeFinance
      ? () => attendanceService.getAttendance({ from: previousRange.from, to: previousRange.to, all: true })
      : async () => [],
    [canSeeFinance, previousRange.from, previousRange.to],
  );

  const previousSummary = useMemo(
    () =>
      summarizeOperations({
        imports: prevImports,
        exports: prevExports,
        expenses: prevExpenses,
        attendance: prevAttendance,
      }),
    [prevImports, prevExports, prevExpenses, prevAttendance],
  );

  /** % thay đổi so với kỳ trước. null = không tính được (kỳ trước = 0). */
  function pctChange(curr: number, prev: number): number | null {
    if (prev === 0) return null;
    return Math.round(((curr - prev) / Math.abs(prev)) * 1000) / 10;
  }

  /**
   * Hiệu suất xay: tỷ lệ hao hụt theo từng thợ.
   *
   * Đây là con số quyết định lãi thật của xưởng — cùng một lô phế, chênh 5%
   * hao hụt là chênh vài triệu đồng. Gộp theo thợ để thấy được chỗ nào đang
   * hao bất thường thay vì chỉ nhìn một tỷ lệ trung bình chung.
   */
  const grindingEfficiency = useMemo(() => {
    const byWorker: Record<string, { input: number; output: number; lots: number }> = {};

    grinding.forEach((g) => {
      const worker = g.worker?.trim() || 'Chưa ghi tên thợ';
      if (!byWorker[worker]) byWorker[worker] = { input: 0, output: 0, lots: 0 };
      byWorker[worker].input += Number(g.input_qty_kg) || 0;
      byWorker[worker].output += Number(g.output_qty_kg) || 0;
      byWorker[worker].lots += 1;
    });

    return Object.entries(byWorker)
      .map(([worker, v]) => ({
        worker,
        lots: v.lots,
        inputKg: v.input,
        outputKg: v.output,
        lossKg: v.input - v.output,
        lossPct: v.input > 0 ? ((v.input - v.output) / v.input) * 100 : 0,
      }))
      .sort((a, b) => b.lossPct - a.lossPct);
  }, [grinding]);

  const summary = useMemo(
    () => summarizeOperations({ imports, exports, expenses, attendance }),
    [imports, exports, expenses, attendance],
  );

  const importDiscrepancy = useMemo(() => summarizeImportWeightDiscrepancy(imports), [imports]);

  const unitCost = useMemo(
    () =>
      calculateUnitCostMetrics({
        totalImportKg: summary.totalImportKg,
        totalImportCost: summary.totalImportCost,
        totalExportKg: summary.totalExportKg,
        totalRevenue: summary.totalRevenue,
        totalExpenseCost: summary.totalExpenseCost,
        totalPayrollCost: summary.totalPayrollCost,
        grinding,
      }),
    [summary, grinding],
  );

  const importExportLoss = computeMassDifference(summary.totalImportKg, summary.totalExportKg);
  const grindingInputKg = grinding.reduce((sum, row) => sum + (Number(row.input_qty_kg) || 0), 0);
  const grindingOutputKg = grinding.reduce((sum, row) => sum + (Number(row.output_qty_kg) || 0), 0);
  const grindingLoss = computeMassDifference(grindingInputKg, grindingOutputKg);
  const lossPercent = (value: number | null) =>
    value === null ? '—' : `${value.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`;

  // Supplier distribution for Pie Chart
  const supplierDistribution = useMemo(() => {
    const map: Record<string, number> = {};
    imports.forEach((i) => {
      const name = i.contact_name || 'Khách vãng lai';
      map[name] = (map[name] || 0) + (Number(i.quantity_kg) || 0);
    });

    return Object.entries(map).map(([name, value]) => ({ name, value }));
  }, [imports]);

  // Expense distribution
  const expenseDistribution = useMemo(() => {
    const map: Record<string, number> = {};
    expenses.forEach((e) => {
      const cat = e.category || 'Khác';
      map[cat] = (map[cat] || 0) + (Number(e.amount) || 0);
    });

    return Object.entries(map).map(([name, value]) => ({ name, value }));
  }, [expenses]);

  // Combined daily chart data (luôn hiển thị ngày hôm nay và đầy đủ các ngày trong khoảng lọc <= 31 ngày)
  const dailyChartData = useMemo(() => {
    const datesMap: Record<string, { importKg: number; groundKg: number; exportKg: number }> = {};

    const start = new Date(`${range.from}T00:00:00`);
    const end = new Date(`${range.to}T00:00:00`);
    const diffDays = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;

    if (!Number.isNaN(diffDays) && diffDays >= 1 && diffDays <= 31) {
      const cur = new Date(start);
      while (cur <= end) {
        const dStr = toISODate(cur);
        datesMap[dStr] = { importKg: 0, groundKg: 0, exportKg: 0 };
        cur.setDate(cur.getDate() + 1);
      }
    }

    const t = today();
    if (t >= range.from && t <= range.to && !datesMap[t]) {
      datesMap[t] = { importKg: 0, groundKg: 0, exportKg: 0 };
    }

    imports.forEach((i) => {
      if (!datesMap[i.date]) datesMap[i.date] = { importKg: 0, groundKg: 0, exportKg: 0 };
      datesMap[i.date].importKg += Number(i.quantity_kg) || 0;
    });

    grinding.forEach((g) => {
      if (!datesMap[g.date]) datesMap[g.date] = { importKg: 0, groundKg: 0, exportKg: 0 };
      datesMap[g.date].groundKg += Number(g.output_qty_kg) || 0;
    });

    exports.forEach((e) => {
      if (!datesMap[e.date]) datesMap[e.date] = { importKg: 0, groundKg: 0, exportKg: 0 };
      datesMap[e.date].exportKg += Number(e.total_kg) || 0;
    });

    return Object.entries(datesMap)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, val]) => {
        const parts = date.split('-');
        const shortDate = parts.length === 3 ? `${parts[2]}/${parts[1]}` : date;
        return {
          date: shortDate,
          fullDate: date,
          'Nhập (kg)': val.importKg,
          'Xay (kg)': val.groundKg,
          'Xuất (kg)': val.exportKg,
        };
      });
  }, [imports, grinding, exports, range.from, range.to]);

  const [exporting, setExporting] = useState(false);

  const handleExportExcel = async () => {
    if (loading || error || exporting) return;
    setExporting(true);
    try {
      // xlsx nặng ~500KB — chỉ tải khi thực sự bấm xuất báo cáo
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();

      const summaryData: (string | number)[][] = [
        ['BÁO CÁO TỔNG QUAN XƯỞNG PHẾ - VUA PHẾ'],
        ['Ngày xuất báo cáo', new Date().toLocaleDateString('vi-VN')],
        ['Kỳ báo cáo', `${range.from} – ${range.to}`],
        [
          'Cách tính',
          'Giá trị bán − giá trị mua trong kỳ − chi phí xưởng − lương phát sinh; chưa tính giá vốn tồn kho, không phải lợi nhuận kế toán hoặc dòng tiền thực thu/chi.',
        ],
        [],
        ['Chỉ số', 'Giá trị'],
        ['Tổng sản lượng nhập — Họ cân / Công nợ (kg)', summary.totalImportKg],
        ['Tổng sản lượng nhập — Mình cân / Thực nhận (kg)', importDiscrepancy.totalActualKg],
        ['Chênh lệch cân nhập (Mình − Họ) (kg)', importDiscrepancy.totalDiffKg],
        ['% chênh lệch cân nhập', importDiscrepancy.totalDiffPct ?? '—'],
        ['Tổng chi phí mua phế (VNĐ)', summary.totalImportCost],
        ['Tổng sản lượng xuất (kg)', summary.totalExportKg],
        ['Chênh lệch nhập − xuất trong kỳ (kg)', importExportLoss.differenceKg],
        ['Tỷ lệ chênh lệch nhập − xuất (%)', importExportLoss.differencePct ?? '—'],
        ['Lưu ý chênh lệch nhập − xuất', 'Bao gồm tồn kho và hàng chưa xay; không phải hao hụt thực tế.'],
        ['Hao hụt xay trong kỳ (kg)', grindingLoss.differenceKg],
        ['Tỷ lệ hao hụt xay (%)', grindingLoss.differencePct ?? '—'],
        ['Tổng doanh thu xuất phế (VNĐ)', summary.totalRevenue],
      ];
      if (canSeeFinance) {
        summaryData.push(
          ['Chi phí xưởng (VNĐ)', summary.totalExpenseCost],
          ['Lương công nhân (VNĐ)', summary.totalPayrollCost],
          ['Tổng chi phí vận hành (VNĐ)', summary.totalOperatingCost],
          ['Chênh lệch bán − mua − chi phí (VNĐ)', summary.estimatedProfit],
        );
      }
      const wsSummary = XLSX.utils.aoa_to_sheet(summaryData);
      XLSX.utils.book_append_sheet(wb, wsSummary, 'Tổng Quan');

      const importRows = [
        [
          'Ngày',
          'Nhà cung cấp',
          'KL công nợ / Họ cân (kg)',
          'KL thực nhận / Mình cân (kg)',
          'Chênh lệch Mình − Họ (kg)',
          'Mã phiếu cân NCC',
          'Đơn giá',
          'Thành tiền',
          'Thanh toán',
          'Xử lý',
        ],
        ...imports.map((i) => {
          const { actualKg, diffKg } = getImportWeightStats(i);
          return [
            i.date,
            i.contact_name || 'Khách lẻ',
            i.quantity_kg,
            actualKg,
            diffKg,
            i.supplier_slip_code || '',
            i.price_per_kg,
            i.total_amount,
            i.payment_status,
            i.processing_status,
          ];
        }),
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(importRows), 'Nhập phế');

      const discrepancyRows: (string | number)[][] = [
        ['ĐỐI CHIẾU CÂN NHẬP (HỌ CÂN VS MÌNH CÂN)', `${range.from} – ${range.to}`],
        [],
        [
          'Đơn vị cung cấp (NCC)',
          'Số chuyến',
          'Số chuyến có lệch',
          'Họ cân / KL công nợ (kg)',
          'Mình cân / KL thực nhận (kg)',
          'Chênh lệch Mình − Họ (kg)',
          'Tỷ lệ lệch (%)',
        ],
        ...importDiscrepancy.bySupplier.map((row) => [
          row.name,
          row.lotsCount,
          row.discrepancyLotsCount,
          row.billedKg,
          row.actualKg,
          row.diffKg,
          row.diffPct ?? '—',
        ]),
        [
          'TỔNG CỘNG',
          importDiscrepancy.totalLots,
          importDiscrepancy.discrepancyLotsCount,
          importDiscrepancy.totalBilledKg,
          importDiscrepancy.totalActualKg,
          importDiscrepancy.totalDiffKg,
          importDiscrepancy.totalDiffPct ?? '—',
        ],
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(discrepancyRows), 'Đối chiếu cân nhập');

      const exportRows = [
        ['Ngày', 'Khách hàng', 'Số bao', 'Khối lượng (kg)', 'Đơn giá', 'Thành tiền', 'Thanh toán'],
        ...exports.map((e) => [
          e.date,
          e.contact_name || 'Khách lẻ',
          e.bags_count,
          e.total_kg,
          e.price_per_kg,
          e.total_amount,
          e.payment_status,
        ]),
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(exportRows), 'Xuất phế');

      if (canSeeFinance) {
        const advanceRows = [
          [
            'Ngày',
            'Người nhận',
            'Loại',
            'Mục đích',
            'Số tiền',
            'Đã đối soát',
            'Hoàn từ phiếu này',
            'Còn chưa đối soát',
            'Ghi chú',
          ],
          ...advances.map((row) => [
            row.date,
            row.person || '',
            row.type,
            advancePurposeLabels[row.purpose || 'unclassified'],
            Number(row.amount),
            Number(row.accounted_amount) || 0,
            Number(row.returned_amount) || 0,
            Number(row.outstanding_amount) || 0,
            row.notes || '',
          ]),
        ];
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(advanceRows), 'Phân loại tiền ứng');
        const expenseRows = [
          ['Ngày', 'Danh mục', 'Số tiền', 'Diễn giải', 'Ghi chú'],
          ...expenses.map((e) => [e.date, e.category, e.amount, e.description || '', e.notes || '']),
        ];
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(expenseRows), 'Chi phí');

        const payrollRows = [
          [
            'Ngày',
            'Nhân viên',
            'Số công',
            'Đơn giá/ngày',
            'Giờ tăng ca',
            'Lương phát sinh',
            'Tạm ứng',
            'Còn sau ứng',
            'Trạng thái',
          ],
          ...attendance.map((a) => [
            a.date,
            a.employee_name,
            a.work_shift,
            a.daily_pay,
            a.overtime_hours || 0,
            calculateAttendancePay(a).gross,
            a.advance_pay || 0,
            calculateAttendancePay(a).net,
            a.payment_status,
          ]),
        ];
        XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(payrollRows), 'Lương');
      }

      XLSX.writeFile(wb, `BaoCao_KhoPhe_${today()}.xlsx`);
    } finally {
      setExporting(false);
    }
  };

  const loading =
    advLoading ||
    impLoading ||
    expLoading ||
    expesLoading ||
    grindLoading ||
    attLoading ||
    prevImpLoading ||
    prevExpLoading ||
    prevExpenseLoading ||
    prevAttLoading;
  const error =
    advError ||
    impError ||
    expError ||
    expesError ||
    grindError ||
    attError ||
    prevImpError ||
    prevExpError ||
    prevExpenseError ||
    prevAttError;
  const retry = () => {
    [
      refetchAdv,
      refetchImp,
      refetchExp,
      refetchExpes,
      refetchGrind,
      refetchAtt,
      refetchPrevimp,
      refetchPrevexp,
      refetchPrevexpense,
      refetchPrevatt,
    ].forEach((reload) => void reload());
  };

  return (
    <div className="page-shell animate-fade-in">
      <PageHeader
        title="Báo cáo & Thống kê"
        subtitle="Tổng hợp chi tiết sản lượng phế liệu và tài chính"
        action={{
          label: exporting ? 'Đang xuất...' : 'Xuất Excel (.xlsx)',
          icon: Download,
          onClick: handleExportExcel,
          disabled: loading || !!error || exporting,
        }}
      />

      <PeriodFilter range={range} onChange={setRange} />

      <div
        role="tablist"
        aria-label="Loại báo cáo"
        className="flex items-center overflow-x-auto no-scrollbar border-b border-[var(--border-color)]"
      >
        <button
          role="tab"
          aria-selected={activeTab === 'tongquan'}
          onClick={() => handleTabChange('tongquan')}
          className={cn(
            'px-3 sm:px-6 py-2 sm:py-3 font-bold text-xs border-b-2 transition-all cursor-pointer whitespace-nowrap shrink-0',
            activeTab === 'tongquan'
              ? 'border-[var(--primary-500)] text-[var(--primary-600)] bg-[var(--primary-50)] rounded-t-lg'
              : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]',
          )}
        >
          Tổng quan sản lượng
        </button>
        <button
          role="tab"
          aria-selected={activeTab === 'nhapxuat'}
          onClick={() => handleTabChange('nhapxuat')}
          className={cn(
            'px-3 sm:px-6 py-2 sm:py-3 font-bold text-xs border-b-2 transition-all cursor-pointer whitespace-nowrap shrink-0',
            activeTab === 'nhapxuat'
              ? 'border-[var(--primary-500)] text-[var(--primary-600)] bg-[var(--primary-50)] rounded-t-lg'
              : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]',
          )}
        >
          Phân bổ nguồn phế
        </button>
        <button
          role="tab"
          aria-selected={activeTab === 'hieusuat'}
          onClick={() => handleTabChange('hieusuat')}
          className={cn(
            'px-3 sm:px-6 py-2 sm:py-3 font-bold text-xs border-b-2 transition-all cursor-pointer whitespace-nowrap shrink-0',
            activeTab === 'hieusuat'
              ? 'border-[var(--primary-500)] text-[var(--primary-600)] bg-[var(--primary-50)] rounded-t-lg'
              : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]',
          )}
        >
          Hao hụt
        </button>
        {canSeeFinance && (
          <button
            role="tab"
            aria-selected={activeTab === 'taichinh'}
            onClick={() => handleTabChange('taichinh')}
            className={cn(
              'px-3 sm:px-6 py-2 sm:py-3 font-bold text-xs border-b-2 transition-all cursor-pointer whitespace-nowrap shrink-0',
              activeTab === 'taichinh'
                ? 'border-[var(--primary-500)] text-[var(--primary-600)] bg-[var(--primary-50)] rounded-t-lg'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]',
            )}
          >
            Cơ cấu chi phí
          </button>
        )}
      </div>

      <DataState loading={loading} error={error} onRetry={retry} isEmpty={false}>
        {activeTab === 'tongquan' && (
          <div className="space-y-3 sm:space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
              <KpiCard
                title="Tổng nhập phế"
                value={formatKg(summary.totalImportKg)}
                subtitle={
                  importDiscrepancy.discrepancyLotsCount > 0
                    ? `${formatTien(summary.totalImportCost)} · Thực cân ${formatKg(importDiscrepancy.totalActualKg)} (${importDiscrepancy.totalDiffKg > 0 ? '+' : ''}${formatKg(importDiscrepancy.totalDiffKg)})`
                    : formatTien(summary.totalImportCost)
                }
                icon={Package}
                color="success"
                trend={pctChange(summary.totalImportKg, previousSummary.totalImportKg) ?? undefined}
              />
              <KpiCard
                title="Tổng xuất phế"
                value={formatKg(summary.totalExportKg)}
                subtitle={formatTien(summary.totalRevenue)}
                icon={TrendingUp}
                color="info"
                trend={pctChange(summary.totalExportKg, previousSummary.totalExportKg) ?? undefined}
              />
              {canSeeFinance && (
                <KpiCard
                  title="Chi phí vận hành"
                  value={formatTien(summary.totalOperatingCost)}
                  subtitle={`Chi xưởng: ${formatTien(summary.totalExpenseCost)} · Lương: ${formatTien(summary.totalPayrollCost)}`}
                  icon={DollarSign}
                  color="danger"
                  trend={(() => {
                    const pct = pctChange(summary.totalOperatingCost, previousSummary.totalOperatingCost);
                    // Chi phí tăng là tin xấu — đảo dấu "tích cực" so với quy ước tăng=xanh mặc định.
                    return pct === null ? undefined : { value: pct, isPositive: pct <= 0 };
                  })()}
                />
              )}
              {canSeeFinance && (
                <KpiCard
                  title="Chênh lệch giá trị trong kỳ"
                  value={formatTien(summary.estimatedProfit)}
                  icon={DollarSign}
                  color="primary"
                  trend={pctChange(summary.estimatedProfit, previousSummary.estimatedProfit) ?? undefined}
                />
              )}
            </div>

            <div className="card p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Hao hụt & chênh lệch nhập–xuất
                </h3>
                <button
                  type="button"
                  onClick={() => handleTabChange('hieusuat')}
                  className="btn-secondary text-xs"
                >
                  Xem chi tiết hao hụt
                </button>
              </div>
              <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
                <div className="rounded-xl bg-[var(--bg-subtle)] p-3">
                  <p className="text-xs text-[var(--text-muted)]">Nhập − xuất trong kỳ</p>
                  <p className="mt-1 font-bold tabular-nums">{formatKg(importExportLoss.differenceKg)}</p>
                </div>
                <div className="rounded-xl bg-[var(--bg-subtle)] p-3">
                  <p className="text-xs text-[var(--text-muted)]">% chênh lệch nhập − xuất</p>
                  <p className="mt-1 font-bold tabular-nums">{lossPercent(importExportLoss.differencePct)}</p>
                </div>
                <div className="rounded-xl bg-[var(--bg-subtle)] p-3">
                  <p className="text-xs text-[var(--text-muted)]">Hao hụt xay ghi nhận</p>
                  <p className="mt-1 font-bold tabular-nums">{formatKg(grindingLoss.differenceKg)}</p>
                </div>
                <div className="rounded-xl bg-[var(--bg-subtle)] p-3">
                  <p className="text-xs text-[var(--text-muted)]">% hao hụt xay</p>
                  <p className="mt-1 font-bold tabular-nums">{lossPercent(grindingLoss.differencePct)}</p>
                </div>
              </div>
              {importDiscrepancy.discrepancyLotsCount > 0 && (
                <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--text-secondary)]">
                    Chênh lệch cân nhập (<strong>Mình cân</strong> {formatKg(importDiscrepancy.totalActualKg)} −{' '}
                    <strong>Họ cân</strong> {formatKg(importDiscrepancy.totalBilledKg)}):
                  </span>
                  <span
                    className={cn(
                      'font-mono font-bold',
                      importDiscrepancy.totalDiffKg > 0 ? 'text-emerald-600' : 'text-amber-700 dark:text-amber-400',
                    )}
                  >
                    {importDiscrepancy.totalDiffKg > 0 ? '+' : ''}
                    {formatKg(importDiscrepancy.totalDiffKg)} ({lossPercent(importDiscrepancy.totalDiffPct)}) ·{' '}
                    {importDiscrepancy.discrepancyLotsCount} phiếu lệch
                  </span>
                </div>
              )}
              <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                Tỷ lệ nhập–xuất = (nhập − xuất) / nhập × 100; bao gồm hàng tồn/chưa xay, chưa phải hao hụt
                thực tế. Hao hụt xay tính trên đầu vào và đầu ra của phiếu xay trong kỳ.
              </p>
            </div>

            {canSeeFinance && (
              <div className="card p-4 sm:p-5 space-y-3 border border-[var(--border-color)] bg-[var(--bg-surface)] rounded-2xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                      Phân tích giá thành sản xuất 1 kg phế thành phẩm (Unit Cost)
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Bóc tách chi phí cấu thành trên mỗi kg phế trong kỳ đang chọn
                    </p>
                  </div>
                  {unitCost.avgExportPricePerKg > 0 && (
                    <span
                      className={cn(
                        'px-2.5 py-1 rounded-full text-xs font-bold font-mono',
                        unitCost.netMarginPerKg >= 0
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-rose-100 text-rose-700',
                      )}
                    >
                      Biên lãi: {unitCost.netMarginPerKg >= 0 ? '+' : ''}
                      {formatTien(unitCost.netMarginPerKg)}đ/kg ({unitCost.netMarginPct}%)
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5 text-xs">
                  <div className="rounded-xl bg-[var(--bg-subtle)] p-3 border border-[var(--border-color)]">
                    <p className="text-[11px] text-[var(--text-muted)]">1. Giá mua NVL BQ</p>
                    <p className="mt-1 font-mono font-bold text-sm text-[var(--text-primary)]">
                      {formatTien(unitCost.avgImportPricePerKg)}đ/kg
                    </p>
                  </div>
                  <div className="rounded-xl bg-[var(--bg-subtle)] p-3 border border-[var(--border-color)]">
                    <p className="text-[11px] text-[var(--text-muted)]">2. Chi phí hao hụt xay</p>
                    <p className="mt-1 font-mono font-bold text-sm text-amber-600">
                      +{formatTien(unitCost.lossCostPerKg)}đ/kg
                    </p>
                  </div>
                  <div className="rounded-xl bg-[var(--bg-subtle)] p-3 border border-[var(--border-color)]">
                    <p className="text-[11px] text-[var(--text-muted)]">3. Nhân công / kg</p>
                    <p className="mt-1 font-mono font-bold text-sm text-[var(--text-primary)]">
                      +{formatTien(unitCost.laborCostPerKg)}đ/kg
                    </p>
                  </div>
                  <div className="rounded-xl bg-[var(--bg-subtle)] p-3 border border-[var(--border-color)]">
                    <p className="text-[11px] text-[var(--text-muted)]">4. Điện, dầu, dao / kg</p>
                    <p className="mt-1 font-mono font-bold text-sm text-[var(--text-primary)]">
                      +{formatTien(unitCost.workshopCostPerKg)}đ/kg
                    </p>
                  </div>
                  <div className="rounded-xl bg-[var(--primary-50)]/60 p-3 border border-[var(--primary-500)]/30">
                    <p className="text-[11px] font-bold text-[var(--primary-600)]">= Tổng giá thành</p>
                    <p className="mt-1 font-mono font-black text-sm text-[var(--primary-600)]">
                      {formatTien(unitCost.totalUnitCostPerKg)}đ/kg
                    </p>
                  </div>
                  <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 p-3 border border-emerald-300/60">
                    <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                      Giá bán bình quân
                    </p>
                    <p className="mt-1 font-mono font-black text-sm text-emerald-600">
                      {formatTien(unitCost.avgExportPricePerKg)}đ/kg
                    </p>
                  </div>
                </div>
              </div>
            )}

            {canSeeFinance && <AdvanceSummary advances={advances} />}
            {canSeeFinance && <CashFlowPanel from={range.from} to={range.to} />}
            {canSeeFinance && (
              <p className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                Chi phí vận hành = chi phí xưởng + lương phát sinh (công × đơn giá + tăng ca), trước khi trừ
                tạm ứng. Chênh lệch giá trị = giá trị bán − giá trị mua trong kỳ − chi phí vận hành; chưa tính
                giá vốn tồn kho, không phải lợi nhuận kế toán hoặc tiền thực thu/chi. % thay đổi so với kỳ
                liền trước có cùng số ngày.
              </p>
            )}

            <div className="card p-6 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Biểu đồ sản lượng Nhập – Xay – Xuất theo ngày ({range.from} đến {range.to})
                </h3>
              </div>
              <div className="h-80 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailyChartData}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="date" stroke="var(--text-muted)" fontSize={12} />
                    <YAxis stroke="var(--text-muted)" fontSize={12} />
                    <Tooltip formatter={(val: any) => formatKg(Number(val) || 0)} />
                    <Legend />
                    <Bar dataKey="Nhập (kg)" fill="#059669" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Xay (kg)" fill="#d97706" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Xuất (kg)" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'nhapxuat' && (
          <div className="card p-6 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl space-y-4">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Tỷ lệ khối lượng phế nhập theo Nhà cung cấp
            </h3>
            <div className="h-80 w-full flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={supplierDistribution}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={100}
                    label={(entry) => `${entry.name}: ${formatKg(entry.value)}`}
                  >
                    {supplierDistribution.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val: any) => formatKg(Number(val) || 0)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {activeTab === 'hieusuat' && (
          <div className="card p-6 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">Hao hụt & đối chiếu khối lượng</h3>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                Theo kỳ {range.from} – {range.to}. Chênh lệch nhập–xuất và hao hụt xay được đối chiếu riêng.
              </p>
            </div>
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
              <KpiCard
                title="Tổng nhập trong kỳ"
                value={formatKg(summary.totalImportKg)}
                icon={Package}
                color="success"
              />
              <KpiCard
                title="Tổng xuất trong kỳ"
                value={formatKg(summary.totalExportKg)}
                icon={TrendingUp}
                color="info"
              />
              <KpiCard
                title="Chênh lệch nhập − xuất"
                value={formatKg(importExportLoss.differenceKg)}
                subtitle="Nhập − xuất trong kỳ"
                icon={Package}
                color="warning"
              />
              <KpiCard
                title="% chênh lệch nhập − xuất"
                value={lossPercent(importExportLoss.differencePct)}
                subtitle="(Nhập − xuất) / nhập × 100"
                icon={TrendingUp}
                color="warning"
              />
            </div>
            <p className="rounded-xl bg-[var(--bg-subtle)] px-4 py-3 text-xs leading-relaxed text-[var(--text-secondary)]">
              Chênh lệch nhập–xuất bao gồm hàng còn tồn, hàng chưa xay và ảnh hưởng của tồn đầu kỳ. Nhập
              nguyên liệu và xuất thành phẩm chưa phải cùng một lô hàng. Vì vậy tỷ lệ này chưa xác định được
              hao hụt thực tế; số âm có thể xuất hiện khi xuất hàng tồn từ kỳ trước. Kỳ không có nhập thì
              không tính %.
            </p>
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
              <KpiCard title="Đầu vào xay" value={formatKg(grindingInputKg)} icon={Package} color="success" />
              <KpiCard
                title="Thành phẩm xay ra"
                value={formatKg(grindingOutputKg)}
                icon={Package}
                color="info"
              />
              <KpiCard
                title="Hao hụt xay ghi nhận"
                value={formatKg(grindingLoss.differenceKg)}
                icon={Package}
                color="warning"
              />
              <KpiCard
                title="% hao hụt xay"
                value={lossPercent(grindingLoss.differencePct)}
                subtitle="(Đầu vào − đầu ra) / đầu vào × 100"
                icon={TrendingUp}
                color="warning"
              />
            </div>

            <div className="pt-2 border-t border-[var(--border-color)] space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Đối chiếu cân nhập cuối kỳ (Họ cân vs Mình cân)
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  So sánh tổng khối lượng ghi công nợ bên bán cân với khối lượng thực tế mình cân lại tại kho
                  trong kỳ {range.from} – {range.to}.
                </p>
              </div>
              <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
                <KpiCard
                  title="Họ cân (KL công nợ)"
                  value={formatKg(importDiscrepancy.totalBilledKg)}
                  subtitle={`${importDiscrepancy.totalLots} chuyến nhập`}
                  icon={Package}
                  color="info"
                />
                <KpiCard
                  title="Mình cân (KL thực nhận)"
                  value={formatKg(importDiscrepancy.totalActualKg)}
                  icon={Scale}
                  color="success"
                />
                <KpiCard
                  title="Chênh lệch (Mình − Họ)"
                  value={`${importDiscrepancy.totalDiffKg > 0 ? '+' : ''}${formatKg(importDiscrepancy.totalDiffKg)}`}
                  subtitle={`${importDiscrepancy.discrepancyLotsCount} phiếu có chênh lệch`}
                  icon={Scale}
                  color={importDiscrepancy.totalDiffKg < 0 ? 'warning' : 'success'}
                />
                <KpiCard
                  title="% chênh lệch cân nhập"
                  value={lossPercent(importDiscrepancy.totalDiffPct)}
                  subtitle="(Mình cân − Họ cân) / Họ cân × 100"
                  icon={TrendingUp}
                  color={
                    importDiscrepancy.totalDiffPct !== null && importDiscrepancy.totalDiffPct < 0
                      ? 'warning'
                      : 'primary'
                  }
                />
              </div>

              {importDiscrepancy.bySupplier.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                  Chưa có phiếu nhập phế nào trong kỳ này.
                </p>
              ) : (
                <>
                  <div className="hidden overflow-x-auto lg:block">
                    <table className="w-full text-left border-collapse">
                      <caption className="sr-only">Đối chiếu cân nhập theo đơn vị cung cấp</caption>
                      <thead>
                        <tr>
                          <th scope="col" className="th-cell">
                            Đơn vị cung cấp (NCC)
                          </th>
                          <th scope="col" className="th-cell text-right">
                            Số chuyến
                          </th>
                          <th scope="col" className="th-cell text-right">
                            Họ cân (KL công nợ)
                          </th>
                          <th scope="col" className="th-cell text-right">
                            Mình cân (KL thực nhận)
                          </th>
                          <th scope="col" className="th-cell text-right">
                            Chênh lệch (Mình − Họ)
                          </th>
                          <th scope="col" className="th-cell text-right">
                            Tỷ lệ lệch
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {importDiscrepancy.bySupplier.map((row) => (
                          <tr key={row.key} className="tr-hover">
                            <td className="td-cell text-xs font-bold text-[var(--text-primary)]">
                              {row.name}
                              {row.discrepancyLotsCount > 0 && (
                                <span className="ml-2 text-[10px] font-medium text-[var(--text-muted)]">
                                  ({row.discrepancyLotsCount}/{row.lotsCount} phiếu lệch)
                                </span>
                              )}
                            </td>
                            <td className="td-cell text-right font-mono text-xs">{row.lotsCount}</td>
                            <td className="td-cell text-right font-mono text-xs">{formatKg(row.billedKg)}</td>
                            <td className="td-cell text-right font-mono text-xs font-bold">
                              {formatKg(row.actualKg)}
                            </td>
                            <td
                              className={cn(
                                'td-cell text-right font-mono text-xs font-bold',
                                row.diffKg > 0
                                  ? 'text-emerald-600'
                                  : row.diffKg < 0
                                    ? 'text-amber-600'
                                    : 'text-[var(--text-muted)]',
                              )}
                            >
                              {row.diffKg > 0 ? `+${formatKg(row.diffKg)}` : formatKg(row.diffKg)}
                            </td>
                            <td
                              className={cn(
                                'td-cell text-right font-mono text-xs font-bold',
                                row.diffKg > 0
                                  ? 'text-emerald-600'
                                  : row.diffKg < 0
                                    ? 'text-amber-600'
                                    : 'text-[var(--text-muted)]',
                              )}
                            >
                              {row.diffPct === null
                                ? '—'
                                : `${row.diffPct > 0 ? '+' : ''}${row.diffPct.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t-2 border-[var(--border-color)] bg-[var(--bg-subtle)] font-bold">
                          <td className="td-cell text-xs text-[var(--text-primary)]">Tổng cộng</td>
                          <td className="td-cell text-right font-mono text-xs">
                            {importDiscrepancy.totalLots}
                          </td>
                          <td className="td-cell text-right font-mono text-xs">
                            {formatKg(importDiscrepancy.totalBilledKg)}
                          </td>
                          <td className="td-cell text-right font-mono text-xs">
                            {formatKg(importDiscrepancy.totalActualKg)}
                          </td>
                          <td
                            className={cn(
                              'td-cell text-right font-mono text-xs',
                              importDiscrepancy.totalDiffKg > 0
                                ? 'text-emerald-600'
                                : importDiscrepancy.totalDiffKg < 0
                                  ? 'text-amber-600'
                                  : 'text-[var(--text-muted)]',
                            )}
                          >
                            {importDiscrepancy.totalDiffKg > 0
                              ? `+${formatKg(importDiscrepancy.totalDiffKg)}`
                              : formatKg(importDiscrepancy.totalDiffKg)}
                          </td>
                          <td
                            className={cn(
                              'td-cell text-right font-mono text-xs',
                              importDiscrepancy.totalDiffKg > 0
                                ? 'text-emerald-600'
                                : importDiscrepancy.totalDiffKg < 0
                                  ? 'text-amber-600'
                                  : 'text-[var(--text-muted)]',
                            )}
                          >
                            {importDiscrepancy.totalDiffPct === null
                              ? '—'
                              : `${importDiscrepancy.totalDiffPct > 0 ? '+' : ''}${importDiscrepancy.totalDiffPct.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                  <MobileCardList
                    items={importDiscrepancy.bySupplier.map((row) => ({
                      id: row.key,
                      title: row.name,
                      subtitle: `${row.lotsCount} chuyến${row.discrepancyLotsCount > 0 ? ` • ${row.discrepancyLotsCount} phiếu lệch` : ''}`,
                      badge: (
                        <span
                          className={cn(
                            'rounded-full px-2 py-1 text-xs font-bold font-mono',
                            row.diffKg > 0
                              ? 'bg-emerald-100 text-emerald-700'
                              : row.diffKg < 0
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-700',
                          )}
                        >
                          {row.diffKg > 0 ? `+${formatKg(row.diffKg)}` : formatKg(row.diffKg)}
                        </span>
                      ),
                      accentColor: row.diffKg > 0 ? '#10b981' : row.diffKg < 0 ? '#f59e0b' : '#64748b',
                      fields: [
                        { label: 'Họ cân (công nợ)', value: formatKg(row.billedKg) },
                        { label: 'Mình cân (thực nhận)', value: formatKg(row.actualKg) },
                        {
                          label: 'Tỷ lệ lệch',
                          value:
                            row.diffPct === null
                              ? '—'
                              : `${row.diffPct > 0 ? '+' : ''}${row.diffPct.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`,
                        },
                      ],
                    }))}
                    emptyMessage="Chưa có dữ liệu đối chiếu cân nhập"
                  />
                </>
              )}
            </div>

            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">Tỷ lệ hao hụt khi xay theo thợ</h3>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                Sắp xếp theo mức hao hụt giảm dần. Cùng một lô phế, chênh vài phần trăm hao hụt là chênh vài
                triệu đồng — dòng trên cùng là chỗ đáng xem lại trước tiên.
              </p>
            </div>

            {grindingEfficiency.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                Chưa có phiếu xay nào trong kỳ này.
              </p>
            ) : (
              <>
                <div className="hidden overflow-x-auto lg:block">
                  <table className="w-full text-left border-collapse">
                    <caption className="sr-only">Hiệu suất xay theo thợ</caption>
                    <thead>
                      <tr>
                        <th scope="col" className="th-cell">
                          Thợ xay
                        </th>
                        <th scope="col" className="th-cell text-right">
                          Số lô
                        </th>
                        <th scope="col" className="th-cell text-right">
                          Đầu vào
                        </th>
                        <th scope="col" className="th-cell text-right">
                          Ra thành phẩm
                        </th>
                        <th scope="col" className="th-cell text-right">
                          Hao hụt
                        </th>
                        <th scope="col" className="th-cell text-right">
                          Tỷ lệ hao
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {grindingEfficiency.map((row) => (
                        <tr key={row.worker} className="tr-hover">
                          <td className="td-cell text-xs font-bold text-[var(--text-primary)]">
                            {row.worker}
                          </td>
                          <td className="td-cell text-right font-mono text-xs">{row.lots}</td>
                          <td className="td-cell text-right font-mono text-xs">{formatKg(row.inputKg)}</td>
                          <td className="td-cell text-right font-mono text-xs">{formatKg(row.outputKg)}</td>
                          <td className="td-cell text-right font-mono text-xs">{formatKg(row.lossKg)}</td>
                          <td
                            className={cn(
                              'td-cell text-right font-mono text-xs font-bold',
                              row.lossPct > 10
                                ? 'text-rose-600'
                                : row.lossPct > 5
                                  ? 'text-amber-600'
                                  : 'text-emerald-600',
                            )}
                          >
                            {row.lossPct.toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <MobileCardList
                  items={grindingEfficiency.map((row, index) => ({
                    id: row.worker,
                    title: `${index + 1}. ${row.worker}`,
                    subtitle: `${row.lots} lô đã xay`,
                    badge: (
                      <span
                        className={cn(
                          'rounded-full px-2 py-1 text-xs font-bold',
                          row.lossPct > 10
                            ? 'bg-rose-100 text-rose-700'
                            : row.lossPct > 5
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-700',
                        )}
                      >
                        Hao {row.lossPct.toFixed(1)}%
                      </span>
                    ),
                    accentColor: row.lossPct > 10 ? '#f43f5e' : row.lossPct > 5 ? '#f59e0b' : '#10b981',
                    fields: [
                      { label: 'Đầu vào', value: formatKg(row.inputKg) },
                      { label: 'Thành phẩm', value: formatKg(row.outputKg) },
                      { label: 'Hao hụt', value: <span className="font-mono">{formatKg(row.lossKg)}</span> },
                    ],
                  }))}
                  emptyMessage="Chưa có dữ liệu hiệu suất xay"
                />
              </>
            )}
          </div>
        )}

        {activeTab === 'taichinh' && (
          <div className="card p-6 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl space-y-4">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">Cơ cấu chi phí vận hành kho</h3>
            <div className="h-80 w-full flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={expenseDistribution}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={100}
                    label={(entry) => `${entry.name}: ${formatTien(entry.value)}`}
                  >
                    {expenseDistribution.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val: any) => formatTien(Number(val) || 0)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </DataState>
    </div>
  );
};
