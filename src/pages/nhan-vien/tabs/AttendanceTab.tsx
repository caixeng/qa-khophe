import React, { useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Calendar,
  Zap,
  List,
  CheckCircle2,
  AlertTriangle,
  Eye,
  DollarSign,
} from 'lucide-react';
import { cn, formatTien, formatNgay } from '../../../lib/utils';
import { computePayroll } from '../../../lib/payroll';
import { DataState } from '../../../components/DataState';
import {
  QuickAttendanceCard,
  type QuickAttendanceState,
} from '../../../components/mobile/QuickAttendanceCard';
import { MobileCardList } from '../../../components/mobile/MobileCardList';
import type { Attendance, Employee } from '../../../types';

interface AttendanceTabProps {
  attViewMode: 'quick' | 'history';
  setAttViewMode: (mode: 'quick' | 'history') => void;
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  historyMonth: string;
  setHistoryMonth: (month: string) => void;
  quickStates: Record<string, QuickAttendanceState>;
  setQuickStates: React.Dispatch<React.SetStateAction<Record<string, QuickAttendanceState>>>;
  employees: Employee[];
  empLoading: boolean;
  empError: string | null;
  historyAttendance: Attendance[];
  filteredAttendance: Attendance[];
  historyLoading: boolean;
  historyError: string | null;
  currentPage: number;
  itemsPerPage: number;
  savingAtt: boolean;
  setCurrentPage: (page: number) => void;
  setItemsPerPage: (items: number) => void;
  handlePrevDate: () => void;
  handleNextDate: () => void;
  handleMarkAllFull: () => void;
  handleSaveQuickAttendance: () => void;
  onOpenAttModal: (att: Attendance) => void;
  onDeleteAttendance: (id: string) => void;
  onInspectEmployeeMonth?: (employeeKey: string, month: string) => void;
  onOpenAdvPayModal?: (employeeId?: string, employeeName?: string) => void;
  canManage?: boolean;
}

