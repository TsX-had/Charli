import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, FolderPlus, Folder, Trash2, Edit3, Plus, ShieldCheck, Building2, Layers, Check, Users } from 'lucide-react';
import { Project, Organization, Employee, getRoleLabel, getProjectOwnerId } from '../types';

interface ProjectManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: Project[];
  organizations: Organization[];
  employees?: Employee[];
  currentEmployeeId?: string;
  selectedOrgId: string;
  onAddProject: (project: Omit<Project, 'id' | 'created_at'>) => Promise<Project>;
  onDeleteProject: (projectId: string) => Promise<void>;
}

const COLOR_OPTIONS = [
  { hex: '#3b82f6', label: 'Синий (IT/Разработка)' },
  { hex: '#10b981', label: 'Изумрудный (Финансы/Маркетинг)' },
  { hex: '#f59e0b', label: 'Янтарный (Строительство)' },
  { hex: '#ef4444', label: 'Красный (Критичный/Ремонт)' },
  { hex: '#8b5cf6', label: 'Фиолетовый (Продукт/Дизайн)' },
  { hex: '#ec4899', label: 'Розовый (Особый)' },
  { hex: '#06b6d4', label: 'Бирюзовый (Инфраструктура)' },
  { hex: '#6366f1', label: 'Индиго (Сервис/Поддержка)' },
];

