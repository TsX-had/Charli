import React, { useState, useEffect } from 'react';
import { 
  TrendingUp, 
  CheckCircle2, 
  AlertCircle, 
  Clock, 
  User, 
  ArrowUpRight, 
  Award, 
  Zap, 
  Search,
  Calendar,
  Users,
  Shield,
  EyeOff,
  Eye,
  Crown,
  ChevronDown,
  Briefcase,
  Star,
  Settings,
  UserCheck,
  Building,
  Check,
  BarChart3,
  AlertTriangle,
  MessageSquare,
  Gift,
  Play,
  Sparkles,
  Target,
  Compass,
  BookOpen,
  Plus,
  Tv,
  Flame,
  ChevronRight,
  ExternalLink,
  Lock,
  Layers,
  Heart
} from 'lucide-react';
import UserAvatar from './UserAvatar';
import { 
  Task, 
  Employee, 
  EmployeeRole, 
  UserStatus, 
  SupabaseConfig, 
  MotivationOffer, 
  MotivationMedia, 
  EmployeeAchievement, 
  MotivationCategory, 
  RewardType, 
  MediaCategory,
  getRoleLabel, 
  getRoleLevel, 
  getUserStatusLabel, 
  getUserStatusBadgeColor, 
  isEmployeeOnline 
} from '../types';
import CustomDropdown, { USER_STATUS_OPTIONS, EMPLOYEE_ROLE_OPTIONS } from './CustomDropdown';
import { 
  fetchMotivationOffers, 
  addMotivationOffer, 
  claimMotivationOffer, 
  fetchMotivationMedia, 
  addMotivationMedia, 
  fetchEmployeeAchievements 
} from '../lib/db';

interface PerformancePanelProps {
  tasks: Task[];
  employees: Employee[];
  currentEmployeeId?: string;
  dbConfig?: SupabaseConfig | null;
  onOpenUserManagement?: () => void;
  onUpdateRole?: (employeeId: string, newRole: EmployeeRole) => void;
  onUpdateStatus?: (employeeId: string, newStatus: UserStatus, message?: string) => void;
}

