import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Receipt, Plus, DollarSign, Tag, CheckCircle2, AlertTriangle, Clock, 
  Search, Filter, ExternalLink, Image as ImageIcon, Trash2, Edit3, X, 
  UserCheck, Building2, Wallet, Split, Loader2, RefreshCw
} from 'lucide-react';
import { 
  Expense, ExpenseCategory, ExpensePaymentType, ExpenseStatus, Task, Employee, Organization, SupabaseConfig, Project,
  ExpenseSplit, Contractor 
} from '../types';
import { getSupabaseClient } from '../lib/supabase';
import CustomDropdown from './CustomDropdown';

export interface ExpensesListProps {
  projectId?: string;
  currentProfileId?: string;
  config?: SupabaseConfig | null;
  selectedOrgId?: string;
  employees?: Employee[];
  projects?: Project[];
  contractors?: Contractor[];
  expenseSplits?: ExpenseSplit[];
  onOpenModal?: (expenseToEdit?: Expense) => void;
  onAllocate?: (expense: Expense) => void;
  onDelete?: (expenseId: string) => void | Promise<void>;
  onEdit?: (expense: Expense) => void;
  onPreviewReceipt?: (receiptUrl: string) => void;
  onRefresh?: () => void | Promise<any>;
  className?: string;
  initialExpenses?: Expense[];
  hideFilters?: boolean;
}

const CATEGORY_LABELS: Record<ExpenseCategory, { label: string; icon: string; bg: string; text: string }> = {
  materials: { label: 'Материалы', icon: '🛠️', bg: 'bg-amber-500/10 border-amber-500/20', text: 'text-amber-400' },
  transport: { label: 'Транспорт и ГСМ', icon: '🚚', bg: 'bg-blue-500/10 border-blue-500/20', text: 'text-blue-400' },
  food: { label: 'Питание', icon: '🍔', bg: 'bg-emerald-500/10 border-emerald-500/20', text: 'text-emerald-400' },
  equipment: { label: 'Оборудование и аренда', icon: '🔌', bg: 'bg-purple-500/10 border-purple-500/20', text: 'text-purple-400' },
  communication: { label: 'Связь и софт', icon: '💻', bg: 'bg-cyan-500/10 border-cyan-500/20', text: 'text-cyan-400' },
  rent: { label: 'Аренда помещений', icon: '🏢', bg: 'bg-indigo-500/10 border-indigo-500/20', text: 'text-indigo-400' },
  other: { label: 'Прочие расходы', icon: '📦', bg: 'bg-zinc-800/60 border-zinc-700/60', text: 'text-zinc-300' },
};