export default function ProjectManagerModal({
  isOpen,
  onClose,
  projects,
  organizations,
  employees = [],
  currentEmployeeId,
  selectedOrgId,
  onAddProject,
  onDeleteProject
}: ProjectManagerModalProps) {
  const [isAdding, setIsAdding] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<'it' | 'construction' | 'general'>('construction');
  const [color, setColor] = useState('#f59e0b');
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [targetOrgId, setTargetOrgId] = useState(selectedOrgId !== 'all' ? selectedOrgId : (organizations[0]?.id || ''));
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const currentUser = employees.find(e => e.id === currentEmployeeId);
  const isCurrentUserAdmin = currentUser?.role === 'owner' || currentUser?.role === 'admin';

  const currentOrgProjects = projects.filter(p => {
    if (selectedOrgId === 'all') return true;
    return p.organization_id === selectedOrgId;
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setLoading(true);
    try {
      await onAddProject({
        organization_id: targetOrgId,
        name: name.trim(),
        description: description.trim(),
        category,
        color,
        member_ids: memberIds
      });
      setName('');
      setDescription('');
      setMemberIds([]);
      setIsAdding(false);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/85 backdrop-blur-md animate-fade-in overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="bg-[#09090b] border border-zinc-800/80 rounded-t-3xl sm:rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl flex flex-col max-h-[92dvh] sm:max-h-[85vh] my-0 sm:my-auto"
        >
          {/* Header - Sticky */}
          <div className="sticky top-0 z-30 px-4 py-3 sm:px-6 sm:py-4 border-b border-zinc-900 flex items-center justify-between bg-zinc-950/95 backdrop-blur-md shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-400 shrink-0">
                <Layers className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-display font-bold text-zinc-100 truncate">Управление проектами</h2>
                <p className="text-[11px] text-zinc-500 font-mono truncate">Группировка задач и учет расходов по контекстам</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center bg-zinc-900/80 text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800 rounded-xl border border-zinc-800 transition-colors cursor-pointer shrink-0"
              title="Закрыть"
            >
              <X className="w-5 h-5 text-zinc-200" />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 overflow-y-auto space-y-6 flex-1 custom-scrollbar">
            
            {/* Top Bar / Add Button */}
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-zinc-400 font-mono">
                Всего проектов ({currentOrgProjects.length})
              </p>
              {!isAdding && (
                <button
                  onClick={() => setIsAdding(true)}
                  className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-semibold rounded-xl transition-all shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Новый проект</span>
                </button>
              )}
            </div>

            {/* Form to Add New Project */}
            {isAdding && (
              <motion.form
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                onSubmit={handleSubmit}
                className="p-4 bg-zinc-950/80 border border-emerald-500/30 rounded-xl space-y-4"
              >
                <div className="flex items-center justify-between border-b border-zinc-900 pb-2">
                  <span className="text-xs font-bold text-emerald-400 font-mono flex items-center gap-1.5">
                    <FolderPlus className="w-4 h-4" /> Создание нового проекта
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsAdding(false)}
                    className="text-xs text-zinc-500 hover:text-zinc-300 cursor-pointer"
                  >
                    Отмена
                  </button>
                </div>

                <div className="space-y-3">
                  {/* Organization Selector */}
                  {organizations.length > 1 && (
                    <div>
                      <label className="block text-[11px] text-zinc-400 font-mono mb-1">Организация</label>
                      <select
                        value={targetOrgId}
                        onChange={(e) => setTargetOrgId(e.target.value)}
                        className="w-full bg-[#09090b] border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-emerald-500"
                      >
                        {organizations.map(o => (
                          <option key={o.id} value={o.id} className="bg-zinc-950 text-zinc-200">
                            {o.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Name */}
                  <div>
                    <label className="block text-[11px] text-zinc-400 font-mono mb-1">
                      Название проекта <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Например: Мобильное приложение или ЖК 'Панорама'"
                      className="w-full bg-[#09090b] border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-emerald-500"
                      required
                    />
                  </div>

                  {/* Description */}
                  <div>
                    <label className="block text-[11px] text-zinc-400 font-mono mb-1">Описание / Задачи контекста</label>
                    <textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      rows={2}
                      placeholder="Краткое описание целей и процессов проекта..."
                      className="w-full bg-[#09090b] border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  {/* Category & Color */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-zinc-400 font-mono mb-1">Сфера / Направление</label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value as any)}
                        className="w-full bg-[#09090b] border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                      >
                        <option value="construction" className="bg-zinc-950 text-zinc-200">🏗️ Строительство / Объекты</option>
                        <option value="it" className="bg-zinc-950 text-zinc-200">💻 IT-продукт / Софт</option>
                        <option value="general" className="bg-zinc-950 text-zinc-200">⚙️ Общий проект</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] text-zinc-400 font-mono mb-1">Цветовой маркер</label>
                      <div className="flex items-center gap-1.5 py-1">
                        {COLOR_OPTIONS.map((c) => (
                          <button
                            key={c.hex}
                            type="button"
                            onClick={() => setColor(c.hex)}
                            className={`w-6 h-6 rounded-full border flex items-center justify-center transition-transform cursor-pointer ${
                              color === c.hex ? 'scale-125 border-white shadow-lg' : 'border-transparent hover:scale-110'
                            }`}
                            style={{ backgroundColor: c.hex }}
                            title={c.label}
                          >
                            {color === c.hex && <Check className="w-3 h-3 text-black font-bold" />}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Employee Access Selection */}
                  {employees.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-zinc-900">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Доступ к проекту</span>
                        </label>
                        {employees.filter(e => e.id !== currentEmployeeId).length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const otherIds = employees.filter(e => e.id !== currentEmployeeId).map(e => e.id);
                              const allOtherSelected = otherIds.length > 0 && otherIds.every(id => memberIds.includes(id));
                              if (allOtherSelected) {
                                setMemberIds(prev => prev.filter(id => !otherIds.includes(id)));
                              } else {
                                setMemberIds(prev => Array.from(new Set([...prev, ...otherIds])));
                              }
                            }}
                            className="text-[10px] text-emerald-400 hover:text-emerald-300 font-mono underline cursor-pointer"
                          >
                            {employees.filter(e => e.id !== currentEmployeeId).every(e => memberIds.includes(e.id)) && employees.filter(e => e.id !== currentEmployeeId).length > 0
                              ? 'Снять выбор' 
                              : 'Выбрать всех'}
                          </button>
                        )}
                      </div>

                      <p className="text-[10px] text-zinc-400 leading-relaxed font-mono">
                        Участники, отмеченные здесь, получат доступ к проекту. Вы, как создатель, будете добавлены автоматически. Администраторы и владельцы организации всегда видят все проекты.
                      </p>

                      {/* Creator Line (Always Included) */}
                      {(() => {
                        const creator = employees.find(e => e.id === currentEmployeeId);
                        return creator ? (
                          <div className="p-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 flex items-center justify-between">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-semibold truncate text-zinc-100 text-xs">{creator.full_name}</span>
                              <span className="px-1.5 py-0.2 bg-emerald-500/20 text-emerald-300 text-[9px] font-bold rounded">
                                Вы (создатель, добавляется автоматически)
                              </span>
                            </div>
                            <div className="w-3.5 h-3.5 rounded bg-emerald-500 flex items-center justify-center shrink-0">
                              <Check className="w-2.5 h-2.5 text-black font-bold" />
                            </div>
                          </div>
                        ) : null;
                      })()}

                      <div className="bg-[#09090b] border border-zinc-800 rounded-xl p-2 max-h-36 overflow-y-auto space-y-1 scrollbar-none">
                        {employees.filter(e => e.id !== currentEmployeeId).length === 0 ? (
                          <p className="text-xs text-zinc-600 italic py-2 text-center">
                            Других сотрудников в организации пока нет.
                          </p>
                        ) : (
                          employees
                            .filter(e => e.id !== currentEmployeeId)
                            .map(emp => {
                              const isSelected = memberIds.includes(emp.id);
                              return (
                                <button
                                  key={emp.id}
                                  type="button"
                                  onClick={() => {
                                    if (isSelected) {
                                      setMemberIds(prev => prev.filter(id => id !== emp.id));
                                    } else {
                                      setMemberIds(prev => [...prev, emp.id]);
                                    }
                                  }}
                                  className={`w-full text-left p-1.5 rounded-lg text-xs flex items-center justify-between transition-all border cursor-pointer ${
                                    isSelected
                                      ? 'bg-emerald-500/10 border-emerald-500/40 text-white'
                                      : 'bg-zinc-950/40 border-zinc-850 text-zinc-400 hover:bg-zinc-900'
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="font-medium truncate text-zinc-200 text-xs">{emp.full_name}</span>
                                    <span className="text-[9px] text-zinc-500 font-mono">({getRoleLabel(emp.role)})</span>
                                  </div>
                                  <div className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                                    isSelected ? 'bg-emerald-500 border-emerald-400 text-black' : 'border-zinc-700 bg-zinc-900'
                                  }`}>
                                    {isSelected && <Check className="w-2.5 h-2.5 text-black font-bold" />}
                                  </div>
                                </button>
                              );
                            })
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-900">
                  <button
                    type="button"
                    onClick={() => setIsAdding(false)}
                    className="px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    disabled={loading || !name.trim()}
                    className="px-4 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold rounded-xl transition-all shadow-md cursor-pointer disabled:opacity-50"
                  >
                    {loading ? 'Сохранение...' : 'Создать проект'}
                  </button>
                </div>
              </motion.form>
            )}

            {/* List of Existing Projects */}
            <div className="space-y-3">
              {currentOrgProjects.length === 0 ? (
                <div className="text-center py-10 border border-dashed border-zinc-850 rounded-2xl p-6 bg-zinc-950/30">
                  <Folder className="w-10 h-10 text-zinc-700 mx-auto mb-2" />
                  <p className="text-xs text-zinc-400 font-medium">Проекты еще не созданы</p>
                  <p className="text-[11px] text-zinc-600 font-mono mt-1">
                    Создайте проекты, чтобы группировать задачи и привязывать расходы по фирмам
                  </p>
                </div>
              ) : (
                currentOrgProjects.map((proj) => {
                  const org = organizations.find(o => o.id === proj.organization_id);
                  return (
                    <div
                      key={proj.id}
                      className="p-4 bg-zinc-950/80 border border-zinc-850 hover:border-zinc-700 rounded-2xl flex items-center justify-between gap-4 transition-all group"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className="w-3.5 h-3.5 rounded-full mt-1 shrink-0 border border-white/20 shadow-sm"
                          style={{ backgroundColor: proj.color || '#3b82f6' }}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-xs font-bold text-zinc-200 group-hover:text-white truncate">
                              {proj.name}
                            </h3>
                            {proj.category === 'construction' && (
                              <span className="text-[9px] bg-amber-500/10 text-amber-400 border border-amber-500/20 px-1.5 py-0.2 rounded-full font-mono">
                                🏗️ Строительство
                              </span>
                            )}
                            {proj.category === 'it' && (
                              <span className="text-[9px] bg-blue-500/10 text-blue-400 border border-blue-500/20 px-1.5 py-0.2 rounded-full font-mono">
                                💻 IT
                              </span>
                            )}
                          </div>
                          {proj.description && (
                            <p className="text-[11px] text-zinc-500 mt-1 line-clamp-2">
                              {proj.description}
                            </p>
                          )}
                          {org && (
                            <p className="text-[10px] text-zinc-650 font-mono mt-1.5 flex items-center gap-1">
                              <Building2 className="w-3 h-3 text-zinc-600" />
                              <span>{org.name}</span>
                            </p>
                          )}
                        </div>
                      </div>

                      {isCurrentUserAdmin && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={() => onDeleteProject(proj.id)}
                            className="p-1.5 text-zinc-600 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer opacity-80 group-hover:opacity-100"
                            title="Удалить проект"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

          </div>

          {/* Footer */}
          <div className="p-4 border-t border-zinc-900 bg-zinc-950/60 flex items-center justify-between text-[11px] font-mono text-zinc-500">
            <span>Проекты автоматически фильтруют доску и расходы</span>
            <button
              onClick={onClose}
              className="px-4 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 rounded-xl transition-colors cursor-pointer font-sans text-xs"
            >
              Закрыть
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
