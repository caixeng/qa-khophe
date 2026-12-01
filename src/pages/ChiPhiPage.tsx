import * as React from 'react';
import { useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  Fuel,
  PenTool as Tool,
  Droplets,
  HardHat,
  Wrench,
  Truck,
  Settings,
  FileText,
  DollarSign,
  Wallet,
  ArrowDownRight,
  ArrowUpRight,
  Trash2,
  Paperclip,
  Pencil,
  Link2,
} from 'lucide-react';
import { cn, formatTien, formatNgay } from '../lib/utils';
import { PageHeader } from '../components/PageHeader';
import { Modal, FormField } from '../components/Modal';
import { TableToolbar } from '../components/TableToolbar';
import { KpiCard } from '../components/KpiCard';
import { DataState } from '../components/DataState';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { AttachmentUploader } from '../components/AttachmentUploader';
import { MobileCardList } from '../components/mobile/MobileCardList';
import { useAsyncList } from '../hooks/useAsyncData';
import { useCrudForm } from '../hooks/useCrudForm';
import { useTableControls } from '../hooks/useTableControls';
import { useDateRange } from '../hooks/useDateRange';
import { PeriodFilter } from '../components/PeriodFilter';
import { useAuth } from '../contexts/auth';
import { useToast } from '../contexts/toast';
import { AdvanceSummary } from '../components/AdvanceSummary';
import { AdvanceReconciliationModal } from '../components/AdvanceReconciliationModal';
import { summarizeAdvances, advancePurposeLabels } from '../lib/advances';
import { employeesService } from '../services/employeesService';
import { expensesService } from '../services/expensesService';
import type { Expense, Advance } from '../types';
import { today } from '../lib/date';

const categoryConfig: Record<string, { label: string; icon: React.ElementType; color: string }> = {
  fuel: { label: 'Xăng', icon: Fuel, color: 'text-orange-500' },
  blade: { label: 'Dao cắt', icon: Tool, color: 'text-gray-700' },
  oil: { label: 'Dầu máy', icon: Droplets, color: 'text-yellow-600' },
  labor: { label: 'Nhân công', icon: HardHat, color: 'text-blue-500' },
  parts: { label: 'Phụ tùng', icon: Wrench, color: 'text-slate-500' },
  transport: { label: 'Vận chuyển', icon: Truck, color: 'text-green-600' },
  maintenance: { label: 'Bảo trì', icon: Settings, color: 'text-purple-500' },
  other: { label: 'Khác', icon: FileText, color: 'text-gray-400' },
};

