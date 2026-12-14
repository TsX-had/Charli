import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Plus, 
  Users, 
  Database, 
  Search, 
  Layers, 
  CheckSquare, 
  Clock, 
  TrendingUp, 
  Sparkles, 
  Filter, 
  RotateCcw, 
  X, 
  AlertCircle, 
  CheckCircle2, 
  Info,
  Calendar,
  ChevronRight,
  ShieldCheck,
  Zap,
  Network,
  Building,
  Key,
  KeyRound,
  ChevronDown,
  UserCheck,
  PlusCircle,
  FolderOpen,
  Sun,
  Moon,
  Mic,
  Crown,
  Lock,
  Receipt,
  FolderMinus,
  FolderKanban,
  Folder,
  Maximize2,
  ShieldAlert
} from 'lucide-react';

import { Task, Employee, SupabaseConfig, TaskStatus, TaskPriority, EmployeeRole, UserStatus, getUserStatusLabel, getRoleLabel, Organization, Expense, Project, CalendarPlan, ExpenseSplit, ProjectIncome, Contractor } from './types';
import { notifyTaskAssigned, notifyTaskStatusChanged, notifyCalendarReminder, notifyTaskReminder } from './lib/telegramNotifications';
import { playNotificationSound, playAudioBeep } from './lib/audioNotification';
import CustomDropdown, { USER_STATUS_OPTIONS } from './components/CustomDropdown';
import { 
  getSupabaseConfig, 
  saveSupabaseConfig, 
  fetchEmployees, 
  fetchTasks, 
  addEmployee, 
  updateEmployeeInDB, 
  deleteEmployeeInDB, 
  addTaskToDB, 
  updateTaskInDB, 
  deleteTaskInDB,
  createObserverReviewTasksForCompletedTask,
  fetchOrganizations,
  addOrganization,
  fetchExpenses,
  addExpense,
  fetchProjects,
  addProject,
  updateProjectInDB,
  deleteProjectInDB,
  getProjectOwnerId,
  seedInitialDataToSupabase,
  checkDatabaseVersion,
  CURRENT_DB_VERSION,
  getOrCreateEmployeeFromTelegramUser,
  getTelegramUserContext,
  initTelegramAuth,
  subscribeToRealtimeTable,
  getSupabaseClient,
  setSupabaseAccessToken,
  getSupabaseAccessToken,
  parseDateToString,
  addCalendarPlan,
  updateCalendarPlan,
  fetchCalendarPlans,
  fetchExpenseSplits,
  fetchProjectIncomes,
  fetchContractors,
  updateUserOnlineStatus,
  sanitizeTokensForNonAdmin,
  isRolePrivileged
} from './lib/db';

import TaskCard from './components/TaskCard';
import TaskFormModal from './components/TaskFormModal';
import EmployeeModal from './components/EmployeeModal';
import SupabaseConfigModal from './components/SupabaseConfigModal';
import TaskDetailDrawer from './components/TaskDetailDrawer';
import CalendarPanel from './components/CalendarPanel';
import DbReleaseNotesModal from './components/DbReleaseNotesModal';
import AiAssistantModal from './components/AiAssistantModal';
import PerformancePanel from './components/PerformancePanel';
import ExpensesPanel from './components/ExpensesPanel';
import ProjectsPanel from './components/ProjectsPanel';
import ProjectManagerModal from './components/ProjectManagerModal';
import N8nAgentModal from './components/N8nAgentModal';
import VoiceTaskRecordModal from './components/VoiceTaskRecordModal';
import DocumentsVaultModal from './components/DocumentsVaultModal';
import { ProfileSwitcherModal } from './components/ProfileSwitcherModal';
import UserAvatar from './components/UserAvatar';
import { triggerTelegramHaptic, safeEnableClosingConfirmation } from './lib/telegramHelpers';

const safeConfirm = (message: string): boolean => {
  try {
    return window.confirm(message);
  } catch (e) {
    console.warn("window.confirm was blocked or failed, proceeding with true fallback", e);
    return true;
  }
};

