import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Building2, Plus, Search, Phone, Mail, User, Trash2, Edit3, X, 
  CheckCircle2, Briefcase, FileText, ArrowUpRight, Filter, Loader2, ShieldCheck
} from 'lucide-react';
import { Contractor, ContractorType, Organization, SupabaseConfig } from '../types';
import { addContractor, updateContractor, deleteContractor, showAppNotification } from '../lib/db';
import CustomDropdown from './CustomDropdown';

interface ContractorsSectionProps {
  contractors: Contractor[];
  organizations: Organization[];
  selectedOrgId: string;
  config: SupabaseConfig | null;
  onRefresh: () => void | Promise<any>;
  onToast?: (type: 'success' | 'error', text: string) => void;
}

const TYPE_CONFIG: Record<ContractorType, { label: string; icon: string; bg: string; text: string }> = {
  customer: { label: 'Заказчик', icon: '🏛️', bg: 'bg-emerald-500/10 border-emerald-500/30', text: 'text-emerald-400' },
  client: { label: 'Заказчик / Клиент', icon: '🏛️', bg: 'bg-emerald-500/10 border-emerald-500/30', text: 'text-emerald-400' },
  subcontractor: { label: 'Субподрядчик', icon: '👷', bg: 'bg-blue-500/10 border-blue-500/30', text: 'text-blue-400' },
  supplier: { label: 'Поставщик', icon: '🚛', bg: 'bg-amber-500/10 border-amber-500/30', text: 'text-amber-400' },
  other: { label: 'Партнер / Другое', icon: '🤝', bg: 'bg-purple-500/10 border-purple-500/30', text: 'text-purple-400' },
};