export const AttendanceTab: React.FC<AttendanceTabProps> = ({
  attViewMode,
  setAttViewMode,
  selectedDate,
  setSelectedDate,
  historyMonth,
  setHistoryMonth,
  quickStates,
  setQuickStates,
  employees,
  empLoading,
  empError,
  filteredAttendance,
  historyLoading,
  historyError,
  savingAtt,
  setCurrentPage,
  handlePrevDate,
  handleNextDate,
  handleMarkAllFull,
  handleSaveQuickAttendance,
  onInspectEmployeeMonth,
  onOpenAdvPayModal,
  canManage = true,
}) => {
  const todayStr = new Date().toLocaleDateString('en-CA');
  const activeEmployees = useMemo(() => employees.filter((e) => e.status === 'active'), [employees]);
  const savedCountForDate = useMemo(
    () => Object.values(quickStates).filter((s) => Boolean(s.attendance_id)).length,
    [quickStates],
  );

  // Gom nhóm chấm công trong tháng theo Từng Nhân Viên (không hiện lẻ từng ngày kèm Chưa TT như công nợ)
  const employeeMonthSummary = useMemo(() => {
    const computed = computePayroll(filteredAttendance, historyMonth);
    const byEmpId = new Map<string, (typeof computed.rows)[number]>();
    for (const r of computed.rows) {
      if (r.employee_id) byEmpId.set(r.employee_id, r);
    }

    const rows = activeEmployees.map((emp) => {
      const found = byEmpId.get(emp.id);
      if (found) {
        byEmpId.delete(emp.id);
        return {
          ...found,
          daily_salary: emp.daily_salary,
        };
      }
      return {
        key: `employee:${emp.id}`,
        employee_id: emp.id,
        name: emp.name,
        daily_salary: emp.daily_salary,
        shifts: 0,
        overtime_hours: 0,
        regular: 0,
        overtime: 0,
        gross: 0,
        advance: 0,
        net: 0,
        unpaid: 0,
      };
    });

    // Thêm các dòng nhân sự cũ hoặc chấm tự do nếu có
    for (const leftover of computed.rows) {
      if (!leftover.employee_id || byEmpId.has(leftover.employee_id)) {
        rows.push({
          ...leftover,
          daily_salary: 0,
        });
      }
    }

    const totals = rows.reduce(
      (acc, r) => ({
        shifts: acc.shifts + r.shifts,
        overtime_hours: acc.overtime_hours + r.overtime_hours,
        regular: acc.regular + r.regular,
        overtime: acc.overtime + r.overtime,
        gross: acc.gross + r.gross,
        advance: acc.advance + r.advance,
        net: acc.net + r.net,
      }),
      { shifts: 0, overtime_hours: 0, regular: 0, overtime: 0, gross: 0, advance: 0, net: 0 },
    );

    return { rows, totals };
  }, [filteredAttendance, historyMonth, activeEmployees]);

  return (
    <div className="space-y-4">
      {/* Control Bar: Selector & View Toggle */}
      <div className="card flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-surface)] p-3 rounded-2xl border border-[var(--border-color)]">
        <div className="flex items-center gap-1.5 flex-wrap">
          {attViewMode === 'quick' ? (
            <>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handlePrevDate}
                  className="tap-target min-h-11 btn-secondary px-2.5 py-1.5 text-xs flex items-center justify-center cursor-pointer transition-colors duration-200"
                  title="Ngày trước"
                  aria-label="Chuyển sang ngày trước"
                >
                  <ChevronLeft size={16} />
                </button>
                <input
                  aria-label="Ngày chấm công nhanh"
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="tap-target min-h-11 input-field py-1 px-2.5 font-mono font-bold text-xs w-auto cursor-pointer transition-colors duration-200"
                />
                <button
                  type="button"
                  onClick={handleNextDate}
                  className="tap-target min-h-11 btn-secondary px-2.5 py-1.5 text-xs flex items-center justify-center cursor-pointer transition-colors duration-200"
                  title="Ngày sau"
                  aria-label="Chuyển sang ngày sau"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDate(todayStr)}
                className="tap-target min-h-11 btn-secondary px-3 py-1.5 text-xs font-extrabold cursor-pointer transition-colors duration-200"
              >
                Hôm nay
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <Calendar size={16} className="text-[var(--primary-500)]" />
              <label
                htmlFor="attendance-history-month"
                className="text-xs font-bold text-[var(--text-secondary)]"
              >
                Tháng chấm công
              </label>
              <input
                id="attendance-history-month"
                type="month"
                value={historyMonth}
                onChange={(event) => {
                  if (event.target.value) {
                    setHistoryMonth(event.target.value);
                    setCurrentPage(1);
                  }
                }}
                className="tap-target min-h-11 input-field w-auto font-mono transition-colors duration-200"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {attViewMode === 'quick' && canManage && (
            <button
              type="button"
              onClick={handleMarkAllFull}
              className="tap-target min-h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-sm flex items-center gap-1.5 py-2 px-3.5 rounded-xl border border-emerald-500 cursor-pointer active:scale-95 transition-colors duration-200"
            >
              <Zap size={14} className="fill-white" /> ⚡ Chấm đủ tất cả (1 Công)
            </button>
          )}

          <div className="flex items-center p-1 bg-[var(--bg-subtle)] rounded-xl border border-[var(--border-color)]">
            <button
              type="button"
              onClick={() => setAttViewMode('quick')}
              aria-pressed={attViewMode === 'quick'}
              className={cn(
                'tap-target min-h-11 px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors duration-200',
                attViewMode === 'quick'
                  ? 'bg-[var(--primary-500)] text-white shadow-xs'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]',
              )}
            >
              <Zap size={13} /> Chấm theo ngày
            </button>
            <button
              type="button"
              onClick={() => setAttViewMode('history')}
              aria-pressed={attViewMode === 'history'}
              className={cn(
                'tap-target min-h-11 px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors duration-200',
                attViewMode === 'history'
                  ? 'bg-[var(--primary-500)] text-white shadow-xs'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]',
              )}
            >
              <List size={13} /> Tổng hợp theo tên NV
            </button>
          </div>
        </div>
      </div>

      {/* MODE A: BẢNG CHẤM CÔNG NHANH 1-CHẠM */}
      {attViewMode === 'quick' && (
        <DataState loading={empLoading} error={empError} isEmpty={activeEmployees.length === 0}>
          <div className="space-y-3 pb-36 lg:pb-24">
            {/* Trạng thái Đã lưu / Chưa lưu của ngày đang chọn */}
            <div
              className={cn(
                'p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-2 text-xs',
                savedCountForDate > 0
                  ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-200'
                  : 'bg-amber-50/90 border-amber-300 text-amber-900 dark:bg-amber-950/30 dark:border-amber-800 dark:text-amber-200',
              )}
            >
              <div className="flex items-center gap-2">
                {savedCountForDate > 0 ? (
                  <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle size={18} className="text-amber-600 shrink-0" />
                )}
                <div>
                  <span className="font-black">
                    Ngày {formatNgay(selectedDate)}:{' '}
                    {savedCountForDate > 0
                      ? `Đã lưu chấm công (${savedCountForDate}/${activeEmployees.length} nhân sự)`
                      : 'CHƯA LƯU CHẤM CÔNG VÀO HỆ THỐNG'}
                  </span>
                  <p className="text-[11px] opacity-85 mt-0.5">
                    {savedCountForDate > 0
                      ? 'Dữ liệu ngày này đã được cộng vào Bảng lương tháng. Nếu sửa lại số công, hãy bấm nút Lưu bên dưới.'
                      : 'Các thẻ bên dưới đang hiển thị mặc định 1 Công. Hãy bấm nút "Lưu Bảng Chấm Công" ở cuối màn hình để ghi nhận vào bảng lương.'}
                  </p>
                </div>
              </div>
              {canManage && (
                <button
                  type="button"
                  onClick={handleSaveQuickAttendance}
                  disabled={savingAtt}
                  className={cn(
                    'px-3.5 py-2 rounded-xl font-black text-xs text-white shadow-xs cursor-pointer transition-colors shrink-0',
                    savedCountForDate > 0
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-amber-600 hover:bg-amber-700',
                  )}
                >
                  {savingAtt
                    ? 'Đang lưu...'
                    : savedCountForDate > 0
                      ? 'Cập nhật lại ngày này'
                      : `Lưu chấm công ${formatNgay(selectedDate)}`}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {activeEmployees.map((emp) => {
                const state = quickStates[emp.id] || {
                  employee_id: emp.id,
                  work_shift: 1,
                  overtime_hours: 0,
                  daily_pay: emp.daily_salary ?? 350000,
                  advance_pay: 0,
                  notes: '',
                };
                return (
                  <QuickAttendanceCard
                    key={emp.id}
                    employee={emp}
                    state={state}
                    onChange={(newState) => {
                      setQuickStates((prev) => ({
                        ...prev,
                        [emp.id]: newState,
                      }));
                    }}
                  />
                );
              })}
            </div>

            {/* Mobile Sticky Bottom Floating Save Bar */}
            {canManage && (
              <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] left-4 right-4 lg:bottom-6 lg:left-72 lg:right-8 z-40 flex items-center justify-center pointer-events-none">
                <button
                  type="button"
                  onClick={handleSaveQuickAttendance}
                  disabled={savingAtt}
                  className="btn-primary py-3.5 px-6 rounded-2xl text-sm font-extrabold shadow-2xl flex items-center justify-center gap-2.5 border-2 border-white/20 w-full max-w-lg cursor-pointer pointer-events-auto active:scale-95 disabled:opacity-60"
                >
                  <Zap size={18} />
                  <span>
                    {savingAtt
                      ? 'Đang lưu...'
                      : `Lưu Bảng Chấm Công Ngày ${formatNgay(selectedDate)} (${Object.values(quickStates).filter((x) => x.work_shift > 0).length}/${activeEmployees.length} làm)`}
                  </span>
                </button>
              </div>
            )}
          </div>
        </DataState>
      )}

      {/* MODE B: TỔNG HỢP THEO TÊN NHÂN VIÊN TRONG THÁNG (BẤM VÀO TÊN XEM CHI TIẾT) */}
      {attViewMode === 'history' && (
        <DataState loading={historyLoading} error={historyError} isEmpty={employeeMonthSummary.rows.length === 0}>
          <div className="space-y-3">
            {/* Thanh chốt tổng tháng */}
            <div className="card p-3 sm:p-4 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <span>
                  Tổng công tháng: <b className="font-mono text-sm">{employeeMonthSummary.totals.shifts} công</b>
                </span>
                <span>
                  Tổng ứng:{' '}
                  <b className="font-mono text-sm text-amber-600">
                    -{formatTien(employeeMonthSummary.totals.advance)}
                  </b>
                </span>
                <span>
                  Lương trước ứng:{' '}
                  <b className="font-mono text-sm">{formatTien(employeeMonthSummary.totals.gross)}</b>
                </span>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                <span className="text-[var(--text-secondary)] font-bold">CHỐT CUỐI LƯƠNG SAU ỨNG: </span>
                <b className="font-mono text-sm font-black text-emerald-700 dark:text-emerald-300">
                  {formatTien(employeeMonthSummary.totals.net)}
                </b>
              </div>
            </div>

            <p className="text-xs text-[var(--text-muted)]">
              💡 Bấm trực tiếp vào <b>tên nhân viên</b> để xem và đối chiếu chi tiết từng ngày công, giờ tăng ca và các lần ứng trong tháng.
            </p>

            {/* Bảng Desktop gom theo Tên nhân viên */}
            <div className="card hidden lg:block bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <caption className="sr-only">Bảng tổng hợp công và lương theo nhân viên</caption>
                  <thead>
                    <tr>
                      <th scope="col" className="th-cell">
                        Tên nhân viên
                      </th>
                      <th className="th-cell text-right">Tổng công</th>
                      <th className="th-cell text-right">Tổng ứng</th>
                      <th className="th-cell text-right">Lương gộp (Công)</th>
                      <th className="th-cell text-right">Tăng ca</th>
                      <th className="th-cell text-right">Lương trước ứng</th>
                      <th className="th-cell text-right font-black text-emerald-700 dark:text-emerald-400">
                        Lương sau ứng (1 tháng)
                      </th>
                      <th className="th-cell text-right">Chi tiết</th>
                    </tr>
                  </thead>
                  <tbody>
                    {employeeMonthSummary.rows.map((row) => (
                      <tr
                        key={row.key}
                        onClick={() => onInspectEmployeeMonth?.(row.key, historyMonth)}
                        className="tr-hover cursor-pointer"
                        title={`Bấm để xem chi tiết ngày công của ${row.name}`}
                      >
                        <td className="td-cell">
                          <div className="font-extrabold text-xs text-[var(--primary-600)] hover:underline">
                            {row.name}
                          </div>
                          {row.daily_salary > 0 && (
                            <span className="text-[11px] font-mono text-[var(--text-muted)]">
                              {formatTien(row.daily_salary)}/ngày
                            </span>
                          )}
                        </td>
                        <td className="td-cell text-right font-mono font-bold text-xs text-[var(--text-primary)]">
                          {row.shifts} công
                        </td>
                        <td className="td-cell text-right font-mono text-xs">
                          <div className="flex items-center justify-end gap-1.5">
                            <span className="font-bold text-amber-600">
                              {row.advance > 0 ? `-${formatTien(row.advance)}` : '0 đ'}
                            </span>
                            {canManage && onOpenAdvPayModal && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenAdvPayModal(row.employee_id, row.name);
                                }}
                                className="px-1.5 py-0.5 text-[10px] font-bold text-amber-900 bg-amber-300 dark:text-amber-100 dark:bg-amber-800/60 rounded hover:bg-amber-400 cursor-pointer"
                              >
                                + Ứng
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="td-cell text-right font-mono text-xs text-[var(--text-secondary)]">
                          {formatTien(row.regular)}
                        </td>
                        <td className="td-cell text-right font-mono text-xs text-purple-600">
                          {row.overtime_hours > 0
                            ? `${row.overtime_hours}h (${formatTien(row.overtime)})`
                            : '0 đ'}
                        </td>
                        <td className="td-cell text-right font-mono font-bold text-xs text-[var(--text-primary)]">
                          {formatTien(row.gross)}
                        </td>
                        <td
                          className={cn(
                            'td-cell text-right font-mono font-black text-xs',
                            row.net < 0 ? 'text-amber-600' : 'text-emerald-600',
                          )}
                        >
                          {formatTien(row.net)}
                        </td>
                        <td className="td-cell text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onInspectEmployeeMonth?.(row.key, historyMonth);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[var(--bg-subtle)] hover:bg-[var(--primary-50)] text-[var(--primary-600)] cursor-pointer"
                          >
                            <Eye size={13} /> Xem ngày
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[var(--bg-subtle)] font-extrabold text-xs">
                      <td className="td-cell uppercase">CHỐT CUỐI TỔNG THÁNG {historyMonth}</td>
                      <td className="td-cell text-right font-mono">{employeeMonthSummary.totals.shifts} công</td>
                      <td className="td-cell text-right font-mono text-amber-600">
                        -{formatTien(employeeMonthSummary.totals.advance)}
                      </td>
                      <td className="td-cell text-right font-mono">
                        {formatTien(employeeMonthSummary.totals.regular)}
                      </td>
                      <td className="td-cell text-right font-mono text-purple-600">
                        {employeeMonthSummary.totals.overtime_hours > 0
                          ? `${employeeMonthSummary.totals.overtime_hours}h (${formatTien(employeeMonthSummary.totals.overtime)})`
                          : '0 đ'}
                      </td>
                      <td className="td-cell text-right font-mono">
                        {formatTien(employeeMonthSummary.totals.gross)}
                      </td>
                      <td className="td-cell text-right font-mono font-black text-emerald-600 text-sm">
                        {formatTien(employeeMonthSummary.totals.net)}
                      </td>
                      <td className="td-cell" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Mobile Card List gom theo Tên nhân viên */}
            <MobileCardList
              items={employeeMonthSummary.rows.map((row) => ({
                id: row.key,
                title: row.name,
                subtitle: `${row.shifts} công trong tháng • Bấm vào để xem & đối chiếu từng ngày`,
                badge: (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-emerald-100 text-emerald-800">
                    {row.shifts} công
                  </span>
                ),
                accentColor: row.net < 0 ? '#f59e0b' : '#10b981',
                onClick: () => onInspectEmployeeMonth?.(row.key, historyMonth),
                fields: [
                  { label: 'Tổng công', value: `${row.shifts} công` },
                  {
                    label: 'Tổng ứng',
                    value: (
                      <span className="font-mono font-bold text-amber-600">
                        {row.advance > 0 ? `-${formatTien(row.advance)}` : '0 đ'}
                      </span>
                    ),
                  },
                  { label: 'Lương gộp (công)', value: formatTien(row.regular) },
                  {
                    label: 'Tăng ca',
                    value:
                      row.overtime_hours > 0
                        ? `${row.overtime_hours} giờ (${formatTien(row.overtime)})`
                        : '0 đ',
                  },
                  {
                    label: 'Lương trước ứng',
                    value: <span className="font-mono font-bold">{formatTien(row.gross)}</span>,
                  },
                  {
                    label: 'Lương sau ứng (1 tháng)',
                    value: (
                      <span
                        className={cn(
                          'font-mono font-black',
                          row.net < 0 ? 'text-amber-600' : 'text-emerald-600',
                        )}
                      >
                        {formatTien(row.net)}
                      </span>
                    ),
                  },
                ],
                actions: (
                  <div className="flex items-center gap-2 w-full">
                    <button
                      type="button"
                      onClick={() => onInspectEmployeeMonth?.(row.key, historyMonth)}
                      className="flex-1 tap-target min-h-10 px-3 py-1.5 rounded-xl bg-[var(--bg-subtle)] text-[var(--primary-600)] text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <Eye size={14} /> Xem chi tiết ngày
                    </button>
                    {canManage && onOpenAdvPayModal && (
                      <button
                        type="button"
                        onClick={() => onOpenAdvPayModal(row.employee_id, row.name)}
                        className="tap-target min-h-10 px-3 py-1.5 rounded-xl bg-amber-300 text-amber-900 text-xs font-extrabold flex items-center justify-center gap-1"
                      >
                        <DollarSign size={13} />+ Ứng
                      </button>
                    )}
                  </div>
                ),
              }))}
              emptyMessage="Chưa có dữ liệu nhân sự"
            />
          </div>
        </DataState>
      )}
    </div>
  );
};