export default function App() {
  // Theme is locked strictly to dark mode
  const theme = 'dark';

  // Custom logo state with server and local storage persistence
  const [customLogo, setCustomLogo] = useState<string | null>(() => {
    try {
      return localStorage.getItem('customLogo');
    } catch {
      return null;
    }
  });

  // Logo scaling percentage state with server and local storage persistence
  const [logoScale, setLogoScale] = useState<number>(() => {
    try {
      const stored = localStorage.getItem('logoScale');
      return stored ? Number(stored) : 100;
    } catch {
      return 100;
    }
  });

  // Fetch shared application logo on init and preserve local logo
  useEffect(() => {
    const localLogo = (() => {
      try { return localStorage.getItem('customLogo'); } catch { return null; }
    })();
    const localScale = (() => {
      try { const s = localStorage.getItem('logoScale'); return s ? Number(s) : 100; } catch { return 100; }
    })();

    fetch('/api/app-logo')
      .then(res => res.json())
      .then(data => {
        if (data && data.customLogo) {
          setCustomLogo(data.customLogo);
          try { localStorage.setItem('customLogo', data.customLogo); } catch {}
        } else if (localLogo) {
          // Keep local logo and sync it to server so server persists it too
          setCustomLogo(localLogo);
          fetch('/api/app-logo', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ customLogo: localLogo, logoScale: localScale })
          }).catch(() => {});
        } else {
          setCustomLogo(null);
        }

        if (data && data.logoScale) {
          setLogoScale(data.logoScale);
          try { localStorage.setItem('logoScale', String(data.logoScale)); } catch {}
        }
      })
      .catch(() => {
        if (localLogo) {
          setCustomLogo(localLogo);
        }
      });
  }, []);

  const saveLogoToServer = (logo: string | null, scale: number) => {
    fetch('/api/app-logo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customLogo: logo, logoScale: scale })
    }).catch(e => console.warn('[App Logo Sync Error]', e));
  };

  const handleLogoScaleChange = (scale: number) => {
    try {
      localStorage.setItem('logoScale', String(scale));
      setLogoScale(scale);
      saveLogoToServer(customLogo, scale);
    } catch {}
  };

  // Dropdown states for custom styled dropdown overlays
  const [showStatusFilterDropdown, setShowStatusFilterDropdown] = useState(false);
  const [showAssigneeFilterDropdown, setShowAssigneeFilterDropdown] = useState(false);
  const [showPriorityFilterDropdown, setShowPriorityFilterDropdown] = useState(false);
  const [showMobileStatusDropdown, setShowMobileStatusDropdown] = useState(false);
  const [showMobileAssigneeDropdown, setShowMobileAssigneeDropdown] = useState(false);
  const [showMobilePriorityDropdown, setShowMobilePriorityDropdown] = useState(false);

  const logoInputRef = useRef<HTMLInputElement>(null);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const reader = new FileReader();
      reader.onload = (event) => {
        const base64 = event.target?.result as string;
        try {
          localStorage.setItem('customLogo', base64);
          setCustomLogo(base64);
          saveLogoToServer(base64, logoScale);
          triggerSyncNotification('success', 'Логотип успешно обновлен!');
        } catch {
          triggerSyncNotification('error', 'Размер файла превышает лимит. Выберите меньший файл.');
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleResetLogo = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerSyncNotification('error', 'Сброс логотипа защищен и отключен.');
  };

  const handleLogoChange = (base64: string | null) => {
    if (base64) {
      try {
        localStorage.setItem('customLogo', base64);
        setCustomLogo(base64);
        saveLogoToServer(base64, logoScale);
        triggerSyncNotification('success', 'Логотип успешно обновлен!');
      } catch {
        triggerSyncNotification('error', 'Размер файла превышает лимит. Выберите меньший файл.');
      }
    } else {
      triggerSyncNotification('error', 'Сброс логотипа защищен и отключен.');
    }
  };

  // Active profile bound strictly to Telegram User ID
  const [currentEmployeeId, setCurrentEmployeeId] = useState<string>(() => {
    return localStorage.getItem('current_profile_id') || localStorage.getItem('currentEmployeeId') || '';
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('light-theme');
  }, []);

  // AI Chat & Documents Vault modal control states
  const [isAiChatOpen, setIsAiChatOpen] = useState(false);
  const [isN8nModalOpen, setIsN8nModalOpen] = useState(false);
  const [isProfileSwitcherOpen, setIsProfileSwitcherOpen] = useState(false);
  const [isDocumentsVaultOpen, setIsDocumentsVaultOpen] = useState(false);

  // Database Configuration State
  const [dbConfig, setDbConfig] = useState<SupabaseConfig | null>(null);
  const [dbVersionWarning, setDbVersionWarning] = useState<{ isMismatch: boolean; currentVersion: string | null; requiredVersion: string } | null>(null);
  const [isDbReleaseNotesOpen, setIsDbReleaseNotesOpen] = useState(false);
  
  // App Data State
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [calendarPlans, setCalendarPlans] = useState<CalendarPlan[]>([]);
  const [expenseSplits, setExpenseSplits] = useState<ExpenseSplit[]>([]);
  const [projectIncomes, setProjectIncomes] = useState<ProjectIncome[]>([]);
  const [contractors, setContractors] = useState<Contractor[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [syncMessage, setSyncMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Helper to extract meeting/event ID from deep link (query, hash or Telegram WebApp start_param)
  const extractDeepLinkMeetingId = () => {
    if (typeof window === 'undefined') return null;
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const tg = (window as any).Telegram?.WebApp;
      const startParam = String(tg?.initDataUnsafe?.start_param || '').trim();

      const id = urlParams.get('event_id') || urlParams.get('meeting_id') || urlParams.get('plan_id') ||
                 hashParams.get('event_id') || hashParams.get('meeting_id') || hashParams.get('plan_id');
      if (id) return id.trim();

      if (startParam) {
        return startParam.replace(/^(?:event_|meeting_|plan_)/, '').trim();
      }
    } catch {}
    return null;
  };

  const [deepLinkMeetingId, setDeepLinkMeetingId] = useState<string | null>(() => extractDeepLinkMeetingId());

  // Active View Tab: 'board' | 'calendar' | 'projects' | 'performance' | 'expenses'
  // When opened via meeting link, prioritize calendar immediately so it doesn't default to tasks!
  const [activeView, setActiveView] = useState<'board' | 'calendar' | 'projects' | 'performance' | 'expenses'>(() => {
    return extractDeepLinkMeetingId() ? 'calendar' : 'board';
  });

  // Organization filter and creation state
  const [selectedOrgId, setSelectedOrgId] = useState<string>('all');
  const [selectedProjectFilter, setSelectedProjectFilter] = useState<string>('all');
  const [showOrgDropdown, setShowOrgDropdown] = useState(false);
  const [showProjectFilterDropdown, setShowProjectFilterDropdown] = useState(false);
  const [showCreateOrgForm, setShowCreateOrgForm] = useState(false);
  const [isProjectManagerOpen, setIsProjectManagerOpen] = useState(false);
  
  // New Org Form State
  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgInviteCode, setNewOrgInviteCode] = useState('');
  const [newOrgAdminTg, setNewOrgAdminTg] = useState('');

  // Telegram SDK Info State
  const [tgUser, setTgUser] = useState<any>(null);
  const [isTelegramWebApp, setIsTelegramWebApp] = useState(false);

  // Active UI filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<TaskStatus | 'all'>('all');
  const [selectedAssignee, setSelectedAssignee] = useState('all');
  const [selectedPriority, setSelectedPriority] = useState('all');
  const [showOverdueOnly, setShowOverdueOnly] = useState(false);
  const [isGroupedByProject, setIsGroupedByProject] = useState(false);

  // Mobile View Tabs for Kanban: 'todo' | 'in_progress' | 'done'
  const [mobileTab, setMobileTab] = useState<TaskStatus>('todo');
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  // Modal / Drawer Control State
  const [isTaskFormOpen, setIsTaskFormOpen] = useState(false);
  const [isVoiceRecordModalOpen, setIsVoiceRecordModalOpen] = useState(false);
  const [isEmployeeModalOpen, setIsEmployeeModalOpen] = useState(false);
  const [isSupabaseModalOpen, setIsSupabaseModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [activeDrawerTask, setActiveDrawerTask] = useState<Task | null>(null);

  // Check N8N Agent configuration (strictly for owner/admin)
  const [hasN8nConfig, setHasN8nConfig] = useState<boolean>(false);

  const checkN8nConfig = () => {
    try {
      const storedRole = localStorage.getItem('current_user_role') || sessionStorage.getItem('user_role');
      if (storedRole && storedRole !== 'owner' && storedRole !== 'admin') {
        setHasN8nConfig(false);
        return;
      }
      const saved = localStorage.getItem('n8n_agent_config');
      if (saved) {
        const parsed = JSON.parse(saved);
        setHasN8nConfig(Boolean(parsed?.webhookUrl));
      } else {
        setHasN8nConfig(false);
      }
    } catch (e) {
      setHasN8nConfig(false);
    }
  };

  useEffect(() => {
    checkN8nConfig();
  }, [isN8nModalOpen]);

  // Helper for safe Telegram WebApp requestFullscreen (supported in Bot API 8.0+)
  const safeRequestFullscreen = (tg: any) => {
    if (!tg) return;
    try {
      const isVersionSupported = typeof tg.isVersionAtLeast === 'function' ? tg.isVersionAtLeast('8.0') : false;
      if (isVersionSupported && typeof tg.requestFullscreen === 'function') {
        tg.requestFullscreen();
      }
    } catch (e) {
      // Ignore unsupported version errors gracefully
    }
  };

  // Функция для кнопки «На весь экран» с поддержкой всех устройств (Мобильные, Планшеты, ПК)
  const requestFullScreen = () => {
    const tg = (window as any).Telegram?.WebApp;
    if (tg) {
      try {
        if (typeof tg.ready === 'function') tg.ready();
        if (typeof tg.expand === 'function') tg.expand();
        safeRequestFullscreen(tg);
      } catch (e) {
        console.log('Telegram requestFullscreen error:', e);
      }
    }

    // HTML5 Fullscreen API fallback для ПК, планшетов и браузеров
    if (document.documentElement && !document.fullscreenElement) {
      const docEl = document.documentElement as any;
      const requestFs =
        docEl.requestFullscreen ||
        docEl.webkitRequestFullscreen ||
        docEl.mozRequestFullScreen ||
        docEl.msRequestFullscreen;
      if (typeof requestFs === 'function') {
        try {
          requestFs.call(docEl);
        } catch (e) {}
      }
    }
  };

  // Перехват нажатия Escape, чтобы окно автоматически разворачивалось обратно
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        const tg = (window as any).Telegram?.WebApp;
        if (tg) {
          if (typeof tg.expand === 'function') tg.expand();
          safeRequestFullscreen(tg);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // 1. Initialize Telegram WebApp SDK & Config
  useEffect(() => {
    // Load Supabase configuration locally first
    const savedConfig = getSupabaseConfig();
    setDbConfig(savedConfig);

    // Fetch unified database configuration from server to sync mobile, web & Telegram clients automatically
    const syncServerConfig = async () => {
      try {
        const res = await fetch('/api/db-config');
        if (res.ok) {
          const data = await res.json();
          if (data?.config?.url && data?.config?.anonKey && !data.config.url.includes('supabase-kong')) {
            setDbConfig(data.config);
            try {
              localStorage.setItem('taskflow_supabase_config', JSON.stringify(data.config));
            } catch (e) {}
          } else {
            const cleanConfig = getSupabaseConfig();
            if (cleanConfig) {
              setDbConfig(cleanConfig);
            }
          }
        }
      } catch (err) {
        console.debug('Server db-config sync error:', err);
      }
    };
    syncServerConfig();

    // Initialize Telegram WebApp strictly once to prevent duplicate ready and expand events
    try {
      const tg = (window as any).Telegram?.WebApp;
      if (tg) {
        if (!(window as any)._telegramWebAppInitialized) {
          if (typeof tg.ready === 'function') tg.ready();
          if (typeof tg.expand === 'function') tg.expand();
          safeRequestFullscreen(tg);
          safeEnableClosingConfirmation();
          (window as any)._telegramWebAppInitialized = true;
        }

        // Keep mini app expanded on viewport changes and re-request fullscreen
        const handleViewportChanged = () => {
          if (tg && !tg.isExpanded) {
            if (typeof tg.expand === 'function') tg.expand();
            safeRequestFullscreen(tg);
          }
        };
        tg.onEvent?.('viewportChanged', handleViewportChanged);
        tg.onEvent?.('fullscreenChanged', handleViewportChanged);
        tg.onEvent?.('fullscreenFailed', () => {
          tg.expand();
        });
        
        const parseJsonSafe = (raw: string | null | undefined) => {
          if (!raw) return null;
          const trimmed = raw.trim();
          if (!trimmed) return null;
          try {
            return JSON.parse(trimmed);
          } catch (e) {
            try {
              return JSON.parse(decodeURIComponent(trimmed));
            } catch (e2) {
              try {
                return JSON.parse(decodeURIComponent(decodeURIComponent(trimmed)));
              } catch (e3) {
                return null;
              }
            }
          }
        };

        const extractTelegramUser = () => {
          if (typeof window === 'undefined') return null;
          const windowTg = (window as any).Telegram?.WebApp;
          
          // 1. Direct object from WebApp SDK
          if (windowTg?.initDataUnsafe?.user) {
            return windowTg.initDataUnsafe.user;
          }

          // 2. Parsed string from windowTg.initData
          if (windowTg?.initData) {
            try {
              const params = new URLSearchParams(windowTg.initData);
              const userRaw = params.get('user');
              const parsed = parseJsonSafe(userRaw);
              if (parsed) return parsed;
            } catch (e) {
              console.warn('Failed to parse initData user:', e);
            }
          }

          // 3. Location hash or search parameters
          try {
            const rawUrlParams = new URLSearchParams(window.location.search || window.location.hash.replace(/^#/, ''));
            const tgWebAppData = rawUrlParams.get('tgWebAppData') || rawUrlParams.get('initData');
            if (tgWebAppData) {
              const innerParams = new URLSearchParams(tgWebAppData);
              const userRaw = innerParams.get('user');
              const parsed = parseJsonSafe(userRaw);
              if (parsed) return parsed;
            }
            const directUser = rawUrlParams.get('user');
            const parsed = parseJsonSafe(directUser);
            if (parsed) return parsed;
          } catch (e) {
            console.warn('Failed to parse location user:', e);
          }

          return null;
        };

        const detectTgUser = () => {
          const user = extractTelegramUser();
          if (user && (user.id || user.first_name || user.username)) {
            console.log('[Telegram WebApp User Detected]', user);
            if (user.id) {
              const currentTgId = String(user.id);
              try {
                const storedTgId = localStorage.getItem('last_telegram_user_id');
                if (storedTgId && String(storedTgId) !== currentTgId) {
                  console.log(`[User Switch Detected] Switched from ${storedTgId} to ${currentTgId}. Clearing session.`);
                  localStorage.clear();
                  sessionStorage.clear();
                  localStorage.setItem('last_telegram_user_id', currentTgId);
                  setSupabaseAccessToken(null);
                  const client = getSupabaseClient(dbConfig);
                  if (client) {
                    client.auth.signOut().catch(() => {});
                  }
                } else if (!storedTgId) {
                  localStorage.setItem('last_telegram_user_id', currentTgId);
                }
              } catch (e) {
                console.warn('[User switch check error]', e);
              }
            }
            if (user?.photo_url) {
              try {
                localStorage.setItem('telegram_photo_url', user.photo_url);
              } catch (_) {}
            }
            setTgUser(user);
            setIsTelegramWebApp(true);
            return true;
          }
          return false;
        };

        if (!detectTgUser()) {
          const interval = setInterval(() => {
            if (detectTgUser()) {
              clearInterval(interval);
            }
          }, 150);
          setTimeout(() => clearInterval(interval), 5000);
        }
      }
    } catch (e) {
      console.error('Failed to initialize Telegram WebApp SDK', e);
    }
  }, []);

  // Lock body scroll on mobile when any modal or drawer is open
  const isAnyModalOpen = Boolean(
    isTaskFormOpen || 
    activeDrawerTask || 
    isEmployeeModalOpen || 
    isSupabaseModalOpen || 
    showCreateOrgForm || 
    isProjectManagerOpen ||
    isProfileSwitcherOpen
  );

  useEffect(() => {
    if (isAnyModalOpen) {
      document.body.classList.add('modal-open');
    } else {
      document.body.classList.remove('modal-open');
    }
    return () => {
      document.body.classList.remove('modal-open');
    };
  }, [isAnyModalOpen]);

  // 2. Load Tasks, Employees, Organizations, Expenses and Projects from selected DB Config
  const loadData = async (config: SupabaseConfig | null) => {
    const accessToken = getSupabaseAccessToken();
    if (!accessToken) {
      console.warn('[loadData] ⏳ Пропуск загрузки данных: отсутствует JWT-токен авторизации (ожидание завершения авторизации).');
      return;
    }

    setIsLoading(true);
    const timestamp = new Date().toLocaleTimeString();
    console.log(`%c[loadData] 🚀 Запуск загрузки данных (${timestamp})`, 'color: #10b981; font-weight: bold;', {
      hasConfig: Boolean(config),
      supabaseUrl: config?.url || 'Локальный режим (без Supabase)',
    });

    if (config) {
      // Non-blocking asynchronous DB version check
      checkDatabaseVersion(config).then((verCheck) => {
        if (!verCheck.isUpToDate) {
          setDbVersionWarning({
            isMismatch: true,
            currentVersion: verCheck.currentVersion,
            requiredVersion: verCheck.requiredVersion
          });
        } else {
          setDbVersionWarning(null);
        }
      }).catch((e) => {
        console.warn('[DB Version Check Non-blocking]', e);
        setDbVersionWarning(null);
      });
    } else {
      setDbVersionWarning(null);
    }

    try {
      const results = await Promise.allSettled([
        fetchEmployees(config).then(res => ({ type: 'Сотрудники', data: res })),
        fetchTasks(config).then(res => ({ type: 'Задачи', data: res })),
        fetchOrganizations(config, currentEmployeeId).then(res => ({ type: 'Организации', data: res })),
        fetchExpenses(config, currentEmployeeId).then(res => ({ type: 'Расходы', data: res })),
        fetchProjects(config, currentEmployeeId).then(res => ({ type: 'Проекты', data: res })),
        fetchCalendarPlans(config).then(res => ({ type: 'Календарные планы', data: res })),
        fetchExpenseSplits(config).then(res => ({ type: 'Сплиты расходов', data: res })),
        fetchProjectIncomes(config, undefined, currentEmployeeId).then(res => ({ type: 'Поступления', data: res })),
        fetchContractors(config).then(res => ({ type: 'Контрагенты', data: res })),
      ]);

      const loadedData: Record<string, any> = {};
      const errors: Array<{ type: string; reason: any }> = [];

      results.forEach((result, idx) => {
        const key = ['employees', 'tasks', 'organizations', 'expenses', 'projects', 'calendarPlans', 'expenseSplits', 'projectIncomes', 'contractors'][idx];
        const label = ['Сотрудники', 'Задачи', 'Организации', 'Расходы', 'Проекты', 'Календарные планы', 'Сплиты расходов', 'Поступления', 'Контрагенты'][idx];

        if (result.status === 'fulfilled') {
          loadedData[key] = result.value.data;
          console.log(`%c[loadData] ✅ ${label}: загружено ${result.value.data.length} записей`, 'color: #34d399');
        } else {
          errors.push({ type: label, reason: result.reason });
          console.error(`%c[loadData Error] ❌ Ошибка при запросе сущности "${label}":`, 'color: #f43f5e; font-weight: bold;', {
            entity: label,
            reason: result.reason,
            message: result.reason?.message || String(result.reason),
            status: result.reason?.status || result.reason?.statusCode || result.reason?.code || 'N/A',
            details: result.reason?.details || result.reason?.hint || null,
            fullError: result.reason
          });
        }
      });

      if (loadedData.employees !== undefined) setEmployees(loadedData.employees);
      if (loadedData.tasks !== undefined) setTasks(loadedData.tasks);
      if (loadedData.organizations !== undefined) setOrganizations(loadedData.organizations);
      if (loadedData.expenses !== undefined) setExpenses(loadedData.expenses);
      if (loadedData.projects !== undefined) setProjects(loadedData.projects);
      if (loadedData.calendarPlans !== undefined) setCalendarPlans(loadedData.calendarPlans);
      if (loadedData.expenseSplits !== undefined) setExpenseSplits(loadedData.expenseSplits);
      if (loadedData.projectIncomes !== undefined) setProjectIncomes(loadedData.projectIncomes);
      if (loadedData.contractors !== undefined) setContractors(loadedData.contractors);

      if (errors.length > 0) {
        console.warn(`[loadData Warning] Часть данных не была загружена (${errors.length} ошибок). Подробности:`, errors);
        const firstErr = errors[0].reason;
        const statusCode = firstErr?.status || firstErr?.statusCode || firstErr?.code ? ` (Код/Статус: ${firstErr?.status || firstErr?.statusCode || firstErr?.code})` : '';
        const errMsg = firstErr?.message || 'Ошибка сети или Supabase';
        triggerSyncNotification('error', `Ошибка загрузки [${errors[0].type}]${statusCode}: ${errMsg}`);
      } else {
        console.log(`%c[loadData] 🎉 Все данные успешно загружены!`, 'color: #10b981; font-weight: bold;', {
          employees: loadedData.employees?.length || 0,
          tasks: loadedData.tasks?.length || 0,
          organizations: loadedData.organizations?.length || 0,
          expenses: loadedData.expenses?.length || 0,
          projects: loadedData.projects?.length || 0,
        });
      }
    } catch (e: any) {
      const statusCode = e?.status || e?.statusCode || e?.code || 'N/A';
      const errorMsg = e?.message || e?.error_description || String(e);
      const details = e?.details || e?.hint || '';

      console.error('%c[loadData Critical Error] 🚨 Глобальный сбой при выполнении loadData:', 'color: #ef4444; font-size: 13px; font-weight: bold;', {
        message: errorMsg,
        status: statusCode,
        details: details,
        supabaseUrl: config?.url,
        errorObject: e
      });

      triggerSyncNotification('error', `Ошибка загрузки данных (Статус/Код: ${statusCode}): ${errorMsg}`);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData(dbConfig);
  }, [dbConfig]);

  // Heartbeat to keep active employee updated in DB and mark as online ("В сети")
  useEffect(() => {
    if (!currentEmployeeId) return;

    const sendHeartbeat = async () => {
      try {
        const updated = await updateEmployeeInDB(dbConfig, currentEmployeeId, {
          updated_at: new Date().toISOString()
        });
        if (updated) {
          setEmployees(prev => prev.map(e => e.id === currentEmployeeId ? updated : e));
        }
      } catch (e) {
        console.warn('[Heartbeat warning]', e);
      }
    };

    sendHeartbeat();
    const timer = setInterval(sendHeartbeat, 25000);
    return () => clearInterval(timer);
  }, [currentEmployeeId, dbConfig]);

  const handleSeedEmptyDatabase = async () => {
    if (!dbConfig) {
      setIsSupabaseModalOpen(true);
      return;
    }
    setIsLoading(true);
    try {
      const res = await seedInitialDataToSupabase(dbConfig);
      if (res.success) {
        triggerSyncNotification('success', 'База данных Supabase заполнена данными!');
        await loadData(dbConfig);
      } else {
        triggerSyncNotification('error', res.message);
      }
    } catch (e: any) {
      triggerSyncNotification('error', `Ошибка занесения данных: ${e?.message || e}`);
    } finally {
      setIsLoading(false);
    }
  };

  // Deep-link processing for ?task_id=... or ?event_id=... / ?meeting_id=...
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const urlParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const tg = (window as any).Telegram?.WebApp;
    const startParam = String(tg?.initDataUnsafe?.start_param || '').trim();

    const taskId = urlParams.get('task_id') || hashParams.get('task_id') || (startParam.startsWith('task_') ? startParam.replace(/^task_/, '') : null);
    const eventId = urlParams.get('event_id') || urlParams.get('meeting_id') || urlParams.get('plan_id') ||
                    hashParams.get('event_id') || hashParams.get('meeting_id') || hashParams.get('plan_id') ||
                    (startParam.startsWith('event_') || startParam.startsWith('meeting_') || startParam.startsWith('plan_') ? startParam.replace(/^(?:event_|meeting_|plan_)/, '') : null);

    if (eventId) {
      setActiveView('calendar');
      setDeepLinkMeetingId(eventId);
    } else if (taskId && tasks.length > 0) {
      const found = tasks.find(t => t.id === taskId);
      if (found) {
        setActiveDrawerTask(found);
      }
    }
  }, [tasks]);

  // 3. Handle closing of all dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target) return;

      // Close Org Dropdown
      if (showOrgDropdown && !target.closest('#org-dropdown-trigger') && !target.closest('#org-dropdown-menu')) {
        setShowOrgDropdown(false);
      }

      // Close Assignee Filter Dropdown
      if (showAssigneeFilterDropdown && !target.closest('#assignee-select-filter') && !target.closest('#assignee-filter-dropdown')) {
        setShowAssigneeFilterDropdown(false);
      }

      // Close Priority Filter Dropdown
      if (showPriorityFilterDropdown && !target.closest('#priority-select-filter') && !target.closest('#priority-filter-dropdown')) {
        setShowPriorityFilterDropdown(false);
      }

      // Close Project Filter Dropdown
      if (showProjectFilterDropdown && !target.closest('#project-select-filter') && !target.closest('#project-filter-dropdown')) {
        setShowProjectFilterDropdown(false);
      }

      // Close Mobile Assignee Dropdown
      if (showMobileAssigneeDropdown && !target.closest('#mobile-assignee-select') && !target.closest('#mobile-assignee-dropdown')) {
        setShowMobileAssigneeDropdown(false);
      }

      // Close Mobile Priority Dropdown
      if (showMobilePriorityDropdown && !target.closest('#mobile-priority-select') && !target.closest('#mobile-priority-dropdown')) {
        setShowMobilePriorityDropdown(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [
    showOrgDropdown,
    showAssigneeFilterDropdown,
    showPriorityFilterDropdown,
    showMobileAssigneeDropdown,
    showMobilePriorityDropdown
  ]);

  // Synchronize currentEmployeeId state with local storage & Telegram Auth Isolation
  const handleSetCurrentEmployeeId = (id: string) => {
    // Enforce profile security and access control in Telegram WebApp
    if (employees.length > 0 && tgUser) {
      const activeEmployee = employees.find(e => 
        (e.tg_id && String(e.tg_id) === String(tgUser.id)) ||
        (tgUser.username && e.tg_username?.toLowerCase() === tgUser.username?.toLowerCase())
      );
      
      // If user is inside Telegram WebApp, enforce lock to their Telegram profile unless they are owner/admin
      if (activeEmployee && activeEmployee.id !== id && activeEmployee.role !== 'owner' && activeEmployee.role !== 'admin') {
        triggerSyncNotification('error', `Доступ заблокирован: Ваш аккаунт Telegram привязан к профилю ${activeEmployee.full_name}. Вы не можете переключиться на другого пользователя.`);
        return;
      }
    }

    setCurrentEmployeeId(id);
    try {
      localStorage.setItem('currentEmployeeId', id);
    } catch (e) {
      console.error(e);
    }
  };

  const handleResetCache = () => {
    try {
      const savedLogo = localStorage.getItem('customLogo');
      const savedScale = localStorage.getItem('logoScale');
      localStorage.clear();
      sessionStorage.clear();
      if (savedLogo) localStorage.setItem('customLogo', savedLogo);
      if (savedScale) localStorage.setItem('logoScale', savedScale);
    } catch (e) {
      console.warn('Storage clear error', e);
    }
    if (typeof (window.location as any).reload === 'function') {
      (window.location as any).reload(true);
    } else {
      window.location.href = window.location.href;
    }
  };

  const handlePurgeSession = async () => {
    try {
      const savedLogo = localStorage.getItem('customLogo');
      const savedScale = localStorage.getItem('logoScale');
      localStorage.clear();
      sessionStorage.clear();
      if (savedLogo) localStorage.setItem('customLogo', savedLogo);
      if (savedScale) localStorage.setItem('logoScale', savedScale);
      const client = getSupabaseClient(dbConfig);
      if (client) {
        await client.auth.signOut().catch(() => {});
      }
    } catch (e) {}
    if (typeof (window.location as any).reload === 'function') {
      (window.location as any).reload(true);
    } else {
      window.location.href = window.location.href;
    }
  };

  const authFlowStarted = useRef(false);

  // Safety timeout: Ensure auth loading overlay never hangs indefinitely under any circumstances
  useEffect(() => {
    if (isAuthLoading) {
      const timer = setTimeout(() => {
        setIsAuthLoading(false);
        setIsLoading(false);
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [isAuthLoading]);

  // Telegram Auth Flow with N8N -> Supabase setSession & RLS Context
  useEffect(() => {
    let isMounted = true;

    const runTelegramAuthFlow = async () => {
      if (authFlowStarted.current) {
        setIsAuthLoading(false);
        return;
      }
      authFlowStarted.current = true;

      // 1. Извлекаем Telegram WebApp SDK и параметры
      const tg = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : null;
      const tgUserLocal = tg?.initDataUnsafe?.user || tgUser;
      if (tgUserLocal?.photo_url) {
        try {
          localStorage.setItem('telegram_photo_url', tgUserLocal.photo_url);
        } catch (_) {}
      }
      const telegramId = tgUserLocal?.id ? String(tgUserLocal.id) : null;
      const initDataString = tg?.initData || '';

      const client = getSupabaseClient(dbConfig);

      if (!telegramId) {
        console.warn("Авторизация доступна только через Telegram Mini App");
        setIsAuthLoading(false);
        setIsLoading(false);
        return;
      }

      // Check User Switch in auth flow
      try {
        const storedTgId = localStorage.getItem('last_telegram_user_id');
        if (storedTgId && String(storedTgId) !== telegramId) {
          console.log(`[Telegram User Switch] User changed from ${storedTgId} to ${telegramId}. Clearing storage.`);
          localStorage.clear();
          sessionStorage.clear();
          localStorage.setItem('last_telegram_user_id', telegramId);
          setSupabaseAccessToken(null);
          if (client) {
            await client.auth.signOut().catch(() => {});
          }
        } else if (!storedTgId) {
          localStorage.setItem('last_telegram_user_id', telegramId);
        }
      } catch (e) {
        console.warn('[User Switch check error]', e);
      }

      // Constant N8N Auth Webhook URL for Mini App login
      const n8nAuthWebhookUrl = 'https://n8n.liloo.by/webhook/miniapp-login';

      try {
        // 1. Быстрая проверка существующего токена в локальном хранилище
        let hasValidSession = false;
        const storedToken = getSupabaseAccessToken();
        if (storedToken) {
          hasValidSession = true;
          console.log('[Auth] Найден активный токен пользователя в локальном хранилище');
        }

        // 2. Если токена нет — выполняем запрос к N8N
        if (!hasValidSession) {
          setIsAuthLoading(true);

          const n8nRes = await fetch(n8nAuthWebhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              event: 'telegram_auth',
              initData: initDataString,
              user: tgUserLocal,
              telegram_id: telegramId,
              timestamp: new Date().toISOString()
            })
          });

          if (!n8nRes.ok) {
            console.error('[Login Flow: N8N HTTP Error]', n8nRes.status, n8nRes.statusText);
            throw new Error('N8N_HTTP_ERROR');
          }

          const rawData = await n8nRes.json();
          console.log('[Login Flow: Step 1 Result]', rawData);

          // 1. Безопасный парсинг ответа n8n (поддержка массива, объектов и вложенного поля json)
          const item = Array.isArray(rawData) ? rawData[0] : rawData;
          const payload = item?.json || item;

          const accessToken = payload?.access_token;
          const refreshToken = payload?.refresh_token;

          // 2. Проверка токена перед установкой
          if (!accessToken || typeof accessToken !== 'string' || !accessToken.trim()) {
            console.error("Невалидные токены от n8n:", payload);
            throw new Error('INVALID_TOKEN_PAYLOAD');
          }

          const userAccessToken = accessToken.trim();
          const effectiveRefreshToken = (typeof refreshToken === 'string' && refreshToken.trim())
            ? refreshToken.trim()
            : userAccessToken;

          // 1. Сохраняем токен в память и localStorage, пересоздаем клиент с Authorization header
          setSupabaseAccessToken(userAccessToken);
          if (refreshToken) {
            try {
              localStorage.setItem('supabase_refresh_token', effectiveRefreshToken);
            } catch (_) {}
          }

          // 2. Получаем обновленный экземпляр клиента с Bearer токеном в global.headers
          const authClient = getSupabaseClient(dbConfig, userAccessToken);
          if (authClient?.realtime && typeof (authClient.realtime as any).setAuth === 'function') {
            try {
              (authClient.realtime as any).setAuth(userAccessToken);
            } catch (_) {}
          }

          console.log('[Auth] Клиент Supabase успешно инициализирован с JWT токеном в global.headers');
        }

        // 3. Загрузка профиля и организаций по Telegram ID с мягкой авто-инициализацией
        const contextRes = await getTelegramUserContext(dbConfig, telegramId, tgUserLocal);

        if (!contextRes.success || !contextRes.profile) {
          console.warn("Мягкая инициализация профиля:", contextRes.error);
          if (tgUserLocal) {
            const emp = await getOrCreateEmployeeFromTelegramUser(dbConfig, tgUserLocal);
            if (emp) {
              setCurrentEmployeeId(emp.id);
              try {
                localStorage.setItem('current_profile_id', emp.id);
                localStorage.setItem('currentEmployeeId', emp.id);
              } catch (e) {}
            }
          }
        } else {
          const currentProfile = contextRes.profile;
          const userOrganizations = contextRes.organizations || [];

          try {
            localStorage.setItem('current_profile_id', currentProfile.profile_id);
            localStorage.setItem('currentEmployeeId', currentProfile.profile_id);
          } catch (e) {}
          setCurrentEmployeeId(currentProfile.profile_id);

          const savedOrgId = localStorage.getItem('selected_organization_id');
          const hasAccessToSaved = userOrganizations.some(o => (o.organization_id || o.id) === savedOrgId);

          const activeOrgId = hasAccessToSaved 
            ? savedOrgId! 
            : (userOrganizations[0]?.organization_id || userOrganizations[0]?.id || null);

          if (activeOrgId) {
            try {
              localStorage.setItem('selected_organization_id', activeOrgId);
            } catch (e) {}
            setSelectedOrgId(activeOrgId);
          }

          if (userOrganizations.length > 0) {
            const mappedUserOrgs: Organization[] = userOrganizations.map((o: any, idx: number) => ({
              id: o.organization_id || o.id || `org_${idx}`,
              name: o.name || 'Организация',
              invite_code: o.invite_code || '',
              admin_tg: o.admin_tg || '',
              created_at: o.created_at || new Date().toISOString()
            }));
            setOrganizations(mappedUserOrgs);
          }

          console.log(`Успешный вход: ${currentProfile.name}. Активная организация: ${activeOrgId}`);
        }

        await loadData(dbConfig);
      } catch (err) {
        console.error('[Telegram Auth Error]', err);
        triggerSyncNotification(
          'error',
          'Не удалось войти в систему. Попробуйте обновить приложение или повторить попытку позже.',
          8000
        );
      } finally {
        setIsAuthLoading(false);
        setIsLoading(false);
      }
    };

    runTelegramAuthFlow();
    return () => {
      isMounted = false;
    };
  }, [tgUser, dbConfig]);

  // =========================================================================
  // ONLINE STATUS (IS_ONLINE) TRACKING & REALTIME AUDIO NOTIFICATIONS
  // =========================================================================
  const [isUserOnline, setIsUserOnline] = useState<boolean>(true);
  const isUserOnlineRef = useRef<boolean>(true);

  useEffect(() => {
    isUserOnlineRef.current = isUserOnline;
  }, [isUserOnline]);

  useEffect(() => {
    const effectiveUserId = currentEmployeeId || localStorage.getItem('current_profile_id') || localStorage.getItem('currentEmployeeId');
    if (!effectiveUserId) return;

    // 1. Initial status UPDATE: is_online = true, last_seen_at = NOW()
    updateUserOnlineStatus(dbConfig, effectiveUserId, true);
    setIsUserOnline(true);

    // Heartbeat every 2 minutes while page is active
    const heartbeatInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        updateUserOnlineStatus(dbConfig, effectiveUserId, true);
      }
    }, 120000);

    // 2. Lifecycle listeners for closing, minimizing, blur/focus
    const handleBeforeUnload = () => {
      updateUserOnlineStatus(dbConfig, effectiveUserId, false);
    };

    const handlePageHide = () => {
      updateUserOnlineStatus(dbConfig, effectiveUserId, false);
      setIsUserOnline(false);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        updateUserOnlineStatus(dbConfig, effectiveUserId, false);
        setIsUserOnline(false);
      } else if (document.visibilityState === 'visible') {
        updateUserOnlineStatus(dbConfig, effectiveUserId, true);
        setIsUserOnline(true);
      }
    };

    const handleBlur = () => {
      updateUserOnlineStatus(dbConfig, effectiveUserId, false);
      setIsUserOnline(false);
    };

    const handleFocus = () => {
      updateUserOnlineStatus(dbConfig, effectiveUserId, true);
      setIsUserOnline(true);
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);

    // Telegram WebApp lifecycle event
    const tg = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : null;
    const handleTgAppClosed = () => {
      updateUserOnlineStatus(dbConfig, effectiveUserId, false);
      setIsUserOnline(false);
    };
    if (tg?.onEvent) {
      try {
        tg.onEvent('appClosed', handleTgAppClosed);
      } catch (_) {}
    }

    return () => {
      clearInterval(heartbeatInterval);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      if (tg?.offEvent) {
        try {
          tg.offEvent('appClosed', handleTgAppClosed);
        } catch (_) {}
      }
      updateUserOnlineStatus(dbConfig, effectiveUserId, false);
    };
  }, [dbConfig, currentEmployeeId]);

  // Periodic background reminder service for scheduled meetings & tasks
  useEffect(() => {
    const checkReminders = async () => {
      const now = new Date();
      const todayStr = now.toLocaleDateString('en-CA'); // YYYY-MM-DD
      const nowTotalMinutes = now.getHours() * 60 + now.getMinutes();

      // 1. Check meeting reminders
      for (const plan of calendarPlans) {
        if (
          plan.date === todayStr &&
          plan.reminder_type !== 'none' &&
          !plan.reminder_triggered &&
          plan.reminder_datetime
        ) {
          const match = plan.reminder_datetime.match(/(\d{1,2}):(\d{2})/);
          if (match) {
            const planHours = parseInt(match[1], 10);
            const planMinutes = parseInt(match[2], 10);
            const planTotalMinutes = planHours * 60 + planMinutes;
            const diffMinutes = planTotalMinutes - nowTotalMinutes;

            // Trigger when within 15 minutes before meeting, or up to 5 minutes after start
            if (diffMinutes <= 15 && diffMinutes >= -5) {
              console.log(`[Meeting Reminder Triggered]: ${plan.title} (${plan.reminder_datetime})`);
              
              // Mark as triggered locally and in DB
              setCalendarPlans(prev => prev.map(p => p.id === plan.id ? { ...p, reminder_triggered: true } : p));
              updateCalendarPlan(dbConfig, plan.id, { reminder_triggered: true }).catch(err => {
                console.warn('Failed to update reminder_triggered in DB', err);
              });

              // Notify via Telegram Bot to all participants
              const participantEmps = (employees || []).filter(e => plan.participants?.some(p => p.employee_id === e.id));
              notifyCalendarReminder(plan, participantEmps);

              // In-app audio and visual notification
              playNotificationSound('success');
              triggerHaptic('success');
              triggerSyncNotification(
                'success',
                `⏰ Напоминание: Встреча «${plan.title}» запланирована на ${plan.reminder_datetime}!`
              );
            }
          }
        }
      }
    };

    const interval = setInterval(checkReminders, 30000);
    const timeout = setTimeout(checkReminders, 2000);

    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [calendarPlans, employees, dbConfig]);

  // In-app sound & banner notification helper for incoming tasks
  const triggerInAppNotification = (newTask: Task) => {
    // 1. Play system audio beep & chime if user is online
    if (isUserOnlineRef.current) {
      playAudioBeep(880, 0.14);
      playNotificationSound('task');
    }

    // 2. Display notification banner if relevant
    const currentUserId = currentEmployeeId || localStorage.getItem('current_profile_id') || localStorage.getItem('currentEmployeeId');
    const isAssignedToMe = (newTask.assignee_id && newTask.assignee_id === currentUserId) || (newTask.assigned_to && newTask.assigned_to === currentUserId);
    const isCreatedByMe = newTask.created_by && newTask.created_by === currentUserId;

    if (isAssignedToMe && !isCreatedByMe) {
      triggerSyncNotification('success', `📋 Вам назначена новая задача: "${newTask.title}"`, 6000);
    } else if (!isCreatedByMe) {
      triggerSyncNotification('success', `⚡ Новая задача в команде: "${newTask.title}"`, 4000);
    }
  };

  // Realtime Postgres Changes Subscription for tasks, projects, expenses, documents, files
  useEffect(() => {
    const unsubTasks = subscribeToRealtimeTable(dbConfig, 'tasks', selectedOrgId, ({ eventType, newRow, oldRow }) => {
      if (eventType === 'DELETE' && oldRow) {
        const deletedId = oldRow.id;
        if (deletedId) {
          console.log('[Realtime: Task DELETE]', deletedId);
          setTasks(prev => prev.filter(t => t.id !== deletedId));
          setActiveDrawerTask(prev => (prev?.id === deletedId ? null : prev));
        }
      } else if (eventType === 'INSERT' && newRow) {
        console.log('[Realtime: Task INSERT]', newRow);
        const newTask: Task = {
          id: newRow.id,
          organization_id: newRow.organization_id || undefined,
          project_id: newRow.project_id || undefined,
          project_name: newRow.project_name || undefined,
          parent_id: newRow.parent_id || undefined,
          title: newRow.title || '',
          description: newRow.description || '',
          status: newRow.status || 'todo',
          priority: newRow.priority || 'medium',
          is_personal: Boolean(newRow.is_personal),
          created_by: newRow.created_by || undefined,
          assignee_id: newRow.assignee_id || newRow.assigned_to || undefined,
          assigned_to: newRow.assignee_id || newRow.assigned_to || undefined,
          due_date: newRow.due_date ? parseDateToString(newRow.due_date) : undefined,
          google_doc_url: newRow.google_doc_url || undefined,
          attachments: Array.isArray(newRow.attachments) ? newRow.attachments : [],
          created_at: newRow.created_at || new Date().toISOString(),
          category: newRow.category || 'work',
          type: newRow.type || (newRow.is_bill_payment ? 'bill_payment' : 'task'),
          amount: newRow.amount !== undefined ? Number(newRow.amount) : newRow.bill_amount !== undefined ? Number(newRow.bill_amount) : undefined,
          provider_name: newRow.provider_name || undefined,
          is_bill_payment: Boolean(newRow.is_bill_payment),
          bill_amount: newRow.bill_amount !== undefined ? Number(newRow.bill_amount) : undefined,
          bill_status: newRow.bill_status || 'unpaid',
          is_recurring: Boolean(newRow.is_recurring),
          recurrence_pattern: newRow.recurrence_pattern || undefined
        };

        setTasks(prev => {
          const exists = prev.some(t => t.id === newTask.id);
          if (exists) {
            return prev.map(t => (t.id === newTask.id ? { ...t, ...newTask } : t));
          }
          return [newTask, ...prev];
        });

        triggerInAppNotification(newTask);
        fetchTasks(dbConfig).then(ts => {
          if (ts && ts.length > 0) setTasks(ts);
        });
      } else if (eventType === 'UPDATE' && newRow) {
        console.log('[Realtime: Task UPDATE]', newRow);
        if (isUserOnlineRef.current) {
          playAudioBeep(784, 0.10);
        }
        setTasks(prev => prev.map(t => {
          if (t.id === newRow.id) {
            return {
              ...t,
              ...newRow,
              is_personal: Boolean(newRow.is_personal),
              assignee_id: newRow.assignee_id || newRow.assigned_to || t.assignee_id,
              assigned_to: newRow.assignee_id || newRow.assigned_to || t.assigned_to,
              due_date: newRow.due_date ? parseDateToString(newRow.due_date) : t.due_date,
              attachments: Array.isArray(newRow.attachments) ? newRow.attachments : t.attachments
            };
          }
          return t;
        }));

        setActiveDrawerTask(prev => {
          if (prev && prev.id === newRow.id) {
            return {
              ...prev,
              ...newRow,
              is_personal: Boolean(newRow.is_personal),
              assignee_id: newRow.assignee_id || newRow.assigned_to || prev.assignee_id,
              assigned_to: newRow.assignee_id || newRow.assigned_to || prev.assigned_to,
              due_date: newRow.due_date ? parseDateToString(newRow.due_date) : prev.due_date,
              attachments: Array.isArray(newRow.attachments) ? newRow.attachments : prev.attachments
            };
          }
          return prev;
        });

        fetchTasks(dbConfig).then(ts => {
          if (ts && ts.length > 0) setTasks(ts);
        });
      }
    });

    const unsubProjects = subscribeToRealtimeTable(dbConfig, 'projects', selectedOrgId, ({ eventType, newRow, oldRow }) => {
      if (eventType === 'DELETE' && oldRow) {
        const deletedId = oldRow.id;
        if (deletedId) {
          setProjects(prev => prev.filter(p => p.id !== deletedId));
          setSelectedProjectFilter(prev => (prev === deletedId ? 'all' : prev));
          setExpenses(prev => prev.filter(e => e.project_id !== deletedId));
          fetchExpenses(dbConfig).then(exps => {
            if (exps) setExpenses(exps);
          });
        }
      } else if (eventType === 'INSERT' || eventType === 'UPDATE') {
        if (isUserOnlineRef.current) {
          playAudioBeep(698, 0.10);
        }
        fetchProjects(dbConfig).then(projs => {
          if (projs) setProjects(projs);
        });
        fetchExpenses(dbConfig).then(exps => {
          if (exps) setExpenses(exps);
        });
      }
    });

    const unsubExpenses = subscribeToRealtimeTable(dbConfig, 'expenses', selectedOrgId, ({ eventType, newRow, oldRow }) => {
      if (eventType === 'INSERT' && newRow) {
        setExpenses(prev => [newRow, ...prev.filter(e => e.id !== newRow.id)]);
        if (isUserOnlineRef.current) {
          playAudioBeep(659, 0.12);
        }
      } else if (eventType === 'UPDATE' && newRow) {
        setExpenses(prev => prev.map(e => (e.id === newRow.id ? { ...e, ...newRow } : e)));
      } else if (eventType === 'DELETE' && oldRow) {
        const deletedId = oldRow.id;
        if (deletedId) {
          setExpenses(prev => prev.filter(e => e.id !== deletedId));
        }
      }
      // Re-fetch via authorized Supabase client to ensure strict RLS synchronization
      fetchExpenses(dbConfig).then(exps => {
        if (exps) setExpenses(exps);
      });
    });

    const unsubDocuments = subscribeToRealtimeTable(dbConfig, 'documents', selectedOrgId, ({ eventType }) => {
      if (eventType === 'INSERT' || eventType === 'DELETE' || eventType === 'UPDATE') {
        if (eventType === 'INSERT' && isUserOnlineRef.current) {
          playAudioBeep(740, 0.12);
        }
        fetchProjects(dbConfig).then(projs => { if (projs) setProjects(projs); });
        fetchTasks(dbConfig).then(ts => { if (ts) setTasks(ts); });
      }
    });

    const unsubFiles = subscribeToRealtimeTable(dbConfig, 'files', selectedOrgId, ({ eventType }) => {
      if (eventType === 'INSERT' || eventType === 'DELETE' || eventType === 'UPDATE') {
        if (eventType === 'INSERT' && isUserOnlineRef.current) {
          playAudioBeep(740, 0.12);
        }
        fetchProjects(dbConfig).then(projs => { if (projs) setProjects(projs); });
        fetchTasks(dbConfig).then(ts => { if (ts) setTasks(ts); });
      }
    });

    const unsubCalendar = subscribeToRealtimeTable(dbConfig, 'calendar_plans', selectedOrgId, ({ eventType }) => {
      if (isUserOnlineRef.current && (eventType === 'INSERT' || eventType === 'UPDATE')) {
        playAudioBeep(830, 0.12);
      }
      fetchCalendarPlans(dbConfig).then(plans => {
        if (plans) setCalendarPlans(plans);
      });
    });

    return () => {
      unsubTasks();
      unsubProjects();
      unsubExpenses();
      unsubDocuments();
      unsubFiles();
      unsubCalendar();
    };
  }, [dbConfig, selectedOrgId, currentEmployeeId]);

  // WebSockets / Supabase Realtime (Subscription for project_members table)
  useEffect(() => {
    const supabase = getSupabaseClient(dbConfig);
    if (!supabase) return;

    const currentUserId = currentEmployeeId || localStorage.getItem('current_profile_id') || localStorage.getItem('currentEmployeeId');

    const memberChannel = supabase
      .channel('realtime_project_members')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'project_members'
        },
        (payload: any) => {
          console.log('[Realtime: project_members event]', payload);
          const { eventType, old: oldRow, new: newRow } = payload;

          if (eventType === 'DELETE') {
            const deletedProjectId = oldRow?.project_id;
            const deletedProfileId = oldRow?.profile_id;

            // Если удалена запись текущего пользователя — удаляем проект и связанные затраты и доходы из UI в реальном времени
            if (deletedProfileId === currentUserId && deletedProjectId) {
              setProjects((prev) => prev.filter((p) => p.id !== deletedProjectId));
              setSelectedProjectFilter((prev) => (prev === deletedProjectId ? 'all' : prev));
              setExpenses((prev) => prev.filter((e) => e.project_id !== deletedProjectId));
              setProjectIncomes((prev) => prev.filter((i) => i.project_id !== deletedProjectId));
            }
          }

          if (eventType === 'UPDATE') {
            const updatedProjectId = newRow?.project_id;
            const updatedProfileId = newRow?.profile_id;
            const canViewExpenses = newRow?.can_view_expenses;

            // Если у текущего пользователя отозван доступ к затратам/доходам по проекту
            if (updatedProfileId === currentUserId && updatedProjectId && canViewExpenses === false) {
              setExpenses((prev) => prev.filter((e) => e.project_id !== updatedProjectId));
              setProjectIncomes((prev) => prev.filter((i) => i.project_id !== updatedProjectId));
            }
          }

          // При любых изменениях в project_members вызываем fetchProjects(), fetchExpenses(), fetchProjectIncomes()
          fetchProjects(dbConfig, currentUserId).then(projs => {
            if (projs) setProjects(projs);
          });
          fetchExpenses(dbConfig, currentUserId).then(exps => {
            if (exps) setExpenses(exps);
          });
          fetchProjectIncomes(dbConfig, undefined, currentUserId).then(incs => {
            if (incs) setProjectIncomes(incs);
          });
        }
      )
      .subscribe();

    return () => {
      try {
        supabase.removeChannel(memberChannel);
      } catch (e) {}
    };
  }, [dbConfig, currentEmployeeId]);

  // Continuously ensure currentEmployeeId points to the Telegram user whenever employees list is loaded/updated
  useEffect(() => {
    if (!tgUser || employees.length === 0) return;

    const tgIdStr = String(tgUser.id);
    const usernameLower = (tgUser.username || '').replace(/^@/, '').trim().toLowerCase();
    const nameParts = [tgUser.first_name, tgUser.last_name].filter(Boolean).map(s => String(s).trim());
    const fullNameLower = nameParts.join(' ').trim().toLowerCase();

    const matched = employees.find(e => {
      if (e.tg_id && String(e.tg_id) === tgIdStr) return true;
      if (usernameLower && e.tg_username && e.tg_username.toLowerCase() === usernameLower) return true;
      if (fullNameLower && e.full_name && e.full_name.trim().toLowerCase() === fullNameLower) return true;
      return false;
    });

    if (matched && currentEmployeeId !== matched.id) {
      console.log(`[Telegram Identity Lock] Re-binding active user to matched profile: "${matched.full_name}" (${matched.id})`);
      setCurrentEmployeeId(matched.id);
      try {
        localStorage.setItem('currentEmployeeId', matched.id);
      } catch (e) {}
    }
  }, [tgUser, employees, currentEmployeeId]);

  useEffect(() => {
    if (employees.length > 0) {
      // If Telegram WebApp SDK is present or tgUser is active, DO NOT apply any default fallback.
      // Identity sync effect will handle binding exclusively to the Telegram user.
      const tg = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : null;
      const isTgContext = Boolean(tgUser) || Boolean(tg?.initData) || Boolean(tg?.initDataUnsafe?.user) || Boolean(window.location.hash.includes('tgWebAppData')) || Boolean(window.location.search.includes('tgWebAppData'));
      if (isTgContext) return;

      const exists = employees.some(e => e.id === currentEmployeeId);
      if (!currentEmployeeId || !exists) {
        // Desktop / Standalone Web Browser fallback (when NOT in Telegram WebApp)
        const defaultEmp = employees.find(e => e.role !== 'pending') || employees[0];
        if (defaultEmp) {
          setCurrentEmployeeId(defaultEmp.id);
          try {
            localStorage.setItem('currentEmployeeId', defaultEmp.id);
          } catch (e) {}
        }
      }
    }
  }, [employees, currentEmployeeId, tgUser]);

  // Helper to trigger haptic feedback in Telegram Client
  const triggerHaptic = (type: 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error' = 'light') => {
    triggerTelegramHaptic(type);
  };

  // Helper to display connection notifications
  const triggerSyncNotification = (type: 'success' | 'error', text: string, durationMs?: number) => {
    setSyncMessage({ type, text });
    setTimeout(() => setSyncMessage(null), durationMs || (type === 'error' ? 8000 : 4000));
  };

  // Listen to application-wide notification events
  useEffect(() => {
    const handleNotification = (e: any) => {
      if (e?.detail?.text) {
        triggerSyncNotification(e.detail.type || 'error', e.detail.text, e.detail.type === 'error' ? 8000 : 4000);
      }
    };
    window.addEventListener('app:notification', handleNotification);
    return () => window.removeEventListener('app:notification', handleNotification);
  }, []);

  // 3. Database & Config operations
  const handleSaveSupabaseConfig = async (newConfig: SupabaseConfig | null) => {
    saveSupabaseConfig(newConfig);
    setDbConfig(newConfig);

    // Persist unified database config on server so phone, desktop and all devices connect to the same DB
    try {
      await fetch('/api/db-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newConfig || {})
      });
      console.log('[handleSaveSupabaseConfig] Config saved to server successfully');
    } catch (e) {
      console.error('[handleSaveSupabaseConfig] Server sync error:', e);
    }

    triggerHaptic('success');
    triggerSyncNotification(
      'success', 
      newConfig ? 'Подключение к новой базе данных Supabase успешно установлено!' : 'Настройки подключения сброшены на значения по умолчанию'
    );
  };

  // 3a. Task Actions
  const handleCreateOrUpdateTask = async (taskData: Omit<Task, 'id' | 'created_at'>) => {
    triggerHaptic('light');
    
    // Inject organization scope (first check taskData.organization_id, then selectedOrgId)
    const targetOrgId = taskData.organization_id || (selectedOrgId !== 'all' ? selectedOrgId : undefined);

    if (editingTask) {
      const updated = await updateTaskInDB(dbConfig, editingTask.id, {
        ...taskData,
        organization_id: taskData.organization_id || editingTask.organization_id || targetOrgId
      });
      if (updated) {
        setTasks(prev => prev.map(t => t.id === editingTask.id ? updated : t));
        triggerSyncNotification('success', 'Задача успешно обновлена');

        if (updated.assigned_to) {
          const assignee = employees.find(e => e.id === updated.assigned_to);
          const creator = employees.find(e => e.id === updated.created_by);
          notifyTaskAssigned(updated, assignee, creator);
        }
      }
    } else {
      const created = await addTaskToDB(dbConfig, {
        ...taskData,
        organization_id: targetOrgId
      });
      if (created) {
        setTasks(prev => [created, ...prev]);
        triggerSyncNotification('success', 'Задача успешно создана');

        // Automatically reset filters to 'all' so new task is immediately visible
        setSelectedStatus('all');
        setSelectedAssignee('all');
        setSelectedPriority('all');
        setSelectedProjectFilter('all');
        setShowOverdueOnly(false);
        setSearchQuery('');

        if (created.assigned_to) {
          const assignee = employees.find(e => e.id === created.assigned_to);
          const creator = employees.find(e => e.id === created.created_by) || currentUser;
          notifyTaskAssigned(created, assignee, creator);
        }
      }
    }
    setEditingTask(null);
  };

  const handleTaskStatusChange = async (taskId: string, newStatus: TaskStatus) => {
    triggerHaptic('light');
    const updated = await updateTaskInDB(dbConfig, taskId, { status: newStatus });
    if (updated) {
      setTasks(prev => prev.map(t => t.id === taskId ? updated : t));
      triggerHaptic('success');

      if (newStatus === 'done') {
        const reviewTasks = await createObserverReviewTasksForCompletedTask(dbConfig, updated, currentEmployeeId);
        if (reviewTasks.length > 0) {
          setTasks(prev => {
            const existingIds = new Set(prev.map(t => t.id));
            const newItems = reviewTasks.filter(rt => !existingIds.has(rt.id));
            return [...newItems, ...prev];
          });
          triggerSyncNotification('success', `Создано задач на проверку для Наблюдателей: ${reviewTasks.length}`);
        }
      }

      const statusLabels: Record<TaskStatus, string> = {
        todo: 'Запланировано',
        in_progress: 'В работе',
        done: 'Выполнено'
      };
      const assignee = employees.find(e => e.id === updated.assigned_to);
      notifyTaskStatusChanged(updated, statusLabels[newStatus] || newStatus, currentUser, assignee);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    if (safeConfirm('Вы действительно хотите удалить эту задачу?')) {
      triggerHaptic('warning');
      const success = await deleteTaskInDB(dbConfig, taskId);
      if (success) {
        setTasks(prev => prev.filter(t => t.id !== taskId));
        triggerSyncNotification('success', 'Задача удалена');
        if (activeDrawerTask?.id === taskId) {
          setActiveDrawerTask(null);
        }
      }
    }
  };

  const handleUpdateTaskInDrawerState = (updatedTask: Task) => {
    // If the task does not exist in state, append it (for new subtasks)
    setTasks(prev => {
      const exists = prev.some(t => t.id === updatedTask.id);
      if (exists) {
        return prev.map(t => t.id === updatedTask.id ? updatedTask : t);
      } else {
        return [updatedTask, ...prev];
      }
    });

    if (activeDrawerTask && activeDrawerTask.id === updatedTask.id) {
      setActiveDrawerTask(updatedTask);
    }
  };

  // 3b. Organization Actions
  const handleCreateOrganizationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOrgName.trim() || !newOrgInviteCode.trim()) return;

    triggerHaptic('light');
    const added = await addOrganization(dbConfig, {
      name: newOrgName.trim(),
      invite_code: newOrgInviteCode.trim(),
      admin_tg: newOrgAdminTg.trim() || tgUser?.username || 'admin'
    });

    setOrganizations(prev => [added, ...prev]);
    setSelectedOrgId(added.id);
    setNewOrgName('');
    setNewOrgInviteCode('');
    setNewOrgAdminTg('');
    setShowCreateOrgForm(false);
    setShowOrgDropdown(false);
    triggerSyncNotification('success', `Организация «${added.name}» добавлена`);
  };

  const handleAddProject = async (projectData: Omit<Project, 'id' | 'created_at'>): Promise<Project | null> => {
    triggerHaptic('light');
    const creatorId = currentEmployeeId || localStorage.getItem('current_profile_id') || localStorage.getItem('currentEmployeeId') || undefined;
    
    // Ensure organization_id is properly bound to current activeOrganizationId
    const activeOrgId = projectData.organization_id || (selectedOrgId !== 'all' ? selectedOrgId : (organizations[0]?.id || undefined));
    const payloadWithOrg = {
      ...projectData,
      organization_id: activeOrgId
    };

    const created = await addProject(dbConfig, payloadWithOrg, creatorId);
    if (!created) {
      return null;
    }

    // Загрузка актуального списка проектов из БД
    const refreshedProjects = await fetchProjects(dbConfig);
    if (refreshedProjects && refreshedProjects.length > 0) {
      setProjects(refreshedProjects);
    } else {
      setProjects(prev => [created, ...prev.filter(p => p.id !== created.id)]);
    }

    triggerSyncNotification('success', `Проект «${created.name}» создан`);
    return created;
  };

  const handleDeleteProject = async (projectId: string): Promise<void> => {
    triggerHaptic('medium');
    const client = getSupabaseClient(dbConfig);
    if (client) {
      try {
        const { data: { session } } = await client.auth.getSession();
        if (!session) {
          console.error('Сессия отсутствует!');
        }

        const { error } = await client
          .from('projects')
          .delete()
          .eq('id', projectId);

        if (error) {
          console.error('Ошибка удаления проекта:', error);
          alert(`Не удалось удалить проект: ${error.message}`);
          return;
        } else {
          // Мгновенное удаление из локального состояния
          setProjects(prev => prev.filter(p => p.id !== projectId));
          setSelectedProjectFilter(prev => prev === projectId ? 'all' : prev);
          triggerSyncNotification('success', `Проект удален`);
          return;
        }
      } catch (err: any) {
        console.error('Ошибка удаления проекта:', err);
        alert(`Не удалось удалить проект: ${err?.message || err}`);
        return;
      }
    }

    const success = await deleteProjectInDB(dbConfig, projectId);
    if (success) {
      setProjects(prev => prev.filter(p => p.id !== projectId));
      setSelectedProjectFilter(prev => prev === projectId ? 'all' : prev);
      triggerSyncNotification('success', `Проект удален`);
    }
  };

  const handleUpdateProject = async (projectId: string, updates: Partial<Project>): Promise<void> => {
    triggerHaptic('light');
    await updateProjectInDB(dbConfig, projectId, updates);
    triggerSyncNotification('success', `Проект обновлен`);
    loadData(dbConfig);
  };

  // 3c. Employee Actions
  const handleAddEmployee = async (employeeData: Omit<Employee, 'id' | 'created_at'>): Promise<Employee> => {
    triggerHaptic('light');
    const created = await addEmployee(dbConfig, employeeData);
    if (created) {
      setEmployees(prev => [created, ...prev]);
      triggerSyncNotification('success', `Сотрудник ${created.full_name} добавлен`);
    }
    return created;
  };

  const handleUpdateEmployeeRole = async (employeeId: string, newRole: EmployeeRole) => {
    triggerHaptic('light');
    const updated = await updateEmployeeInDB(dbConfig, employeeId, { role: newRole });
    if (updated) {
      setEmployees(prev => prev.map(e => e.id === employeeId ? updated : e));
      triggerSyncNotification(
        'success', 
        newRole === 'employee' ? 'Заявка принята! Сотрудник добавлен в штат' : `Роль успешно обновлена`
      );
      triggerHaptic('success');
    }
  };

  const handleUpdateEmployeeStatus = async (employeeId: string, newStatus: UserStatus, statusMessage?: string) => {
    triggerHaptic('light');
    const updated = await updateEmployeeInDB(dbConfig, employeeId, { 
      user_status: newStatus,
      status_message: statusMessage
    });
    if (updated) {
      setEmployees(prev => prev.map(e => e.id === employeeId ? updated : e));
      triggerSyncNotification(
        'success', 
        `Статус изменен на "${getUserStatusLabel(newStatus)}"`
      );
      triggerHaptic('success');
    }
  };

  const handleDeleteEmployee = async (employeeId: string) => {
    if (safeConfirm('Вы действительно хотите удалить этого сотрудника/заявку из организации?')) {
      triggerHaptic('warning');
      const success = await deleteEmployeeInDB(dbConfig, employeeId);
      if (success) {
        setEmployees(prev => prev.filter(e => e.id !== employeeId));
        triggerSyncNotification('success', 'Сотрудник удален');
      }
    }
  };

  const handleOpenEditTask = (task: Task) => {
    setEditingTask(task);
    setIsTaskFormOpen(true);
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedStatus('all');
    setSelectedAssignee('all');
    setSelectedPriority('all');
    setSelectedProjectFilter('all');
    setShowOverdueOnly(false);
    triggerHaptic('light');
  };

  const currentUser = employees.find(e => e.id === currentEmployeeId);
  const isOwner = currentUser?.role === 'owner';
  const isCurrentUserAdmin = currentUser ? (currentUser.role === 'owner' || currentUser.role === 'admin') : false;

  // Synchronize and sanitize permissions based on active role
  useEffect(() => {
    if (currentUser?.role) {
      try {
        localStorage.setItem('current_user_role', currentUser.role);
        sessionStorage.setItem('user_role', currentUser.role);
      } catch (_) {}
      sanitizeTokensForNonAdmin(currentUser.role);
      checkN8nConfig();
    }
  }, [currentUser?.role]);

  // Single Source of Truth for projects accessible to the current user
  const userProjects = useMemo(() => {
    const currentUserId = currentEmployeeId || localStorage.getItem('current_profile_id') || localStorage.getItem('currentEmployeeId') || '';

    return projects.filter(p => {
      // 1. Organization filtering (matches current selected organization)
      const matchesOrg = selectedOrgId === 'all' 
        ? (!p.organization_id || organizations.some(o => o.id === p.organization_id))
        : (p.organization_id === selectedOrgId);
      if (!matchesOrg) return false;

      // 2. Admins and Owners can view all projects in their organization
      if (isCurrentUserAdmin) return true;

      // 3. Open projects (without restricted members) are visible to all members
      if (!p.member_ids || p.member_ids.length === 0) return true;

      // 4. currentUserId is explicitly in project_members
      if (currentUserId && Array.isArray(p.member_ids) && p.member_ids.includes(currentUserId)) return true;

      // 5. Or user has tasks assigned in this project
      if (currentUserId && tasks.some(t => t.project_id === p.id && t.assigned_to === currentUserId)) return true;

      return false;
    });
  }, [projects, selectedOrgId, isCurrentUserAdmin, currentEmployeeId, organizations, tasks]);

  const handleRefreshProjects = async () => {
    const projs = await fetchProjects(dbConfig);
    if (projs) {
      setProjects(projs);
    }
    const incs = await fetchProjectIncomes(dbConfig, undefined, currentEmployeeId);
    if (incs) {
      setProjectIncomes(incs);
    }
  };

  // Dynamic counter of today's events/meetings for the "КАЛЕНДАРЬ ВСТРЕЧ" tab button
  const todayEventsCount = useMemo(() => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const todayStr = `${y}-${m}-${day}`;

    const currentUserObj = employees.find(e => e.id === currentEmployeeId);
    const isOwner = currentUserObj?.role === 'owner' || currentUserObj?.role === 'admin';

    // 1. Calendar plans for today (only count meetings where user participates or is creator)
    const orgPlans = calendarPlans.filter(p => {
      if (selectedOrgId !== 'all' && p.organization_id && p.organization_id !== selectedOrgId) {
        return false;
      }
      if (!p.date) return false;
      if (p.date.slice(0, 10) !== todayStr) return false;

      if (currentEmployeeId) {
        const isCreator = Boolean(
          (p.created_by && (p.created_by === currentEmployeeId || (currentUserObj && p.created_by === currentUserObj.id))) ||
          (!p.created_by && isOwner)
        );
        const isParticipant = Array.isArray(p.participants) && p.participants.some(pt => {
          if (!pt) return false;
          const ptId = typeof pt === 'string' ? pt : (pt.employee_id || (pt as any).profile_id || (pt as any).id);
          return ptId === currentEmployeeId || (currentUserObj && ptId === currentUserObj.id);
        });
        return isCreator || isParticipant;
      }
      return true;
    });

    // 2. Tasks marked as event or meeting due today
    const orgEventTasks = tasks.filter(t => {
      if (selectedOrgId !== 'all' && t.organization_id && t.organization_id !== selectedOrgId) {
        return false;
      }
      if (t.type !== 'event' && t.type !== 'meeting') return false;
      if (!t.due_date) return false;
      if (t.due_date.slice(0, 10) !== todayStr) return false;
      // Deduplicate if already linked to a plan
      return !orgPlans.some(p => p.linked_task_ids?.includes(t.id));
    });

    return orgPlans.length + orgEventTasks.length;
  }, [calendarPlans, tasks, selectedOrgId]);

  // Family task privacy rule: Owner/Employees see all work tasks, but can ONLY see their own family tasks
  const isTaskVisibleToUser = (t: Task): boolean => {
    if (t.category === 'family') {
      if (!currentUser) return true;
      const isMine = t.created_by === currentUser.id || t.assigned_to === currentUser.id;
      if (!isMine) return false; // Hide other employees' family tasks
    }
    return true;
  };

  // Deep search checking task itself and all of its subtask branches/hierarchy
  const matchesSearchWithBranches = (t: Task, q: string): boolean => {
    if (!q) return true;
    const lowerQ = q.toLowerCase().trim();
    if (!lowerQ) return true;

    const matchesSearchQuery = (item: Task): boolean => {
      const directMatch =
        item.title.toLowerCase().includes(lowerQ) ||
        item.description.toLowerCase().includes(lowerQ) ||
        (item.category && item.category.toLowerCase().includes(lowerQ)) ||
        (item.category === 'work' && 'работа'.includes(lowerQ)) ||
        (item.category === 'family' && 'семья'.includes(lowerQ)) ||
        (item.google_doc_url && item.google_doc_url.toLowerCase().includes(lowerQ)) ||
        (item.provider_name && item.provider_name.toLowerCase().includes(lowerQ));

      if (directMatch) return true;

      if (item.checklist && item.checklist.some(ci => ci.title.toLowerCase().includes(lowerQ))) {
        return true;
      }

      if (item.assigned_to) {
        const assignee = employees.find(e => e.id === item.assigned_to);
        if (assignee && (
          assignee.full_name.toLowerCase().includes(lowerQ) ||
          assignee.tg_username.toLowerCase().includes(lowerQ)
        )) {
          return true;
        }
      }

      if (item.organization_id) {
        const org = organizations.find(o => o.id === item.organization_id);
        if (org && org.name.toLowerCase().includes(lowerQ)) {
          return true;
        }
      }

      return false;
    };

    if (matchesSearchQuery(t)) return true;
    const childSubtasks = tasks.filter(sub => sub.parent_id === t.id);
    return childSubtasks.some(sub => matchesSearchQuery(sub));
  };

  // 4. Filtering Tasks (Global Search + Org check + Status + Assignee + Priority + Overdue + Family Privacy)
  const filteredTasks = tasks.filter(task => {
    // Privacy rule check for family tasks
    if (!isTaskVisibleToUser(task)) return false;

    const matchesSearch = matchesSearchWithBranches(task, searchQuery);

    // Status filter check
    const matchesStatus = selectedStatus === 'all' || task.status === selectedStatus;

    // Organization filter check
    const matchesOrg = selectedOrgId === 'all' || !task.organization_id || task.organization_id === selectedOrgId;

    // Project filter check
    const matchesProject = selectedProjectFilter === 'all' 
      ? true 
      : selectedProjectFilter === 'none' 
        ? !task.project_id 
        : task.project_id === selectedProjectFilter;

    // Assignee check: supports 'all', 'unassigned' (empty/null assigned_to), or specific employee ID
    const matchesAssignee = selectedAssignee === 'all' 
      ? true 
      : selectedAssignee === 'unassigned' 
        ? (!task.assigned_to || task.assigned_to === '') 
        : task.assigned_to === selectedAssignee;

    // Priority check
    const matchesPriority = selectedPriority === 'all' || task.priority === selectedPriority;

    // Overdue check
    const isOverdue = task.status !== 'done' && new Date(task.due_date) < new Date(new Date().setHours(0,0,0,0));
    const matchesOverdue = !showOverdueOnly || isOverdue;

    return matchesSearch && matchesStatus && matchesOrg && matchesProject && matchesAssignee && matchesPriority && matchesOverdue;
  });

  // 5. Stat metrics calculated based on organization scope and family privacy rule
  const scopedTasks = tasks.filter(t => {
    const matchesOrg = selectedOrgId === 'all' || !t.organization_id || t.organization_id === selectedOrgId;
    const isVisible = isTaskVisibleToUser(t);
    return matchesOrg && isVisible;
  });
  const totalTasksCount = scopedTasks.length; // All tasks in scoped organization visible to user
  const todoCount = scopedTasks.filter(t => t.status === 'todo').length;
  const inProgressCount = scopedTasks.filter(t => t.status === 'in_progress').length;
  const doneCount = scopedTasks.filter(t => t.status === 'done').length;
  const pendingRequestsCount = employees.filter(e => e.role !== 'pending').length;

  const handleStatCardClick = (targetStatus: TaskStatus | 'all') => {
    triggerHaptic('light');
    if (activeView !== 'board') {
      setActiveView('board');
    }

    if (targetStatus === 'all') {
      setSelectedStatus('all');
      return;
    }

    // Toggle status filter if clicking the already selected status
    const nextStatus = selectedStatus === targetStatus ? 'all' : targetStatus;
    setSelectedStatus(nextStatus);
    setMobileTab(targetStatus);

    const countInStatus = scopedTasks.filter(t => t.status === targetStatus).length;
    if (countInStatus > 0) {
      const testVisible = scopedTasks.filter(t => {
        const matchesSearch = matchesSearchWithBranches(t, searchQuery);
        const matchesOrg = selectedOrgId === 'all' || t.organization_id === selectedOrgId;
        const matchesAssignee = selectedAssignee === 'all' || t.assigned_to === selectedAssignee;
        const matchesPriority = selectedPriority === 'all' || t.priority === selectedPriority;
        return matchesSearch && matchesOrg && matchesAssignee && matchesPriority && t.status === targetStatus;
      });

      if (testVisible.length === 0) {
        setSearchQuery('');
        setSelectedAssignee('all');
        setSelectedPriority('all');
        setShowOverdueOnly(false);
      }
    }

    const colId = targetStatus === 'todo' ? 'col-plans' : targetStatus === 'in_progress' ? 'col-work' : 'col-done';
    const el = document.getElementById(colId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const currentOrgName = selectedOrgId === 'all' 
    ? 'Все организации' 
    : organizations.find(o => o.id === selectedOrgId)?.name || 'Моя организация';

  const renderTaskColumnList = (status: TaskStatus) => {
    const colTasks = filteredTasks.filter(t => t.status === status);

    if (colTasks.length === 0) {
      return (
        <div key={`empty-${status}`} className="py-12 border-2 border-dashed border-zinc-900 rounded-2xl flex flex-col items-center justify-center text-center p-4 space-y-2">
          <FolderOpen className="w-6 h-6 text-zinc-800" />
          <p className="text-[10px] font-mono text-zinc-500 uppercase font-bold">
            {status === 'todo' ? 'Нет запланированных задач' : status === 'in_progress' ? 'Нет активных задач в работе' : 'Нет выполненных задач'}
          </p>
          {scopedTasks.filter(t => t.status === status).length > 0 && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[11px] text-zinc-400">
                Задачи ({scopedTasks.filter(t => t.status === status).length}) скрыты фильтрами.
              </p>
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-2.5 py-1 bg-emerald-950/40 hover:bg-emerald-900/40 border border-emerald-500/30 text-emerald-400 rounded-lg text-[10px] font-mono font-bold transition-all cursor-pointer"
              >
                Сбросить фильтры
              </button>
            </div>
          )}
        </div>
      );
    }

    if (isGroupedByProject) {
      const activeProjectIds = Array.from(new Set(colTasks.map(t => t.project_id).filter(Boolean)));
      const hasUnassigned = colTasks.some(t => !t.project_id);

      return (
        <div className="space-y-5">
          {activeProjectIds.map(projId => {
            const proj = projects.find(p => p.id === projId);
            const projTasks = colTasks.filter(t => t.project_id === projId);
            return (
              <div key={projId} className="space-y-3 bg-zinc-950/60 border border-zinc-900/80 rounded-2xl p-3">
                <div className="flex items-center justify-between pb-1.5 border-b border-zinc-900 px-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span 
                      className="w-2.5 h-2.5 rounded-full shrink-0 shadow-[0_0_8px_currentColor]" 
                      style={{ backgroundColor: proj?.color || '#10b981', color: proj?.color || '#10b981' }} 
                    />
                    <span className="text-xs font-bold text-zinc-200 font-display truncate">{proj?.name || 'Проект'}</span>
                  </div>
                  <span className="text-[9px] font-mono font-bold text-zinc-500 bg-zinc-900 px-1.5 py-0.5 rounded border border-zinc-800 shrink-0">
                    {projTasks.length}
                  </span>
                </div>
                <div className="space-y-3">
                  {projTasks.map(task => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      employees={employees}
                      organizations={organizations}
                      allTasks={tasks}
                      currentProfile={currentUser}
                      onStatusChange={handleTaskStatusChange}
                      onEdit={handleOpenEditTask}
                      onDelete={handleDeleteTask}
                      onCardClick={(task) => setActiveDrawerTask(task)}
                      onFilterPriority={(p) => {
                        triggerHaptic('light');
                        setSelectedPriority(p);
                      }}
                      onFilterAssignee={(a) => {
                        triggerHaptic('light');
                        setSelectedAssignee(a);
                      }}
                      onFilterOrg={(o) => {
                        triggerHaptic('light');
                        setSelectedOrgId(o);
                      }}
                      onToggleOverdue={() => {
                        triggerHaptic('light');
                        setShowOverdueOnly(prev => !prev);
                      }}
                      activePriority={selectedPriority}
                      activeAssignee={selectedAssignee}
                      activeOrgId={selectedOrgId}
                    />
                  ))}
                </div>
              </div>
            );
          })}

          {hasUnassigned && (
            <div className="space-y-3 bg-zinc-950/30 border border-zinc-900/50 rounded-2xl p-3">
              <div className="flex items-center justify-between pb-1.5 border-b border-zinc-900 px-1">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-zinc-600 shrink-0" />
                  <span className="text-xs font-bold text-zinc-400 font-display">Без проекта</span>
                </div>
                <span className="text-[9px] font-mono font-bold text-zinc-500 bg-zinc-900 px-1.5 py-0.5 rounded border border-zinc-800">
                  {colTasks.filter(t => !t.project_id).length}
                </span>
              </div>
              <div className="space-y-3">
                {colTasks.filter(t => !t.project_id).map(task => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    employees={employees}
                    organizations={organizations}
                    allTasks={tasks}
                    currentProfile={currentUser}
                    onStatusChange={handleTaskStatusChange}
                    onEdit={handleOpenEditTask}
                    onDelete={handleDeleteTask}
                    onCardClick={(task) => setActiveDrawerTask(task)}
                    onFilterPriority={(p) => {
                      triggerHaptic('light');
                      setSelectedPriority(p);
                    }}
                    onFilterAssignee={(a) => {
                      triggerHaptic('light');
                      setSelectedAssignee(a);
                    }}
                    onFilterOrg={(o) => {
                      triggerHaptic('light');
                      setSelectedOrgId(o);
                    }}
                    onToggleOverdue={() => {
                      triggerHaptic('light');
                      setShowOverdueOnly(prev => !prev);
                    }}
                    activePriority={selectedPriority}
                    activeAssignee={selectedAssignee}
                    activeOrgId={selectedOrgId}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="space-y-4">
        <AnimatePresence mode="popLayout">
          {colTasks.map(task => (
            <TaskCard
              key={task.id}
              task={task}
              employees={employees}
              organizations={organizations}
              allTasks={tasks}
              onStatusChange={handleTaskStatusChange}
              onEdit={handleOpenEditTask}
              onDelete={handleDeleteTask}
              onCardClick={(task) => setActiveDrawerTask(task)}
              onFilterPriority={(p) => {
                triggerHaptic('light');
                setSelectedPriority(p);
              }}
              onFilterAssignee={(a) => {
                triggerHaptic('light');
                setSelectedAssignee(a);
              }}
              onFilterOrg={(o) => {
                triggerHaptic('light');
                setSelectedOrgId(o);
              }}
              onToggleOverdue={() => {
                triggerHaptic('light');
                setShowOverdueOnly(prev => !prev);
              }}
              activePriority={selectedPriority}
              activeAssignee={selectedAssignee}
              activeOrgId={selectedOrgId}
            />
          ))}
        </AnimatePresence>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-brand-bg text-zinc-100 font-sans flex flex-col selection:bg-emerald-500 selection:text-black">
      
      {/* 0. Auth & System Loading Screen */}
      <AnimatePresence>
        {isAuthLoading && (
          <motion.div
            id="auth-loading-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.2 } }}
            className="fixed inset-0 z-[100] bg-[#070707]/95 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center select-none"
          >
            <div className="relative flex items-center justify-center mb-5">
              {/* Subtle ambient glow */}
              <div className="absolute w-20 h-20 rounded-full bg-emerald-500/10 blur-xl animate-pulse" />
              
              {/* Minimalist neon-green ring spinner */}
              <div className="w-12 h-12 rounded-full border-2 border-emerald-500/20 border-t-emerald-400 animate-spin shadow-[0_0_18px_rgba(16,185,129,0.25)]" />
              
              {/* Center pulsing status dot */}
              <div className="absolute w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)] animate-ping" />
            </div>

            <div className="space-y-2 max-w-xs">
              <h3 className="text-xs font-mono font-medium text-zinc-300 tracking-wider">
                Подключение к системе...
              </h3>
              <div className="w-20 h-0.5 mx-auto bg-zinc-800 rounded-full overflow-hidden">
                <div className="w-full h-full bg-emerald-400/80 rounded-full animate-pulse" />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* DB Versioning Mismatch Banner (Red Accent System) */}
      {dbVersionWarning?.isMismatch && (
        <div 
          id="db-version-mismatch-banner" 
          onClick={() => setIsDbReleaseNotesOpen(true)}
          className="bg-red-950/95 border-b border-red-500/50 text-red-200 px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-mono animate-fade-in z-50 cursor-pointer hover:bg-red-900/90 transition-colors shadow-lg shadow-red-950/40"
        >
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-4.5 h-4.5 text-red-400 shrink-0 animate-pulse" />
            <span>
              <strong className="text-red-100 font-bold">Внимание: Требуется обновление структуры БД ({dbVersionWarning.requiredVersion})!</strong> Текущая версия: {dbVersionWarning.currentVersion || 'не определена'}. Нажмите, чтобы посмотреть список изменений.
            </span>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsDbReleaseNotesOpen(true);
            }}
            className="px-3.5 py-1.5 bg-red-600 hover:bg-red-500 text-white font-bold rounded-xl text-[11px] font-sans shrink-0 transition-all cursor-pointer shadow-md shadow-red-600/30 flex items-center gap-1.5 border border-red-400/30"
          >
            <Sparkles className="w-3.5 h-3.5 text-red-200" />
            <span>Что изменилось / SQL</span>
          </button>
        </div>
      )}

      {/* 1. Header Navigation Bar */}
      <header className="sticky top-0 z-40 bg-[#070707]/90 backdrop-blur-md border-b border-zinc-900 px-4 sm:px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 flex-wrap sm:flex-nowrap">
          
          {/* Logo info */}
          <div className="flex items-center gap-2.5">
            {/* Hidden file input for custom logo upload */}
            <input 
              type="file" 
              ref={logoInputRef} 
              onChange={handleLogoUpload} 
              accept="image/*" 
              className="hidden" 
            />

            <div 
              onClick={() => logoInputRef.current?.click()}
              className="w-10 h-10 rounded-xl bg-zinc-950 border border-emerald-500/25 flex items-center justify-center text-emerald-400 font-bold shadow-[0_0_12px_rgba(16,185,129,0.2)] overflow-hidden shrink-0 cursor-pointer group relative p-1"
              title="Нажмите, чтобы загрузить свой логотип"
            >
              {customLogo ? (
                <img 
                  src={customLogo} 
                  alt="Company Logo" 
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain animate-fade-in" 
                  style={{ transform: `scale(${logoScale / 100})`, transformOrigin: 'center' }}
                />
              ) : (
                <svg 
                  className="w-7.5 h-7.5 text-emerald-400 group-hover:opacity-30 transition-opacity" 
                  viewBox="0 0 24 24" 
                  fill="currentColor" 
                  xmlns="http://www.w3.org/2000/svg"
                  style={{ transform: `scale(${logoScale / 100})`, transformOrigin: 'center' }}
                >
                  {/* Fedora Hat Silhouette */}
                  <path d="M12 3C9.5 3 7.5 4.5 7.1 7H16.9C16.5 4.5 14.5 3 12 3Z" />
                  <path d="M3 9C4.5 9 5 8.5 6.5 8C8.5 7.3 10.5 7 12 7C13.5 7 15.5 7.3 17.5 8C19 8.5 19.5 9 21 9C22 9 22.5 8.5 21.5 8C19.5 7 17.5 6 12 6C6.5 6 4.5 7 2.5 8C1.5 8.5 2 9 3 9Z" />
                  {/* Face & Suit Silhouette Profile */}
                  <path d="M7.5 10C7.5 12 6.8 13.5 5.5 14C4.2 14.5 3.8 15.8 4.8 16.8C6.2 17.8 7.2 18.8 5.8 20.2C5.1 20.9 4.1 21.6 3.5 22C6.5 23.5 11 23 14.5 20.5C17.5 18.5 18 15.5 16.5 13C15 10.5 12.5 9.5 9.5 9.5H7.5V10Z" />
                  <polygon points="8.2,14 9.5,20.5 13,20.5 11.2,14" fill="var(--brand-bg)" />
                </svg>
              )}
              {/* Hover overlay hint */}
              <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity text-[8px] font-mono font-bold text-emerald-400 text-center uppercase tracking-tighter leading-none p-1">
                <span>Загрузить</span>
                <span>лого</span>
              </div>
            </div>

            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="text-sm font-display font-bold text-zinc-100 tracking-tight">Charli</h1>
                <span className="text-[9px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-1.5 py-0.5 rounded-full font-mono font-bold uppercase tracking-wider">Задачник</span>
              </div>
              <p className="text-[10px] text-zinc-500">Элитный таск-менеджер для команд</p>
            </div>
          </div>

          {/* Global Search Center Field */}
          <div className="hidden md:flex items-center flex-1 max-w-sm mx-4">
            <div className="relative w-full">
              <input
                id="global-search-input"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Глобальный поиск по задачам..."
                className="w-full pl-9 pr-4 py-1.5 bg-zinc-950 border border-zinc-900 focus:border-emerald-500 rounded-xl text-zinc-200 placeholder-zinc-700 text-xs focus:outline-none transition-colors font-mono"
              />
              <Search className="w-3.5 h-3.5 text-zinc-600 absolute left-3 top-2.5" />
            </div>
          </div>

          {/* Org Selector, DB Config & Staff Widget */}
          <div className="flex items-center gap-2">
            
            {/* 1. Multi-Organization Cyber Selector */}
            <div className="relative">
              <button
                id="org-dropdown-trigger"
                onClick={() => {
                  triggerHaptic('light');
                  const targetState = !showOrgDropdown;
                  setShowOrgDropdown(targetState);
                  if (targetState) {
                    setShowAssigneeFilterDropdown(false);
                    setShowPriorityFilterDropdown(false);
                    setShowMobileAssigneeDropdown(false);
                    setShowMobilePriorityDropdown(false);
                  }
                }}
                className="px-3 py-1.5 bg-zinc-950 hover:bg-zinc-900 text-zinc-300 hover:text-zinc-100 rounded-xl border border-zinc-900 hover:border-zinc-850 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <Building className="w-3.5 h-3.5 text-emerald-400" />
                <span className="max-w-[120px] truncate">{currentOrgName}</span>
                <ChevronDown className={`w-3.5 h-3.5 text-zinc-600 transition-transform ${showOrgDropdown ? 'rotate-180' : ''}`} />
              </button>

              <AnimatePresence>
                {showOrgDropdown && (
                  <motion.div
                    id="org-dropdown-menu"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                    className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] bg-[#0d0d0d] border border-zinc-850 rounded-2xl shadow-2xl p-4 z-50 space-y-3"
                  >
                    <div className="border-b border-zinc-900 pb-2 flex justify-between items-center">
                      <span className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest">Мои Организации</span>
                      <button
                        id="toggle-create-org-btn"
                        onClick={() => setShowCreateOrgForm(!showCreateOrgForm)}
                        className="text-[10px] font-mono font-bold text-emerald-400 hover:text-emerald-300"
                      >
                        {showCreateOrgForm ? 'Отмена' : '+ Создать'}
                      </button>
                    </div>

                    {/* New Org Creator Form */}
                    {showCreateOrgForm ? (
                      <form onSubmit={handleCreateOrganizationSubmit} className="space-y-2.5 p-2 bg-zinc-950 border border-zinc-900 rounded-xl">
                        <input
                          id="new-org-name"
                          type="text"
                          required
                          value={newOrgName}
                          onChange={(e) => setNewOrgName(e.target.value)}
                          placeholder="Название компании..."
                          className="w-full px-3 py-1.5 bg-zinc-900 border border-zinc-850 rounded-lg text-xs text-zinc-200 placeholder-zinc-700 focus:outline-none focus:border-emerald-500"
                        />
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            id="new-org-code"
                            type="text"
                            required
                            value={newOrgInviteCode}
                            onChange={(e) => setNewOrgInviteCode(e.target.value)}
                            placeholder="Код инвайта..."
                            className="px-2.5 py-1.5 bg-zinc-900 border border-zinc-850 rounded-lg text-[10px] text-zinc-200 placeholder-zinc-700 focus:outline-none focus:border-emerald-500"
                          />
                          <input
                            id="new-org-admin"
                            type="text"
                            value={newOrgAdminTg}
                            onChange={(e) => setNewOrgAdminTg(e.target.value)}
                            placeholder="Админ TG..."
                            className="px-2.5 py-1.5 bg-zinc-900 border border-zinc-850 rounded-lg text-[10px] text-zinc-200 placeholder-zinc-700 focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                        <button
                          id="submit-org-btn"
                          type="submit"
                          className="w-full py-1.5 bg-emerald-600 hover:bg-emerald-500 text-black font-bold text-[10px] rounded-lg shadow-md"
                        >
                          Сохранить организацию
                        </button>
                      </form>
                    ) : (
                      <div className="space-y-1 max-h-40 overflow-y-auto">
                        <button
                          id="org-select-all"
                          onClick={() => {
                            setSelectedOrgId('all');
                            setShowOrgDropdown(false);
                          }}
                          className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-between transition-all ${
                            selectedOrgId === 'all' ? 'bg-zinc-900 text-emerald-400' : 'text-zinc-400 hover:bg-zinc-950'
                          }`}
                        >
                          <span>Все организации</span>
                          {selectedOrgId === 'all' && <span className="text-[9px]">✓</span>}
                        </button>

                        {organizations.map(org => (
                          <button
                            id={`org-select-${org.id}`}
                            key={org.id}
                            onClick={() => {
                              setSelectedOrgId(org.id);
                              setShowOrgDropdown(false);
                            }}
                            className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold flex flex-col transition-all ${
                              selectedOrgId === org.id ? 'bg-zinc-900 text-emerald-400' : 'text-zinc-400 hover:bg-zinc-950'
                            }`}
                          >
                            <div className="flex justify-between items-center w-full">
                              <span>{org.name}</span>
                              {selectedOrgId === org.id && <span className="text-[9px]">✓</span>}
                            </div>
                            <span className="text-[8px] text-zinc-600 font-mono leading-none mt-1">Инвайт: {org.invite_code}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* N8N Agent Config Button - Only visible for Owner / Admin */}
            {isCurrentUserAdmin && (
              <button
                id="open-n8n-agent-config"
                onClick={() => {
                  triggerHaptic('medium');
                  setIsN8nModalOpen(true);
                }}
                className="p-2 bg-zinc-950 hover:bg-zinc-900 text-zinc-300 hover:text-zinc-100 rounded-xl border border-zinc-900 transition-colors flex items-center gap-1.5 text-xs font-mono font-bold cursor-pointer"
                title={hasN8nConfig ? "Команда ИИ-агентов N8N подключена" : "Подключение команды ИИ-агентов N8N"}
              >
                <div className="relative flex items-center justify-center">
                  <Zap className={`w-4 h-4 transition-all ${
                    hasN8nConfig 
                      ? 'text-emerald-400 fill-emerald-400/20 drop-shadow-[0_0_8px_rgba(52,211,153,0.8)]' 
                      : 'text-zinc-500'
                  }`} />
                  {hasN8nConfig && (
                    <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399] animate-pulse" />
                  )}
                </div>
                <span className="hidden sm:inline">N8N ИИ-Агент</span>
              </button>
            )}

            {/* Config Button - Only visible for true Owner */}
            {isOwner && (
              <button
                id="open-db-config"
                onClick={() => setIsSupabaseModalOpen(true)}
                className="p-2 bg-zinc-950 hover:bg-zinc-900 text-zinc-300 hover:text-zinc-100 rounded-xl border border-zinc-900 transition-colors flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
                title={dbConfig ? "База данных Supabase подключена" : "Настройки подключения БД"}
              >
                <div className="relative flex items-center justify-center">
                  <Database className={`w-4 h-4 transition-all ${
                    dbConfig 
                      ? 'text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.8)]' 
                      : 'text-zinc-500'
                  }`} />
                  {dbConfig && (
                    <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399] animate-pulse" />
                  )}
                </div>
                <span className="hidden sm:inline">База</span>
              </button>
            )}

            {/* Cache Reset Button */}
            <button
              id="header-reset-cache-btn"
              type="button"
              onClick={() => {
                triggerHaptic('medium');
                handleResetCache();
              }}
              className="p-2.5 bg-zinc-950 hover:bg-zinc-900 text-zinc-400 hover:text-amber-400 rounded-xl border border-zinc-900 hover:border-amber-500/30 transition-all flex items-center gap-1.5 text-xs font-mono font-bold cursor-pointer"
              title="Сбросить кэш и перезагрузить приложение"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">[Сброс]</span>
            </button>

            {/* Fullscreen Button */}
            <button
              id="request-fullscreen-btn"
              type="button"
              onClick={() => {
                triggerHaptic('light');
                requestFullScreen();
              }}
              className="expand-btn p-2.5 bg-zinc-950 hover:bg-zinc-900 text-zinc-300 hover:text-emerald-400 rounded-xl border border-zinc-900 hover:border-emerald-500/30 transition-all flex items-center justify-center cursor-pointer"
              title="Развернуть на весь экран"
            >
              <Maximize2 className="w-4 h-4 text-emerald-400" />
            </button>

          </div>

        </div>
      </header>

      {/* Primary Workspace Tab Bar Nav */}
      <nav id="workspace-navigation" className="bg-[#050505] border-b border-zinc-900 px-4 sm:px-6 py-2">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 flex-wrap sm:flex-nowrap">
          <div className="flex border border-zinc-900 p-0.5 rounded-xl bg-zinc-950 flex-wrap gap-1">
            <button
              id="view-tab-projects"
              onClick={() => setActiveView('projects')}
              className={`px-4 py-1.5 rounded-lg text-xs font-mono font-bold uppercase transition-all flex items-center gap-1.5 ${
                activeView === 'projects' ? 'bg-zinc-900 text-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.1)]' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <FolderKanban className="w-3.5 h-3.5" />
              <span>Проекты</span>
              <span className="text-[10px] px-1.5 py-0.2 bg-zinc-900 border border-zinc-800 rounded-full text-zinc-400 font-mono">
                {userProjects.length}
              </span>
            </button>
            <button
              id="view-tab-board"
              onClick={() => setActiveView('board')}
              className={`px-4 py-1.5 rounded-lg text-xs font-mono font-bold uppercase transition-all ${
                activeView === 'board' ? 'bg-zinc-900 text-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.1)]' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              Канбан-Доска
            </button>
            <button
              id="view-tab-calendar"
              onClick={() => setActiveView('calendar')}
              className={`px-4 py-1.5 rounded-lg text-xs font-mono font-bold uppercase transition-all flex items-center gap-1.5 ${
                activeView === 'calendar' ? 'bg-zinc-900 text-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.1)]' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Календарь встреч</span>
              {todayEventsCount > 0 && (
                <span
                  id="calendar-today-badge"
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold transition-all ${
                    activeView === 'calendar'
                      ? 'bg-emerald-500 text-black shadow-[0_0_8px_rgba(16,185,129,0.4)]'
                      : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  }`}
                  title={`Событий на сегодня: ${todayEventsCount}`}
                >
                  {todayEventsCount}
                </span>
              )}
            </button>
            <button
              id="view-tab-expenses"
              onClick={() => setActiveView('expenses')}
              className={`px-4 py-1.5 rounded-lg text-xs font-mono font-bold uppercase transition-all flex items-center gap-1.5 ${
                activeView === 'expenses' ? 'bg-zinc-900 text-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.1)]' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>Учет расходов</span>
              {expenses.some(e => e.status === 'unallocated') && (
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" title="Есть неразнесенные расходы" />
              )}
            </button>
            <button
              id="open-documents-vault-btn"
              onClick={() => {
                triggerHaptic('light');
                setIsDocumentsVaultOpen(true);
              }}
              className="px-4 py-1.5 rounded-lg text-xs font-mono font-bold uppercase transition-all flex items-center gap-1.5 text-zinc-400 hover:text-emerald-400 bg-zinc-950/80 hover:bg-zinc-900 border border-zinc-900 hover:border-emerald-500/30 cursor-pointer"
            >
              <Folder className="w-3.5 h-3.5 text-emerald-400" />
              <span>Файлы & ТЗ</span>
            </button>
            <button
              id="view-tab-performance"
              onClick={() => setActiveView('performance')}
              className={`px-4 py-1.5 rounded-lg text-xs font-mono font-bold uppercase transition-all flex items-center gap-1.5 cursor-pointer ${
                activeView === 'performance' ? 'bg-zinc-900 text-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.1)] border border-emerald-500/20' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-emerald-400" />
              <span>Команда & Мотивация</span>
            </button>
          </div>

          <div className="flex items-center gap-3 text-[10px] font-mono flex-wrap">
            <div className="flex items-center gap-1.5 text-zinc-500 relative flex-wrap">
              <span>Профиль:</span>
              <button
                id="header-profile-switcher-btn"
                onClick={() => {
                  triggerHaptic('light');
                  setIsProfileSwitcherOpen(true);
                }}
                className="bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 hover:border-emerald-500/50 text-zinc-200 rounded-lg px-2.5 py-1 text-[10px] font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer group"
                title="Нажмите для смены профиля или управления сессией (Zero-Trust)"
              >
                <UserAvatar
                  avatarUrl={currentUser?.avatar_url || (typeof window !== 'undefined' ? localStorage.getItem('telegram_photo_url') || undefined : undefined)}
                  tgUsername={currentUser?.tg_username || tgUser?.username}
                  fullName={currentUser?.full_name || tgUser?.first_name || 'Авторизован'}
                  size="xs"
                />
                <span className="truncate flex items-center gap-1 max-w-[130px]">
                  {currentUser?.role === 'owner' && <span title="Владелец"><Crown className="w-3 h-3 text-amber-400 shrink-0" /></span>}
                  {currentUser?.full_name || 'Авторизован'}
                </span>
                <ChevronDown className="w-3 h-3 text-zinc-500 group-hover:text-emerald-400 transition-colors shrink-0" />
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_6px_rgba(52,211,153,0.8)]" title="В сети" />
              </button>

              {/* Quick User Status Selector for Logged In User */}
              {currentUser && (
                <div className="hidden sm:flex items-center gap-1">
                  <span className="text-[9px] text-zinc-600 font-mono">Статус:</span>
                  <CustomDropdown<UserStatus>
                    id="my-header-status-select"
                    value={currentUser.user_status || 'active'}
                    options={USER_STATUS_OPTIONS}
                    onChange={(newStatus) => {
                      handleUpdateEmployeeStatus(currentUser.id, newStatus, currentUser.status_message);
                    }}
                    size="sm"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </nav>

      {/* Sync Status Banner */}
      <AnimatePresence>
        {syncMessage && (
          <motion.div
            id="sync-message-banner"
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className={`fixed top-20 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-5 py-3 rounded-2xl border shadow-2xl text-xs font-semibold max-w-[92vw] sm:max-w-lg backdrop-blur-md ${
              syncMessage.type === 'success'
                ? 'bg-emerald-950/95 border-emerald-500/40 text-emerald-300'
                : 'bg-rose-950/95 border-rose-500/40 text-rose-300'
            }`}
          >
            {syncMessage.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-400" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0 text-rose-400" />
            )}
            <span className="break-words leading-relaxed text-left">{syncMessage.text}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. Main Workspace Layout Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 space-y-6 flex flex-col">
        
        {/* Metric Cards Row */}
        <section className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          <button
            type="button"
            id="stat-card-total"
            onClick={() => handleStatCardClick('all')}
            className={`p-2.5 xs:p-4 rounded-xl xs:rounded-2xl flex items-center gap-2 xs:gap-3.5 min-w-0 transition-all text-left cursor-pointer group border ${
              selectedStatus === 'all'
                ? 'bg-zinc-900 border-zinc-700 shadow-[0_0_12px_rgba(255,255,255,0.06)] ring-1 ring-zinc-600'
                : 'bg-[#0d0d0d] hover:bg-[#121212] border-zinc-900 hover:border-zinc-800'
            }`}
            title="Показать все задачи (показать все статусы)"
          >
            <div className={`p-1.5 xs:p-2 border rounded-lg xs:rounded-xl shrink-0 transition-colors ${
              selectedStatus === 'all' ? 'bg-zinc-800 border-zinc-600 text-white' : 'bg-zinc-950 border-zinc-900 text-zinc-500 group-hover:text-zinc-300'
            }`}>
              <Layers className="w-3.5 h-3.5 xs:w-4 xs:h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[8px] xs:text-[10px] font-mono text-zinc-500 uppercase tracking-widest leading-none truncate">Всего задач</p>
              <h4 className="text-sm xs:text-lg font-bold mt-1 text-zinc-100 truncate">{totalTasksCount}</h4>
            </div>
          </button>

          <button
            type="button"
            id="stat-card-in-progress"
            onClick={() => handleStatCardClick('in_progress')}
            className={`p-2.5 xs:p-4 rounded-xl xs:rounded-2xl flex items-center gap-2 xs:gap-3.5 min-w-0 transition-all text-left cursor-pointer group border ${
              selectedStatus === 'in_progress'
                ? 'bg-amber-950/40 border-amber-500/60 shadow-[0_0_16px_rgba(245,158,11,0.2)] ring-1 ring-amber-500/50'
                : 'bg-[#0d0d0d] hover:bg-[#121212] border-zinc-900 hover:border-amber-500/30'
            }`}
            title="Фильтр: Показывать только задачи В работе"
          >
            <div className={`p-1.5 xs:p-2 border rounded-lg xs:rounded-xl shrink-0 transition-colors ${
              selectedStatus === 'in_progress' ? 'bg-amber-500/20 border-amber-500/40 text-amber-300' : 'bg-amber-500/5 border-amber-500/10 text-amber-500 group-hover:bg-amber-500/10'
            }`}>
              <Clock className="w-3.5 h-3.5 xs:w-4 xs:h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[8px] xs:text-[10px] font-mono text-amber-500 uppercase tracking-widest leading-none truncate">В работе</p>
              <h4 className="text-sm xs:text-lg font-bold mt-1 text-amber-400 truncate">{inProgressCount}</h4>
            </div>
          </button>

          <button
            type="button"
            id="stat-card-done"
            onClick={() => handleStatCardClick('done')}
            className={`p-2.5 xs:p-4 rounded-xl xs:rounded-2xl flex items-center gap-2 xs:gap-3.5 min-w-0 transition-all text-left cursor-pointer group border ${
              selectedStatus === 'done'
                ? 'bg-emerald-950/40 border-emerald-500/60 shadow-[0_0_16px_rgba(16,185,129,0.2)] ring-1 ring-emerald-500/50'
                : 'bg-[#0d0d0d] hover:bg-[#121212] border-zinc-900 hover:border-emerald-500/30'
            }`}
            title="Фильтр: Показывать только Выполненные задачи"
          >
            <div className={`p-1.5 xs:p-2 border rounded-lg xs:rounded-xl shrink-0 transition-colors ${
              selectedStatus === 'done' ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' : 'bg-emerald-500/5 border-emerald-500/10 text-emerald-400 group-hover:bg-emerald-500/10'
            }`}>
              <CheckSquare className="w-3.5 h-3.5 xs:w-4 xs:h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[8px] xs:text-[10px] font-mono text-emerald-400 uppercase tracking-widest leading-none truncate">Выполнено</p>
              <h4 className="text-sm xs:text-lg font-bold mt-1 text-emerald-400 truncate">{doneCount}</h4>
            </div>
          </button>

          <button
            type="button"
            id="stat-card-todo"
            onClick={() => handleStatCardClick('todo')}
            className={`p-2.5 xs:p-4 rounded-xl xs:rounded-2xl flex items-center gap-2 xs:gap-3.5 min-w-0 transition-all text-left cursor-pointer group border ${
              selectedStatus === 'todo'
                ? 'bg-rose-950/40 border-rose-500/60 shadow-[0_0_16px_rgba(244,63,94,0.2)] ring-1 ring-rose-500/50'
                : 'bg-[#0d0d0d] hover:bg-[#121212] border-zinc-900 hover:border-rose-500/30'
            }`}
            title="Фильтр: Показывать только задачи В планах"
          >
            <div className={`p-1.5 xs:p-2 border rounded-lg xs:rounded-xl shrink-0 transition-colors ${
              selectedStatus === 'todo' ? 'bg-rose-500/20 border-rose-500/40 text-rose-300' : 'bg-zinc-950 border-zinc-900 text-rose-400 group-hover:text-rose-300'
            }`}>
              <TrendingUp className="w-3.5 h-3.5 xs:w-4 xs:h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[8px] xs:text-[10px] font-mono text-rose-400 uppercase tracking-widest leading-none truncate">В планах</p>
              <h4 className="text-sm xs:text-lg font-bold mt-1 text-rose-400 truncate">{todoCount}</h4>
            </div>
          </button>
        </section>

        {/* Telegram active alert banner */}
        {isTelegramWebApp && (
          <div className="bg-emerald-950/10 border border-emerald-500/10 p-3.5 rounded-2xl flex items-start gap-3 animate-pulse-subtle">
            <Sparkles className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <h5 className="text-xs font-mono font-bold text-emerald-400 uppercase tracking-wider">TELEGRAM MINI APP ACTIVE</h5>
              <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                Пользователь: <strong className="text-zinc-200">@{tgUser?.username || tgUser?.first_name}</strong>. Авторизация выполнена успешно.
              </p>
            </div>
          </div>
        )}

        {/* Empty Supabase Database Alert Banner */}
        {dbConfig && tasks.length === 0 && employees.length === 0 && !isLoading && (
          <div className="bg-amber-950/30 border border-amber-500/30 p-4 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-fade-in my-2">
            <div className="flex items-start gap-3">
              <Database className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h5 className="text-xs font-mono font-bold text-amber-400 uppercase tracking-wider">
                  Единая база данных Supabase подключена, но пока пуста
                </h5>
                <p className="text-xs text-zinc-300 mt-1 leading-relaxed">
                  В вашей БД Supabase нет записей или таблицы еще не заполнены. Вы можете мгновенно занести проекты, задачи и сотрудников в Supabase в 1 клик:
                </p>
              </div>
            </div>
            <div className="flex gap-2 shrink-0 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleSeedEmptyDatabase}
                className="flex-1 sm:flex-initial px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-black font-mono font-bold text-xs rounded-xl shadow-md transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Заполнить данные в Supabase</span>
              </button>
              <button
                type="button"
                onClick={() => setIsSupabaseModalOpen(true)}
                className="flex-1 sm:flex-initial px-3 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-750 font-mono font-bold text-xs rounded-xl transition-all cursor-pointer"
              >
                Настройки БД
              </button>
            </div>
          </div>
        )}

        {/* WORKSPACE VIEW ROUTING */}
        <AnimatePresence mode="wait">
          {activeView === 'calendar' ? (
            <motion.div
              key="calendar-view"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.15 }}
            >
              <CalendarPanel 
                tasks={tasks} 
                employees={employees}
                currentEmployeeId={currentEmployeeId}
                config={dbConfig}
                selectedOrgId={selectedOrgId}
                onSelectTask={(task) => setActiveDrawerTask(task)}
                onUpdateTask={handleUpdateTaskInDrawerState}
                plans={calendarPlans}
                onPlansChange={setCalendarPlans}
                onToast={triggerSyncNotification}
                initialMeetingId={deepLinkMeetingId}
                onClearInitialMeetingId={() => setDeepLinkMeetingId(null)}
              />
            </motion.div>
          ) : activeView === 'projects' ? (
            <motion.div
              key="projects-view"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.15 }}
            >
              <ProjectsPanel
                projects={userProjects}
                tasks={tasks}
                expenses={expenses}
                organizations={organizations}
                employees={employees}
                currentEmployeeId={currentEmployeeId}
                config={dbConfig}
                selectedOrgId={selectedOrgId}
                expenseSplits={expenseSplits}
                projectIncomes={projectIncomes}
                contractors={contractors}
                onAddProject={handleAddProject}
                onUpdateProject={handleUpdateProject}
                onDeleteProject={handleDeleteProject}
                onRefreshProjects={handleRefreshProjects}
                onOpenTaskDrawer={(task) => setActiveDrawerTask(task)}
              />
            </motion.div>
          ) : activeView === 'performance' ? (
            <motion.div
              key="performance-view"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.15 }}
            >
              <PerformancePanel 
                tasks={tasks}
                employees={employees}
                currentEmployeeId={currentEmployeeId}
                dbConfig={dbConfig}
                onOpenUserManagement={() => setIsEmployeeModalOpen(true)}
                onUpdateRole={handleUpdateEmployeeRole}
                onUpdateStatus={handleUpdateEmployeeStatus}
              />
            </motion.div>
          ) : activeView === 'expenses' ? (
            <motion.div
              key="expenses-view"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.15 }}
            >
              <ExpensesPanel
                expenses={expenses}
                tasks={tasks}
                employees={employees}
                organizations={organizations}
                projects={projects}
                currentEmployeeId={currentEmployeeId}
                config={dbConfig}
                selectedOrgId={selectedOrgId}
                expenseSplits={expenseSplits}
                projectIncomes={projectIncomes}
                contractors={contractors}
                onRefreshExpenses={() => loadData(dbConfig)}
                onRefreshSplits={() => loadData(dbConfig)}
                onRefreshIncomes={() => loadData(dbConfig)}
                onRefreshContractors={() => loadData(dbConfig)}
              />
            </motion.div>
          ) : (
            <motion.div
              key="board-view"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.15 }}
              className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start flex-1"
            >
              
              {/* Workspace Filters Sidebar */}
              <aside className="hidden lg:flex lg:flex-col gap-6 lg:col-span-1 shrink-0">
                
                {/* Filters */}
                <div className="bg-[#0d0d0d] border border-zinc-900 rounded-2xl p-5 space-y-5">
                  <div className="flex items-center justify-between border-b border-zinc-900 pb-3">
                    <div className="flex items-center gap-2 text-xs font-mono font-bold text-zinc-400 uppercase tracking-wider">
                      <Filter className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Панель фильтров</span>
                    </div>
                    <button
                      id="sidebar-reset-filters"
                      onClick={handleResetFilters}
                      className="text-[10px] text-zinc-600 hover:text-emerald-400 transition-colors flex items-center gap-1 font-bold font-mono uppercase"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Сброс</span>
                    </button>
                  </div>

                  {/* Status Filter */}
                  <div className="space-y-1.5 relative">
                    <label className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest block">Статус задачи</label>
                    <div className="relative">
                      <button
                        type="button"
                        id="status-select-filter"
                        onClick={() => {
                          const targetState = !showStatusFilterDropdown;
                          setShowStatusFilterDropdown(targetState);
                          if (targetState) {
                            setShowAssigneeFilterDropdown(false);
                            setShowPriorityFilterDropdown(false);
                            setShowOrgDropdown(false);
                          }
                        }}
                        className="w-full px-3 py-2 bg-zinc-950 border border-zinc-900 rounded-xl text-zinc-200 text-xs text-left flex items-center justify-between hover:border-zinc-800 transition-all cursor-pointer font-semibold"
                      >
                        <span className="truncate">
                          {selectedStatus === 'all' ? 'Все статусы' : selectedStatus === 'todo' ? 'В планах' : selectedStatus === 'in_progress' ? 'В работе' : 'Выполнено'}
                        </span>
                        <ChevronDown className="w-3.5 h-3.5 text-zinc-650 shrink-0" />
                      </button>

                      {showStatusFilterDropdown && (
                        <div id="status-filter-dropdown" className="absolute left-0 right-0 mt-1.5 bg-[#0d0d0d] border border-zinc-850 rounded-lg shadow-2xl p-1 z-50 space-y-0.5">
                          {[
                            { value: 'all', label: 'Все статусы' },
                            { value: 'todo', label: 'В планах' },
                            { value: 'in_progress', label: 'В работе' },
                            { value: 'done', label: 'Выполнено' }
                          ].map(s => (
                            <button
                              key={s.value}
                              type="button"
                              onClick={() => {
                                handleStatCardClick(s.value as TaskStatus | 'all');
                                setShowStatusFilterDropdown(false);
                              }}
                              className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-all ${
                                selectedStatus === s.value ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-400 hover:bg-zinc-950'
                              }`}
                            >
                              {s.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Assignee Filter */}
                  <div className="space-y-1.5 relative">
                    <label className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest block">Исполнитель</label>
                    <div className="relative">
                      <button
                        type="button"
                        id="assignee-select-filter"
                        onClick={() => {
                          const targetState = !showAssigneeFilterDropdown;
                          setShowAssigneeFilterDropdown(targetState);
                          if (targetState) {
                            setShowPriorityFilterDropdown(false);
                            setShowOrgDropdown(false);
                            setShowMobileAssigneeDropdown(false);
                            setShowMobilePriorityDropdown(false);
                          }
                        }}
                        className="w-full px-3 py-2 bg-zinc-950 border border-zinc-900 rounded-xl text-zinc-200 text-xs text-left flex items-center justify-between hover:border-zinc-800 transition-all cursor-pointer font-semibold"
                      >
                        <span className="truncate">
                          {selectedAssignee === 'all' 
                            ? 'Вся команда' 
                            : selectedAssignee === 'unassigned' 
                              ? 'Без исполнителя' 
                              : (employees.find(emp => emp.id === selectedAssignee)?.full_name || 'Вся команда')}
                        </span>
                        <ChevronDown className="w-3.5 h-3.5 text-zinc-650 shrink-0" />
                      </button>

                      {showAssigneeFilterDropdown && (
                        <div id="assignee-filter-dropdown" className="absolute left-0 right-0 mt-1.5 max-h-48 overflow-y-auto bg-[#0d0d0d] border border-zinc-850 rounded-lg shadow-2xl p-1 z-50 space-y-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAssignee('all');
                              setShowAssigneeFilterDropdown(false);
                            }}
                            className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-all ${
                              selectedAssignee === 'all' ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-500 hover:bg-zinc-950'
                            }`}
                          >
                            Вся команда
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAssignee('unassigned');
                              setShowAssigneeFilterDropdown(false);
                            }}
                            className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-all ${
                              selectedAssignee === 'unassigned' ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-400 hover:bg-zinc-950'
                            }`}
                          >
                            Без исполнителя ({scopedTasks.filter(t => !t.assigned_to).length})
                          </button>
                          {employees.filter(e => e.role !== 'pending').map(emp => (
                            <button
                              key={emp.id}
                              type="button"
                              onClick={() => {
                                setSelectedAssignee(emp.id);
                                setShowAssigneeFilterDropdown(false);
                              }}
                              className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-all ${
                                selectedAssignee === emp.id ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-350 hover:bg-zinc-950'
                              }`}
                            >
                              {emp.full_name}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Priority Filter */}
                  <div className="space-y-1.5 relative">
                    <label className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest block">Приоритет</label>
                    <div className="relative">
                      <button
                        type="button"
                        id="priority-select-filter"
                        onClick={() => {
                          const targetState = !showPriorityFilterDropdown;
                          setShowPriorityFilterDropdown(targetState);
                          if (targetState) {
                            setShowAssigneeFilterDropdown(false);
                            setShowProjectFilterDropdown(false);
                            setShowOrgDropdown(false);
                            setShowMobileAssigneeDropdown(false);
                            setShowMobilePriorityDropdown(false);
                          }
                        }}
                        className="w-full px-3 py-2 bg-zinc-950 border border-zinc-900 rounded-xl text-zinc-200 text-xs text-left flex items-center justify-between hover:border-zinc-800 transition-all cursor-pointer font-semibold"
                      >
                        <span>
                          {selectedPriority === 'all' ? 'Любой приоритет' : selectedPriority === 'high' ? 'Критический' : selectedPriority === 'medium' ? 'Приоритет' : 'Обычный'}
                        </span>
                        <ChevronDown className="w-3.5 h-3.5 text-zinc-650 shrink-0" />
                      </button>

                      {showPriorityFilterDropdown && (
                        <div id="priority-filter-dropdown" className="absolute left-0 right-0 mt-1.5 bg-[#0d0d0d] border border-zinc-850 rounded-lg shadow-2xl p-1 z-50 space-y-0.5">
                          {[
                            { value: 'all', label: 'Любой приоритет' },
                            { value: 'high', label: 'Критический' },
                            { value: 'medium', label: 'Приоритет' },
                            { value: 'low', label: 'Обычный' }
                          ].map(p => (
                            <button
                              key={p.value}
                              type="button"
                              onClick={() => {
                                setSelectedPriority(p.value);
                                setShowPriorityFilterDropdown(false);
                              }}
                              className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-all ${
                                selectedPriority === p.value ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-400 hover:bg-zinc-950'
                              }`}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Project / Context Filter */}
                  <div className="space-y-1.5 relative">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest block">Проект / Направление</label>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          setIsProjectManagerOpen(true);
                        }}
                        className="text-[10px] font-mono text-emerald-400 hover:text-emerald-300 font-bold hover:underline flex items-center gap-0.5 cursor-pointer"
                      >
                        <Plus className="w-2.5 h-2.5" />
                        <span>Проекты</span>
                      </button>
                    </div>
                    <div className="relative">
                      <button
                        type="button"
                        id="project-select-filter"
                        onClick={() => {
                          const targetState = !showProjectFilterDropdown;
                          setShowProjectFilterDropdown(targetState);
                          if (targetState) {
                            setShowStatusFilterDropdown(false);
                            setShowAssigneeFilterDropdown(false);
                            setShowPriorityFilterDropdown(false);
                            setShowOrgDropdown(false);
                          }
                        }}
                        className="w-full px-3 py-2 bg-zinc-950 border border-zinc-900 rounded-xl text-zinc-200 text-xs text-left flex items-center justify-between hover:border-zinc-800 transition-all cursor-pointer font-semibold"
                      >
                        <span className="truncate flex items-center gap-1.5">
                          {selectedProjectFilter === 'all' ? (
                            'Все проекты'
                          ) : selectedProjectFilter === 'none' ? (
                            'Без проекта'
                          ) : (
                            <>
                              <span 
                                className="w-2 h-2 rounded-full shrink-0" 
                                style={{ backgroundColor: projects.find(p => p.id === selectedProjectFilter)?.color || '#10b981' }} 
                              />
                              <span>{projects.find(p => p.id === selectedProjectFilter)?.name || 'Проект'}</span>
                            </>
                          )}
                        </span>
                        <ChevronDown className="w-3.5 h-3.5 text-zinc-650 shrink-0" />
                      </button>

                      {showProjectFilterDropdown && (
                        <div id="project-filter-dropdown" className="absolute left-0 right-0 mt-1.5 max-h-56 overflow-y-auto bg-[#0d0d0d] border border-zinc-850 rounded-lg shadow-2xl p-1 z-50 space-y-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedProjectFilter('all');
                              setShowProjectFilterDropdown(false);
                            }}
                            className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-all ${
                              selectedProjectFilter === 'all' ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-400 hover:bg-zinc-950'
                            }`}
                          >
                            Все проекты ({userProjects.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedProjectFilter('none');
                              setShowProjectFilterDropdown(false);
                            }}
                            className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-all ${
                              selectedProjectFilter === 'none' ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-500 hover:bg-zinc-950'
                            }`}
                          >
                            Без проекта
                          </button>
                          <div className="my-1 border-t border-zinc-900" />
                          {userProjects
                            .map(proj => (
                              <button
                                key={proj.id}
                                type="button"
                                onClick={() => {
                                  setSelectedProjectFilter(proj.id);
                                  setShowProjectFilterDropdown(false);
                                }}
                                className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-all flex items-center justify-between ${
                                  selectedProjectFilter === proj.id ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-300 hover:bg-zinc-950'
                                }`}
                              >
                                <span className="flex items-center gap-1.5 truncate">
                                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: proj.color || '#10b981' }} />
                                  <span className="truncate">{proj.name}</span>
                                </span>
                                <span className="text-[9px] font-mono text-zinc-600 bg-zinc-950 px-1.5 py-0.5 rounded">
                                  {tasks.filter(t => t.project_id === proj.id).length}
                                </span>
                              </button>
                            ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Overdue Switcher */}
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      id="overdue-toggle-checkbox"
                      type="checkbox"
                      checked={showOverdueOnly}
                      onChange={(e) => {
                        triggerHaptic('light');
                        setShowOverdueOnly(e.target.checked);
                      }}
                      className="w-4 h-4 accent-emerald-500 rounded border-zinc-900 bg-zinc-950 cursor-pointer"
                    />
                    <span className="text-xs font-semibold text-zinc-400 hover:text-zinc-200 transition-colors">
                      Только просроченные
                    </span>
                  </label>
                </div>

                {/* Team Panel */}
                <div className="bg-[#0d0d0d] border border-zinc-900 rounded-2xl p-5 space-y-4">
                  <h4 className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest flex items-center justify-between">
                    <span>УЧАСТНИКИ КОМАНДЫ</span>
                    <span className="text-[9px] bg-zinc-950 border border-zinc-900 text-zinc-400 px-1.5 py-0.5 rounded-full font-mono">
                      {employees.filter(e => e.role !== 'pending').length}
                    </span>
                  </h4>

                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {employees.filter(e => e.role !== 'pending').map((emp) => {
                      const employeeTaskCount = tasks.filter(t => t.assigned_to === emp.id && t.status !== 'done').length;
                      return (
                        <button
                          id={`sidebar-staff-member-${emp.id}`}
                          key={emp.id}
                          onClick={() => {
                            triggerHaptic('light');
                            setSelectedAssignee(selectedAssignee === emp.id ? 'all' : emp.id);
                          }}
                          className={`w-full flex items-center justify-between p-2 rounded-xl border text-left transition-all ${
                            selectedAssignee === emp.id
                              ? 'bg-emerald-950/10 border-emerald-500/20 text-emerald-400 font-bold'
                              : 'bg-zinc-950/50 border-zinc-900 text-zinc-400 hover:bg-zinc-950'
                          }`}
                        >
                          <div className="flex items-center gap-2 max-w-[70%]">
                            {emp.avatar_url ? (
                              <img
                                src={emp.avatar_url}
                                alt={emp.full_name}
                                className="w-5 h-5 rounded-full object-cover shrink-0"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <div className="w-5 h-5 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center text-[9px] font-bold text-zinc-400 shrink-0">
                                {emp.full_name[0]}
                              </div>
                            )}
                            <span className="text-xs truncate leading-tight">{emp.full_name}</span>
                          </div>
                          
                          {employeeTaskCount > 0 && (
                            <span className={`text-[9px] px-1.5 py-0.5 rounded font-mono font-bold ${
                              selectedAssignee === emp.id 
                                ? 'bg-emerald-500 text-black' 
                                : 'bg-zinc-900 text-zinc-500'
                            }`}>
                              {employeeTaskCount} акт.
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </aside>

              {/* Kanban Task Columns Area (Col-span-3) */}
              <div className="lg:col-span-3 flex flex-col gap-5 h-full">
                
                {/* Kanban Title + Create control */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center justify-between w-full sm:w-auto">
                    <div>
                      <h3 className="text-xs font-mono font-bold text-zinc-500 uppercase tracking-widest hidden lg:block">Доска Kanban</h3>
                      <p className="text-xs text-zinc-400 hidden lg:block">
                        Отфильтровано: {filteredTasks.length} {filteredTasks.length === 1 ? 'задача' : 'задач(и)'}
                      </p>
                      
                      {/* Mobile info tab title */}
                      <div className="lg:hidden flex items-center gap-2">
                        <h3 className="text-sm font-display font-bold text-zinc-200">
                          {mobileTab === 'todo' ? 'Нужно сделать' : mobileTab === 'in_progress' ? 'В работе' : 'Выполнено'}
                        </h3>
                        <span className="text-xs bg-zinc-900 px-2 py-0.5 rounded text-emerald-400 font-mono font-bold border border-zinc-850">
                          {filteredTasks.filter(t => t.status === mobileTab).length}
                        </span>
                      </div>
                    </div>

                    {/* Mobile top action buttons (grouping & parameters) */}
                    <div className="lg:hidden flex items-center gap-2">
                      <button
                        id="toggle-group-by-projects-btn-mobile"
                        onClick={() => {
                          triggerHaptic('light');
                          setIsGroupedByProject(prev => !prev);
                        }}
                        className={`p-2 border rounded-xl text-xs font-mono transition-all flex items-center gap-1 cursor-pointer ${
                          isGroupedByProject 
                            ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-400' 
                            : 'bg-[#0d0d0d] border-zinc-900 text-zinc-400 hover:text-zinc-200'
                        }`}
                        title="Сгруппировать по проектам"
                      >
                        <FolderKanban className="w-3.5 h-3.5 text-emerald-400" />
                      </button>

                      <button
                        id="mobile-filters-trigger-btn"
                        onClick={() => setShowMobileFilters(!showMobileFilters)}
                        className="p-2 bg-[#0d0d0d] border border-zinc-900 hover:bg-zinc-900 text-zinc-300 rounded-xl transition-colors flex items-center gap-1.5 text-xs font-mono font-bold cursor-pointer"
                      >
                        <Filter className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Параметры</span>
                      </button>
                    </div>
                  </div>

                  {/* Desktop controls & Mobile Full-Width Create Task button */}
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <button
                      id="toggle-group-by-projects-btn"
                      onClick={() => {
                        triggerHaptic('light');
                        setIsGroupedByProject(prev => !prev);
                      }}
                      className={`hidden lg:flex px-3 py-2 border rounded-xl text-xs font-mono font-bold transition-all items-center gap-1.5 cursor-pointer ${
                        isGroupedByProject 
                          ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.15)]' 
                          : 'bg-[#0d0d0d] border-zinc-900 text-zinc-400 hover:text-zinc-200 hover:border-zinc-800'
                      }`}
                      title="Сгруппировать задачи на доске по проектам"
                    >
                      <FolderKanban className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{isGroupedByProject ? 'Группировка: Вкл' : 'По проектам'}</span>
                    </button>

                    <button
                      id="create-task-trigger-desktop"
                      onClick={() => setIsTaskFormOpen(true)}
                      className="w-full sm:w-auto px-4 py-2.5 sm:py-2 bg-emerald-600 hover:bg-emerald-500 text-black font-mono font-bold rounded-xl text-xs shadow-[0_0_12px_rgba(16,185,129,0.2)] hover:shadow-[0_0_18px_rgba(16,185,129,0.3)] transition-all flex items-center justify-center gap-2 cursor-pointer uppercase tracking-wider"
                    >
                      <Plus className="w-4 h-4 stroke-[3px]" />
                      <span>СОЗДАТЬ ЗАДАЧУ</span>
                    </button>
                  </div>
                </div>

                {/* Collapsible Mobile Filters Panel */}
                <AnimatePresence>
                  {showMobileFilters && (
                    <motion.div
                      id="mobile-filters-panel"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="lg:hidden bg-zinc-950/40 border border-zinc-900 rounded-2xl p-4 space-y-4 overflow-hidden"
                    >
                      <div className="flex items-center justify-between border-b border-zinc-900 pb-2">
                        <span className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest">Параметры фильтрации</span>
                        <button
                          id="mobile-reset-filters"
                          onClick={handleResetFilters}
                          className="text-[10px] text-zinc-500 hover:text-emerald-400 font-bold font-mono uppercase flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Сбросить</span>
                        </button>
                      </div>

                      {/* Search Input on Mobile */}
                      <div className="space-y-1">
                        <label className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest block">Поиск по названию</label>
                        <div className="relative">
                          <input
                            id="mobile-search-input"
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Начните вводить..."
                            className="w-full pl-9 pr-4 py-2 bg-zinc-900/50 border border-zinc-900 rounded-xl text-zinc-200 text-xs focus:outline-none focus:border-emerald-500"
                          />
                          <Search className="w-3.5 h-3.5 text-zinc-600 absolute left-3 top-3" />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        {/* Assignee */}
                        <div className="space-y-1 relative">
                          <label className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest block">Исполнитель</label>
                          <div className="relative">
                            <button
                              type="button"
                              id="mobile-assignee-select"
                              onClick={() => {
                                const targetState = !showMobileAssigneeDropdown;
                                setShowMobileAssigneeDropdown(targetState);
                                if (targetState) {
                                  setShowMobilePriorityDropdown(false);
                                  setShowOrgDropdown(false);
                                  setShowAssigneeFilterDropdown(false);
                                  setShowPriorityFilterDropdown(false);
                                }
                              }}
                              className="w-full px-3 py-2 bg-zinc-900/50 border border-zinc-900 rounded-xl text-zinc-200 text-xs text-left flex items-center justify-between hover:border-zinc-800 transition-all cursor-pointer font-semibold"
                            >
                              <span className="truncate">
                                {selectedAssignee === 'all' 
                                  ? 'Все' 
                                  : selectedAssignee === 'unassigned' 
                                    ? 'Без исполнителя' 
                                    : (employees.find(emp => emp.id === selectedAssignee)?.full_name || 'Все')}
                              </span>
                              <ChevronDown className="w-3.5 h-3.5 text-zinc-650 shrink-0" />
                            </button>

                            {showMobileAssigneeDropdown && (
                              <div id="mobile-assignee-dropdown" className="absolute left-0 right-0 mt-1.5 max-h-48 overflow-y-auto bg-[#0d0d0d] border border-zinc-850 rounded-lg shadow-2xl p-1 z-50 space-y-0.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedAssignee('all');
                                    setShowMobileAssigneeDropdown(false);
                                  }}
                                  className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-all ${
                                    selectedAssignee === 'all' ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-500 hover:bg-zinc-950'
                                  }`}
                                >
                                  Все
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedAssignee('unassigned');
                                    setShowMobileAssigneeDropdown(false);
                                  }}
                                  className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-all ${
                                    selectedAssignee === 'unassigned' ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-400 hover:bg-zinc-950'
                                  }`}
                                >
                                  Без исполнителя ({scopedTasks.filter(t => !t.assigned_to).length})
                                </button>
                                {employees.filter(e => e.role !== 'pending').map(emp => (
                                  <button
                                    key={emp.id}
                                    type="button"
                                    onClick={() => {
                                      setSelectedAssignee(emp.id);
                                      setShowMobileAssigneeDropdown(false);
                                    }}
                                    className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-all ${
                                      selectedAssignee === emp.id ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-300 hover:bg-zinc-950'
                                    }`}
                                  >
                                    {emp.full_name}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Priority */}
                        <div className="space-y-1 relative">
                          <label className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest block">Приоритет</label>
                          <div className="relative">
                            <button
                              type="button"
                              id="mobile-priority-select"
                              onClick={() => {
                                const targetState = !showMobilePriorityDropdown;
                                setShowMobilePriorityDropdown(targetState);
                                if (targetState) {
                                  setShowMobileAssigneeDropdown(false);
                                  setShowOrgDropdown(false);
                                  setShowAssigneeFilterDropdown(false);
                                  setShowPriorityFilterDropdown(false);
                                }
                              }}
                              className="w-full px-3 py-2 bg-zinc-900/50 border border-zinc-900 rounded-xl text-zinc-200 text-xs text-left flex items-center justify-between hover:border-zinc-800 transition-all cursor-pointer font-semibold"
                            >
                              <span>
                                {selectedPriority === 'all' ? 'Любой' : selectedPriority === 'high' ? 'Критический' : selectedPriority === 'medium' ? 'Приоритет' : 'Обычный'}
                              </span>
                              <ChevronDown className="w-3.5 h-3.5 text-zinc-650 shrink-0" />
                            </button>

                            {showMobilePriorityDropdown && (
                              <div id="mobile-priority-dropdown" className="absolute left-0 right-0 mt-1.5 bg-[#0d0d0d] border border-zinc-850 rounded-lg shadow-2xl p-1 z-50 space-y-0.5">
                                {[
                                  { value: 'all', label: 'Любой' },
                                  { value: 'high', label: 'Критический' },
                                  { value: 'medium', label: 'Приоритет' },
                                  { value: 'low', label: 'Обычный' }
                                ].map(p => (
                                  <button
                                    key={p.value}
                                    type="button"
                                    onClick={() => {
                                      setSelectedPriority(p.value);
                                      setShowMobilePriorityDropdown(false);
                                    }}
                                    className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-all ${
                                      selectedPriority === p.value ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-400 hover:bg-zinc-950'
                                    }`}
                                  >
                                    {p.label}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Overdue Switcher */}
                      <label className="flex items-center gap-2.5 cursor-pointer select-none pt-1">
                        <input
                          id="mobile-overdue-checkbox"
                          type="checkbox"
                          checked={showOverdueOnly}
                          onChange={(e) => {
                            triggerHaptic('light');
                            setShowOverdueOnly(e.target.checked);
                          }}
                          className="w-4 h-4 accent-emerald-500 rounded border-zinc-900 bg-zinc-950 cursor-pointer"
                        />
                        <span className="text-xs font-semibold text-zinc-400 hover:text-zinc-200 transition-colors">
                          Только просроченные задачи
                        </span>
                      </label>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Desktop Kanban columns (3 columns) */}
                <div className="hidden lg:grid lg:grid-cols-3 gap-5 items-start">
                  
                  {/* Column 1: PLANS */}
                  <div id="col-plans" className="bg-[#0a0a0a] border border-zinc-900 rounded-2xl p-4.5 space-y-4 min-h-[520px]">
                    <div className="flex items-center justify-between pb-2 border-b border-zinc-900/60">
                      <h4 className="text-[10px] font-mono font-bold text-rose-400 uppercase tracking-widest flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shadow-[0_0_6px_#f43f5e]" />
                        <span>В планах</span>
                      </h4>
                      <span className="text-[10px] bg-zinc-950 border border-zinc-900 text-zinc-500 px-2 py-0.5 rounded font-mono font-bold">
                        {filteredTasks.filter(t => t.status === 'todo').length}
                      </span>
                    </div>

                    {renderTaskColumnList('todo')}
                  </div>

                  {/* Column 2: IN WORK */}
                  <div id="col-work" className="bg-[#0a0a0a] border border-zinc-900 rounded-2xl p-4.5 space-y-4 min-h-[520px]">
                    <div className="flex items-center justify-between pb-2 border-b border-zinc-900/60">
                      <h4 className="text-[10px] font-mono font-bold text-amber-500 uppercase tracking-widest flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shadow-[0_0_6px_#f59e0b]" />
                        <span>В работе</span>
                      </h4>
                      <span className="text-[10px] bg-zinc-950 border border-zinc-900 text-zinc-500 px-2 py-0.5 rounded font-mono font-bold">
                        {filteredTasks.filter(t => t.status === 'in_progress').length}
                      </span>
                    </div>

                    {renderTaskColumnList('in_progress')}
                  </div>

                  {/* Column 3: COMPLETED */}
                  <div id="col-done" className="bg-[#0a0a0a] border border-zinc-900 rounded-2xl p-4.5 space-y-4 min-h-[520px]">
                    <div className="flex items-center justify-between pb-2 border-b border-zinc-900/60">
                      <h4 className="text-[10px] font-mono font-bold text-emerald-400 uppercase tracking-widest flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_#10b981]" />
                        <span>Готово</span>
                      </h4>
                      <span className="text-[10px] bg-zinc-950 border border-zinc-900 text-zinc-500 px-2 py-0.5 rounded font-mono font-bold">
                        {filteredTasks.filter(t => t.status === 'done').length}
                      </span>
                    </div>

                    {renderTaskColumnList('done')}
                  </div>

                </div>

                {/* Mobile columns list view */}
                <div className="lg:hidden flex flex-col gap-4">
                  <div className="flex items-center bg-zinc-950 border border-zinc-900 rounded-2xl p-1 gap-1">
                    {(['todo', 'in_progress', 'done'] as TaskStatus[]).map((tab) => {
                      const count = filteredTasks.filter(t => t.status === tab).length;
                      return (
                        <button
                          id={`mobile-column-trigger-${tab}`}
                          key={tab}
                          onClick={() => {
                            triggerHaptic('light');
                            setMobileTab(tab);
                          }}
                          className={`flex-1 py-2.5 px-2 text-[11px] font-mono font-bold uppercase rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                            mobileTab === tab
                              ? 'bg-zinc-900 text-emerald-400 border border-zinc-850 shadow-[0_0_8px_rgba(16,185,129,0.15)]'
                              : 'text-zinc-500 hover:text-zinc-400'
                          }`}
                        >
                          <span>{tab === 'todo' ? 'Планы' : tab === 'in_progress' ? 'В работе' : 'Готово'}</span>
                          <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                            mobileTab === tab
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                              : 'bg-zinc-900 text-zinc-600'
                          }`}>
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div>
                    {renderTaskColumnList(mobileTab)}
                  </div>
                </div>

              </div>

            </motion.div>
          )}
        </AnimatePresence>

      </main>

      {/* 4. Footer credits */}
      <footer className="mt-auto shrink-0 bg-[#050505] border-t border-zinc-900 px-4 py-4 text-center">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[10px] text-zinc-700 font-mono uppercase tracking-widest">
          <span>CHARLI MINI APP © 2026</span>
        </div>
      </footer>

      {/* 5. Modals & Sliding Drawer Containers */}
      
      {/* 90%/95% Task Workspace Slider Drawer */}
      <AnimatePresence>
        {activeDrawerTask && (
          <TaskDetailDrawer
            isOpen={!!activeDrawerTask}
            task={activeDrawerTask}
            employees={employees}
            organizations={organizations}
            allTasks={tasks}
            currentEmployeeId={currentEmployeeId}
            onClose={() => setActiveDrawerTask(null)}
            onUpdateTask={handleUpdateTaskInDrawerState}
            onSelectTask={(task) => setActiveDrawerTask(task)}
            config={dbConfig}
          />
        )}
      </AnimatePresence>

      <TaskFormModal
        isOpen={isTaskFormOpen}
        onClose={() => {
          setIsTaskFormOpen(false);
          setEditingTask(null);
        }}
        onSubmit={handleCreateOrUpdateTask}
        editingTask={editingTask}
        employees={employees.filter(e => e.role !== 'pending')}
        allTasks={tasks}
        organizations={organizations}
        projects={projects}
        selectedOrgId={selectedOrgId}
      />

      <ProjectManagerModal
        isOpen={isProjectManagerOpen}
        onClose={() => setIsProjectManagerOpen(false)}
        projects={userProjects}
        organizations={organizations}
        employees={employees}
        currentEmployeeId={currentEmployeeId}
        selectedOrgId={selectedOrgId}
        onAddProject={handleAddProject}
        onDeleteProject={handleDeleteProject}
      />

      <EmployeeModal
        isOpen={isEmployeeModalOpen}
        onClose={() => setIsEmployeeModalOpen(false)}
        employees={employees}
        onAddEmployee={handleAddEmployee}
        onUpdateRole={handleUpdateEmployeeRole}
        onUpdateStatus={handleUpdateEmployeeStatus}
        onDeleteEmployee={handleDeleteEmployee}
        isCurrentUserAdmin={isCurrentUserAdmin}
        currentEmployeeId={currentEmployeeId}
      />

      <SupabaseConfigModal
        isOpen={isSupabaseModalOpen}
        onClose={() => setIsSupabaseModalOpen(false)}
        config={dbConfig}
        onSave={handleSaveSupabaseConfig}
        customLogo={customLogo}
        onLogoChange={handleLogoChange}
        logoScale={logoScale}
        onLogoScaleChange={handleLogoScaleChange}
        isOwner={isOwner}
      />

      <ProfileSwitcherModal
        isOpen={isProfileSwitcherOpen}
        onClose={() => setIsProfileSwitcherOpen(false)}
        employees={employees}
        currentEmployeeId={currentEmployeeId}
        isAdmin={isCurrentUserAdmin}
        onSelectEmployee={(id) => {
          if (currentEmployeeId && id !== currentEmployeeId) {
            triggerSyncNotification('error', 'Смена профиля полностью запрещена правилами безопасности.');
            return;
          }
          handleSetCurrentEmployeeId(id);
        }}
        onAddEmployee={handleAddEmployee}
        onPurgeSession={handlePurgeSession}
        tgUser={tgUser}
        config={dbConfig}
        isOnline={isUserOnline}
      />

      {/* Floating Circle Voice Assistant Launcher Button - Available for all users */}
      <button
        id="ai-assistant-left-trigger"
        onClick={() => {
          triggerHaptic('heavy');
          setIsAiChatOpen(true);
        }}
        className="fixed left-4 bottom-4 md:left-6 md:bottom-6 z-40 w-16 h-16 bg-zinc-950 hover:bg-[#0d0d0d] text-emerald-400 hover:text-emerald-300 rounded-full border border-emerald-500/20 hover:border-emerald-500/40 shadow-[0_0_20px_rgba(16,185,129,0.2)] hover:shadow-[0_0_35px_rgba(16,185,129,0.4)] transition-all duration-300 cursor-pointer group flex items-center justify-center overflow-hidden"
        title="Голосовой ИИ-помощник"
      >
        {customLogo ? (
          <div className="w-12 h-12 flex items-center justify-center">
            <img 
              src={customLogo} 
              alt="Custom Logo Bubble" 
              referrerPolicy="no-referrer"
              className="max-w-full max-h-full object-contain group-hover:scale-110 transition-transform" 
              style={{ transform: `scale(${logoScale / 100})`, transformOrigin: 'center' }}
            />
          </div>
        ) : (
          <div className="relative w-12 h-12 flex flex-col items-center justify-center">
            <div className="absolute inset-0 rounded-full bg-emerald-500/5 group-hover:bg-emerald-500/10 animate-ping" />
            <Mic 
              className="w-5 h-5 text-emerald-400 group-hover:scale-115 transition-transform animate-pulse" 
              style={{ transform: `scale(${logoScale / 100})`, transformOrigin: 'center' }}
            />
            <span className="text-[7px] font-mono font-bold uppercase tracking-tighter text-zinc-500 mt-1">ГОЛОС</span>
          </div>
        )}
      </button>

      {/* Futuristic AI Assistant Modal */}
      <AiAssistantModal
        isOpen={isAiChatOpen}
        onClose={() => setIsAiChatOpen(false)}
        tasks={tasks}
        employees={employees}
        organizations={organizations}
        projects={projects}
        expenses={expenses}
        dbConfig={dbConfig}
        currentOrgId={selectedOrgId === 'all' ? (organizations[0]?.id || '') : selectedOrgId}
        currentOrgName={selectedOrgId === 'all' ? 'Все организации' : organizations.find(o => o.id === selectedOrgId)?.name || 'Charli'}
        currentEmployeeId={currentEmployeeId}
        userRole={currentUser?.role || (isOwner ? 'owner' : (isCurrentUserAdmin ? 'admin' : 'employee'))}
        onOpenVoiceRecord={() => setIsVoiceRecordModalOpen(true)}
        onAddTask={async (taskData) => {
          const targetOrgId = selectedOrgId !== 'all' ? selectedOrgId : undefined;
          const created = await addTaskToDB(dbConfig, {
            ...taskData,
            organization_id: targetOrgId
          });
          if (created) {
            setTasks(prev => [created, ...prev]);
            triggerSyncNotification('success', `ИИ создал задачу: "${created.title}"`);
          }
        }}
        onAddExpense={async (expenseData) => {
          const created = await addExpense(dbConfig, expenseData);
          if (created) {
            setExpenses(prev => [created, ...prev]);
            triggerSyncNotification('success', `ИИ внес расход: "${created.title}"`);
          }
        }}
        onAddProject={async (projectData) => {
          const created = await addProject(dbConfig, projectData, currentEmployeeId);
          if (created) {
            setProjects(prev => [created, ...prev]);
            triggerSyncNotification('success', `ИИ создал проект: "${created.name}"`);
          }
        }}
        onAddMeeting={async (meetingData) => {
          const targetOrgId = selectedOrgId !== 'all' ? selectedOrgId : undefined;
          const created = await addCalendarPlan(dbConfig, {
            ...meetingData,
            organization_id: targetOrgId,
            created_by: currentEmployeeId
          });
          if (created) {
            setCalendarPlans(prev => [created, ...prev.filter(p => p.id !== created.id)]);
            triggerSyncNotification('success', `ИИ запланировал встречу: «${created.title}»`);
          }
        }}
      />

      {/* N8N Agent Modal - Strictly restricted to Owner and Admin */}
      {isCurrentUserAdmin && (
        <N8nAgentModal
          isOpen={isN8nModalOpen}
          onClose={() => setIsN8nModalOpen(false)}
          tasks={tasks}
          employees={employees}
          projects={projects}
          organizations={organizations}
          isOwner={isOwner}
          isCurrentUserAdmin={isCurrentUserAdmin}
          currentUserRole={currentUser?.role}
          currentProfileId={currentEmployeeId}
          onAddTask={async (taskData) => {
            const targetOrgId = selectedOrgId !== 'all' ? selectedOrgId : undefined;
            const created = await addTaskToDB(dbConfig, {
              ...taskData,
              organization_id: targetOrgId
            });
            if (created) {
              setTasks(prev => [created, ...prev]);
              triggerSyncNotification('success', `N8N Агент создал задачу: "${created.title}"`);
            }
          }}
          onUpdateTaskStatus={async (taskId, status) => {
            const updated = await updateTaskInDB(dbConfig, taskId, { status });
            if (updated) {
              setTasks(prev => prev.map(t => t.id === taskId ? updated : t));
              triggerSyncNotification('success', `N8N Агент обновил статус задачи`);
            }
          }}
        />
      )}

      {/* Dedicated Voice Task Recording Modal (MediaRecorder + TTS + N8N Webhook) - owner and admin only */}
      <VoiceTaskRecordModal
        isOpen={isVoiceRecordModalOpen}
        onClose={() => setIsVoiceRecordModalOpen(false)}
        config={dbConfig}
        profileId={currentEmployeeId || ''}
        organizationId={selectedOrgId === 'all' ? undefined : selectedOrgId}
        userRole={currentUser?.role || (isOwner ? 'owner' : (isCurrentUserAdmin ? 'admin' : 'employee'))}
        onTaskCreated={() => {
          fetchTasks(dbConfig).then(ts => {
            if (ts) setTasks(ts);
          });
          triggerSyncNotification('success', 'Новая задача создана через голосовой N8N вебхук');
        }}
        onNotify={(msg, type) => triggerSyncNotification(type === 'error' ? 'error' : 'success', msg)}
      />

      {/* Global Documents & Markdown Vault Modal */}
      <DocumentsVaultModal
        isOpen={isDocumentsVaultOpen}
        onClose={() => setIsDocumentsVaultOpen(false)}
        tasks={tasks}
        projects={userProjects}
        currentEmployee={currentUser}
        onSelectTask={(task) => setActiveDrawerTask(task)}
        onSendToAi={(fileName, content) => {
          setIsAiChatOpen(true);
        }}
        dbConfig={dbConfig}
        activeOrgId={selectedOrgId !== 'all' ? selectedOrgId : undefined}
        onTriggerNotification={triggerSyncNotification}
      />

      {/* DB Migration & Release Notes Modal */}
      <DbReleaseNotesModal
        isOpen={isDbReleaseNotesOpen}
        onClose={() => setIsDbReleaseNotesOpen(false)}
        currentVersion={dbVersionWarning?.currentVersion || null}
        requiredVersion={dbVersionWarning?.requiredVersion || CURRENT_DB_VERSION}
        config={dbConfig}
        onOpenSupabaseConfig={() => setIsSupabaseModalOpen(true)}
        onRecheckVersion={async () => {
          if (dbConfig) {
            const ver = await checkDatabaseVersion(dbConfig);
            if (ver.isUpToDate) {
              setDbVersionWarning(null);
              setIsDbReleaseNotesOpen(false);
              triggerSyncNotification('success', 'Версия структуры БД актуальна!');
            } else {
              setDbVersionWarning({
                isMismatch: true,
                currentVersion: ver.currentVersion,
                requiredVersion: ver.requiredVersion
              });
              triggerSyncNotification('error', `БД все еще требует обновление до ${ver.requiredVersion}`);
            }
          }
        }}
      />

    </div>
  );
}
