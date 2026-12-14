import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ArrowDownLeft, Plus, Search, Building2, Calendar, FileText, User, Trash2, Edit3, X, 
  CheckCircle2, FolderKanban, DollarSign, Tag, Loader2, Sparkles, AlertCircle
} from 'lucide-react';
import { ProjectIncome, ProjectIncomeType, Project, Contractor, Organization, Employee, SupabaseConfig } from '../types';
import { addProjectIncome, updateProjectIncome, deleteProjectIncome, showAppNotification, getSupabaseClient } from '../lib/db';
import CustomDropdown from './CustomDropdown';

interface ProjectIncomesSectionProps {
  projectIncomes: ProjectIncome[];
  projects: Project[];
  contractors: Contractor[];
  organizations: Organization[];
  employees: Employee[];
  currentEmployeeId: string;
  selectedOrgId: string;
  config: SupabaseConfig | null;
  onRefresh: () => void | Promise<any>;
  onToast?: (type: 'success' | 'error', text: string) => void;
}

const INCOME_TYPE_MAP: Record<ProjectIncomeType, { label: string; icon: string; bg: string; text: string }> = {
  advance: { label: 'Аванс', icon: '💰', bg: 'bg-emerald-500/10 border-emerald-500/30', text: 'text-emerald-400' },
  payment: { label: 'Оплата за этап / КС', icon: '📋', bg: 'bg-blue-500/10 border-blue-500/30', text: 'text-blue-400' },
  retention: { label: 'Гарантийное удержание', icon: '🛡️', bg: 'bg-amber-500/10 border-amber-500/30', text: 'text-amber-400' },
  final: { label: 'Окончательный расчет', icon: '🏁', bg: 'bg-teal-500/10 border-teal-500/30', text: 'text-teal-400' },
  other: { label: 'Прочее поступление', icon: '📥', bg: 'bg-zinc-800 border-zinc-700', text: 'text-zinc-300' },
};

