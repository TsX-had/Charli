import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Crown, Shield, User, UserPlus, LogOut, Check, RefreshCw, Key, Sparkles, Send, Lock } from 'lucide-react';
import { Employee, EmployeeRole, SupabaseConfig } from '../types';
import TelegramNotificationSettingsCard from './TelegramNotificationSettingsCard';

interface ProfileSwitcherModalProps {
  isOpen: boolean;
  onClose: () => void;
  employees: Employee[];
  currentEmployeeId: string;
  isAdmin?: boolean;
  onSelectEmployee: (id: string) => void;
  onAddEmployee: (employee: Omit<Employee, 'id' | 'created_at'>) => Promise<Employee>;
  onPurgeSession: () => void;
  tgUser: any;
  config?: SupabaseConfig | null;
  isOnline?: boolean;
}

export const ProfileSwitcherModal: React.FC<ProfileSwitcherModalProps> = ({
  isOpen,
  onClose,
  employees,
  currentEmployeeId,
  isAdmin = false,
  onSelectEmployee,
  onAddEmployee,
  onPurgeSession,
  tgUser,
  config,
  isOnline = true,
}) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newTgUsername, setNewTgUsername] = useState('');
  const [newTgId, setNewTgId] = useState('');
  const [newRole, setNewRole] = useState<EmployeeRole>('employee');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  if (!isOpen) return null;

  const currentEmp = employees.find(e => e.id === currentEmployeeId) || employees[0];

  const filteredEmployees = employees.filter(e => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      e.full_name?.toLowerCase().includes(q) ||
      e.tg_username?.toLowerCase().includes(q) ||
      e.role?.toLowerCase().includes(q)
    );
  });

  const handleCreateAndSwitch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFullName.trim()) return;

    setIsSubmitting(true);
    try {
      const cleanTgUsername = newTgUsername.replace(/^@/, '').trim();
      const created = await onAddEmployee({
        full_name: newFullName.trim(),
        tg_username: cleanTgUsername,
        tg_id: newTgId.trim() || undefined,
        role: newRole,
        avatar_url: cleanTgUsername
          ? `https://t.me/i/userpic/320/${cleanTgUsername}.jpg`
          : `https://ui-avatars.com/api/?name=${encodeURIComponent(newFullName)}&background=10b981&color=fff&bold=true`
      });

      if (created && created.id) {
        onSelectEmployee(created.id);
        setNewFullName('');
        setNewTgUsername('');
        setNewTgId('');
        setShowAddForm(false);
        onClose();
      }
    } catch (err) {
      console.error('Failed to create profile', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const getRoleBadge = (role: EmployeeRole) => {
    switch (role) {
      case 'owner':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20">
            <Crown className="w-3 h-3 text-amber-400 shrink-0" />
            Владелец
          </span>
        );
      case 'admin':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-blue-500/10 text-blue-400 border border-blue-500/20">
            <Shield className="w-3 h-3 text-blue-400 shrink-0" />
            Админ
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-zinc-800 text-zinc-300 border border-zinc-700">
            <User className="w-3 h-3 text-zinc-400 shrink-0" />
            Сотрудник
          </span>
        );
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="relative w-full max-w-lg bg-[#0a0a0c] border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        >
          {/* Modal Header */}
          <div className="flex items-center justify-between p-4 border-b border-zinc-850 bg-zinc-950/60">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                <Key className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-zinc-100 flex items-center gap-2">
                  Идентификация и Сессия
                  <span className="px-1.5 py-0.5 text-[9px] font-mono uppercase rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    Zero-Trust
                  </span>
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Управление активным профилем и переключение сотрудников
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-4 space-y-4 overflow-y-auto custom-scrollbar flex-1">
            {/* Active User Highlight Box */}
            <div className="p-3.5 rounded-xl bg-zinc-900/80 border border-emerald-500/30 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/5 rounded-full blur-xl pointer-events-none" />
              <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400 mb-2 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Текущий активный профиль:
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative shrink-0">
                    <img
                      src={currentEmp?.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(currentEmp?.full_name || 'User')}`}
                      alt={currentEmp?.full_name}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-xl object-cover border border-zinc-700"
                    />
                    <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 bg-emerald-500 border-2 border-zinc-900 rounded-full" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-zinc-100 truncate flex items-center gap-1.5">
                      {currentEmp?.full_name || 'Не авторизован'}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      {currentEmp && getRoleBadge(currentEmp.role)}
                      {currentEmp?.tg_username && (
                        <span className="text-[11px] font-mono text-zinc-400">
                          @{currentEmp.tg_username}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  {tgUser ? (
                    <span className="px-2 py-1 rounded text-[10px] font-mono bg-blue-500/10 text-blue-400 border border-blue-500/20 block">
                      Telegram Auth
                    </span>
                  ) : (
                    <span className="px-2 py-1 rounded text-[10px] font-mono bg-zinc-800 text-zinc-400 block">
                      Web Session
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Telegram WebApp Identity info notice */}
            {tgUser && (
              <div className="p-2.5 rounded-lg bg-blue-950/20 border border-blue-800/30 text-[11px] text-blue-300 flex items-center gap-2">
                <Send className="w-4 h-4 text-blue-400 shrink-0" />
                <span>
                  Обнаружена авторизация Telegram (ID: <strong className="font-mono">{tgUser.id}</strong>
                  {tgUser.username ? `, @${tgUser.username}` : ''}).
                </span>
              </div>
            )}

            {/* Telegram Notification Settings Block */}
            {currentEmp && (
              <TelegramNotificationSettingsCard
                userId={currentEmp.id}
                config={config || null}
                isOnline={isOnline}
              />
            )}

            {/* Profile List Section */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-mono font-bold uppercase tracking-wider text-zinc-400">
                  Список профилей ({employees.length})
                </label>
                {isAdmin ? (
                  <button
                    type="button"
                    onClick={() => setShowAddForm(!showAddForm)}
                    className="text-xs text-emerald-400 hover:text-emerald-300 font-mono font-bold flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    {showAddForm ? 'Отмена' : '+ Новый профиль'}
                  </button>
                ) : (
                  <span className="text-[10px] font-mono text-zinc-500 flex items-center gap-1 bg-zinc-900 px-2 py-0.5 rounded border border-zinc-800">
                    <Lock className="w-3 h-3 text-amber-400" />
                    Смена заблокирована
                  </span>
                )}
              </div>

              <div className="p-2.5 mb-2.5 rounded-xl bg-amber-950/20 border border-amber-500/20 text-[11px] text-amber-300 flex items-start gap-2">
                <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Смена активного профиля и имперсонация полностью заблокированы правилами безопасности. Каждый сотрудник авторизован под своей личной учётной записью.
                </span>
              </div>

              {/* Add New Profile Form (Only Admin) */}
              {showAddForm && isAdmin && (
                <form onSubmit={handleCreateAndSwitch} className="p-3 mb-3 bg-zinc-950 rounded-xl border border-zinc-800 space-y-3">
                  <div className="text-xs font-bold text-zinc-200">Регистрация нового профиля</div>
                  
                  <div>
                    <label className="text-[10px] font-mono text-zinc-400 block mb-1">Имя и Фамилия *</label>
                    <input
                      type="text"
                      required
                      value={newFullName}
                      onChange={(e) => setNewFullName(e.target.value)}
                      placeholder="Например: Иван Петров"
                      className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] font-mono text-zinc-400 block mb-1">Telegram Username</label>
                      <input
                        type="text"
                        value={newTgUsername}
                        onChange={(e) => setNewTgUsername(e.target.value)}
                        placeholder="username"
                        className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-mono text-zinc-400 block mb-1">Роль</label>
                      <select
                        value={newRole}
                        onChange={(e) => setNewRole(e.target.value as EmployeeRole)}
                        className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
                      >
                        <option value="employee">Сотрудник</option>
                        <option value="admin">Администратор</option>
                        <option value="owner">Владелец</option>
                      </select>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting || !newFullName.trim()}
                    className="w-full py-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Создать и переключиться
                      </>
                    )}
                  </button>
                </form>
              )}

              {employees.length > 5 && (
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Поиск по имени или @username..."
                  className="w-full mb-2 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-emerald-500"
                />
              )}

              <div className="space-y-1.5 max-h-56 overflow-y-auto custom-scrollbar pr-1">
                {filteredEmployees.map((emp) => {
                  const isActive = emp.id === currentEmployeeId;
                  const canSwitch = isActive;
                  return (
                    <button
                      key={emp.id}
                      disabled={!canSwitch}
                      onClick={() => {
                        if (canSwitch) {
                          onSelectEmployee(emp.id);
                          onClose();
                        }
                      }}
                      className={`w-full p-2.5 rounded-xl border text-left transition-all flex items-center justify-between gap-3 ${
                        isActive
                          ? 'bg-emerald-500/10 border-emerald-500/50 text-zinc-100 shadow-[0_0_10px_rgba(16,185,129,0.1)] font-semibold'
                          : 'bg-zinc-950/40 border-zinc-900/80 text-zinc-500 opacity-60 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={emp.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(emp.full_name)}`}
                          alt={emp.full_name}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-lg object-cover shrink-0 border border-zinc-800"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate flex items-center gap-1.5">
                            {emp.full_name}
                            {emp.role === 'owner' && <Crown className="w-3 h-3 text-amber-400 shrink-0" />}
                          </div>
                          {emp.tg_username && (
                            <div className="text-[10px] font-mono text-zinc-400 truncate">
                              @{emp.tg_username}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {getRoleBadge(emp.role)}
                        {isActive ? (
                          <span className="p-1 rounded-full bg-emerald-500 text-zinc-950" title="Текущий профиль">
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </span>
                        ) : (
                          <span className="p-1 text-zinc-600" title="Смена профиля запрещена">
                            <Lock className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Modal Footer / Purge Session Button */}
          <div className="p-3 border-t border-zinc-850 bg-zinc-950/80 flex items-center justify-between gap-2">
            <button
              onClick={() => {
                onPurgeSession();
                onClose();
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold text-rose-400 hover:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 transition-colors flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              Сбросить сессию (Purge)
            </button>

            <button
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg text-xs font-bold text-zinc-300 hover:text-zinc-100 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 transition-colors"
            >
              Закрыть
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