export default function ContractorsSection({
  contractors,
  organizations,
  selectedOrgId,
  config,
  onRefresh,
  onToast,
}: ContractorsSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<string>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingContractor, setEditingContractor] = useState<Contractor | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form state
  const [formName, setFormName] = useState('');
  const [formType, setFormType] = useState<ContractorType>('subcontractor');
  const [formInn, setFormInn] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formContactPerson, setFormContactPerson] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formOrgId, setFormOrgId] = useState(selectedOrgId !== 'all' ? selectedOrgId : organizations[0]?.id || '');

  // Scope contractors by organization
  const scopedContractors = contractors.filter(c => {
    if (selectedOrgId === 'all') return true;
    return !c.organization_id || c.organization_id === selectedOrgId;
  });

  // Filter contractors
  const filteredContractors = scopedContractors.filter(c => {
    if (selectedType !== 'all' && c.type !== selectedType) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchName = c.name.toLowerCase().includes(q);
      const matchPerson = c.contact_person?.toLowerCase().includes(q) || false;
      const matchInn = c.inn?.toLowerCase().includes(q) || false;
      const matchPhone = c.phone?.toLowerCase().includes(q) || false;
      const matchNotes = c.notes?.toLowerCase().includes(q) || false;
      if (!matchName && !matchPerson && !matchInn && !matchPhone && !matchNotes) return false;
    }
    return true;
  });

  // Counts
  const countCustomers = scopedContractors.filter(c => c.type === 'customer').length;
  const countSubcontractors = scopedContractors.filter(c => c.type === 'subcontractor').length;
  const countSuppliers = scopedContractors.filter(c => c.type === 'supplier').length;

  const handleOpenModal = (item?: Contractor) => {
    if (item) {
      setEditingContractor(item);
      setFormName(item.name);
      setFormType(item.type);
      setFormInn(item.inn || '');
      setFormPhone(item.phone || '');
      setFormEmail(item.email || '');
      setFormContactPerson(item.contact_person || '');
      setFormNotes(item.notes || '');
      setFormOrgId(item.organization_id || (selectedOrgId !== 'all' ? selectedOrgId : organizations[0]?.id || ''));
    } else {
      setEditingContractor(null);
      setFormName('');
      setFormType('subcontractor');
      setFormInn('');
      setFormPhone('');
      setFormEmail('');
      setFormContactPerson('');
      setFormNotes('');
      setFormOrgId(selectedOrgId !== 'all' ? selectedOrgId : organizations[0]?.id || '');
    }
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      alert('Укажите наименование контрагента.');
      return;
    }

    setIsSubmitting(true);
    try {
      const isUuid = (val?: string) => Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

      if (editingContractor) {
        await updateContractor(config, editingContractor.id, {
          name: formName.trim(),
          type: formType,
          inn: formInn.trim() || undefined,
          phone: formPhone.trim() || undefined,
          email: formEmail.trim() || undefined,
          contact_person: formContactPerson.trim() || undefined,
          notes: formNotes.trim() || undefined,
          organization_id: isUuid(formOrgId) ? formOrgId : undefined,
        });
      } else {
        await addContractor(config, {
          name: formName.trim(),
          type: formType,
          inn: formInn.trim() || undefined,
          phone: formPhone.trim() || undefined,
          email: formEmail.trim() || undefined,
          contact_person: formContactPerson.trim() || undefined,
          notes: formNotes.trim() || undefined,
          organization_id: isUuid(formOrgId) ? formOrgId : undefined,
        });
      }
      // 1) Очищай и закрывай форму/модальное окно
      setIsModalOpen(false);
      setEditingContractor(null);
      setFormName('');
      setFormInn('');
      setFormPhone('');
      setFormEmail('');
      setFormContactPerson('');
      setFormNotes('');

      // 2) СРАЗУ вызывай соответствующие функции повторной загрузки данных
      await onRefresh();

      // 3) Покажи Toast/Уведомление «Запись успешно сохранена»
      showAppNotification('success', 'Запись успешно сохранена');
      if (onToast) onToast('success', 'Запись успешно сохранена');
    } catch (err: any) {
      console.error('Ошибка при сохранении контрагента (handleSubmit):', err);
      const errMsg = err?.message || err?.details || String(err);
      alert(`Ошибка при сохранении контрагента: ${errMsg}`);
      showAppNotification('error', `Ошибка: ${errMsg}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!window.confirm(`Вы уверены, что хотите удалить контрагента «${name}»?`)) return;
    try {
      await deleteContractor(config, id);
      await onRefresh();
      showAppNotification('success', 'Контрагент успешно удален');
      if (onToast) onToast('success', 'Контрагент успешно удален');
    } catch (err) {
      console.error('Failed to delete contractor:', err);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Banner & Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#0d0d0e] border border-zinc-900 rounded-2xl p-4 sm:p-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-blue-500/10 border border-blue-500/20 text-blue-400 rounded-xl">
              <Building2 className="w-5 h-5" />
            </span>
            <h3 className="text-base font-bold text-white tracking-tight">Справочник контрагентов</h3>
            <span className="px-2 py-0.5 bg-blue-500/10 border border-blue-500/20 text-blue-400 text-[10px] font-mono font-bold rounded-full">
              {scopedContractors.length} партнеров
            </span>
          </div>
          <p className="text-xs text-zinc-400 mt-1 max-w-xl">
            Единый реестр заказчиков, субподрядных бригад и поставщиков материалов для быстрого учета платежей и расходов.
          </p>
        </div>

        <button
          type="button"
          onClick={() => handleOpenModal()}
          className="px-4 py-2.5 bg-blue-500 hover:bg-blue-400 text-white font-bold text-xs rounded-xl shadow-[0_0_15px_rgba(59,130,246,0.3)] flex items-center justify-center gap-2 transition-all cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>Добавить контрагента</span>
        </button>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div 
          onClick={() => setSelectedType('all')}
          className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
            selectedType === 'all' ? 'bg-zinc-900/90 border-zinc-700' : 'bg-zinc-950/40 border-zinc-900 hover:border-zinc-800'
          }`}
        >
          <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest block font-bold">Всего</span>
          <span className="text-lg font-mono font-bold text-white mt-1 block">{scopedContractors.length}</span>
        </div>

        <div 
          onClick={() => setSelectedType('customer')}
          className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
            selectedType === 'customer' ? 'bg-emerald-950/40 border-emerald-500/50' : 'bg-zinc-950/40 border-zinc-900 hover:border-emerald-500/30'
          }`}
        >
          <span className="text-[10px] font-mono text-emerald-400 uppercase tracking-widest block font-bold">Заказчики</span>
          <span className="text-lg font-mono font-bold text-emerald-300 mt-1 block">{countCustomers}</span>
        </div>

        <div 
          onClick={() => setSelectedType('subcontractor')}
          className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
            selectedType === 'subcontractor' ? 'bg-blue-950/40 border-blue-500/50' : 'bg-zinc-950/40 border-zinc-900 hover:border-blue-500/30'
          }`}
        >
          <span className="text-[10px] font-mono text-blue-400 uppercase tracking-widest block font-bold">Субподрядчики</span>
          <span className="text-lg font-mono font-bold text-blue-300 mt-1 block">{countSubcontractors}</span>
        </div>

        <div 
          onClick={() => setSelectedType('supplier')}
          className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
            selectedType === 'supplier' ? 'bg-amber-950/40 border-amber-500/50' : 'bg-zinc-950/40 border-zinc-900 hover:border-amber-500/30'
          }`}
        >
          <span className="text-[10px] font-mono text-amber-400 uppercase tracking-widest block font-bold">Поставщики</span>
          <span className="text-lg font-mono font-bold text-amber-300 mt-1 block">{countSuppliers}</span>
        </div>
      </div>

      {/* Filter and Search */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-[#0d0d0e] border border-zinc-900 p-3 rounded-2xl">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск по названию, контактному лицу, ИНН, телефону..."
            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {(['all', 'customer', 'subcontractor', 'supplier', 'other'] as const).map(typeKey => (
            <button
              key={typeKey}
              type="button"
              onClick={() => setSelectedType(typeKey)}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all whitespace-nowrap cursor-pointer ${
                selectedType === typeKey ? 'bg-zinc-800 text-white border border-zinc-700' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {typeKey === 'all' ? 'Все типы' : TYPE_CONFIG[typeKey]?.label}
            </button>
          ))}
        </div>
      </div>

      {/* Contractors Grid / List */}
      {filteredContractors.length === 0 ? (
        <div className="border border-zinc-900 bg-[#0d0d0e] rounded-2xl p-10 text-center space-y-3">
          <Building2 className="w-8 h-8 text-zinc-700 mx-auto" />
          <h4 className="text-sm font-semibold text-zinc-300">Контрагенты не найдены</h4>
          <p className="text-xs text-zinc-500 max-w-sm mx-auto">
            {searchQuery || selectedType !== 'all'
              ? 'Попробуйте изменить поисковый запрос или фильтр по типу контрагента.'
              : 'В базе еще нет добавленных контрагентов. Добавьте заказчиков или субподрядчиков для удобной привязки к финансам.'}
          </p>
          <button
            type="button"
            onClick={() => handleOpenModal()}
            className="px-4 py-2 bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 border border-blue-500/20 font-bold text-xs rounded-xl inline-flex items-center gap-2 transition-all cursor-pointer mt-2"
          >
            <Plus className="w-4 h-4" />
            <span>Добавить контрагента</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredContractors.map(contractor => {
            const meta = TYPE_CONFIG[contractor.type] || TYPE_CONFIG.other;
            const org = organizations.find(o => o.id === contractor.organization_id);

            return (
              <motion.div
                key={contractor.id}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-[#0d0d0e] border border-zinc-900 hover:border-zinc-800 rounded-2xl p-4 transition-all flex flex-col justify-between gap-3 group"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`px-2 py-0.5 rounded-lg border text-[10px] font-mono font-bold flex items-center gap-1 ${meta.bg} ${meta.text}`}>
                          <span>{meta.icon}</span>
                          <span>{meta.label}</span>
                        </span>
                        {contractor.inn && (
                          <span className="px-2 py-0.5 bg-zinc-950 border border-zinc-800 text-[10px] font-mono text-zinc-400 rounded-lg">
                            ИНН: {contractor.inn}
                          </span>
                        )}
                        {org && (
                          <span className="px-2 py-0.5 bg-zinc-950 border border-zinc-850 text-[10px] font-mono text-zinc-500 rounded-lg">
                            {org.name}
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-bold text-white mt-1.5 truncate">{contractor.name}</h4>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 opacity-80 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => handleOpenModal(contractor)}
                        className="p-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white rounded-lg transition-colors cursor-pointer"
                        title="Редактировать"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(contractor.id, contractor.name)}
                        className="p-1.5 bg-zinc-900 hover:bg-rose-950/40 text-zinc-400 hover:text-rose-400 rounded-lg transition-colors cursor-pointer"
                        title="Удалить"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Details */}
                  <div className="space-y-1 pt-1 text-xs text-zinc-400">
                    {contractor.contact_person && (
                      <div className="flex items-center gap-2">
                        <User className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                        <span className="text-zinc-300 font-medium truncate">{contractor.contact_person}</span>
                      </div>
                    )}
                    {contractor.phone && (
                      <div className="flex items-center gap-2">
                        <Phone className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                        <a href={`tel:${contractor.phone}`} className="text-blue-400 hover:underline">
                          {contractor.phone}
                        </a>
                      </div>
                    )}
                    {contractor.email && (
                      <div className="flex items-center gap-2">
                        <Mail className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                        <a href={`mailto:${contractor.email}`} className="text-zinc-300 hover:underline truncate">
                          {contractor.email}
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Contractor Modal */}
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
                  <Building2 className="w-5 h-5 text-blue-400" />
                  <h3 className="text-base font-bold text-white">
                    {editingContractor ? 'Редактировать контрагента' : 'Новый контрагент'}
                  </h3>
                </div>
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="text-zinc-500 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                    Наименование организации / ФИО подрядчика *
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Например: ООО «СтройМонтаж-24» или Бригада Алексея"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                    Тип контрагента
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['customer', 'subcontractor', 'supplier', 'other'] as const).map((tKey) => {
                      const m = TYPE_CONFIG[tKey];
                      return (
                        <button
                          key={tKey}
                          type="button"
                          onClick={() => setFormType(tKey)}
                          className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all flex items-center gap-2 ${
                            formType === tKey
                              ? `${m.bg} ring-1 ring-blue-500/40 text-white font-bold`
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

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                      ИНН / УНП
                    </label>
                    <input
                      type="text"
                      value={formInn}
                      onChange={(e) => setFormInn(e.target.value)}
                      placeholder="9-12 цифр"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-blue-500 font-mono"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                      Контактное лицо
                    </label>
                    <input
                      type="text"
                      value={formContactPerson}
                      onChange={(e) => setFormContactPerson(e.target.value)}
                      placeholder="Имя представителя"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                      Телефон
                    </label>
                    <input
                      type="tel"
                      value={formPhone}
                      onChange={(e) => setFormPhone(e.target.value)}
                      placeholder="+375 29 000-00-00"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                      Email
                    </label>
                    <input
                      type="email"
                      value={formEmail}
                      onChange={(e) => setFormEmail(e.target.value)}
                      placeholder="partner@company.by"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                    Примечания / Заметки
                  </label>
                  <textarea
                    rows={2}
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Банковские реквизиты, условия работы, комментарии..."
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-blue-500 resize-none"
                  />
                </div>

                {organizations.length > 1 && (
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                      Организация
                    </label>
                    <CustomDropdown
                      id="contractor-org-select"
                      value={formOrgId}
                      options={organizations.map(o => ({
                        value: o.id,
                        label: o.name,
                        icon: <Building2 className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      }))}
                      onChange={(val) => setFormOrgId(val)}
                      size="md"
                      className="w-full"
                    />
                  </div>
                )}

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
                    className="px-5 py-2 bg-blue-500 hover:bg-blue-400 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-[0_0_12px_rgba(59,130,246,0.3)] cursor-pointer flex items-center gap-2"
                  >
                    {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />}
                    <span>{editingContractor ? 'Сохранить изменения' : 'Добавить контрагента'}</span>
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
