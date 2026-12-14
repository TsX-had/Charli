import React, { useState } from 'react';
import { X, Users, UserPlus, Shield, Check, Trash2, MailQuestion, Search, Sparkles, Activity, MessageSquare, ChevronDown } from 'lucide-react';
import { Employee, EmployeeRole, UserStatus, getRoleLabel, getRoleLevel, getUserStatusLabel, getUserStatusBadgeColor } from '../types';
import CustomDropdown, { USER_STATUS_OPTIONS, EMPLOYEE_ROLE_OPTIONS } from './CustomDropdown';
import UserAvatar from './UserAvatar';

interface EmployeeModalProps {
  isOpen: boolean;
  onClose: () => void;
  employees: Employee[];
  onAddEmployee: (employeeData: Omit<Employee, 'id' | 'created_at'>) => void;
  onUpdateRole: (employeeId: string, newRole: EmployeeRole) => void;
  onUpdateStatus?: (employeeId: string, newStatus: UserStatus, statusMessage?: string) => void;
  onDeleteEmployee: (employeeId: string) => void;
  isCurrentUserAdmin?: boolean;
  currentEmployeeId?: string;
}

export default function EmployeeModal({
  isOpen,
  onClose,
  employees,
  onAddEmployee,
  onUpdateRole,
  onUpdateStatus,
  onDeleteEmployee,
  isCurrentUserAdmin = true,
  currentEmployeeId,
}: EmployeeModalProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [fullName, setFullName] = useState('');
  const [tgUsername, setTgUsername] = useState('');
  const [tgId, setTgId] = useState('');
  const [role, setRole] = useState<EmployeeRole>('employee');
  const [userStatus, setUserStatus] = useState<UserStatus>('active');
  const [statusMessage, setStatusMessage] = useState('');
  const [showRoleDropdown, setShowRoleDropdown] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingStatusId, setEditingStatusId] = useState<string | null>(null);
  const [tempStatusMsg, setTempStatusMsg] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !tgUsername.trim()) return;

    // Remove '@' if entered by user
    const username = tgUsername.trim().replace(/^@/, '');

    const avatarUrl = username
      ? `https://t.me/i/userpic/320/${username}.jpg`
      : `https://images.unsplash.com/photo-${1500000000000 + Math.floor(Math.random() * 999999)}?auto=format&fit=crop&w=150&q=80`;

    onAddEmployee({
      full_name: fullName.trim(),
      tg_username: username,
      tg_id: tgId.trim() || undefined,
      role,
      user_status: userStatus,
      status_message: statusMessage.trim() || undefined,
      is_approved: true,
      avatar_url: avatarUrl
    });

    // Reset form
    setFullName('');
    setTgUsername('');
    setTgId('');
    setRole('employee');
    setUserStatus('active');
    setStatusMessage('');
    setShowAddForm(false);
  };

  // Separate pending applicants vs active employees
  const pendingApplicants = employees.filter(e => e.role === 'pending');
  const activeStaff = employees.filter(e => e.role !== 'pending');

  const loggedInUser = employees.find(e => e.id === currentEmployeeId);
  const isOwner = loggedInUser?.role === 'owner';

  // Search filter
  const filteredActiveStaff = activeStaff.filter(e => 
    e.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    e.tg_username.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (e.tg_id && e.tg_id.includes(searchQuery)) ||
    (e.status_message && e.status_message.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const getInitials = (name: string) => {
    if (!name) return '?';
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  };

  const handleAddDemoEmployees = () => {
    const demoList: Array<Omit<Employee, 'id' | 'created_at'>> = [
      {
        full_name: 'Екатерина Морозова',
        tg_username: 'katerina_m',
        tg_id: '7721034',
        role: 'manager',
        user_status: 'active',
        status_message: 'В сети • Продажи',
        is_approved: true,
        avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=150&q=80'
      },
      {
        full_name: 'Алексей Смирнов',
        tg_username: 'alex_smirnov',
        tg_id: '8832045',
        role: 'employee',
        user_status: 'busy',
        status_message: 'На встрече с клиентом',
        is_approved: true,
        avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=150&q=80'
      },
      {
        full_name: 'Дмитрий Ковалев',
        tg_username: 'dmitry_k',
        tg_id: '9943056',
        role: 'admin',
        user_status: 'vacation',
        status_message: 'В отпуске до 28 июля',
        is_approved: true,
        avatar_url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=150&q=80'
      }
    ];

    demoList.forEach(emp => onAddEmployee(emp));
  };

  return (
    <div id="employee-modal" className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/85 backdrop-blur-md animate-fade-in overflow-y-auto">
      <div className="relative w-full max-w-2xl max-h-[92dvh] sm:max-h-[85vh] flex flex-col bg-zinc-950 border border-zinc-900 rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden my-0 sm:my-auto">
        
        {/* Header - Sticky */}
        <div className="sticky top-0 z-30 flex items-center justify-between px-4 py-3 sm:px-6 sm:py-4 border-b border-zinc-900 bg-zinc-950/95 backdrop-blur-md shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-1.5 bg-emerald-500/10 text-emerald-400 rounded-lg shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-display font-bold text-zinc-100 uppercase tracking-wider truncate">Управление командой</h3>
              <p className="text-[10px] text-zinc-500 font-mono mt-0.5 uppercase tracking-wide truncate">Состав команды, роли и верификация заявок</p>
            </div>
          </div>
          <button 
            id="close-employee-modal"
            type="button"
            onClick={onClose}
            className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center bg-zinc-900/80 text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800 rounded-xl border border-zinc-800 transition-colors cursor-pointer shrink-0"
            title="Закрыть"
          >
            <X className="w-5 h-5 text-zinc-200" />
          </button>
        </div>

        {/* Modal Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">

          {/* Block 1: Pending Join Requests (Simulating the TG Bot & n8n flow) */}
          {isCurrentUserAdmin && pendingApplicants.length > 0 && (
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                <MailQuestion className="w-4 h-4 text-amber-400" />
                <span>Заявки на вступление ({pendingApplicants.length})</span>
              </h4>
              
              <div className="grid gap-3">
                {pendingApplicants.map((emp) => (
                  <div
                    id={`pending-member-${emp.id}`}
                    key={emp.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between p-4 bg-amber-500/5 border border-amber-500/20 rounded-xl gap-3 animate-pulse-subtle"
                  >
                    <div className="flex items-center gap-3">
                      {emp.avatar_url ? (
                        <img
                          src={emp.avatar_url}
                          alt={emp.full_name}
                          className="w-10 h-10 rounded-full object-cover border border-amber-500/30"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center text-xs font-bold text-zinc-300">
                          {getInitials(emp.full_name)}
                        </div>
                      )}
                      <div>
                        <h5 className="text-sm font-semibold text-zinc-100">{emp.full_name}</h5>
                        <p className="text-xs text-zinc-400 flex items-center gap-1">
                          <span>@{emp.tg_username}</span>
                          {emp.tg_id && <span className="text-zinc-600 font-mono text-[10px]">({emp.tg_id})</span>}
                        </p>
                      </div>
                    </div>
                    
                    {/* Inline approve/reject triggers */}
                    <div className="flex items-center gap-2 self-end sm:self-center">
                      <button
                        id={`decline-applicant-${emp.id}`}
                        onClick={() => onDeleteEmployee(emp.id)}
                        className="px-3 py-1.5 bg-zinc-900 hover:bg-rose-500/10 text-rose-400 rounded-lg text-xs font-semibold border border-zinc-800 hover:border-rose-500/20 transition-all cursor-pointer"
                      >
                        Отклонить
                      </button>
                      <button
                        id={`accept-applicant-${emp.id}`}
                        onClick={() => onUpdateRole(emp.id, 'employee')}
                        className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-black rounded-lg text-xs font-bold shadow-md shadow-emerald-600/10 transition-all flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Принять в штат</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Form to manually add employee */}
          {isCurrentUserAdmin && (showAddForm ? (
            <form onSubmit={handleSubmit} className="p-4 bg-zinc-900/40 border border-zinc-900 rounded-xl space-y-4 animate-fade-in">
              <div className="flex items-center justify-between border-b border-zinc-900 pb-2 mb-2">
                <h4 className="text-xs font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1">
                  <UserPlus className="w-3.5 h-3.5" /> Добавить участника
                </h4>
                <button
                  id="cancel-add-member-btn"
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                >
                  Скрыть
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest mb-1.5">
                    ФИО участника *
                  </label>
                  <input
                    id="new-member-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Иван Петров"
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-900 rounded-lg text-zinc-200 placeholder-zinc-700 focus:outline-none focus:border-emerald-500 text-xs font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest mb-1.5">
                    Telegram Username *
                  </label>
                  <input
                    id="new-member-tg"
                    type="text"
                    required
                    value={tgUsername}
                    onChange={(e) => setTgUsername(e.target.value)}
                    placeholder="ivan_p"
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-900 rounded-lg text-zinc-200 placeholder-zinc-700 focus:outline-none focus:border-emerald-500 text-xs font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest mb-1.5">
                    Telegram ID (необязательно)
                  </label>
                  <input
                    id="new-member-tgid"
                    type="text"
                    value={tgId}
                    onChange={(e) => setTgId(e.target.value)}
                    placeholder="543219876"
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-900 rounded-lg text-zinc-200 placeholder-zinc-700 focus:outline-none focus:border-emerald-500 text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest mb-1.5">
                    Начальная роль
                  </label>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowRoleDropdown(!showRoleDropdown)}
                      className="w-full px-3 py-2 bg-zinc-950 border border-zinc-900 rounded-lg text-zinc-200 text-xs flex items-center justify-between hover:border-zinc-800 transition-all cursor-pointer text-left font-semibold"
                    >
                      <span>
                        {role === 'owner' ? 'Владелец (Owner)' : role === 'admin' ? 'Администратор (Admin)' : role === 'manager' ? 'Руководитель (Manager)' : role === 'member' || role === 'employee' ? 'Участник (Member)' : 'Кандидат (Pending)'}
                      </span>
                      <svg className={`w-3.5 h-3.5 text-zinc-650 transition-transform ${showRoleDropdown ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="6 9 12 15 18 9" />
                      </svg>
                    </button>

                    {showRoleDropdown && (
                      <div className="absolute left-0 right-0 mt-1.5 bg-[#0d0d0d] border border-zinc-850 rounded-lg shadow-2xl p-1 z-50 space-y-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setRole('owner');
                            setShowRoleDropdown(false);
                          }}
                          className={`w-full text-left px-3 py-1.5 rounded text-xs transition-all ${
                            role === 'owner' ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-400 hover:bg-zinc-950'
                          }`}
                        >
                          Владелец (Owner)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRole('admin');
                            setShowRoleDropdown(false);
                          }}
                          className={`w-full text-left px-3 py-1.5 rounded text-xs transition-all ${
                            role === 'admin' ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-400 hover:bg-zinc-950'
                          }`}
                        >
                          Администратор (Admin)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRole('manager');
                            setShowRoleDropdown(false);
                          }}
                          className={`w-full text-left px-3 py-1.5 rounded text-xs transition-all ${
                            role === 'manager' ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-400 hover:bg-zinc-950'
                          }`}
                        >
                          Руководитель (Manager)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRole('employee');
                            setShowRoleDropdown(false);
                          }}
                          className={`w-full text-left px-3 py-1.5 rounded text-xs transition-all ${
                            role === 'employee' ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-400 hover:bg-zinc-950'
                          }`}
                        >
                          Участник (Member)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRole('pending');
                            setShowRoleDropdown(false);
                          }}
                          className={`w-full text-left px-3 py-1.5 rounded text-xs transition-all ${
                            role === 'pending' ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-400 hover:bg-zinc-950'
                          }`}
                        >
                          Кандидат (Pending)
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest mb-1.5">
                    Статус пользователя
                  </label>
                  <CustomDropdown<UserStatus>
                    id="new-member-status"
                    value={userStatus}
                    options={USER_STATUS_OPTIONS}
                    onChange={(val) => setUserStatus(val)}
                    size="md"
                    className="w-full"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest mb-1.5">
                    Статусное сообщение (заметка)
                  </label>
                  <input
                    id="new-member-status-msg"
                    type="text"
                    value={statusMessage}
                    onChange={(e) => setStatusMessage(e.target.value)}
                    placeholder="Например: В отпуске до 28 июля"
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-900 rounded-lg text-zinc-200 placeholder-zinc-700 focus:outline-none focus:border-emerald-500 text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-900">
                <button
                  id="submit-add-member-btn"
                  type="submit"
                  className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-black rounded-lg text-xs font-bold shadow transition-all cursor-pointer"
                >
                  Добавить
                </button>
              </div>
            </form>
          ) : (
            <button
              id="show-add-member-form-btn"
              onClick={() => setShowAddForm(true)}
              className="w-full py-2.5 border border-dashed border-zinc-900 hover:border-emerald-500/35 hover:bg-emerald-500/5 text-zinc-400 hover:text-emerald-400 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>Добавить нового участника в команду</span>
            </button>
          ))}

          {/* Block 2: Active Organization Staff List */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
                Команда организации ({activeStaff.length})
              </h4>

              {/* Action Toolbar: Demo Generator & Export Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                {isCurrentUserAdmin && (
                  <button
                    id="add-demo-staff-btn"
                    type="button"
                    onClick={handleAddDemoEmployees}
                    className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-850 text-emerald-400 hover:text-emerald-300 border border-zinc-800 hover:border-emerald-500/30 rounded-lg text-[10px] font-semibold transition-all flex items-center gap-1 cursor-pointer"
                    title="Добавить демо-сотрудников для тестирования иерархии"
                  >
                    <Sparkles className="w-3 h-3 text-emerald-400" />
                    <span>+ Демо-тест</span>
                  </button>
                )}
              </div>
            </div>

            {/* Search filter input & hierarchy legend */}
            {activeStaff.length > 0 && (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="employee-search-input"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Поиск сотрудника по имени, @username или ID..."
                    className="w-full pl-9 pr-3 py-1.5 bg-zinc-950 border border-zinc-900 rounded-lg text-zinc-200 text-xs placeholder-zinc-600 focus:outline-none focus:border-emerald-500/50"
                  />
                </div>

                {/* Mini Hierarchy Legend Bar */}
                <div className="p-2 bg-zinc-950/80 border border-zinc-900/80 rounded-lg flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
                  <span className="text-zinc-500 font-bold uppercase tracking-wider text-[9px]">Шкала иерархии:</span>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center gap-1 text-amber-400" title="Уровень 4/4 — Владелец">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_4px_rgba(251,191,36,0.8)]" />
                      <span>4/4 Владелец</span>
                    </div>
                    <div className="flex items-center gap-1 text-emerald-400" title="Уровень 3/4 — Администратор">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_4px_rgba(52,211,153,0.8)]" />
                      <span>3/4 Админ</span>
                    </div>
                    <div className="flex items-center gap-1 text-blue-400" title="Уровень 2/4 — Руководитель">
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-400 shadow-[0_0_4px_rgba(96,165,250,0.8)]" />
                      <span>2/4 Руководитель</span>
                    </div>
                    <div className="flex items-center gap-1 text-zinc-400" title="Уровень 1/4 — Участник">
                      <span className="w-1.5 h-1.5 rounded-full bg-zinc-400" />
                      <span>1/4 Участник</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="divide-y divide-zinc-900 bg-zinc-950/40 border border-zinc-900 rounded-xl overflow-hidden">
              {filteredActiveStaff.length === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-500 font-mono">
                  {searchQuery ? 'Сотрудники по вашему запросу не найдены' : 'В штате пока нет сотрудников'}
                </div>
              ) : (
                filteredActiveStaff.map((emp) => (
                <div
                  id={`staff-member-${emp.id}`}
                  key={emp.id}
                  className="flex items-center justify-between p-4 hover:bg-zinc-900/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar
                      avatarUrl={emp.avatar_url}
                      tgUsername={emp.tg_username}
                      fullName={emp.full_name}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <h5 className="text-sm font-semibold text-zinc-200 truncate">{emp.full_name}</h5>
                        
                        <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 border text-[9px] font-bold rounded ${
                          emp.role === 'owner' 
                            ? 'bg-amber-500/10 border-amber-500/20 text-amber-400' 
                            : emp.role === 'admin' 
                              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' 
                              : emp.role === 'manager'
                                ? 'bg-blue-500/10 border-blue-500/20 text-blue-400'
                                : 'bg-zinc-800 border-zinc-700 text-zinc-400'
                        }`}>
                          <Shield className="w-2.5 h-2.5" />
                          <span>{getRoleLabel(emp.role)}</span>
                        </span>

                        {/* User Status Badge */}
                        {(() => {
                          const statusColors = getUserStatusBadgeColor(emp.user_status);
                          return (
                            <div className={`inline-flex items-center gap-1.5 px-2 py-0.5 border rounded-md text-[9px] font-semibold font-mono ${statusColors.bg} ${statusColors.text}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${statusColors.dot}`} />
                              <span>{getUserStatusLabel(emp.user_status)}</span>
                            </div>
                          );
                        })()}

                        {/* Graphical Access Level Scale Indicator */}
                        {(() => {
                          const level = getRoleLevel(emp.role);
                          const isOwner = emp.role === 'owner';
                          const isAdmin = emp.role === 'admin';
                          const isManager = emp.role === 'manager';

                          const badgeStyle = isOwner
                            ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                            : isAdmin
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                            : isManager
                            ? 'bg-blue-500/10 border-blue-500/30 text-blue-400'
                            : 'bg-zinc-800/80 border-zinc-700/80 text-zinc-400';

                          const activeBarColor = isOwner
                            ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.6)]'
                            : isAdmin
                            ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.6)]'
                            : isManager
                            ? 'bg-blue-400 shadow-[0_0_6px_rgba(96,165,250,0.6)]'
                            : 'bg-zinc-300';

                          return (
                            <div 
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 border rounded-md font-mono text-[9px] font-bold ${badgeStyle}`}
                              title={`Иерархия доступа: ${level}/4 — ${getRoleLabel(emp.role)}`}
                            >
                              <span className="text-[8px] uppercase tracking-wider opacity-75">Уровень</span>
                              <span>{level}/4</span>
                              <div className="flex items-end gap-0.5 h-3 ml-0.5" aria-hidden="true">
                                {[1, 2, 3, 4].map((step) => (
                                  <div
                                    key={step}
                                    className={`w-1 rounded-xs transition-all duration-300 ${
                                      step <= level 
                                        ? activeBarColor
                                        : 'bg-zinc-800/90'
                                    }`}
                                    style={{ height: `${step * 25}%` }}
                                  />
                                ))}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                      
                      <div className="flex items-center gap-2 mt-0.5 text-xs text-zinc-500 flex-wrap font-mono">
                        {emp.tg_username ? (
                          <span className="text-emerald-400 font-semibold text-[11px]">@{emp.tg_username.replace(/^@/, '')}</span>
                        ) : null}
                        {emp.tg_id && (
                          <span className="text-[10px] text-zinc-500">ID: {emp.tg_id}</span>
                        )}
                        {emp.status_message && (
                          <span className="text-[10px] text-emerald-400/90 font-mono flex items-center gap-1 bg-emerald-500/5 px-1.5 py-0.5 rounded border border-emerald-500/10">
                            <MessageSquare className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                            <span className="truncate max-w-[200px]">{emp.status_message}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Role and status actions */}
                  {isCurrentUserAdmin && (
                    <div className="flex items-center gap-2 flex-wrap justify-end">
                      {/* User Status Selector */}
                      {onUpdateStatus && (
                        <div className="flex items-center gap-1">
                          <span className="text-[9px] text-zinc-600 font-mono uppercase">Статус:</span>
                          <CustomDropdown<UserStatus>
                            id={`status-select-${emp.id}`}
                            value={emp.user_status || 'active'}
                            options={USER_STATUS_OPTIONS}
                            onChange={(newStatus) => {
                              let newMsg = emp.status_message;
                              if (newStatus === 'vacation' && (!newMsg || newMsg.startsWith('В сети'))) {
                                newMsg = 'В отпуске';
                              } else if (newStatus === 'busy' && (!newMsg || newMsg.startsWith('В сети'))) {
                                newMsg = 'Занят';
                              } else if (newStatus === 'active' && newMsg === 'В отпуске') {
                                newMsg = 'В сети';
                              }
                              onUpdateStatus(emp.id, newStatus, newMsg);
                            }}
                            size="sm"
                          />
                        </div>
                      )}

                      {/* Role Selector or Badge */}
                      <div className="flex items-center gap-1">
                        <span className="text-[9px] text-zinc-600 font-mono uppercase">Роль:</span>
                        {isOwner && emp.id !== currentEmployeeId && emp.role !== 'owner' ? (
                          <CustomDropdown<EmployeeRole>
                            id={`role-select-${emp.id}`}
                            value={emp.role}
                            options={EMPLOYEE_ROLE_OPTIONS}
                            onChange={(newRole) => onUpdateRole(emp.id, newRole)}
                            size="sm"
                          />
                        ) : (
                          <span className="px-2 py-1 bg-zinc-950 border border-zinc-850 text-zinc-300 font-semibold text-[10px] rounded-lg">
                            {getRoleLabel(emp.role)}
                          </span>
                        )}
                      </div>
                      
                      <button
                        id={`delete-member-${emp.id}`}
                        onClick={() => onDeleteEmployee(emp.id)}
                        className="p-1.5 hover:bg-rose-500/10 text-rose-500 rounded-lg transition-colors cursor-pointer"
                        title="Удалить из организации"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))
              )}
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="flex justify-end px-6 py-4 border-t border-zinc-900 bg-zinc-950/40 shrink-0">
          <button
            id="close-staff-modal"
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-zinc-900 hover:bg-zinc-850 text-zinc-200 border border-zinc-850 hover:border-zinc-700 rounded-xl text-xs font-bold uppercase tracking-wider font-mono transition-colors cursor-pointer"
          >
            Готово
          </button>
        </div>

      </div>
    </div>
  );
}