export const ChiPhiPage: React.FC = () => {
  const { can } = useAuth();
  const canManageExpenses = can('finance.manage_expenses');
  const { range, setRange } = useDateRange();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialView = searchParams.get('view') === 'ungtien' ? 'ungtien' : 'chiphi';
  const [activeTab, setActiveTab] = useState<'chiphi' | 'ungtien'>(initialView);
  const {
    data: expenses,
    loading: expLoading,
    error: expError,
    refetch: refetchExp,
  } = useAsyncList(
    () => expensesService.getExpenses({ from: range.from, to: range.to }),
    [range.from, range.to],
  );
  const {
    data: advances,
    loading: advLoading,
    error: advError,
    refetch: refetchAdv,
  } = useAsyncList(expensesService.getAdvances, []);

  const { data: employees } = useAsyncList(employeesService.getAll, []);
  const [reconcileTarget, setReconcileTarget] = useState<Advance | null>(null);
  const [purposeFilter, setPurposeFilter] = useState('all');
  const shownAdvances = advances.filter(
    (row) => purposeFilter === 'all' || (row.purpose || 'unclassified') === purposeFilter,
  );

  const { searchQuery, setSearchQuery } = useTableControls();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [savingAdv, setSavingAdv] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    id: string;
    type: 'expense' | 'advance';
  }>({ isOpen: false, id: '', type: 'expense' });
  const [attachTarget, setAttachTarget] = useState<{
    type: 'expense' | 'advance';
    id: string;
    label: string;
  } | null>(null);

  const { formState, openModal, closeModal, handleChange } = useCrudForm<Expense>({
    initialData: {
      date: today(),
      category: 'fuel',
      amount: 0,
      description: '',
      notes: '',
    },
  });

  const {
    formState: advForm,
    openModal: openAdvModal,
    closeModal: closeAdvModal,
    handleChange: handleAdvChange,
  } = useCrudForm<Advance>({
    initialData: {
      date: today(),
      amount: 0,
      person: 'Chủ xưởng',
      type: 'advance',
      purpose: 'unclassified',
      notes: '',
    },
  });

  useEffect(() => {
    if (searchParams.get('open') === 'true') {
      openModal();
      const params = new URLSearchParams(window.location.search);
      if (params.has('open')) {
        params.delete('open');
        const newUrl = window.location.pathname + (params.toString() ? `?${params.toString()}` : '');
        window.history.replaceState({}, '', newUrl);
      }
    }
  }, [searchParams, openModal]);

  useEffect(() => {
    const view = searchParams.get('view');
    const nextView = view === 'ungtien' ? 'ungtien' : 'chiphi';
    if (nextView !== activeTab) setActiveTab(nextView);
  }, [searchParams, activeTab]);

  const handleViewChange = (view: 'chiphi' | 'ungtien') => {
    const next = new URLSearchParams(searchParams);
    if (view === 'chiphi') next.delete('view');
    else next.set('view', view);
    setSearchParams(next);
  };

  const filteredExpenses = useMemo(() => {
    if (!searchQuery) return expenses;
    const q = searchQuery.toLowerCase();
    return expenses.filter((e) => {
      const catLabel = categoryConfig[e.category]?.label.toLowerCase() || '';
      return (
        (e.description && e.description.toLowerCase().includes(q)) ||
        (e.notes && e.notes.toLowerCase().includes(q)) ||
        catLabel.includes(q)
      );
    });
  }, [expenses, searchQuery]);

  const totalExpense = expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const totalFuel = expenses
    .filter((e) => e.category === 'fuel')
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const totalBlade = expenses
    .filter((e) => e.category === 'blade')
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  const totalOther = expenses
    .filter((e) => !['fuel', 'blade'].includes(e.category))
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  const advanceTotals = summarizeAdvances(advances);
  const totalUng = advanceTotals.issued;
  const totalHoan = advanceTotals.returned;
  const totalConLai = advanceTotals.outstanding;

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const data = formState.data;
    const amount = Number(data.amount) || 0;
    if (amount <= 0) {
      toast.warning('Số tiền chi phí phải lớn hơn 0');
      return;
    }

    setSaving(true);
    try {
      await expensesService.createExpense({
        date: data.date || today(),
        category: data.category || 'other',
        amount,
        description: data.description || '',
        notes: data.notes,
      });
      const savedDate = data.date || today();
      toast.success('Đã ghi nhận khoản chi phí');
      closeModal();
      if (savedDate < range.from || savedDate > range.to) {
        setRange(savedDate < range.from ? savedDate : range.from, savedDate > range.to ? savedDate : range.to);
      } else {
        refetchExp();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không lưu được khoản chi phí');
      console.error('Lỗi khi lưu chi phí:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteExpense = (id: string) => {
    setConfirmState({ isOpen: true, id, type: 'expense' });
  };

  const handleDeleteAdvance = (id: string) => {
    setConfirmState({ isOpen: true, id, type: 'advance' });
  };

  const confirmDeleteEntry = async () => {
    const { id, type } = confirmState;
    try {
      if (type === 'expense') {
        await expensesService.deleteExpense(id);
        toast.success('Đã xoá khoản chi phí');
        refetchExp();
      } else {
        await expensesService.deleteAdvance(id);
        toast.success('Đã xoá khoản ứng tiền');
        refetchAdv();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không xoá được bản ghi');
      console.error('Lỗi khi xóa:', err);
    }
    setConfirmState({ isOpen: false, id: '', type: 'expense' });
  };

  const handleSaveAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingAdv) return;

    const data = advForm.data;
    const amount = Number(data.amount) || 0;
    if (amount <= 0) {
      toast.warning('Số tiền ứng phải lớn hơn 0');
      return;
    }

    setSavingAdv(true);
    try {
      const payload = {
        date: data.date || today(),
        amount,
        person: data.person || 'Chủ xưởng',
        type: data.type || 'advance',
        purpose: data.purpose || 'unclassified',
        employee_id: data.purpose === 'payroll' ? data.employee_id : undefined,
        original_advance_id: ['settlement', 'hoan'].includes(data.type || '')
          ? data.original_advance_id
          : undefined,
        notes: data.notes,
      };
      if (data.id) await expensesService.updateAdvance(data.id, payload);
      else await expensesService.createAdvance(payload);
      toast.success('Đã lưu phân loại tiền ứng');
      closeAdvModal();
      refetchAdv();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không lưu được khoản ứng tiền');
      console.error('Lỗi khi lưu ứng tiền:', err);
    } finally {
      setSavingAdv(false);
    }
  };

  if (expLoading || advLoading || expError || advError)
    return (
      <div className="page-shell">
        <PageHeader title="Chi Phí & Ứng Tiền" />
        <DataState
          loading={expLoading || advLoading}
          error={expError || advError}
          isEmpty={false}
          onRetry={() => {
            void refetchAdv();
            void refetchExp();
          }}
        >
          <div />
        </DataState>
      </div>
    );

  return (
    <div className="space-y-3 sm:space-y-5 animate-fade-in">
      <PageHeader
        title="Chi Phí & Ứng Tiền"
        subtitle="Quản lý các khoản chi phát sinh tại xưởng và theo dõi ứng tiền"
        action={
          canManageExpenses
            ? activeTab === 'chiphi'
              ? { label: 'Thêm chi phí', icon: Plus, onClick: () => openModal() }
              : { label: 'Thêm ứng tiền', icon: Plus, onClick: () => openAdvModal() }
            : undefined
        }
      />

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Loại sổ tài chính"
        className="grid grid-cols-2 gap-1 border-b border-[var(--border-color)]"
      >
        <button
          role="tab"
          aria-selected={activeTab === 'chiphi'}
          onClick={() => handleViewChange('chiphi')}
          className={cn(
            'py-2 px-3 text-xs font-bold transition-all border-b-2 cursor-pointer',
            activeTab === 'chiphi'
              ? 'border-[var(--primary-500)] text-[var(--primary-500)] bg-[var(--primary-50)]/40 rounded-t-xl'
              : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]',
          )}
        >
          Chi phí xưởng ({expenses.length})
        </button>
        <button
          role="tab"
          aria-selected={activeTab === 'ungtien'}
          onClick={() => handleViewChange('ungtien')}
          className={cn(
            'py-2 px-3 text-xs font-bold transition-all border-b-2 cursor-pointer',
            activeTab === 'ungtien'
              ? 'border-[var(--primary-500)] text-[var(--primary-500)] bg-[var(--primary-50)]/40 rounded-t-xl'
              : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]',
          )}
        >
          Sổ ứng tiền ({advances.length})
        </button>
      </div>

      {activeTab === 'chiphi' && (
        <div className="space-y-3 sm:space-y-5">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
            <KpiCard title="Tổng chi tháng" value={formatTien(totalExpense)} icon={Wallet} color="danger" />
            <KpiCard title="Xăng xe" value={formatTien(totalFuel)} icon={Fuel} color="warning" />
            <KpiCard title="Dao cắt" value={formatTien(totalBlade)} icon={Tool} color="info" />
            <KpiCard
              title="Khác (Dầu, phụ tùng...)"
              value={formatTien(totalOther)}
              icon={FileText}
              color="primary"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <PeriodFilter range={range} onChange={setRange} />
          </div>

          <TableToolbar
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            placeholder="Tìm khoản chi..."
            totalCount={filteredExpenses.length}
          />

          <DataState
            loading={expLoading}
            error={expError}
            isEmpty={filteredExpenses.length === 0}
            emptyTitle="Chưa có khoản chi phí nào"
          >
            <div className="erp-table-container hidden lg:block">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <caption className="sr-only">Danh sách khoản chi phí</caption>
                  <thead>
                    <tr>
                      <th scope="col" className="th-cell">
                        Ngày
                      </th>
                      <th scope="col" className="th-cell">
                        Danh mục
                      </th>
                      <th className="th-cell text-right">Số tiền</th>
                      <th scope="col" className="th-cell">
                        Mô tả
                      </th>
                      <th scope="col" className="th-cell">
                        Ghi chú
                      </th>
                      <th className="th-cell text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredExpenses.map((exp) => {
                      const cfg = categoryConfig[exp.category] || categoryConfig.other;
                      const Icon = cfg.icon;
                      return (
                        <tr key={exp.id} className="tr-hover">
                          <td className="td-cell font-mono text-xs text-[var(--text-secondary)]">
                            {formatNgay(exp.date)}
                          </td>
                          <td className="td-cell">
                            <div className="flex items-center space-x-2">
                              <Icon className={cn('w-4 h-4', cfg.color)} />
                              <span className="font-bold text-xs">{cfg.label}</span>
                            </div>
                          </td>
                          <td className="td-cell text-right font-mono font-bold text-xs text-rose-600">
                            {formatTien(exp.amount)}
                          </td>
                          <td className="td-cell text-xs text-[var(--text-primary)]">
                            {exp.description || '—'}
                          </td>
                          <td className="td-cell text-xs text-[var(--text-muted)]">{exp.notes || '—'}</td>
                          <td className="td-cell text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() =>
                                  setAttachTarget({ type: 'expense', id: exp.id, label: cfg.label })
                                }
                                className="icon-action text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--primary-500)] transition-colors cursor-pointer"
                                title="Đính kèm ảnh hoá đơn"
                              >
                                <Paperclip size={16} />
                              </button>
                              {canManageExpenses && (
                                <button
                                  onClick={() => handleDeleteExpense(exp.id)}
                                  className="icon-action text-rose-500 hover:bg-rose-50 hover:text-rose-700 transition-colors cursor-pointer"
                                  title="Xóa"
                                >
                                  <Trash2 size={16} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            <MobileCardList
              items={filteredExpenses.map((exp) => {
                const cfg = categoryConfig[exp.category] || categoryConfig.other;
                return {
                  id: exp.id,
                  title: exp.description || cfg.label,
                  subtitle: formatNgay(exp.date),
                  badge: (
                    <span
                      className={cn(
                        'rounded-full bg-[var(--bg-subtle)] px-2 py-1 text-xs font-bold',
                        cfg.color,
                      )}
                    >
                      {cfg.label}
                    </span>
                  ),
                  accentColor: '#f43f5e',
                  fields: [
                    {
                      label: 'Số tiền',
                      value: <span className="font-mono text-rose-600">{formatTien(exp.amount)}</span>,
                    },
                    { label: 'Ghi chú', value: exp.notes || '—' },
                  ],
                  actions: (
                    <>
                      <button
                        type="button"
                        onClick={() => setAttachTarget({ type: 'expense', id: exp.id, label: cfg.label })}
                        className="tap-target flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                        aria-label={`Đính kèm ảnh cho ${exp.description || cfg.label}`}
                      >
                        <Paperclip size={18} />
                      </button>
                      {canManageExpenses && (
                        <button
                          type="button"
                          onClick={() => handleDeleteExpense(exp.id)}
                          className="tap-target flex items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50"
                          aria-label={`Xóa ${exp.description || cfg.label}`}
                        >
                          <Trash2 size={18} />
                        </button>
                      )}
                    </>
                  ),
                };
              })}
              emptyMessage="Chưa có khoản chi phí nào"
            />
          </DataState>
        </div>
      )}

      {activeTab === 'ungtien' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
            <KpiCard
              title="Tổng tiền ứng"
              value={formatTien(totalUng)}
              icon={ArrowDownRight}
              color="warning"
            />
            <KpiCard
              title="Đã đối soát chứng từ"
              value={formatTien(advanceTotals.accounted)}
              icon={Wallet}
              color="danger"
            />
            <KpiCard
              title="Tổng hoàn ứng"
              value={formatTien(totalHoan)}
              icon={ArrowUpRight}
              color="success"
            />
            <KpiCard
              title="Còn chưa đối soát"
              value={formatTien(totalConLai)}
              icon={DollarSign}
              color="primary"
            />
          </div>

          <AdvanceSummary advances={advances} />
          <label className="flex flex-wrap gap-2 items-center text-xs font-medium">
            Lọc mục đích
            <select
              className="input-field max-w-xs"
              value={purposeFilter}
              onChange={(e) => setPurposeFilter(e.target.value)}
            >
              <option value="all">Tất cả mục đích</option>
              {Object.entries(advancePurposeLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <DataState
            loading={advLoading}
            error={advError}
            isEmpty={shownAdvances.length === 0}
            emptyTitle="Chưa có thông tin ứng tiền"
          >
            <div className="erp-table-container hidden lg:block">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <caption className="sr-only">Danh sách khoản ứng tiền</caption>
                  <thead>
                    <tr>
                      <th scope="col" className="th-cell">
                        Ngày
                      </th>
                      <th scope="col" className="th-cell">
                        Loại
                      </th>
                      <th scope="col" className="th-cell">
                        Người giao/nhận
                      </th>
                      <th className="th-cell text-right">Số tiền</th>
                      <th scope="col" className="th-cell">
                        Ghi chú
                      </th>
                      <th className="th-cell text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownAdvances.map((adv) => (
                      <tr key={adv.id} className="tr-hover">
                        <td className="td-cell font-mono text-xs text-[var(--text-secondary)]">
                          {formatNgay(adv.date)}
                        </td>
                        <td className="td-cell">
                          <span
                            className={cn(
                              'px-2 py-0.5 rounded-full text-[11px] font-bold border',
                              adv.type === 'advance' || (adv.type as string) === 'ung'
                                ? 'bg-amber-100 text-amber-700 border-amber-200'
                                : 'bg-emerald-100 text-emerald-700 border-emerald-200',
                            )}
                          >
                            {adv.type === 'advance' || (adv.type as string) === 'ung'
                              ? 'Ứng tiền'
                              : 'Hoàn ứng'}
                          </span>
                        </td>
                        <td className="td-cell font-bold text-xs text-[var(--text-primary)]">
                          {adv.person || 'Chủ xưởng'}
                        </td>
                        <td className="td-cell text-right font-mono font-bold text-xs text-[var(--primary-500)]">
                          {formatTien(adv.amount)}
                        </td>
                        <td className="td-cell text-xs text-[var(--text-muted)]">
                          <p className="font-semibold">
                            {advancePurposeLabels[adv.purpose || 'unclassified']}
                          </p>
                          <p>{adv.notes || '—'}</p>
                          <p>
                            Đối soát: {formatTien(Number(adv.accounted_amount) || 0)}đ · Còn:{' '}
                            {formatTien(Number(adv.outstanding_amount) || 0)}đ
                          </p>
                        </td>
                        <td className="td-cell text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() =>
                                setAttachTarget({
                                  type: 'advance',
                                  id: adv.id,
                                  label: adv.person || 'Chủ xưởng',
                                })
                              }
                              className="icon-action text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--primary-500)] transition-colors cursor-pointer"
                              title="Đính kèm ảnh chuyển khoản"
                            >
                              <Paperclip size={16} />
                            </button>
                            {canManageExpenses && (
                              <>
                                <button
                                  type="button"
                                  className="icon-action"
                                  title="Sửa phân loại"
                                  onClick={() => openAdvModal(adv)}
                                >
                                  <Pencil size={16} />
                                </button>
                                {(adv.type === 'advance' || adv.type === 'ung') &&
                                  adv.purpose !== 'unclassified' && (
                                    <button
                                      type="button"
                                      className="icon-action"
                                      title="Đối soát"
                                      onClick={() => setReconcileTarget(adv)}
                                    >
                                      <Link2 size={16} />
                                    </button>
                                  )}
                                <button
                                  onClick={() => handleDeleteAdvance(adv.id)}
                                  className="icon-action text-rose-500 hover:bg-rose-50 hover:text-rose-700 transition-colors cursor-pointer"
                                  title="Xóa"
                                >
                                  <Trash2 size={16} />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <MobileCardList
              items={shownAdvances.map((adv) => {
                const isAdvance = adv.type === 'advance' || (adv.type as string) === 'ung';
                return {
                  id: adv.id,
                  title: adv.person || 'Chủ xưởng',
                  subtitle: formatNgay(adv.date),
                  badge: (
                    <span
                      className={cn(
                        'rounded-full px-2 py-1 text-xs font-bold',
                        isAdvance ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800',
                      )}
                    >
                      {isAdvance ? 'Ứng tiền' : 'Hoàn ứng'}
                    </span>
                  ),
                  accentColor: isAdvance ? '#f59e0b' : '#10b981',
                  fields: [
                    {
                      label: 'Số tiền',
                      value: (
                        <span className="font-mono text-[var(--primary-600)]">{formatTien(adv.amount)}</span>
                      ),
                    },
                    { label: 'Mục đích', value: advancePurposeLabels[adv.purpose || 'unclassified'] },
                    { label: 'Đã đối soát', value: formatTien(Number(adv.accounted_amount) || 0) },
                    { label: 'Còn chưa đối soát', value: formatTien(Number(adv.outstanding_amount) || 0) },
                    { label: 'Ghi chú', value: adv.notes || '—' },
                  ],
                  actions: (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setAttachTarget({ type: 'advance', id: adv.id, label: adv.person || 'Chủ xưởng' })
                        }
                        className="tap-target flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                        aria-label={`Đính kèm ảnh cho ${adv.person || 'Chủ xưởng'}`}
                      >
                        <Paperclip size={18} />
                      </button>
                      {canManageExpenses && (
                        <>
                          <button
                            type="button"
                            className="btn-secondary text-xs"
                            onClick={() => openAdvModal(adv)}
                          >
                            Sửa phân loại
                          </button>
                          {isAdvance && adv.purpose !== 'unclassified' && (
                            <button
                              type="button"
                              className="btn-secondary text-xs"
                              onClick={() => setReconcileTarget(adv)}
                            >
                              Đối soát
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteAdvance(adv.id)}
                            className="tap-target flex items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50"
                            aria-label={`Xóa khoản của ${adv.person || 'Chủ xưởng'}`}
                          >
                            <Trash2 size={18} />
                          </button>
                        </>
                      )}
                    </>
                  ),
                };
              })}
              emptyMessage="Chưa có khoản ứng hoặc hoàn ứng nào"
            />
          </DataState>
        </div>
      )}

      {/* Modal Thêm chi phí */}
      <Modal isOpen={formState.isOpen} onClose={closeModal} title="Thêm chi phí phát sinh mới">
        <form onSubmit={handleSaveExpense} className="space-y-4">
          <FormField label="Ngày ghi nhận" required>
            <input
              type="date"
              required
              className="input-field"
              value={formState.data?.date || ''}
              onChange={(e) => handleChange('date', e.target.value)}
            />
          </FormField>

          <FormField label="Danh mục chi phí" required>
            <select
              className="input-field"
              value={formState.data?.category || 'fuel'}
              onChange={(e) => handleChange('category', e.target.value)}
            >
              {Object.entries(categoryConfig).map(([key, cfg]) => (
                <option key={key} value={key}>
                  {cfg.label}
                </option>
              ))}
            </select>
          </FormField>

          <FormField label="Số tiền (đ)" required>
            <input
              type="number"
              inputMode="decimal"
              required
              min="1"
              className="input-field font-mono font-bold text-rose-600"
              placeholder="0"
              value={formState.data?.amount || ''}
              onChange={(e) => handleChange('amount', Number(e.target.value))}
            />
          </FormField>

          <FormField label="Mô tả khoản chi">
            <input
              type="text"
              className="input-field"
              placeholder="Ví dụ: Đổ xăng xe tải, mua 4 dao cắt..."
              value={formState.data?.description || ''}
              onChange={(e) => handleChange('description', e.target.value)}
            />
          </FormField>

          <FormField label="Ghi chú">
            <textarea
              className="input-field"
              rows={2}
              placeholder="Ghi chú thêm..."
              value={formState.data?.notes || ''}
              onChange={(e) => handleChange('notes', e.target.value)}
            />
          </FormField>

          <div className="flex justify-end space-x-3 pt-4 border-t border-[var(--border-color)]">
            <button type="button" onClick={closeModal} className="btn-secondary">
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {saving ? 'Đang lưu...' : 'Lưu chi phí'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Thêm ứng tiền */}
      <Modal isOpen={advForm.isOpen} onClose={closeAdvModal} title="Ghi nhận ứng tiền / hoàn ứng">
        <form onSubmit={handleSaveAdvance} className="space-y-4">
          <FormField label="Ngày ghi nhận" required>
            <input
              type="date"
              required
              className="input-field"
              value={advForm.data?.date || ''}
              onChange={(e) => handleAdvChange('date', e.target.value)}
            />
          </FormField>

          <FormField label="Loại giao dịch" required>
            <select
              className="input-field"
              value={advForm.data?.type || 'advance'}
              onChange={(e) => handleAdvChange('type', e.target.value as Advance['type'])}
            >
              <option value="advance">Ứng tiền (chi ra)</option>
              <option value="settlement">Hoàn ứng (thu về)</option>
            </select>
          </FormField>

          <FormField label="Mục đích tiền ứng" required>
            <select
              className="input-field"
              value={advForm.data?.purpose || 'unclassified'}
              onChange={(e) => {
                handleAdvChange('purpose', e.target.value as Advance['purpose']);
                handleAdvChange('employee_id', undefined);
              }}
            >
              {Object.entries(advancePurposeLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </FormField>
          {advForm.data?.purpose === 'payroll' && (
            <FormField label="Nhân sự nhận ứng lương">
              <select
                className="input-field"
                value={advForm.data?.employee_id || ''}
                onChange={(e) => {
                  const empId = e.target.value || undefined;
                  handleAdvChange('employee_id', empId);
                  if (empId) {
                    const emp = employees.find((x) => x.id === empId);
                    if (emp) handleAdvChange('person', emp.name);
                  }
                }}
              >
                <option value="">Chưa xác định hồ sơ (chưa trừ lương)</option>
                {employees.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </FormField>
          )}
          {['settlement', 'hoan'].includes(advForm.data?.type || '') && (
            <FormField label="Phiếu ứng được hoàn" required>
              <select
                required
                className="input-field"
                value={advForm.data?.original_advance_id || ''}
                onChange={(e) => {
                  const original = advances.find((row) => row.id === e.target.value);
                  handleAdvChange('original_advance_id', e.target.value);
                  handleAdvChange('purpose', original?.purpose || 'unclassified');
                  handleAdvChange('employee_id', original?.employee_id);
                }}
              >
                <option value="">Chọn phiếu ứng gốc</option>
                {advances
                  .filter((row) => row.type === 'advance' || row.type === 'ung')
                  .map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.date} · {row.person} · {formatTien(row.amount)}đ
                    </option>
                  ))}
              </select>
            </FormField>
          )}
          <p className="text-xs text-[var(--text-muted)]">
            Phân loại không tự cộng thêm chi phí hoặc tự trừ lương. Sau khi lưu, dùng Đối soát để liên kết
            chứng từ hoặc ghi lượt ứng lương.
          </p>

          <FormField label="Số tiền (đ)" required>
            <input
              type="number"
              inputMode="decimal"
              required
              min="1"
              className="input-field font-mono font-bold text-[var(--primary-500)]"
              placeholder="0"
              value={advForm.data?.amount || ''}
              onChange={(e) => handleAdvChange('amount', Number(e.target.value))}
            />
          </FormField>

          <FormField label="Người giao/nhận">
            <div className="space-y-1.5">
              <input
                type="text"
                list="advance-recipient-suggestions"
                className="input-field"
                placeholder="VD: Anh Hồ, Xếp Nam, A Tú..."
                value={advForm.data?.person || ''}
                onChange={(e) => handleAdvChange('person', e.target.value)}
              />
              <datalist id="advance-recipient-suggestions">
                <option value="Anh Hồ" />
                <option value="Xếp Nam" />
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.name} />
                ))}
              </datalist>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] text-[var(--text-muted)]">Chọn nhanh:</span>
                {['Anh Hồ', 'Xếp Nam', 'A Tú', 'E Mạnh', 'Chị Hoa'].map((quickName) => (
                  <button
                    key={quickName}
                    type="button"
                    onClick={() => {
                      handleAdvChange('person', quickName);
                      if (advForm.data?.purpose === 'payroll') {
                        const matched = employees.find(
                          (x) => x.name.toLowerCase() === quickName.toLowerCase(),
                        );
                        if (matched) handleAdvChange('employee_id', matched.id);
                      }
                    }}
                    className={cn(
                      'px-2 py-0.5 rounded-full text-[11px] font-bold border transition-colors cursor-pointer',
                      advForm.data?.person === quickName
                        ? 'bg-[var(--primary-500)] text-white border-[var(--primary-500)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-color)] hover:border-[var(--primary-500)]',
                    )}
                  >
                    {quickName}
                  </button>
                ))}
              </div>
            </div>
          </FormField>

          <FormField label="Ghi chú">
            <textarea
              className="input-field"
              rows={2}
              placeholder="Ghi chú thêm..."
              value={advForm.data?.notes || ''}
              onChange={(e) => handleAdvChange('notes', e.target.value)}
            />
          </FormField>

          <div className="flex justify-end space-x-3 pt-4 border-t border-[var(--border-color)]">
            <button type="button" onClick={closeAdvModal} className="btn-secondary">
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingAdv}
              className="btn-primary disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {savingAdv ? 'Đang lưu...' : 'Lưu ứng tiền'}
            </button>
          </div>
        </form>
      </Modal>

      {reconcileTarget && (
        <AdvanceReconciliationModal
          advance={reconcileTarget}
          onClose={() => setReconcileTarget(null)}
          onSaved={() => {
            void refetchAdv();
            void refetchExp();
          }}
        />
      )}
      <ConfirmDialog
        isOpen={confirmState.isOpen}
        onClose={() => setConfirmState({ isOpen: false, id: '', type: 'expense' })}
        onConfirm={confirmDeleteEntry}
        title={confirmState.type === 'expense' ? 'Xoá khoản chi phí' : 'Xoá khoản ứng tiền'}
        message={
          confirmState.type === 'expense'
            ? 'Bạn có chắc chắn muốn xoá khoản chi phí này? Hành động này không thể hoàn tác.'
            : 'Bạn có chắc chắn muốn xoá khoản ứng tiền này? Hành động này không thể hoàn tác.'
        }
        variant="danger"
        confirmText="Xoá"
        cancelText="Hủy"
      />

      <Modal
        isOpen={!!attachTarget}
        onClose={() => setAttachTarget(null)}
        title={`Ảnh đính kèm — ${attachTarget?.label || ''}`}
      >
        {attachTarget && <AttachmentUploader refType={attachTarget.type} refId={attachTarget.id} />}
      </Modal>
    </div>
  );
};