export default function ProjectIncomesSection({
  projectIncomes,
  projects,
  contractors,
  organizations,
  employees,
  currentEmployeeId,
  selectedOrgId,
  config,
  onRefresh,
  onToast,
}: ProjectIncomesSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<string>('all');
  const [selectedProjectFilter, setSelectedProjectFilter] = useState<string>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingIncome, setEditingIncome] = useState<ProjectIncome | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form state
  const [formTitle, setFormTitle] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formProjectId, setFormProjectId] = useState(projects[0]?.id || '');
  const [formIncomeType, setFormIncomeType] = useState<ProjectIncomeType>('advance');
  const [formDate, setFormDate] = useState(new Date().toISOString().split('T')[0]);
  const [formContractorId, setFormContractorId] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const currentUser = employees.find(e => e.id === currentEmployeeId);
  const isCurrentUserAdmin = currentUser?.role === 'owner' || currentUser?.role === 'admin';

  // Allowed projects set based on passed projects list
  const allowedProjectIds = useMemo(() => new Set(projects.map(p => p.id)), [projects]);

  // Synchronize project filter if selected project is no longer accessible
  useEffect(() => {
    if (selectedProjectFilter !== 'all' && !projects.some(p => p.id === selectedProjectFilter)) {
      setSelectedProjectFilter('all');
    }
  }, [projects, selectedProjectFilter]);

  // Scope incomes by selected organization or project's organization AND allowed access
  const scopedIncomes = projectIncomes.filter(inc => {
    if (!isCurrentUserAdmin && inc.project_id && !allowedProjectIds.has(inc.project_id)) {
      return false;
    }
    if (selectedOrgId === 'all') return true;
    if (inc.organization_id) return inc.organization_id === selectedOrgId;
    const proj = projects.find(p => p.id === inc.project_id);
    return !proj || !proj.organization_id || proj.organization_id === selectedOrgId;
  });

  // Filter incomes
  const filteredIncomes = scopedIncomes.filter(inc => {
    if (selectedType !== 'all' && inc.income_type !== selectedType) return false;
    if (selectedProjectFilter !== 'all' && inc.project_id !== selectedProjectFilter) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchTitle = inc.title.toLowerCase().includes(q);
      const proj = projects.find(p => p.id === inc.project_id);
      const matchProj = proj?.name.toLowerCase().includes(q) || false;
      const matchNotes = inc.notes?.toLowerCase().includes(q) || false;
      const cnt = contractors.find(c => c.id === inc.contractor_id);
      const matchCnt = cnt?.name.toLowerCase().includes(q) || false;
      if (!matchTitle && !matchProj && !matchNotes && !matchCnt) return false;
    }
    return true;
  });

  // Currency formatter
  const formatCurrency = (val: number) => {
    const num = Number(val) || 0;
    return num.toLocaleString('ru-RU', {
      minimumFractionDigits: num % 1 !== 0 ? 2 : 0,
      maximumFractionDigits: 2,
    });
  };

  // Metrics
  const totalIncomesSum = scopedIncomes.reduce((acc, i) => acc + (Number(i.amount) || 0), 0);
  const totalAdvances = scopedIncomes.filter(i => i.income_type === 'advance').reduce((acc, i) => acc + (Number(i.amount) || 0), 0);
  const totalPayments = scopedIncomes.filter(i => i.income_type === 'payment').reduce((acc, i) => acc + (Number(i.amount) || 0), 0);
  const totalRetentions = scopedIncomes.filter(i => i.income_type === 'retention').reduce((acc, i) => acc + (Number(i.amount) || 0), 0);

  const handleOpenModal = (item?: ProjectIncome) => {
    setFormError(null);
    if (item) {
      setEditingIncome(item);
      setFormTitle(item.title);
      setFormAmount(String(item.amount));
      setFormProjectId(item.project_id);
      setFormIncomeType(item.income_type);
      setFormDate(item.date);
      setFormContractorId(item.contractor_id || '');
      setFormNotes(item.notes || '');
    } else {
      setEditingIncome(null);
      setFormTitle('');
      setFormAmount('');
      const defaultProj = projects.find(p => selectedOrgId === 'all' || p.organization_id === selectedOrgId) || projects[0];
      setFormProjectId(defaultProj?.id || '');
      setFormIncomeType('advance');
      setFormDate(new Date().toISOString().split('T')[0]);
      setFormContractorId('');
      setFormNotes('');
    }
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanAmount = parseFloat(String(formAmount).replace(',', '.').trim());
    if (isNaN(cleanAmount) || cleanAmount <= 0) {
      const msg = 'Укажите корректную сумму поступления.';
      setFormError(msg);
      showAppNotification('error', msg);
      return;
    }
    if (!formProjectId) {
      const msg = 'Выберите проект, к которому относится поступление.';
      setFormError(msg);
      showAppNotification('error', msg);
      return;
    }

    const isUuid = (val?: string) => Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

    // Убедимся, что если project_id выбран, он передается строго в формате UUID
    const cleanProjectId = isUuid(formProjectId)
      ? formProjectId
      : (projects.find(p => p.id === formProjectId && isUuid(p.id))?.id || undefined);

    if (!cleanProjectId) {
      const msg = 'Выбран некорректный идентификатор проекта. Выберите проект из списка.';
      setFormError(msg);
      showAppNotification('error', msg);
      return;
    }

    const selectedProj = projects.find(p => p.id === formProjectId || p.id === cleanProjectId);
    const rawOrgId = selectedProj?.organization_id || (selectedOrgId !== 'all' ? selectedOrgId : undefined);
    const cleanOrgId = isUuid(rawOrgId) ? rawOrgId : undefined;
    const cleanContractorId = isUuid(formContractorId) ? formContractorId : undefined;

    setIsSubmitting(true);
    try {
      // created_by ВСЕГДА берется из текущего авторизованного профиля (userProfile.profile_id или user.id)
      let effectiveCreatedBy: string | undefined = undefined;

      // 1. Проверяем текущего авторизованного пользователя из переданных свойств/профиля
      if (isUuid(currentEmployeeId)) {
        effectiveCreatedBy = currentEmployeeId;
      } else if (currentUser?.id && isUuid(currentUser.id)) {
        effectiveCreatedBy = currentUser.id;
      }

      // 2. Проверяем сохраненный в localStorage profile_id (current_profile_id / currentEmployeeId)
      if (!effectiveCreatedBy && typeof localStorage !== 'undefined') {
        const storedProfileId = localStorage.getItem('current_profile_id');
        if (isUuid(storedProfileId)) {
          effectiveCreatedBy = storedProfileId;
        } else {
          const storedEmpId = localStorage.getItem('currentEmployeeId');
          if (isUuid(storedEmpId)) {
            effectiveCreatedBy = storedEmpId;
          }
        }
      }

      // 3. Fallback: запрашиваем user.id из текущей активной сессии Supabase Auth
      if (!effectiveCreatedBy) {
        try {
          const client = getSupabaseClient(config);
          if (client) {
            const { data: authData } = await client.auth.getUser();
            if (authData?.user?.id && isUuid(authData.user.id)) {
              effectiveCreatedBy = authData.user.id;
            }
          }
        } catch (authErr) {
          console.warn('[handleSubmit project_income auth fallback]', authErr);
        }
      }

      const payloadTitle = formTitle.trim() || `${INCOME_TYPE_MAP[formIncomeType]?.label || 'Поступление'} — ${selectedProj?.name || ''}`;
      const payloadAmount = Math.round(cleanAmount * 100) / 100;

      if (editingIncome) {
        await updateProjectIncome(config, editingIncome.id, {
          title: payloadTitle,
          amount: payloadAmount,
          project_id: cleanProjectId,
          income_type: formIncomeType,
          date: formDate,
          contractor_id: cleanContractorId,
          notes: formNotes.trim() || undefined,
          organization_id: cleanOrgId,
          ...(effectiveCreatedBy ? { created_by: effectiveCreatedBy } : {}),
        });
      } else {
        await addProjectIncome(config, {
          title: payloadTitle,
          amount: payloadAmount,
          project_id: cleanProjectId,
          income_type: formIncomeType,
          date: formDate,
          contractor_id: cleanContractorId,
          notes: formNotes.trim() || undefined,
          organization_id: cleanOrgId,
          created_by: effectiveCreatedBy,
        });
      }

      // 1) Очищаем форму и закрываем модальное окно БЕЗ браузерных alert
      setIsModalOpen(false);
      setEditingIncome(null);
      setFormTitle('');
      setFormAmount('');
      setFormNotes('');
      setFormContractorId('');
      setFormError(null);

      // 2) СРАЗУ вызываем соответствующие функции повторной загрузки данных
      await onRefresh();

      // 3) Показываем внутрисистемное уведомление «Запись успешно сохранена»
      const successMsg = editingIncome ? 'Поступление успешно сохранено' : 'Поступление успешно добавлено';
      showAppNotification('success', successMsg);
      if (onToast) onToast('success', successMsg);
    } catch (err: any) {
      console.error('Ошибка сохранения поступления (handleSubmit):', err);
      const errMsg = err?.message || err?.details || String(err);
      setFormError(`Ошибка при сохранении поступления: ${errMsg}`);
      showAppNotification('error', `Ошибка: ${errMsg}`);
      if (onToast) onToast('error', `Ошибка: ${errMsg}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string, title: string) => {
    if (!window.confirm(`Вы уверены, что хотите удалить поступление «${title}»?`)) return;
    try {
      await deleteProjectIncome(config, id);
      await onRefresh();
      showAppNotification('success', 'Поступление успешно удалено');
      if (onToast) onToast('success', 'Поступление успешно удалено');
    } catch (err) {
      console.error('Failed to delete project income:', err);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#0d0d0e] border border-zinc-900 rounded-2xl p-4 sm:p-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
              <ArrowDownLeft className="w-5 h-5" />
            </span>
            <h3 className="text-base font-bold text-white tracking-tight">Поступления и авансы по объектам</h3>
            <span className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-mono font-bold rounded-full">
              {scopedIncomes.length} транзакций
            </span>
          </div>
          <p className="text-xs text-zinc-400 mt-1 max-w-xl">
            Фиксируйте входящие платежи от заказчиков (авансы, оплаты этапов КС-2/3) для автоматического расчета баланса и рентабельности объектов.
          </p>
        </div>

        <button
          type="button"
          onClick={() => handleOpenModal()}
          className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs rounded-xl shadow-[0_0_15px_rgba(16,185,129,0.3)] flex items-center justify-center gap-2 transition-all cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>Добавить поступление</span>
        </button>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div 
          onClick={() => setSelectedType('all')}
          className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
            selectedType === 'all' ? 'bg-zinc-900/90 border-zinc-700' : 'bg-zinc-950/40 border-zinc-900 hover:border-zinc-800'
          }`}
        >
          <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest block font-bold">Всего получено</span>
          <span className="text-lg font-mono font-bold text-emerald-400 mt-1 block">
            {formatCurrency(totalIncomesSum)} BYN
          </span>
          <span className="text-[10px] text-zinc-500 mt-0.5 block">{scopedIncomes.length} платежей</span>
        </div>

        <div 
          onClick={() => setSelectedType('advance')}
          className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
            selectedType === 'advance' ? 'bg-emerald-950/40 border-emerald-500/50' : 'bg-zinc-950/40 border-zinc-900 hover:border-emerald-500/30'
          }`}
        >
          <span className="text-[10px] font-mono text-emerald-400 uppercase tracking-widest block font-bold">Авансы</span>
          <span className="text-lg font-mono font-bold text-emerald-300 mt-1 block">
            {formatCurrency(totalAdvances)} BYN
          </span>
        </div>

        <div 
          onClick={() => setSelectedType('payment')}
          className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
            selectedType === 'payment' ? 'bg-blue-950/40 border-blue-500/50' : 'bg-zinc-950/40 border-zinc-900 hover:border-blue-500/30'
          }`}
        >
          <span className="text-[10px] font-mono text-blue-400 uppercase tracking-widest block font-bold">Оплаты за этапы</span>
          <span className="text-lg font-mono font-bold text-blue-300 mt-1 block">
            {formatCurrency(totalPayments)} BYN
          </span>
        </div>

        <div 
          onClick={() => setSelectedType('retention')}
          className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
            selectedType === 'retention' ? 'bg-amber-950/40 border-amber-500/50' : 'bg-zinc-950/40 border-zinc-900 hover:border-amber-500/30'
          }`}
        >
          <span className="text-[10px] font-mono text-amber-400 uppercase tracking-widest block font-bold">Гарантийные удержания</span>
          <span className="text-lg font-mono font-bold text-amber-300 mt-1 block">
            {formatCurrency(totalRetentions)} BYN
          </span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-[#0d0d0e] border border-zinc-900 p-3 rounded-2xl">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск по названию, проекту, заказчику..."
            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-emerald-500"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Project Filter Dropdown */}
          <CustomDropdown
            id="income-project-filter"
            value={selectedProjectFilter}
            options={[
              { value: 'all', label: 'Все проекты' },
              ...projects.map(p => ({
                value: p.id,
                label: p.name,
                icon: <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: p.color || '#10b981' }} />
              }))
            ]}
            onChange={(val) => setSelectedProjectFilter(val)}
            size="sm"
            className="min-w-[170px]"
          />

          {/* Type Filter Buttons */}
          <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
            {(['all', 'advance', 'payment', 'retention', 'other'] as const).map(tKey => (
              <button
                key={tKey}
                type="button"
                onClick={() => setSelectedType(tKey)}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all whitespace-nowrap cursor-pointer ${
                  selectedType === tKey ? 'bg-zinc-800 text-white border border-zinc-700' : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                {tKey === 'all' ? 'Все типы' : INCOME_TYPE_MAP[tKey]?.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Incomes List */}
      {filteredIncomes.length === 0 ? (
        <div className="border border-zinc-900 bg-[#0d0d0e] rounded-2xl p-10 text-center space-y-3">
          <ArrowDownLeft className="w-8 h-8 text-zinc-700 mx-auto" />
          <h4 className="text-sm font-semibold text-zinc-300">Поступления не найдены</h4>
          <p className="text-xs text-zinc-500 max-w-sm mx-auto">
            {searchQuery || selectedType !== 'all' || selectedProjectFilter !== 'all'
              ? 'Попробуйте изменить параметры фильтрации или поисковый запрос.'
              : 'В базе еще нет зафиксированных поступлений и авансов. Добавьте первый платеж для отслеживания баланса проекта.'}
          </p>
          <button
            type="button"
            onClick={() => handleOpenModal()}
            className="px-4 py-2 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 font-bold text-xs rounded-xl inline-flex items-center gap-2 transition-all cursor-pointer mt-2"
          >
            <Plus className="w-4 h-4" />
            <span>Добавить поступление</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredIncomes.map(income => {
            const typeMeta = INCOME_TYPE_MAP[income.income_type] || INCOME_TYPE_MAP.other;
            const proj = projects.find(p => p.id === income.project_id);
            const contractor = contractors.find(c => c.id === income.contractor_id);
            const creator = employees.find(e => e.id === income.created_by);

            return (
              <motion.div
                key={income.id}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-[#0d0d0e] border border-zinc-900 hover:border-zinc-800 rounded-2xl p-4 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 group"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap text-[10px] font-mono">
                    <span className="text-zinc-500 font-bold">{income.date}</span>

                    <span className={`px-2 py-0.5 rounded-lg border flex items-center gap-1 font-semibold ${typeMeta.bg} ${typeMeta.text}`}>
                      <span>{typeMeta.icon}</span>
                      <span>{typeMeta.label}</span>
                    </span>

                    {proj && (
                      <span className="px-2 py-0.5 bg-zinc-950 border border-zinc-800 text-zinc-300 font-bold rounded-lg flex items-center gap-1.5 max-w-[220px] truncate">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: proj.color || '#10b981' }} />
                        <span className="truncate">{proj.name}</span>
                      </span>
                    )}

                    {contractor && (
                      <span className="px-2 py-0.5 bg-zinc-950 border border-zinc-850 text-blue-400 font-medium rounded-lg flex items-center gap-1">
                        <Building2 className="w-3 h-3 text-blue-400" />
                        <span className="truncate">Заказчик: {contractor.name}</span>
                      </span>
                    )}
                  </div>

                  <h4 className="text-sm font-bold text-white break-words">{income.title}</h4>

                  {income.notes && (
                    <p className="text-xs text-zinc-400 italic line-clamp-1">
                      «{income.notes}»
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between md:justify-end gap-4 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-zinc-900">
                  <div className="text-right">
                    <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest block">Сумма поступления</span>
                    <span className="text-base sm:text-lg font-mono font-bold text-emerald-400 whitespace-nowrap">
                      +{formatCurrency(income.amount)} BYN
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleOpenModal(income)}
                      className="p-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white rounded-lg transition-colors cursor-pointer"
                      title="Редактировать"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(income.id, income.title)}
                      className="p-1.5 bg-zinc-900 hover:bg-rose-950/40 text-zinc-400 hover:text-rose-400 rounded-lg transition-colors cursor-pointer"
                      title="Удалить"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md bg-[#0e0e10] border border-zinc-800 rounded-2xl shadow-2xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-zinc-900 pb-3">
                <div className="flex items-center gap-2">
                  <ArrowDownLeft className="w-5 h-5 text-emerald-400" />
                  <h3 className="text-base font-bold text-white">
                    {editingIncome ? 'Редактировать поступление' : 'Внести поступление / Аванс'}
                  </h3>
                </div>
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="text-zinc-500 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {formError && (
                <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-400 text-xs flex items-center gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span className="flex-1 font-medium">{formError}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                {/* Project Selection */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold text-emerald-400 uppercase tracking-widest block">
                    Проект / Объект *
                  </label>
                  <CustomDropdown
                    id="income-form-project"
                    value={formProjectId}
                    options={projects.map(p => ({
                      value: p.id,
                      label: p.name,
                      icon: <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color || '#10b981' }} />
                    }))}
                    onChange={(val) => setFormProjectId(val)}
                    size="md"
                    className="w-full"
                  />
                </div>

                {/* Amount */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                    Сумма поступления (BYN) *
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      value={formAmount}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '' || /^[0-9\s]*[.,]?[0-9]*$/.test(val)) {
                          setFormAmount(val);
                        }
                      }}
                      placeholder="Например: 5000 или 1250.50"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-3.5 pr-14 py-2.5 text-sm font-mono font-bold text-emerald-400 placeholder-zinc-600 focus:outline-none focus:border-emerald-500"
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 font-mono font-bold text-xs">BYN</span>
                  </div>
                </div>

                {/* Income Type */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                    Тип платежа
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['advance', 'payment', 'retention', 'other'] as const).map(tKey => {
                      const m = INCOME_TYPE_MAP[tKey];
                      return (
                        <button
                          key={tKey}
                          type="button"
                          onClick={() => setFormIncomeType(tKey)}
                          className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all flex items-center gap-2 ${
                            formIncomeType === tKey
                              ? `${m.bg} ring-1 ring-emerald-500/40 text-white font-bold`
                              : 'bg-zinc-950 border-zinc-850 text-zinc-400 hover:border-zinc-700'
                          }`}
                        >
                          <span>{m.icon}</span>
                          <span className="text-xs">{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Purpose / Title */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                    Назначение платежа
                  </label>
                  <input
                    type="text"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="Например: Аванс на закупку фасадных панелей по договору №14"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                {/* Date & Customer */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                      Дата платежа
                    </label>
                    <input
                      type="date"
                      value={formDate}
                      onChange={(e) => setFormDate(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                      Заказчик / Плательщик
                    </label>
                    <CustomDropdown
                      id="income-form-contractor"
                      value={formContractorId}
                      options={[
                        { value: '', label: 'Не указан' },
                        ...contractors.map(c => ({
                          value: c.id,
                          label: c.name,
                          icon: <Building2 className="w-3 h-3 text-zinc-400 shrink-0" />
                        }))
                      ]}
                      onChange={(val) => setFormContractorId(val)}
                      size="md"
                      className="w-full"
                    />
                  </div>
                </div>

                {/* Notes */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                    Примечания
                  </label>
                  <textarea
                    rows={2}
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Номер платежного поручения, банк, детали..."
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-2.5 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-emerald-500 resize-none"
                  />
                </div>

                <div className="pt-3 border-t border-zinc-900 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs font-bold rounded-xl cursor-pointer"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-bold text-xs rounded-xl shadow-[0_0_12px_rgba(16,185,129,0.3)] cursor-pointer flex items-center gap-2"
                  >
                    {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin text-black" />}
                    <span>{editingIncome ? 'Сохранить изменения' : 'Внести платеж'}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
