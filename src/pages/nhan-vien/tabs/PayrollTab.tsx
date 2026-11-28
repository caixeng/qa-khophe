import React from 'react';
import { Calendar, DollarSign, Eye } from 'lucide-react';
import { cn, formatTien } from '../../../lib/utils';
import { DataState } from '../../../components/DataState';
import { MobileCardList } from '../../../components/mobile/MobileCardList';

interface PayrollTabProps {
  payrollLoading: boolean;
  payrollError: string | null;
  payrollMonth: string;
  setPayrollMonth: (month: string) => void;
  payroll: any; // Result from computePayroll + withPayrollBalances
  onOpenAdvPayModal: (employeeId?: string, employeeName?: string) => void;
  setPayrollDetailKey: (key: string) => void;
  requestPayrollSettlement: (employeeId: string, name: string) => void;
  canManage?: boolean;
}

export const PayrollTab: React.FC<PayrollTabProps> = ({
  payrollLoading,
  payrollError,
  payrollMonth,
  setPayrollMonth,
  payroll,
  onOpenAdvPayModal,
  setPayrollDetailKey,
  requestPayrollSettlement,
  canManage = true,
}) => {
  const totalRegular = payroll.rows.reduce((s: number, r: any) => s + (Number(r.regular) || 0), 0);
  const totalOvertime = payroll.rows.reduce((s: number, r: any) => s + (Number(r.overtime) || 0), 0);
  const totalBeforeAdv = payroll.totals.gross || 0;
  const totalAdv = payroll.totals.advance || 0;
  const totalAfterAdv = totalBeforeAdv - totalAdv;

  return (
    <DataState loading={payrollLoading} error={payrollError} isEmpty={false}>
      <div className="space-y-4">
        <div className="card flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-surface)] p-4">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <div className="flex items-center gap-2">
              <Calendar size={16} className="text-[var(--primary-500)]" />
              <label htmlFor="payroll-month" className="text-xs font-bold text-[var(--text-secondary)]">
                Kỳ lương tháng
              </label>
              <input
                id="payroll-month"
                type="month"
                value={payrollMonth}
                onChange={(e) => {
                  if (e.target.value) setPayrollMonth(e.target.value);
                }}
                className="input-field w-[170px] min-w-0 max-w-full"
              />
            </div>
            {canManage && (
              <button
                type="button"
                onClick={() => onOpenAdvPayModal()}
                className="tap-target min-h-11 px-3 py-1.5 rounded-xl text-xs font-black text-amber-900 bg-amber-400 hover:bg-amber-500 dark:text-amber-100 dark:bg-amber-700/80 hover:dark:bg-amber-600 transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <DollarSign size={14} />+ Ứng Lương
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="text-[var(--text-muted)]">
              Tổng công: <b className="font-mono text-[var(--text-primary)]">{payroll.totals.shifts} công</b>
            </span>
            <span className="text-[var(--text-muted)]">
              Tổng ứng: <b className="font-mono text-amber-600">-{formatTien(totalAdv)}</b>
            </span>
            <span className="text-[var(--text-muted)]">
              Lương trước ứng: <b className="font-mono text-[var(--text-primary)]">{formatTien(totalBeforeAdv)}</b>
            </span>
            <span className="text-[var(--text-muted)]">
              Lương sau ứng (1 tháng):{' '}
              <b className="font-mono text-emerald-600">{formatTien(totalAfterAdv)}</b>
            </span>
            <span className="px-3 py-1 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 font-bold text-rose-700 dark:text-rose-300">
              CHỐT CUỐI LƯƠNG TỔNG CÒN: <b className="font-mono text-sm">{formatTien(payroll.totals.unpaid)}</b>
            </span>
          </div>
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          💡 Bấm vào <b>tên nhân viên</b> để xem và đối chiếu chi tiết từng ngày công, giờ tăng ca và các lần ứng lương trong tháng.
          {payroll.totals.opening_balance ? (
            <>
              {' '}
              (Kỳ trước chuyển sang: <b>{formatTien(payroll.totals.opening_balance || 0)}đ</b>)
            </>
          ) : null}
        </p>

        {payroll.rows.length === 0 ? (
          <div className="card bg-[var(--bg-surface)] py-12 text-center">
            <p className="text-sm text-[var(--text-secondary)]">
              Chưa có lượt chấm công nào trong tháng này.
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Chọn tháng khác hoặc chấm công ở tab bên cạnh.
            </p>
          </div>
        ) : (
          <>
            <div className="erp-table-container hidden lg:block">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <caption className="sr-only">Bảng lương tháng {payrollMonth}</caption>
                  <thead>
                    <tr>
                      <th scope="col" className="th-cell">
                        Nhân viên (Bấm xem chi tiết)
                      </th>
                      <th className="th-cell text-right">Tổng công</th>
                      <th className="th-cell text-right">Tổng ứng</th>
                      <th className="th-cell text-right">Lương gộp</th>
                      <th className="th-cell text-right">Tăng ca</th>
                      <th className="th-cell text-right">Lương trước ứng</th>
                      <th className="th-cell text-right">Lương sau ứng (1 tháng)</th>
                      <th className="th-cell text-right font-extrabold text-[var(--primary-600)]">
                        <div>Chốt cuối lương còn lại</div>
                        <div className="text-[10px] font-normal text-[var(--text-muted)]">
                          (Gồm kỳ trước chuyển sang nếu có)
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {payroll.rows.map((r: any) => {
                      const rowRegular = Number(r.regular) || 0;
                      const rowOvertime = Number(r.overtime) || 0;
                      const rowBeforeAdv = Number(r.gross) || 0;
                      const rowAdv = Number(r.advance) || 0;
                      const rowAfterAdv = rowBeforeAdv - rowAdv;

                      return (
                        <tr
                          key={r.key}
                          onClick={() => setPayrollDetailKey(r.key)}
                          className="tr-hover cursor-pointer"
                          title="Bấm vào tên nhân viên để xem chi tiết chấm công & lương"
                        >
                          <td className="td-cell text-xs">
                            <div className="font-extrabold text-[var(--primary-600)] hover:underline flex items-center gap-1.5">
                              <span>{r.name}</span>
                              <Eye size={12} className="text-[var(--text-muted)]" />
                            </div>
                            {r.opening_balance !== 0 && (
                              <span className="text-[10px] text-[var(--text-muted)] font-mono block">
                                Kỳ trước chuyển sang: {formatTien(r.opening_balance)}
                              </span>
                            )}
                          </td>
                          <td className="td-cell text-right font-mono font-bold text-xs">
                            {r.shifts} công
                          </td>
                          <td className="td-cell text-right font-mono text-xs">
                            <div className="flex items-center justify-end gap-1.5">
                              <span className="font-bold text-amber-600">
                                {rowAdv > 0 ? `-${formatTien(rowAdv)}` : '0 đ'}
                              </span>
                              {canManage && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenAdvPayModal(r.employee_id, r.name);
                                  }}
                                  className="tap-target min-h-9 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 bg-amber-300 dark:text-amber-100 dark:bg-amber-800/60 rounded hover:bg-amber-400 cursor-pointer transition-colors duration-200"
                                  title={`Ghi nhận ứng lương cho ${r.name}`}
                                >
                                  + Ứng
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="td-cell text-right font-mono text-xs text-[var(--text-secondary)]">
                            {formatTien(rowRegular)}
                          </td>
                          <td className="td-cell text-right font-mono text-xs text-purple-600">
                            {r.overtime_hours > 0
                              ? `${r.overtime_hours}h (${formatTien(rowOvertime)})`
                              : '0 đ'}
                          </td>
                          <td className="td-cell text-right font-mono font-bold text-xs text-[var(--text-primary)]">
                            {formatTien(rowBeforeAdv)}
                          </td>
                          <td
                            className={cn(
                              'td-cell text-right font-mono font-bold text-xs',
                              rowAfterAdv < 0 ? 'text-amber-600' : 'text-emerald-600',
                            )}
                          >
                            {formatTien(rowAfterAdv)}
                          </td>
                          <td className="td-cell text-right font-mono text-xs font-black">
                            <div className="flex flex-col items-end gap-1">
                              {r.balance_due < 0 ? (
                                <span
                                  className="text-amber-700 bg-amber-50 dark:bg-amber-950/30 px-2 py-0.5 rounded-lg border border-amber-300 dark:border-amber-800/40 font-bold"
                                  title="Nhân viên đã ứng trước nhiều hơn tiền công tháng này"
                                >
                                  ⚠️ NV Nợ Xưởng {formatTien(Math.abs(r.balance_due))}
                                </span>
                              ) : r.unpaid > 0 ? (
                                <span className="text-rose-600 bg-rose-50 dark:bg-rose-950/30 px-2.5 py-0.5 rounded-lg border border-rose-200 dark:border-rose-800/40 text-xs font-black">
                                  {formatTien(r.unpaid)}
                                </span>
                              ) : (
                                <span className="text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30 px-2 py-0.5 rounded-lg border border-emerald-200 dark:border-emerald-800/40 font-bold">
                                  🟢 Đã trả đủ (0 đ)
                                </span>
                              )}
                              {canManage && !r.settled && r.employee_id && r.unpaid > 0 && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    requestPayrollSettlement(r.employee_id, r.name);
                                  }}
                                  className="btn-secondary !py-1 !px-2 text-[11px]"
                                >
                                  Chốt trả {formatTien(r.unpaid)}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[var(--bg-subtle)] font-extrabold text-xs">
                      <td className="td-cell uppercase">CHỐT CUỐI LƯƠNG TỔNG CÒN LẠI</td>
                      <td className="td-cell text-right font-mono">{payroll.totals.shifts} công</td>
                      <td className="td-cell text-right font-mono text-amber-600">
                        -{formatTien(totalAdv)}
                      </td>
                      <td className="td-cell text-right font-mono">{formatTien(totalRegular)}</td>
                      <td className="td-cell text-right font-mono text-purple-600">
                        {payroll.totals.overtime_hours > 0
                          ? `${payroll.totals.overtime_hours}h (${formatTien(totalOvertime)})`
                          : '0 đ'}
                      </td>
                      <td className="td-cell text-right font-mono">{formatTien(totalBeforeAdv)}</td>
                      <td className="td-cell text-right font-mono text-emerald-600">
                        {formatTien(totalAfterAdv)}
                      </td>
                      <td className="td-cell text-right font-mono text-sm text-rose-600 font-black">
                        {formatTien(payroll.totals.unpaid)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <MobileCardList
              items={payroll.rows.map((row: any) => {
                const rowRegular = Number(row.regular) || 0;
                const rowOvertime = Number(row.overtime) || 0;
                const rowBeforeAdv = Number(row.gross) || 0;
                const rowAdv = Number(row.advance) || 0;
                const rowAfterAdv = rowBeforeAdv - rowAdv;

                return {
                  id: row.key,
                  title: row.name,
                  subtitle: `${row.shifts} công • Bấm vào tên để xem & đối chiếu chi tiết`,
                  onClick: () => setPayrollDetailKey(row.key),
                  badge: (
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[11px] font-bold',
                        row.balance_due < 0
                          ? 'bg-amber-100 text-amber-800'
                          : row.unpaid > 0
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-emerald-100 text-emerald-700',
                      )}
                    >
                      {row.balance_due < 0 ? 'Ứng vượt lương' : row.unpaid > 0 ? `Còn ${formatTien(row.unpaid)}` : '0 đ'}
                    </span>
                  ),
                  accentColor: row.balance_due < 0 ? '#f59e0b' : row.unpaid > 0 ? '#f43f5e' : '#10b981',
                  fields: [
                    { label: '1. Tổng công', value: `${row.shifts} công` },
                    {
                      label: '2. Tổng ứng',
                      value: (
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-amber-600 font-bold">
                            {rowAdv > 0 ? `-${formatTien(rowAdv)}` : '0 đ'}
                          </span>
                          {canManage && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenAdvPayModal(row.employee_id, row.name);
                              }}
                              className="px-2 py-0.5 text-[10px] font-black text-amber-900 bg-amber-300 dark:text-amber-100 dark:bg-amber-800/80 rounded-lg border border-amber-400 cursor-pointer"
                            >
                              + Ứng
                            </button>
                          )}
                        </div>
                      ),
                    },
                    { label: '3. Lương gộp (công)', value: <span className="font-mono">{formatTien(rowRegular)}</span> },
                    {
                      label: '4. Tăng ca',
                      value:
                        row.overtime_hours > 0
                          ? `${row.overtime_hours} giờ • ${formatTien(rowOvertime)}`
                          : '0 đ',
                    },
                    {
                      label: '5. Lương trước ứng',
                      value: <span className="font-mono font-bold">{formatTien(rowBeforeAdv)}</span>,
                    },
                    {
                      label: '6. Lương sau ứng (1 tháng)',
                      value: (
                        <span
                          className={cn(
                            'font-mono font-bold',
                            rowAfterAdv < 0 ? 'text-amber-700' : 'text-emerald-600',
                          )}
                        >
                          {formatTien(rowAfterAdv)}
                        </span>
                      ),
                    },
                    ...(row.opening_balance
                      ? [{ label: 'Kỳ trước chuyển sang', value: formatTien(row.opening_balance) }]
                      : []),
                    {
                      label: row.balance_due < 0 ? 'Chốt cuối (NV nợ xưởng)' : 'CHỐT CUỐI LƯƠNG CÒN LẠI',
                      value: (
                        <span
                          className={cn(
                            'font-mono font-black text-sm',
                            row.balance_due < 0 ? 'text-amber-700' : 'text-rose-600',
                          )}
                        >
                          {formatTien(row.balance_due < 0 ? Math.abs(row.balance_due) : row.unpaid)}
                        </span>
                      ),
                    },
                  ],
                  actions:
                    canManage && !row.settled && row.employee_id && row.unpaid > 0 ? (
                      <button
                        type="button"
                        onClick={() => requestPayrollSettlement(row.employee_id, row.name)}
                        className="tap-target min-h-10 px-3 rounded-xl bg-emerald-600 text-white text-xs font-extrabold transition-colors duration-200"
                      >
                        Chốt kỳ · trả {formatTien(row.unpaid)}đ
                      </button>
                    ) : undefined,
                };
              })}
              emptyMessage="Chưa có dữ liệu lương trong tháng"
            />
          </>
        )}
      </div>
    </DataState>
  );
};