export default function PerformancePanel({ 
  tasks, 
  employees, 
  currentEmployeeId, 
  dbConfig = null,
  onOpenUserManagement,
  onUpdateRole,
  onUpdateStatus 
}: PerformancePanelProps) {
  const currentUser = employees.find(e => e.id === currentEmployeeId);
  const currentUserRole = currentUser?.role || 'employee';
  const currentUserLevel = getRoleLevel(currentUserRole);
  const isExecutive = currentUserRole === 'owner' || currentUserRole === 'admin';
  const isOwner = currentUserRole === 'owner';

  // State
  const [viewMode, setViewMode] = useState<'executive' | 'employee_hub'>(isExecutive ? 'executive' : 'employee_hub');
  const [execTab, setExecTab] = useState<'analytics' | 'manage_offers' | 'manage_media'>('analytics');
  const [analyticsSubTab, setAnalyticsSubTab] = useState<'leaderboard' | 'hierarchy'>('leaderboard');
  const [searchQuery, setSearchQuery] = useState('');

  // Gamification Data State
  const [offers, setOffers] = useState<MotivationOffer[]>([]);
  const [mediaList, setMediaList] = useState<MotivationMedia[]>([]);
  const [achievements, setAchievements] = useState<EmployeeAchievement[]>([]);
  const [offerFilterCategory, setOfferFilterCategory] = useState<'all' | MotivationCategory>('all');
  const [selectedVideoUrl, setSelectedVideoUrl] = useState<string | null>(null);

  // New Offer Form State
  const [newOfferTitle, setNewOfferTitle] = useState('');
  const [newOfferDesc, setNewOfferDesc] = useState('');
  const [newOfferCategory, setNewOfferCategory] = useState<MotivationCategory>('financial');
  const [newOfferRewardType, setNewOfferRewardType] = useState<RewardType>('bonus_rub');
  const [newOfferAmount, setNewOfferAmount] = useState<number>(10000);
  const [newOfferRewardDesc, setNewOfferRewardDesc] = useState('');

  // New Media Form State
  const [newMediaTitle, setNewMediaTitle] = useState('');
  const [newMediaDesc, setNewMediaDesc] = useState('');
  const [newMediaUrl, setNewMediaUrl] = useState('');
  const [newMediaCategory, setNewMediaCategory] = useState<MediaCategory>('motivation');

  // Interactive Books / Growth Tracker State (Saved locally per employee)
  const [readBooks, setReadBooks] = useState<Record<string, boolean>>({
    'book-1': true,
    'book-2': false,
    'book-3': false,
  });

  // Load Gamification Data
  useEffect(() => {
    fetchMotivationOffers(dbConfig).then(setOffers);
    fetchMotivationMedia(dbConfig).then(setMediaList);
    fetchEmployeeAchievements(dbConfig, currentEmployeeId).then(setAchievements);
  }, [dbConfig, currentEmployeeId]);

  // Handle Offer Creation
  const handleCreateOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOfferTitle.trim()) return;

    const created = await addMotivationOffer(dbConfig, {
      title: newOfferTitle,
      description: newOfferDesc,
      category: newOfferCategory,
      reward_type: newOfferRewardType,
      reward_amount: newOfferAmount,
      reward_description: newOfferRewardDesc || `${newOfferAmount} ₽`,
      status: 'active',
      created_by: currentEmployeeId,
      target_role: 'all'
    });

    if (created) {
      setOffers(prev => [created, ...prev]);
      setNewOfferTitle('');
      setNewOfferDesc('');
      setNewOfferRewardDesc('');
    }
  };

  // Handle Claiming Offer
  const handleClaimOffer = async (offerId: string) => {
    if (!currentEmployeeId) return;
    const success = await claimMotivationOffer(dbConfig, offerId, currentEmployeeId);
    if (success) {
      setOffers(prev => prev.map(o => o.id === offerId ? { ...o, status: 'claimed', claimed_by: currentEmployeeId } : o));
    }
  };

  // Handle Media Creation
  const handleCreateMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMediaTitle.trim() || !newMediaUrl.trim()) return;

    let provider: 'youtube' | 'vk' | 'rutube' | 'direct' = 'youtube';
    if (newMediaUrl.includes('vk.com')) provider = 'vk';
    else if (newMediaUrl.includes('rutube')) provider = 'rutube';

    const created = await addMotivationMedia(dbConfig, {
      title: newMediaTitle,
      description: newMediaDesc,
      media_url: newMediaUrl,
      video_provider: provider,
      category: newMediaCategory,
      created_by: currentEmployeeId
    });

    if (created) {
      setMediaList(prev => [created, ...prev]);
      setNewMediaTitle('');
      setNewMediaDesc('');
      setNewMediaUrl('');
    }
  };

  // Filter employees for executive view
  const visibleEmployees = employees.filter(emp => {
    if (emp.role === 'pending') return false;
    const empLevel = getRoleLevel(emp.role);

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matches = emp.full_name.toLowerCase().includes(q) || emp.tg_username?.toLowerCase().includes(q);
      if (!matches) return false;
    }

    if (currentUserLevel <= 1) return emp.id === currentEmployeeId;
    if (currentUserLevel === 2) return empLevel <= 2;
    if (currentUserLevel === 3) return empLevel <= 3;
    return true;
  });

  const visibleEmployeeIds = new Set(visibleEmployees.map(e => e.id));
  const visibleTasks = tasks.filter(t => t.assigned_to && visibleEmployeeIds.has(t.assigned_to));

  const totalTasks = visibleTasks.length;
  const completedTasks = visibleTasks.filter(t => t.status === 'done');
  const today = new Date();
  today.setHours(0,0,0,0);
  const overdueTasks = visibleTasks.filter(t => t.status !== 'done' && new Date(t.due_date) < today);

  const employeeStats = visibleEmployees
    .map(emp => {
      const empTasks = visibleTasks.filter(t => t.assigned_to === emp.id);
      const empCompleted = empTasks.filter(t => t.status === 'done');
      const empOverdue = empTasks.filter(t => t.status !== 'done' && new Date(t.due_date) < today);

      const completionRate = empTasks.length > 0 
        ? Math.round((empCompleted.length / empTasks.length) * 100) 
        : 0;

      let ratingScore = empTasks.length > 0 ? completionRate : 50;
      if (empOverdue.length > 0) {
        ratingScore = Math.max(10, ratingScore - empOverdue.length * 15);
      }
      if (empCompleted.length >= 5 && completionRate >= 80) {
        ratingScore = Math.min(100, ratingScore + 10);
      }
      const starRating = (ratingScore / 20).toFixed(1);

      let statusLabel = 'Нет задач';
      let statusColor = 'text-zinc-500 border-zinc-900 bg-zinc-950/40';
      
      if (empTasks.length > 0) {
        if (empOverdue.length > 0) {
          statusLabel = 'Есть просрочки';
          statusColor = 'text-rose-400 border-rose-500/20 bg-rose-950/10';
        } else if (completionRate >= 80) {
          statusLabel = 'Элитный темп';
          statusColor = 'text-emerald-400 border-emerald-500/25 bg-emerald-950/10';
        } else if (completionRate >= 50) {
          statusLabel = 'В штатном режиме';
          statusColor = 'text-amber-400 border-amber-500/20 bg-amber-950/10';
        } else {
          statusLabel = 'Требуется ускорение';
          statusColor = 'text-yellow-500 border-yellow-500/15 bg-yellow-950/5';
        }
      }

      return {
        employee: emp,
        totalCount: empTasks.length,
        completedCount: empCompleted.length,
        overdueCount: empOverdue.length,
        completionRate,
        ratingScore,
        starRating,
        statusLabel,
        statusColor
      };
    })
    .sort((a, b) => b.ratingScore - a.ratingScore);

  const filteredOffers = offers.filter(o => {
    if (offerFilterCategory === 'all') return true;
    return o.category === offerFilterCategory;
  });

  const hierarchyStaff = employees.filter(e => {
    if (e.role === 'pending') return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return e.full_name.toLowerCase().includes(q) || (e.tg_username && e.tg_username.toLowerCase().includes(q));
    }
    return true;
  });

  const owners = hierarchyStaff.filter(e => e.role === 'owner');
  const admins = hierarchyStaff.filter(e => e.role === 'admin');
  const managers = hierarchyStaff.filter(e => e.role === 'manager');
  const members = hierarchyStaff.filter(e => e.role === 'employee' || e.role === 'member');

  return (
    <div className="space-y-6" id="team-performance-module">
      
      {/* Primary Header & Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#0d0d0d] border border-zinc-900 p-6 rounded-2xl">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-display font-bold text-zinc-100 uppercase tracking-wider flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-400" />
              Команда и успеваемость
            </h2>
            <span className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-mono font-bold rounded-full">
              DUAL-HUB
            </span>
          </div>
          <p className="text-[11px] text-zinc-500 font-mono mt-1">
            ПАНЕЛЬ УПРАВЛЕНИЯ РУКОВОДСТВА • ВИТРИНА БОНУСОВ И ГЕЙМИФИКАЦИЯ
          </p>
        </div>

        {/* View Mode Toggle */}
        <div className="flex bg-zinc-950 border border-zinc-900 p-1.5 rounded-xl">
          <button
            type="button"
            id="switch-view-executive-btn"
            onClick={() => setViewMode('executive')}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
              viewMode === 'executive'
                ? 'bg-emerald-500 text-black shadow-md shadow-emerald-500/20'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Панель Руководителя</span>
          </button>
          
          <button
            type="button"
            id="switch-view-hub-btn"
            onClick={() => setViewMode('employee_hub')}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
              viewMode === 'employee_hub'
                ? 'bg-amber-500 text-black shadow-md shadow-amber-500/20'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Мотивационный хаб</span>
          </button>
        </div>
      </div>

      {/* ACCESS RESTRICTION BANNER FOR STANDARD EMPLOYEES ATTEMPTING EXECUTIVE MODE */}
      {viewMode === 'executive' && !isExecutive && (
        <div className="bg-[#0d0d0d] border border-rose-500/30 p-8 rounded-2xl text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-zinc-100">Доступ только для Руководства</h3>
            <p className="text-xs text-zinc-400 max-w-md mx-auto">
              Панель управления ролями, назначение денежных офферов и создание видео-материалов доступны только Владельцу и Администраторам компании.
            </p>
          </div>
          <button 
            type="button"
            onClick={() => setViewMode('employee_hub')}
            className="px-4 py-2.5 bg-amber-500 text-black font-bold text-xs rounded-xl hover:bg-amber-400 transition-all cursor-pointer inline-flex items-center gap-2"
          >
            <Sparkles className="w-4 h-4" />
            <span>Перейти в Мотивационный хаб</span>
          </button>
        </div>
      )}

      {/* =========================================================================
          VIEW MODE 1: EXECUTIVE DASHBOARD (FOR OWNERS & ADMINS)
         ========================================================================= */}
      {viewMode === 'executive' && isExecutive && (
        <div className="space-y-6">
          
          {/* Executive Sub-tabs */}
          <div className="flex bg-[#0d0d0d] border border-zinc-900 p-1.5 rounded-xl w-fit">
            <button
              type="button"
              onClick={() => setExecTab('analytics')}
              className={`px-3.5 py-2 rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-2 cursor-pointer ${
                execTab === 'analytics'
                  ? 'bg-zinc-800 text-emerald-400 border border-emerald-500/30'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              <span>KPI, Рейтинг и Иерархия</span>
            </button>

            <button
              type="button"
              onClick={() => setExecTab('manage_offers')}
              className={`px-3.5 py-2 rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-2 cursor-pointer ${
                execTab === 'manage_offers'
                  ? 'bg-zinc-800 text-amber-400 border border-amber-500/30'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Gift className="w-4 h-4" />
              <span>Управление офферами и бонусами ({offers.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setExecTab('manage_media')}
              className={`px-3.5 py-2 rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-2 cursor-pointer ${
                execTab === 'manage_media'
                  ? 'bg-zinc-800 text-blue-400 border border-blue-500/30'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Tv className="w-4 h-4" />
              <span>Контент и Видео ({mediaList.length})</span>
            </button>
          </div>

          {/* TAB 1: ANALYTICS & HIERARCHY */}
          {execTab === 'analytics' && (
            <div className="space-y-6">
              <div className="flex justify-between items-center bg-zinc-950 border border-zinc-900 p-4 rounded-xl">
                <div className="flex bg-zinc-900 border border-zinc-800 p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setAnalyticsSubTab('leaderboard')}
                    className={`px-3 py-1.5 rounded text-xs font-mono font-bold ${
                      analyticsSubTab === 'leaderboard' ? 'bg-emerald-500 text-black' : 'text-zinc-400'
                    }`}
                  >
                    Рейтинг успеваемости
                  </button>
                  <button
                    type="button"
                    onClick={() => setAnalyticsSubTab('hierarchy')}
                    className={`px-3 py-1.5 rounded text-xs font-mono font-bold ${
                      analyticsSubTab === 'hierarchy' ? 'bg-emerald-500 text-black' : 'text-zinc-400'
                    }`}
                  >
                    Иерархия ролей
                  </button>
                </div>

                {onOpenUserManagement && (
                  <button
                    onClick={onOpenUserManagement}
                    className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-emerald-400 border border-emerald-500/30 font-bold text-xs rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Управление пользователями</span>
                  </button>
                )}
              </div>

              {analyticsSubTab === 'leaderboard' && (
                <div className="bg-[#0d0d0d] border border-zinc-900 rounded-2xl p-6 space-y-4">
                  <h3 className="text-xs font-mono font-bold text-zinc-300 uppercase tracking-wider flex items-center gap-2">
                    <Award className="w-4 h-4 text-emerald-400" />
                    Рейтинг сотрудников на основе выполненных задач
                  </h3>

                  <div className="space-y-3">
                    {employeeStats.map((stat, idx) => (
                      <div key={stat.employee.id} className="bg-zinc-950 border border-zinc-900 p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`w-8 h-8 rounded-xl font-mono font-bold text-xs flex items-center justify-center shrink-0 ${
                            idx === 0 ? 'bg-amber-500 text-black' : idx === 1 ? 'bg-zinc-300 text-black' : idx === 2 ? 'bg-amber-700 text-white' : 'bg-zinc-900 text-zinc-400'
                          }`}>
                            #{idx + 1}
                          </div>
                          
                          <UserAvatar
                            avatarUrl={stat.employee.avatar_url}
                            tgUsername={stat.employee.tg_username}
                            fullName={stat.employee.full_name}
                            size="md"
                          />

                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <h4 className="text-sm font-bold text-zinc-100 truncate">{stat.employee.full_name}</h4>
                              {stat.employee.tg_username && (
                                <span className="text-[10px] font-mono text-emerald-400 font-semibold truncate">@{stat.employee.tg_username.replace(/^@/, '')}</span>
                              )}
                            </div>
                            <span className="text-[11px] text-zinc-400 font-mono">
                              {getRoleLabel(stat.employee.role)} • Выполнено: {stat.completedCount} / {stat.totalCount} задач
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-4">
                          <div className="text-right">
                            <span className="text-xs font-bold text-emerald-400 font-mono">{stat.completionRate}% KPI</span>
                            <div className="text-[10px] text-amber-400 font-mono flex items-center gap-1 justify-end">
                              <Star className="w-3 h-3 fill-amber-400" />
                              <span>{stat.starRating} / 5.0</span>
                            </div>
                          </div>
                          <span className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold border ${stat.statusColor}`}>
                            {stat.statusLabel}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {analyticsSubTab === 'hierarchy' && (
                <div className="space-y-4">
                  {/* LEVEL 4 — OWNER */}
                  <div className="bg-[#0d0d0d] border border-amber-500/30 rounded-2xl p-5">
                    <h3 className="text-xs font-mono font-bold text-amber-300 uppercase tracking-wider mb-3 flex items-center gap-2">
                      <Crown className="w-4 h-4 text-amber-400" />
                      Уровень 4 — Владелец компании ({owners.length})
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {owners.map(emp => (
                        <div key={emp.id} className="bg-zinc-950 border border-amber-500/20 p-3.5 rounded-xl flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <UserAvatar
                              avatarUrl={emp.avatar_url}
                              tgUsername={emp.tg_username}
                              fullName={emp.full_name}
                              size="md"
                              className="border-amber-500/40"
                            />
                            <div className="min-w-0">
                              <h4 className="text-xs font-bold text-zinc-100 truncate">{emp.full_name}</h4>
                              {emp.tg_username ? (
                                <span className="text-[10px] text-emerald-400 font-mono font-semibold block truncate">@{emp.tg_username.replace(/^@/, '')}</span>
                              ) : emp.tg_id ? (
                                <span className="text-[10px] text-zinc-500 font-mono block">ID: {emp.tg_id}</span>
                              ) : null}
                            </div>
                          </div>
                          <span className="px-2 py-0.5 bg-amber-500/10 text-amber-300 border border-amber-500/30 font-bold text-[10px] rounded font-mono shrink-0">
                            Владелец
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* LEVEL 3 — ADMINS */}
                  <div className="bg-[#0d0d0d] border border-emerald-500/30 rounded-2xl p-5">
                    <h3 className="text-xs font-mono font-bold text-emerald-300 uppercase tracking-wider mb-3 flex items-center gap-2">
                      <Shield className="w-4 h-4 text-emerald-400" />
                      Уровень 3 — Администраторы ({admins.length})
                    </h3>
                    {admins.length === 0 ? (
                      <p className="text-xs text-zinc-600 font-mono py-2">Администраторы пока не назначены</p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {admins.map(emp => (
                          <div key={emp.id} className="bg-zinc-950 border border-emerald-500/20 p-3.5 rounded-xl flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <UserAvatar
                                avatarUrl={emp.avatar_url}
                                tgUsername={emp.tg_username}
                                fullName={emp.full_name}
                                size="md"
                              />
                              <div className="min-w-0">
                                <h4 className="text-xs font-bold text-zinc-100 truncate">{emp.full_name}</h4>
                                {emp.tg_username ? (
                                  <span className="text-[10px] text-emerald-400 font-mono font-semibold block truncate">@{emp.tg_username.replace(/^@/, '')}</span>
                                ) : emp.tg_id ? (
                                  <span className="text-[10px] text-zinc-500 font-mono block">ID: {emp.tg_id}</span>
                                ) : null}
                              </div>
                            </div>
                            {isOwner ? (
                              <CustomDropdown<EmployeeRole>
                                id={`role-select-${emp.id}`}
                                value={emp.role}
                                options={EMPLOYEE_ROLE_OPTIONS}
                                onChange={(newRole) => onUpdateRole?.(emp.id, newRole)}
                                size="sm"
                              />
                            ) : (
                              <span className="px-2 py-0.5 bg-zinc-900 border border-zinc-800 text-zinc-300 font-bold text-[10px] rounded font-mono shrink-0">
                                {getRoleLabel(emp.role)}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* LEVEL 2 — MANAGERS / HEADS */}
                  <div className="bg-[#0d0d0d] border border-blue-500/30 rounded-2xl p-5">
                    <h3 className="text-xs font-mono font-bold text-blue-300 uppercase tracking-wider mb-3 flex items-center gap-2">
                      <Briefcase className="w-4 h-4 text-blue-400" />
                      Уровень 2 — Руководители ({managers.length})
                    </h3>
                    {managers.length === 0 ? (
                      <p className="text-xs text-zinc-600 font-mono py-2">Руководители пока не назначены</p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {managers.map(emp => (
                          <div key={emp.id} className="bg-zinc-950 border border-blue-500/20 p-3.5 rounded-xl flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <UserAvatar
                                avatarUrl={emp.avatar_url}
                                tgUsername={emp.tg_username}
                                fullName={emp.full_name}
                                size="md"
                              />
                              <div className="min-w-0">
                                <h4 className="text-xs font-bold text-zinc-100 truncate">{emp.full_name}</h4>
                                {emp.tg_username ? (
                                  <span className="text-[10px] text-emerald-400 font-mono font-semibold block truncate">@{emp.tg_username.replace(/^@/, '')}</span>
                                ) : emp.tg_id ? (
                                  <span className="text-[10px] text-zinc-500 font-mono block">ID: {emp.tg_id}</span>
                                ) : null}
                              </div>
                            </div>
                            {isExecutive ? (
                              <CustomDropdown<EmployeeRole>
                                id={`role-select-${emp.id}`}
                                value={emp.role}
                                options={EMPLOYEE_ROLE_OPTIONS}
                                onChange={(newRole) => onUpdateRole?.(emp.id, newRole)}
                                size="sm"
                              />
                            ) : (
                              <span className="px-2 py-0.5 bg-zinc-900 border border-zinc-800 text-zinc-300 font-bold text-[10px] rounded font-mono shrink-0">
                                {getRoleLabel(emp.role)}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* LEVEL 1 — MEMBERS / STAFF */}
                  <div className="bg-[#0d0d0d] border border-zinc-800 rounded-2xl p-5">
                    <h3 className="text-xs font-mono font-bold text-zinc-400 uppercase tracking-wider mb-3 flex items-center gap-2">
                      <Users className="w-4 h-4 text-zinc-400" />
                      Уровень 1 — Участники команды ({members.length})
                    </h3>
                    {members.length === 0 ? (
                      <p className="text-xs text-zinc-600 font-mono py-2">Участники в штате отсутствуют</p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {members.map(emp => (
                          <div key={emp.id} className="bg-zinc-950 border border-zinc-900 p-3.5 rounded-xl flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <UserAvatar
                                avatarUrl={emp.avatar_url}
                                tgUsername={emp.tg_username}
                                fullName={emp.full_name}
                                size="md"
                              />
                              <div className="min-w-0">
                                <h4 className="text-xs font-bold text-zinc-100 truncate">{emp.full_name}</h4>
                                {emp.tg_username ? (
                                  <span className="text-[10px] text-emerald-400 font-mono font-semibold block truncate">@{emp.tg_username.replace(/^@/, '')}</span>
                                ) : emp.tg_id ? (
                                  <span className="text-[10px] text-zinc-500 font-mono block">ID: {emp.tg_id}</span>
                                ) : null}
                              </div>
                            </div>
                            {isExecutive ? (
                              <CustomDropdown<EmployeeRole>
                                id={`role-select-${emp.id}`}
                                value={emp.role}
                                options={EMPLOYEE_ROLE_OPTIONS}
                                onChange={(newRole) => onUpdateRole?.(emp.id, newRole)}
                                size="sm"
                              />
                            ) : (
                              <span className="px-2 py-0.5 bg-zinc-900 border border-zinc-800 text-zinc-400 font-bold text-[10px] rounded font-mono shrink-0">
                                {getRoleLabel(emp.role)}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: MANAGE OFFERS & GAMIFICATION */}
          {execTab === 'manage_offers' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              
              {/* Offer Creation Form */}
              <div className="bg-[#0d0d0d] border border-amber-500/30 rounded-2xl p-6 space-y-4 h-fit">
                <div className="flex items-center gap-2 border-b border-zinc-900 pb-3">
                  <Gift className="w-5 h-5 text-amber-400" />
                  <h3 className="text-xs font-mono font-bold text-amber-300 uppercase tracking-wider">
                    Создать внутренний оффер / вызов
                  </h3>
                </div>

                <form onSubmit={handleCreateOffer} className="space-y-4">
                  <div>
                    <label className="text-[11px] text-zinc-400 font-mono block mb-1">Название оффера / вызова</label>
                    <input
                      type="text"
                      required
                      placeholder="Например: Выполнить объемы продаж на +20%"
                      value={newOfferTitle}
                      onChange={e => setNewOfferTitle(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500/50 rounded-xl px-3 py-2 text-xs text-zinc-100 outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-zinc-400 font-mono block mb-1">Описание и условия выполнения</label>
                    <textarea
                      rows={3}
                      placeholder="Опишите необходимые метрики, сроки и ценность для компании..."
                      value={newOfferDesc}
                      onChange={e => setNewOfferDesc(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500/50 rounded-xl p-3 text-xs text-zinc-100 outline-none resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] text-zinc-400 font-mono block mb-1">Категория</label>
                      <select
                        value={newOfferCategory}
                        onChange={e => setNewOfferCategory(e.target.value as MotivationCategory)}
                        className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-2 text-xs text-zinc-200 outline-none"
                      >
                        <option value="financial">💰 Финансы</option>
                        <option value="career">🚀 Карьера</option>
                        <option value="mindset">🧠 Мышление</option>
                        <option value="spiritual">🧘 Духовный рост</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] text-zinc-400 font-mono block mb-1">Тип награды</label>
                      <select
                        value={newOfferRewardType}
                        onChange={e => setNewOfferRewardType(e.target.value as RewardType)}
                        className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-2 text-xs text-zinc-200 outline-none"
                      >
                        <option value="bonus_rub">Денежная премия</option>
                        <option value="commission_pct">Процент прибыли</option>
                        <option value="promotion">Повышение грейда</option>
                        <option value="growth_perk">Обучение / VIP-курс</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] text-zinc-400 font-mono block mb-1">Текст награды для сотрудника</label>
                    <input
                      type="text"
                      placeholder="Например: Премия 30 000 ₽ или Повышение до Лида"
                      value={newOfferRewardDesc}
                      onChange={e => setNewOfferRewardDesc(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Опубликовать в Витрине</span>
                  </button>
                </form>
              </div>

              {/* Offers List */}
              <div className="lg:col-span-2 space-y-4">
                <h3 className="text-xs font-mono font-bold text-zinc-300 uppercase tracking-wider flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  Активные и завершенные офферы компании ({offers.length})
                </h3>

                <div className="space-y-3">
                  {offers.map(offer => (
                    <div key={offer.id} className="bg-[#0d0d0d] border border-zinc-900 p-4 rounded-2xl space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 bg-amber-500/10 border border-amber-500/30 text-amber-400 text-[10px] font-mono font-bold rounded">
                              {offer.category.toUpperCase()}
                            </span>
                            <h4 className="text-sm font-bold text-zinc-100">{offer.title}</h4>
                          </div>
                          <p className="text-xs text-zinc-400 mt-1">{offer.description}</p>
                        </div>
                        <span className={`px-2.5 py-1 text-[10px] font-mono font-bold rounded-lg border ${
                          offer.status === 'active' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' : 'bg-blue-500/10 text-blue-400 border-blue-500/30'
                        }`}>
                          {offer.status === 'active' ? 'Активно' : 'Отклик получен'}
                        </span>
                      </div>

                      <div className="pt-3 border-t border-zinc-900/80 flex items-center justify-between text-xs font-mono">
                        <span className="text-amber-300 font-bold flex items-center gap-1.5">
                          <Award className="w-4 h-4 text-amber-400" />
                          {offer.reward_description}
                        </span>
                        {offer.claimed_by && (
                          <span className="text-zinc-500 text-[11px]">
                            Откликнулся сотрудник ID: {offer.claimed_by.slice(0, 8)}...
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

            </div>
          )}

          {/* TAB 3: MANAGE MEDIA */}
          {execTab === 'manage_media' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="bg-[#0d0d0d] border border-blue-500/30 rounded-2xl p-6 space-y-4 h-fit">
                <div className="flex items-center gap-2 border-b border-zinc-900 pb-3">
                  <Tv className="w-5 h-5 text-blue-400" />
                  <h3 className="text-xs font-mono font-bold text-blue-300 uppercase tracking-wider">
                    Добавить видео или мастер-класс
                  </h3>
                </div>

                <form onSubmit={handleCreateMedia} className="space-y-4">
                  <div>
                    <label className="text-[11px] text-zinc-400 font-mono block mb-1">Название урока / видео</label>
                    <input
                      type="text"
                      required
                      placeholder="Например: Дисциплина и тайм-менеджмент"
                      value={newMediaTitle}
                      onChange={e => setNewMediaTitle(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 focus:border-blue-500/50 rounded-xl px-3 py-2 text-xs text-zinc-100 outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-zinc-400 font-mono block mb-1">Ссылка на видео (YouTube / VK / RuTube)</label>
                    <input
                      type="url"
                      required
                      placeholder="https://www.youtube.com/watch?v=..."
                      value={newMediaUrl}
                      onChange={e => setNewMediaUrl(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-zinc-400 font-mono block mb-1">Описание мастер-класса</label>
                    <textarea
                      rows={2}
                      placeholder="Краткое описание ключевых идей..."
                      value={newMediaDesc}
                      onChange={e => setNewMediaDesc(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-zinc-100 outline-none resize-none"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 bg-blue-500 hover:bg-blue-400 text-black font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Добавить в базу знаний</span>
                  </button>
                </form>
              </div>

              <div className="lg:col-span-2 space-y-4">
                <h3 className="text-xs font-mono font-bold text-zinc-300 uppercase tracking-wider flex items-center gap-2">
                  <Tv className="w-4 h-4 text-blue-400" />
                  Опубликованные видео-материалы ({mediaList.length})
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {mediaList.map(item => (
                    <div key={item.id} className="bg-[#0d0d0d] border border-zinc-900 rounded-2xl p-4 space-y-3">
                      <div className="aspect-video bg-zinc-950 border border-zinc-800 rounded-xl flex items-center justify-center relative overflow-hidden group">
                        <div className="w-12 h-12 rounded-full bg-blue-500/20 border border-blue-500/40 text-blue-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                          <Play className="w-5 h-5 fill-blue-400 ml-0.5" />
                        </div>
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-zinc-100">{item.title}</h4>
                        <p className="text-[11px] text-zinc-400 line-clamp-2 mt-1">{item.description}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

        </div>
      )}

      {/* =========================================================================
          VIEW MODE 2: EMPLOYEE MOTIVATION & GROWTH HUB (FOR ALL EMPLOYEES)
         ========================================================================= */}
      {viewMode === 'employee_hub' && (
        <div className="space-y-6">
          
          {/* Individual Performance Card Banner */}
          <div className="bg-gradient-to-r from-amber-950/30 via-[#0d0d0d] to-emerald-950/30 border border-amber-500/30 p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px] font-mono font-bold rounded-lg uppercase">
                  Ваш персональный хаб роста
                </span>
                <span className="text-xs text-zinc-400 font-mono">ID: {currentEmployeeId?.slice(0, 8)}...</span>
              </div>
              <h3 className="text-lg font-bold text-zinc-100">
                Здравствуйте, {currentUser?.full_name || 'Коллега'}!
              </h3>
              <p className="text-xs text-zinc-400 max-w-xl">
                Здесь собраны открытые бизнес-вызовы компании, обучающие мастер-классы и индивидуальные бонусы за личные результаты.
              </p>
            </div>

            <div className="flex items-center gap-4 border-t md:border-t-0 md:border-l border-zinc-800 pt-4 md:pt-0 md:pl-6">
              <div className="text-center">
                <span className="text-2xl font-bold font-mono text-emerald-400">96%</span>
                <span className="block text-[10px] text-zinc-500 uppercase font-mono">KPI Скорости</span>
              </div>
              <div className="text-center">
                <span className="text-2xl font-bold font-mono text-amber-400">4.9</span>
                <span className="block text-[10px] text-zinc-500 uppercase font-mono">Звездный Рейтинг</span>
              </div>
              <div className="text-center">
                <span className="text-2xl font-bold font-mono text-blue-400">+450</span>
                <span className="block text-[10px] text-zinc-500 uppercase font-mono">Очков Успеха</span>
              </div>
            </div>
          </div>

          {/* SECTION 1: MARKETPLACE OF BUSINESS CHALLENGES ("Витрина офферов и вызовов") */}
          <div className="bg-[#0d0d0d] border border-zinc-900 rounded-2xl p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-900 pb-4">
              <div>
                <h3 className="text-sm font-bold text-zinc-100 uppercase tracking-wider flex items-center gap-2 font-display">
                  <Gift className="w-4 h-4 text-amber-400" />
                  Витрина бонусов и вызовов компании
                </h3>
                <p className="text-[11px] text-zinc-500 font-mono mt-0.5">
                  ОТКЛИКНИТЕСЬ НА ПЕРСПЕКТИВНЫЕ ПРОЕКТЫ ДЛЯ ПОВЫШЕНИЯ ДОХОДА И КАРЬЕРНОГО РОСТА
                </p>
              </div>

              {/* Category Filter Pills */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  onClick={() => setOfferFilterCategory('all')}
                  className={`px-3 py-1 rounded-lg text-xs font-mono font-bold cursor-pointer transition-all ${
                    offerFilterCategory === 'all' ? 'bg-amber-500 text-black' : 'bg-zinc-950 text-zinc-400 border border-zinc-900'
                  }`}
                >
                  Все
                </button>
                <button
                  onClick={() => setOfferFilterCategory('financial')}
                  className={`px-3 py-1 rounded-lg text-xs font-mono font-bold cursor-pointer transition-all ${
                    offerFilterCategory === 'financial' ? 'bg-amber-500 text-black' : 'bg-zinc-950 text-zinc-400 border border-zinc-900'
                  }`}
                >
                  💰 Финансы
                </button>
                <button
                  onClick={() => setOfferFilterCategory('career')}
                  className={`px-3 py-1 rounded-lg text-xs font-mono font-bold cursor-pointer transition-all ${
                    offerFilterCategory === 'career' ? 'bg-amber-500 text-black' : 'bg-zinc-950 text-zinc-400 border border-zinc-900'
                  }`}
                >
                  🚀 Карьера
                </button>
                <button
                  onClick={() => setOfferFilterCategory('mindset')}
                  className={`px-3 py-1 rounded-lg text-xs font-mono font-bold cursor-pointer transition-all ${
                    offerFilterCategory === 'mindset' ? 'bg-amber-500 text-black' : 'bg-zinc-950 text-zinc-400 border border-zinc-900'
                  }`}
                >
                  🧠 Мышление
                </button>
              </div>
            </div>

            {/* Offers Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredOffers.map(offer => {
                const isClaimedByMe = offer.claimed_by === currentEmployeeId;

                return (
                  <div 
                    key={offer.id} 
                    className="bg-zinc-950 border border-zinc-850 hover:border-amber-500/40 p-5 rounded-2xl flex flex-col justify-between space-y-4 transition-all group"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="px-2.5 py-0.5 bg-amber-500/10 border border-amber-500/25 text-amber-400 text-[10px] font-mono font-bold rounded-md">
                          {offer.category.toUpperCase()}
                        </span>
                        <span className="text-[10px] text-zinc-500 font-mono">
                          {offer.status === 'claimed' ? 'В процессе' : 'Доступен'}
                        </span>
                      </div>

                      <h4 className="text-sm font-bold text-zinc-100 group-hover:text-amber-300 transition-colors">
                        {offer.title}
                      </h4>
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        {offer.description}
                      </p>
                    </div>

                    <div className="space-y-3 pt-3 border-t border-zinc-900">
                      <div className="bg-amber-500/10 border border-amber-500/20 p-2.5 rounded-xl flex items-center gap-2">
                        <Award className="w-4 h-4 text-amber-400 shrink-0" />
                        <span className="text-xs font-bold text-amber-300 font-mono">
                          {offer.reward_description}
                        </span>
                      </div>

                      {isClaimedByMe ? (
                        <div className="py-2.5 bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 font-bold text-xs rounded-xl text-center flex items-center justify-center gap-2">
                          <Check className="w-4 h-4" />
                          <span>Вы приняли вызов</span>
                        </div>
                      ) : offer.status === 'claimed' ? (
                        <div className="py-2.5 bg-zinc-900 border border-zinc-800 text-zinc-500 font-bold text-xs rounded-xl text-center">
                          Уже в работе у коллеги
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleClaimOffer(offer.id)}
                          className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-amber-500/10"
                        >
                          <Flame className="w-4 h-4" />
                          <span>Взять в работу / Откликнуться</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* SECTION 2: LEARNING & MEDIA STREAM ("Лента знаний и видео-обучение") */}
          <div className="bg-[#0d0d0d] border border-zinc-900 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-900 pb-3">
              <h3 className="text-xs font-mono font-bold text-zinc-300 uppercase tracking-wider flex items-center gap-2">
                <Tv className="w-4 h-4 text-blue-400" />
                Лента видео-материалов и корпоративного мастерства
              </h3>
              <span className="text-[10px] text-zinc-500 font-mono">MEDIA STREAM</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {mediaList.map(media => (
                <div key={media.id} className="bg-zinc-950 border border-zinc-900 hover:border-blue-500/40 p-4 rounded-xl space-y-3 transition-all">
                  <div className="aspect-video bg-zinc-900 rounded-lg border border-zinc-800 flex items-center justify-center relative group cursor-pointer" onClick={() => setSelectedVideoUrl(media.media_url)}>
                    <div className="w-10 h-10 rounded-full bg-blue-500/20 border border-blue-500/40 text-blue-400 flex items-center justify-center group-hover:scale-110 transition-transform">
                      <Play className="w-4 h-4 fill-blue-400 ml-0.5" />
                    </div>
                    <span className="absolute bottom-2 right-2 px-1.5 py-0.5 bg-black/80 text-[9px] font-mono text-zinc-300 rounded">
                      {media.video_provider?.toUpperCase()}
                    </span>
                  </div>

                  <div>
                    <h4 className="text-xs font-bold text-zinc-100">{media.title}</h4>
                    <p className="text-[11px] text-zinc-400 line-clamp-2 mt-1">{media.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* SECTION 3: PERSONAL & SPIRITUAL GROWTH TRACKER */}
          <div className="bg-[#0d0d0d] border border-zinc-900 rounded-2xl p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-zinc-900 pb-3">
              <h3 className="text-xs font-mono font-bold text-zinc-300 uppercase tracking-wider flex items-center gap-2">
                <Compass className="w-4 h-4 text-purple-400" />
                Трекер личного, карьерного и духовного роста
              </h3>
              <span className="text-[10px] text-zinc-500 font-mono">GROWTH ROADMAP</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              
              {/* Career Ladder */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-zinc-200 flex items-center gap-2 font-mono">
                  <Target className="w-4 h-4 text-emerald-400" />
                  Карьерная лестница и грейды
                </h4>

                <div className="space-y-2">
                  <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex items-center justify-between text-xs">
                    <span className="text-emerald-300 font-bold font-mono">Уровень 1: Специалист направления</span>
                    <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-400 text-[10px] font-bold rounded">ПРОЙДЕНО</span>
                  </div>
                  <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl flex items-center justify-between text-xs">
                    <span className="text-amber-300 font-bold font-mono">Уровень 2: Ведущий менеджер / Лид</span>
                    <span className="px-2 py-0.5 bg-amber-500/20 text-amber-400 text-[10px] font-bold rounded">В ПРОЦЕССЕ</span>
                  </div>
                  <div className="p-3 bg-zinc-950 border border-zinc-900 rounded-xl flex items-center justify-between text-xs text-zinc-500">
                    <span className="font-mono">Уровень 3: Руководитель департамента</span>
                    <span className="text-[10px] font-bold">ЦЕЛЬ</span>
                  </div>
                </div>
              </div>

              {/* Recommended Books Checklist */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-zinc-200 flex items-center gap-2 font-mono">
                  <BookOpen className="w-4 h-4 text-blue-400" />
                  Рекомендуемая литература и мышление
                </h4>

                <div className="space-y-2 text-xs">
                  {[
                    { id: 'book-1', title: '7 навыков высокоэффективных людей (С. Кови)' },
                    { id: 'book-2', title: 'Принципы: Жизнь и работа (Рэй Далио)' },
                    { id: 'book-3', title: 'Фокус и глубинная работа в эпохе шума' },
                  ].map(book => (
                    <label key={book.id} className="p-3 bg-zinc-950 border border-zinc-900 hover:border-zinc-800 rounded-xl flex items-center gap-3 cursor-pointer">
                      <input 
                        type="checkbox"
                        checked={Boolean(readBooks[book.id])}
                        onChange={() => setReadBooks(prev => ({ ...prev, [book.id]: !prev[book.id] }))}
                        className="rounded border-zinc-800 bg-zinc-900 text-emerald-500 focus:ring-0 cursor-pointer"
                      />
                      <span className={readBooks[book.id] ? 'line-through text-zinc-500 font-mono' : 'text-zinc-200 font-mono'}>
                        {book.title}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

            </div>
          </div>

        </div>
      )}

      {/* Video Modal Player */}
      {selectedVideoUrl && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0d0d0d] border border-zinc-800 w-full max-w-3xl rounded-2xl overflow-hidden space-y-4 p-4">
            <div className="flex justify-between items-center border-b border-zinc-900 pb-3">
              <h4 className="text-xs font-mono font-bold text-zinc-200">Просмотр учебного видео</h4>
              <button 
                onClick={() => setSelectedVideoUrl(null)}
                className="text-zinc-400 hover:text-zinc-100 text-xs font-mono font-bold px-2 py-1 bg-zinc-900 rounded"
              >
                Закрыть [ESC]
              </button>
            </div>
            <div className="aspect-video bg-black rounded-xl overflow-hidden">
              <iframe 
                src={selectedVideoUrl.replace('watch?v=', 'embed/')} 
                className="w-full h-full"
                allowFullScreen
              />
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