export const ExpensesList: React.FC<ExpensesListProps> = ({
  projectId = 'all',
  currentProfileId,
  config,
  selectedOrgId = 'all',
  employees = [],
  projects = [],
  contractors = [],
  expenseSplits = [],
  onOpenModal,
  onAllocate,
  onDelete,
  onEdit,
  onPreviewReceipt,
  onRefresh,
  className = '',
  hideFilters = false,
}) => {
  // State for expenses list
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [filterStatus, setFilterStatus] = useState<'all' | 'unallocated' | 'allocated' | 'reimbursement' | 'company'>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Effective profile ID from prop or storage
  const effectiveProfileId = currentProfileId || 
    (typeof localStorage !== 'undefined' ? (localStorage.getItem('current_profile_id') || localStorage.getItem('currentEmployeeId') || '') : '');

  const currentUser = employees.find(e => e.id === effectiveProfileId);
  const isCurrentUserAdmin = currentUser?.role === 'owner' || currentUser?.role === 'admin';

  // Helper to format currency
  const formatCurrency = (val: number) => {
    const num = Number(val) || 0;
    return num.toLocaleString('ru-RU', {
      minimumFractionDigits: num % 1 !== 0 ? 2 : 0,
      maximumFractionDigits: 2,
    });
  };

  // Main data loader with isMounted guard and setExpenses([]) reset on project/user change
  useEffect(() => {
    let isMounted = true;

    // ПРАВИЛО 2: При смене проекта или пользователя сначала сбрасываем state расходов в пустой массив setExpenses([]), пока идет загрузка
    setExpenses([]);
    setIsLoading(true);

    const loadExpensesWithPermissions = async () => {
      try {
        const client = getSupabaseClient(config);

        if (!client) {
          if (isMounted) {
            setIsLoading(false);
          }
          return;
        }

        // 1. Проверяем, какие проекты доступны пользователю из таблицы project_members с can_view_expenses === true
        const allowedProjectIds = new Set<string>();
        let userIsAdminOrOwner = isCurrentUserAdmin;

        if (effectiveProfileId) {
          // Verify role from DB if not already determined
          if (!userIsAdminOrOwner) {
            try {
              const { data: profData } = await client
                .from('profiles')
                .select('role')
                .eq('profile_id', effectiveProfileId)
                .maybeSingle();

              if (profData && (profData.role === 'owner' || profData.role === 'admin')) {
                userIsAdminOrOwner = true;
              }
            } catch (roleErr) {
              console.warn('[ExpensesList] Role check error:', roleErr);
            }
          }

          // Fetch member entries with can_view_expenses flag
          try {
            const { data: memberRows, error: memErr } = await client
              .from('project_members')
              .select('project_id, profile_id, can_view_expenses')
              .eq('profile_id', effectiveProfileId);

            if (!memErr && memberRows && Array.isArray(memberRows)) {
              memberRows.forEach((m: any) => {
                if (m.can_view_expenses === true && m.project_id) {
                  allowedProjectIds.add(m.project_id);
                }
              });
            }
          } catch (memFetchErr) {
            console.warn('[ExpensesList] project_members fetch warning:', memFetchErr);
          }
        }

        if (!isMounted) return;

        // 2. Fetch expenses from Supabase
        let query = client
          .from('expenses')
          .select('*')
          .order('date', { ascending: false });

        if (projectId && projectId !== 'all') {
          query = query.eq('project_id', projectId);
        }

        if (selectedOrgId && selectedOrgId !== 'all') {
          query = query.eq('organization_id', selectedOrgId);
        }

        const { data: rawExpenses, error: expErr } = await query;

        if (!isMounted) return;

        if (expErr || !rawExpenses) {
          console.error('[ExpensesList] Supabase fetch error:', expErr);
          if (isMounted) {
            setExpenses([]);
            setIsLoading(false);
          }
          return;
        }

        // 3. Attach expense splits
        let populatedExpenses = rawExpenses as Expense[];
        try {
          const { data: splitsData } = await client.from('expense_splits').select('*');
          if (splitsData && Array.isArray(splitsData) && isMounted) {
            const splitsByExp = new Map<string, ExpenseSplit[]>();
            splitsData.forEach((s: any) => {
              if (s.expense_id) {
                if (!splitsByExp.has(s.expense_id)) splitsByExp.set(s.expense_id, []);
                splitsByExp.get(s.expense_id)!.push({
                  id: s.id,
                  expense_id: s.expense_id,
                  project_id: s.project_id,
                  amount: Number(s.amount) || 0,
                  created_at: s.created_at
                });
              }
            });

            populatedExpenses = populatedExpenses.map(exp => {
              const matched = splitsByExp.get(exp.id);
              if (matched && matched.length > 0) {
                return { ...exp, splits: matched, is_split: true };
              }
              return exp;
            });
          }
        } catch {
          // Non-blocking
        }

        if (!isMounted) return;

        // 4. ПРАВИЛО 1: Фильтрация массива expenses так, чтобы обычный сотрудник видел ТОЛЬКО те расходы, где:
        //    а) Он является создателем (created_by === currentProfileId).
        //    б) ИЛИ он добавлен в project_members этого проекта И у него флаг can_view_expenses === true.
        let accessibleExpenses = populatedExpenses;

        if (!userIsAdminOrOwner && effectiveProfileId) {
          accessibleExpenses = populatedExpenses.filter(exp => {
            // а) Создатель расхода
            const isCreator = exp.created_by === effectiveProfileId;
            if (isCreator) return true;

            // б) Привязан к проекту, где у сотрудника can_view_expenses === true
            const hasProjectAccess = Boolean(exp.project_id && allowedProjectIds.has(exp.project_id));
            if (hasProjectAccess) return true;

            // Также проверяем сплиты: если хотя бы одна часть относится к проекту с доступом
            if (exp.splits && Array.isArray(exp.splits)) {
              const hasSplitAccess = exp.splits.some(s => allowedProjectIds.has(s.project_id));
              if (hasSplitAccess) return true;
            }

            return false;
          });
        }

        // Project filter check (if user filtered by a specific project)
        if (projectId && projectId !== 'all') {
          accessibleExpenses = accessibleExpenses.filter(exp => {
            if (exp.project_id === projectId) return true;
            if (exp.splits && exp.splits.some(s => s.project_id === projectId)) return true;
            return false;
          });
        }

        if (isMounted) {
          setExpenses(accessibleExpenses);
          setIsLoading(false);
        }
      } catch (err) {
        console.error('[ExpensesList] Critical fetch error:', err);
        if (isMounted) {
          setExpenses([]);
          setIsLoading(false);
        }
      }
    };

    loadExpensesWithPermissions();

    // Cleanup: isMounted = false гарантирует, что старые ответы от Supabase не перетрут новые данные
    return () => {
      isMounted = false;
    };
  }, [projectId, effectiveProfileId, config, selectedOrgId]);

  // Derived filtered expenses for toolbar search and category
  const filteredExpenses = useMemo(() => {
    return expenses.filter(exp => {
      const isPendingOrAwaiting = exp.payment_type === 'personal' && 
        (!exp.reimbursement_status || exp.reimbursement_status === 'pending' || exp.reimbursement_status === 'awaiting_confirmation');

      // Status Pill Filter
      if (filterStatus === 'unallocated' && exp.status !== 'unallocated') return false;
      if (filterStatus === 'allocated' && exp.status !== 'allocated') return false;
      if (filterStatus === 'reimbursement' && !isPendingOrAwaiting) return false;
      if (filterStatus === 'company' && exp.payment_type !== 'company') return false;

      // Category Filter
      if (selectedCategory !== 'all' && exp.category !== selectedCategory) return false;

      // Search Query Filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const titleMatch = exp.title.toLowerCase().includes(q);
        const notesMatch = exp.notes?.toLowerCase().includes(q) || false;
        const projectMatch = exp.linked_project_name?.toLowerCase().includes(q) || false;
        const emp = employees.find(e => e.id === exp.created_by);
        const empMatch = emp?.full_name.toLowerCase().includes(q) || false;
        if (!titleMatch && !notesMatch && !projectMatch && !empMatch) return false;
      }

      return true;
    });
  }, [expenses, filterStatus, selectedCategory, searchQuery, employees]);

  return (
    <div className={`space-y-4 ${className}`}>
      {/* Optional Filters and Search Bar */}
      {!hideFilters && (
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-[#0d0d0e] border border-zinc-900 p-3 rounded-2xl">
          {/* Status Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 scrollbar-none">
            <button
              type="button"
              onClick={() => setFilterStatus('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all whitespace-nowrap cursor-pointer ${
                filterStatus === 'all' ? 'bg-zinc-800 text-white border border-zinc-700' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              Все ({expenses.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('unallocated')}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                filterStatus === 'unallocated' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' : 'text-zinc-500 hover:text-amber-400'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
              <span>Не разнесены</span>
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('allocated')}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                filterStatus === 'allocated' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'text-zinc-500 hover:text-emerald-400'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>Разнесены</span>
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('reimbursement')}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                filterStatus === 'reimbursement' ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40' : 'text-zinc-500 hover:text-purple-400'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5 text-purple-400" />
              <span>К возмещению</span>
            </button>
          </div>

          {/* Search & Category Selector */}
          <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
            <div className="relative min-w-[180px] flex-1">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Поиск расхода, чека, автора..."
                className="w-full bg-zinc-950 border border-zinc-900 rounded-xl pl-9 pr-3 py-1.5 text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-emerald-500/50"
              />
              {searchQuery && (
                <button 
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <CustomDropdown
              id="expenses-list-category-filter"
              value={selectedCategory}
              options={[
                { value: 'all', label: 'Все категории', icon: <span className="text-zinc-400">📂</span> },
                ...Object.entries(CATEGORY_LABELS).map(([key, item]) => ({
                  value: key,
                  label: item.label,
                  icon: <span className="text-xs">{item.icon}</span>,
                })),
              ]}
              onChange={(val) => setSelectedCategory(val)}
              size="md"
              className="w-full sm:w-auto min-w-[160px]"
            />
          </div>
        </div>
      )}

      {/* Loading State (убирает мерцание и прыжки) */}
      {isLoading ? (
        <div className="border border-zinc-900 bg-[#0d0d0e] rounded-2xl p-10 text-center space-y-3">
          <Loader2 className="w-8 h-8 text-emerald-400 animate-spin mx-auto" />
          <p className="text-xs font-mono text-zinc-400">Загрузка расходов и проверка прав доступа...</p>
        </div>
      ) : filteredExpenses.length === 0 ? (
        <div className="border border-zinc-900 bg-[#0d0d0e] rounded-2xl p-12 text-center space-y-3">
          <Receipt className="w-10 h-10 text-zinc-700 mx-auto" />
          <h4 className="text-sm font-semibold text-zinc-300">Расходы не найдены</h4>
          <p className="text-xs text-zinc-500 max-w-sm mx-auto">
            {searchQuery || filterStatus !== 'all' || selectedCategory !== 'all'
              ? 'Попробуйте изменить параметры фильтрации или поисковый запрос.'
              : 'В этом представлении пока нет доступных расходов. Доступны только ваши расходы и проекты с разрешением на просмотр затрат.'}
          </p>
          {onOpenModal && (
            <button
              type="button"
              onClick={() => onOpenModal()}
              className="px-4 py-2 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 font-bold text-xs rounded-xl inline-flex items-center gap-2 transition-all cursor-pointer mt-2"
            >
              <Plus className="w-4 h-4" />
              <span>Внести расход</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredExpenses.map((expense) => {
            const categoryMeta = CATEGORY_LABELS[expense.category] || CATEGORY_LABELS.other;
            const creator = employees.find(e => e.id === expense.created_by);
            const isUnallocated = expense.status === 'unallocated';
            const isPersonal = expense.payment_type === 'personal';
            const isReimbursed = expense.reimbursement_status === 'reimbursed' || expense.reimbursement_status === 'confirmed';
            const isAwaitingConfirmation = expense.reimbursement_status === 'awaiting_confirmation';
            const isReimbursementPending = isPersonal && (!expense.reimbursement_status || expense.reimbursement_status === 'pending');

            const matchedSplits = (expense.splits && expense.splits.length > 0)
              ? expense.splits
              : expenseSplits.filter(s => s.expense_id === expense.id);
            const hasSplits = matchedSplits.length > 0;
            const contractor = contractors.find(c => c.id === expense.contractor_id);
            const isAuthor = expense.created_by === effectiveProfileId;
            const canEditOrDelete = isCurrentUserAdmin || isAuthor;

            const linkedProj = projects.find(p => p.id === expense.project_id);
            const displayProjName = linkedProj ? linkedProj.name : expense.linked_project_name;

            return (
              <motion.div
                key={expense.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className={`bg-[#0d0d0e] border rounded-2xl p-4 transition-all hover:border-zinc-800 relative group overflow-hidden ${
                  isUnallocated ? 'border-amber-500/20 bg-amber-950/5' : 'border-zinc-900'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 min-w-0">
                  {/* Left Column: Details */}
                  <div className="space-y-2 min-w-0 flex-1">
                    {/* Header Badges */}
                    <div className="flex items-center gap-2 flex-wrap text-[10px] font-mono">
                      {/* Date */}
                      <span className="text-zinc-500 font-bold">{expense.date}</span>

                      {/* Category Badge */}
                      <span className={`px-2 py-0.5 rounded-lg border flex items-center gap-1 font-semibold ${categoryMeta.bg} ${categoryMeta.text}`}>
                        <span>{categoryMeta.icon}</span>
                        <span>{categoryMeta.label}</span>
                      </span>

                      {/* Status Tag: Split vs Single Allocated vs Unallocated */}
                      {hasSplits ? (
                        <span className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-bold rounded-lg flex items-center gap-1.5">
                          <Split className="w-3 h-3 text-emerald-400 shrink-0" />
                          <span>Сплит ({matchedSplits.length} объектов)</span>
                        </span>
                      ) : displayProjName ? (
                        <span className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-bold rounded-lg flex items-center gap-1.5 max-w-[240px] truncate">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: linkedProj?.color || '#10b981' }} />
                          <span className="truncate">Проект: {displayProjName}</span>
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 bg-amber-500/10 border border-amber-500/30 text-amber-400 font-bold rounded-lg flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 text-amber-400" />
                          <span>Не разнесен</span>
                        </span>
                      )}

                      {/* Contractor Badge */}
                      {contractor && (
                        <span className="px-2 py-0.5 bg-amber-500/10 border border-amber-500/30 text-amber-300 font-semibold rounded-lg flex items-center gap-1">
                          <Building2 className="w-3 h-3 text-amber-400 shrink-0" />
                          <span>{contractor.name}</span>
                        </span>
                      )}

                      {/* Payment Type Badge */}
                      {isPersonal ? (
                        <span className="px-2 py-0.5 bg-purple-500/10 border border-purple-500/20 text-purple-400 rounded-lg flex items-center gap-1">
                          <UserCheck className="w-3 h-3 text-purple-400" />
                          <span>Личные средства</span>
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 bg-zinc-800 text-zinc-400 rounded-lg flex items-center gap-1">
                          <Building2 className="w-3 h-3 text-zinc-500" />
                          <span>Средства компании</span>
                        </span>
                      )}

                      {/* Reimbursement status badge */}
                      {isPersonal && (
                        isReimbursed ? (
                          <span className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 font-bold rounded-lg flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                            <span>Возмещено</span>
                          </span>
                        ) : isAwaitingConfirmation ? (
                          <span className="px-2 py-0.5 bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 font-bold rounded-lg flex items-center gap-1">
                            <Clock className="w-3 h-3 text-cyan-400" />
                            <span>Ожидает подтверждения</span>
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 bg-purple-500/10 border border-purple-500/30 text-purple-300 font-bold rounded-lg flex items-center gap-1">
                            <Clock className="w-3 h-3 text-purple-400" />
                            <span>К возмещению</span>
                          </span>
                        )
                      )}
                    </div>

                    {/* Title & Notes */}
                    <div className="min-w-0">
                      <h4 className="text-sm sm:text-base font-bold text-white leading-snug group-hover:text-emerald-300 transition-colors">
                        {expense.title}
                      </h4>
                      {expense.notes && (
                        <p className="text-xs text-zinc-400 mt-1 line-clamp-2">
                          {expense.notes}
                        </p>
                      )}
                    </div>

                    {/* Meta info: Creator, Receipt & Splits breakdown */}
                    <div className="flex items-center gap-3 text-xs text-zinc-400 flex-wrap">
                      {creator && (
                        <span className="text-[11px] text-zinc-500 flex items-center gap-1">
                          Внёс: <strong className="text-zinc-300 font-medium">{creator.full_name}</strong>
                        </span>
                      )}

                      {expense.receipt_url && (
                        <button
                          type="button"
                          onClick={() => onPreviewReceipt ? onPreviewReceipt(expense.receipt_url!) : window.open(expense.receipt_url, '_blank')}
                          className="inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:text-emerald-300 underline underline-offset-2 cursor-pointer"
                        >
                          <ImageIcon className="w-3 h-3" />
                          <span>{expense.receipt_name || 'Чек / Документ'}</span>
                        </button>
                      )}
                    </div>

                    {/* Splits pills breakdown */}
                    {hasSplits && (
                      <div className="pt-1.5 flex flex-wrap gap-1.5">
                        {matchedSplits.map((s, idx) => {
                          const pObj = projects.find(p => p.id === s.project_id);
                          return (
                            <span 
                              key={s.id || idx}
                              className="px-2 py-0.5 bg-zinc-900 border border-zinc-800 rounded-md text-[10px] font-mono text-zinc-300 flex items-center gap-1.5"
                            >
                              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: pObj?.color || '#10b981' }} />
                              <span className="font-semibold text-zinc-200">{pObj?.name || 'Проект'}:</span>
                              <span className="text-emerald-400 font-bold">{formatCurrency(s.amount)} BYN</span>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Right Column: Amount & Actions */}
                  <div className="flex sm:flex-row lg:flex-col items-start lg:items-end justify-between lg:justify-center gap-3 shrink-0 border-t lg:border-t-0 pt-3 lg:pt-0 border-zinc-900">
                    <div className="text-left lg:text-right">
                      <span className="text-base sm:text-xl font-mono font-bold text-white block">
                        {formatCurrency(expense.amount)} BYN
                      </span>
                      {isPersonal && (
                        <span className="text-[10px] text-zinc-500 font-mono block mt-0.5">
                          {isReimbursed ? 'Выплачено' : 'Подотчёт'}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {isUnallocated && onAllocate && (
                        <button
                          type="button"
                          onClick={() => onAllocate(expense)}
                          className="px-2.5 py-1 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/20 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1"
                          title="Разнести расход на проект"
                        >
                          <CheckCircle2 className="w-3 h-3 text-amber-400" />
                          <span>Разнести</span>
                        </button>
                      )}

                      {canEditOrDelete && onOpenModal && (
                        <button
                          type="button"
                          onClick={() => onOpenModal(expense)}
                          className="p-1.5 text-zinc-500 hover:text-zinc-200 hover:bg-zinc-850 rounded-lg transition-colors cursor-pointer"
                          title="Редактировать"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {canEditOrDelete && onDelete && (
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Удалить расход "${expense.title}"?`)) {
                              onDelete(expense.id);
                            }
                          }}
                          className="p-1.5 text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                          title="Удалить"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ExpensesList;
