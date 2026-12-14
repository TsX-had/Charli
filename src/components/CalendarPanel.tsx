import React, { useState, useEffect } from 'react';
import { 
  Calendar,
  Calendar as CalendarIcon, 
  Clock, 
  MapPin, 
  Plus, 
  Trash2, 
  Link as LinkIcon, 
  ChevronLeft, 
  ChevronRight, 
  Bell, 
  Compass, 
  Map, 
  AlertCircle, 
  Check,
  CalendarDays,
  X,
  MapPinned,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Users,
  UserPlus,
  AlertTriangle,
  XCircle,
  RefreshCw,
  MessageSquare,
  Send,
  UserCheck,
  ShieldAlert,
  Info,
  Edit3,
  HelpCircle,
  Video,
  Globe,
  ExternalLink,
  Copy,
  Loader2,
  Flame,
  Timer,
  User,
  Filter,
  GripVertical,
  ArrowUp,
  ArrowDown
} from 'lucide-react';
import { CalendarPlan, Task, Employee, CalendarParticipantStatus, SupabaseConfig, CalendarParticipant } from '../types';
import { 
  fetchCalendarPlans, 
  addCalendarPlan, 
  updateCalendarPlan, 
  deleteCalendarPlan, 
  addTaskToDB, 
  updateTaskInDB, 
  getSupabaseClient,
  updateCalendarParticipantStatus,
  showAppNotification
} from '../lib/db';
import { notifyCalendarMeetingInvitation } from '../lib/telegramNotifications';
import { playNotificationSound } from '../lib/audioNotification';
import MeetingModal from './MeetingModal';
import TimeMaskInput from './TimeMaskInput';

export interface TaskDeadlineInfo {
  isExpiring24h: boolean;
  isOverdue: boolean;
  hoursLeft: number;
  displayText: string;
}

export function checkTaskDeadline(task: Task, now: Date = new Date()): TaskDeadlineInfo | null {
  if (task.status === 'done' || !task.due_date) return null;

  let deadlineDate: Date;
  const trimmed = task.due_date.trim();

  if (trimmed.includes('T') || (trimmed.includes(' ') && trimmed.length > 10)) {
    deadlineDate = new Date(trimmed);
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    deadlineDate = new Date(y, m - 1, d, 23, 59, 59);
  } else {
    deadlineDate = new Date(trimmed);
  }

  if (isNaN(deadlineDate.getTime())) return null;

  const diffMs = deadlineDate.getTime() - now.getTime();
  const isOverdue = diffMs < 0;
  const isExpiring24h = diffMs <= 24 * 60 * 60 * 1000;

  const absDiffMs = Math.abs(diffMs);
  const hours = Math.floor(absDiffMs / (1000 * 60 * 60));
  const minutes = Math.floor((absDiffMs % (1000 * 60 * 60)) / (1000 * 60));

  let displayText = '';
  if (isOverdue) {
    if (hours < 1) {
      displayText = `Просрочено на ${minutes} мин`;
    } else if (hours < 24) {
      displayText = `Просрочено на ${hours} ч`;
    } else {
      const days = Math.floor(hours / 24);
      displayText = `Просрочено на ${days} дн.`;
    }
  } else {
    if (hours < 1) {
      displayText = `Срок через ${minutes} мин`;
    } else if (hours < 24) {
      displayText = `Срок через ${hours} ч ${minutes > 0 ? `${minutes} м` : ''}`;
    } else {
      const days = Math.floor(hours / 24);
      displayText = `Срок через ${days} дн.`;
    }
  }

  return {
    isExpiring24h,
    isOverdue,
    hoursLeft: Math.floor(diffMs / (1000 * 60 * 60)),
    displayText
  };
}

/**
 * Extracts time in minutes from midnight (0..1439) from an event or task.
 * Checks reminder_time, time, reminder_datetime, and due_date.
 * Returns null if no specific time is provided (e.g. 'all day', untimed).
 */
export function extractItemTimeMinutes(item: any): number | null {
  if (!item) return null;
  const obj = item.data ? item.data : item;

  // Check potential time fields: reminder_time, time, reminder_datetime
  const candidate = 
    (typeof obj.reminder_time === 'string' && obj.reminder_time.trim()) ||
    (typeof obj.time === 'string' && obj.time.trim()) ||
    (typeof obj.reminder_datetime === 'string' && obj.reminder_datetime.trim()) ||
    null;

  if (candidate) {
    const s = candidate.trim().toLowerCase();
    if (s === 'весь день' || s === 'all day' || s === 'none') {
      return null;
    }
    // Match "HH:MM" or "H:MM" or "HH:MM:SS" anywhere in string
    const m = candidate.match(/(?:^|\s|T)(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (m) {
      const hh = parseInt(m[1], 10);
      const mm = parseInt(m[2], 10);
      if (!isNaN(hh) && !isNaN(mm) && hh >= 0 && hh < 24 && mm >= 0 && mm < 60) {
        return hh * 60 + mm;
      }
    }
  }

  // Fallback: check due_date if it contains explicit time (e.g. "2026-09-04T14:30:00" or "2026-09-04 14:30")
  if (typeof obj.due_date === 'string' && obj.due_date.trim()) {
    const dueMatch = obj.due_date.match(/(?:T|\s)(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (dueMatch) {
      const hh = parseInt(dueMatch[1], 10);
      const mm = parseInt(dueMatch[2], 10);
      if (!isNaN(hh) && !isNaN(mm) && hh >= 0 && hh < 24 && mm >= 0 && mm < 60) {
        // Only return if it's not a dummy 00:00:00 date-only ISO string
        if (hh !== 0 || mm !== 0 || !obj.due_date.includes('00:00:00.000Z')) {
          return hh * 60 + mm;
        }
      }
    }
  }

  return null;
}

/**
 * Extracts a concise display string for time (e.g. "12:00") or null if untimed.
 */
export function extractItemDisplayTime(item: any): string | null {
  if (!item) return null;
  const obj = item.data ? item.data : item;

  const candidate = 
    (typeof obj.reminder_time === 'string' && obj.reminder_time.trim()) ||
    (typeof obj.time === 'string' && obj.time.trim()) ||
    (typeof obj.reminder_datetime === 'string' && obj.reminder_datetime.trim()) ||
    null;

  if (candidate) {
    const s = candidate.trim().toLowerCase();
    if (s === 'весь день' || s === 'all day' || s === 'none') {
      return null;
    }
    const m = candidate.match(/(?:^|\s|T)(\d{1,2}):(\d{2})/);
    if (m) {
      return `${m[1].padStart(2, '0')}:${m[2]}`;
    }
  }

  if (typeof obj.due_date === 'string' && obj.due_date.trim()) {
    const dueMatch = obj.due_date.match(/(?:T|\s)(\d{1,2}):(\d{2})/);
    if (dueMatch) {
      const hh = parseInt(dueMatch[1], 10);
      const mm = parseInt(dueMatch[2], 10);
      if (hh !== 0 || mm !== 0) {
        return `${dueMatch[1].padStart(2, '0')}:${dueMatch[2]}`;
      }
    }
  }

  return null;
}

/**
 * Ascending chronological comparator for calendar events & tasks.
 * Items with specified time are sorted from morning to evening (e.g. 12:00 < 14:00 < 16:00).
 * Items without time are placed at the very end of the list.
 */
export function compareEventTimesAscending(a: any, b: any): number {
  const timeA = extractItemTimeMinutes(a);
  const timeB = extractItemTimeMinutes(b);

  if (timeA !== null && timeB !== null) {
    if (timeA !== timeB) {
      return timeA - timeB; // Ascending: 12:00 (720) < 14:00 (840)
    }
    const titleA = String(a.title || a.data?.title || '');
    const titleB = String(b.title || b.data?.title || '');
    return titleA.localeCompare(titleB, 'ru');
  }

  // Items with specified time come before items without time
  if (timeA !== null && timeB === null) return -1;
  if (timeA === null && timeB !== null) return 1;

  // Both have no time: fallback to title
  const titleA = String(a.title || a.data?.title || '');
  const titleB = String(b.title || b.data?.title || '');
  return titleA.localeCompare(titleB, 'ru');
}

interface CalendarPanelProps {
  tasks: Task[];
  employees: Employee[];
  currentEmployeeId?: string;
  config?: SupabaseConfig | null;
  selectedOrgId?: string;
  onSelectTask: (task: Task) => void;
  onUpdateTask?: (task: Task) => void;
  plans?: CalendarPlan[];
  onPlansChange?: (plans: CalendarPlan[]) => void;
  onToast?: (type: 'success' | 'error', text: string) => void;
  initialMeetingId?: string | null;
  onClearInitialMeetingId?: () => void;
}

export default function CalendarPanel({ 
  tasks, 
  employees, 
  currentEmployeeId, 
  config = null, 
  selectedOrgId = 'all', 
  onSelectTask,
  onUpdateTask,
  plans: initialPlans,
  onPlansChange,
  onToast,
  initialMeetingId,
  onClearInitialMeetingId
}: CalendarPanelProps) {
  const [plans, setPlans] = useState<CalendarPlan[]>(initialPlans || []);
  const [respondingInviteId, setRespondingInviteId] = useState<string | null>(null);

  // Sync with external plans prop if updated
  useEffect(() => {
    if (initialPlans && initialPlans.length > 0) {
      setPlans(initialPlans);
    }
  }, [initialPlans]);

  // Deep-link auto-open for specific meeting
  useEffect(() => {
    if (!initialMeetingId || plans.length === 0) return;
    const targetPlan = plans.find(p => p.id === initialMeetingId);
    if (targetPlan) {
      if (targetPlan.date) {
        const d = new Date(targetPlan.date);
        if (!isNaN(d.getTime())) {
          setCurrentDate(d);
          setSelectedDate(d);
        }
      }
      setCurrentView('day');
      setSelectedMeetingPlan(targetPlan);
      setMeetingModalMode('view');
      setIsMeetingModalOpen(true);
      onClearInitialMeetingId?.();
    }
  }, [initialMeetingId, plans, onClearInitialMeetingId]);

  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [currentView, setCurrentView] = useState<'month' | 'week' | 'day' | 'year'>('week');
  const [showUrgentList, setShowUrgentList] = useState(false);
  const [filterMode, setFilterMode] = useState<'all' | 'my'>('my');
  const [expandedDayAccordionId, setExpandedDayAccordionId] = useState<string | null>(null);

  // Drag and Drop & Priority Reordering State
  const [draggedItem, setDraggedItem] = useState<{
    type: 'plan' | 'task';
    id: string;
    originDate: string;
    title: string;
  } | null>(null);
  const [dragOverColDate, setDragOverColDate] = useState<string | null>(null);
  const [itemCustomOrder, setItemCustomOrder] = useState<Record<string, string[]>>(() => {
    try {
      const saved = localStorage.getItem('calendar_custom_item_order');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const saveCustomOrder = (newOrder: Record<string, string[]>) => {
    setItemCustomOrder(newOrder);
    try {
      localStorage.setItem('calendar_custom_item_order', JSON.stringify(newOrder));
    } catch {}
  };

  // Reorder items in a specific date
  const moveItemPriority = (dateStr: string, itemId: string, direction: 'up' | 'down', currentIds: string[]) => {
    const ids = itemCustomOrder[dateStr] && itemCustomOrder[dateStr].length > 0 
      ? [...itemCustomOrder[dateStr]] 
      : [...currentIds];
    
    // Ensure all currentIds exist in ids
    for (const cId of currentIds) {
      if (!ids.includes(cId)) ids.push(cId);
    }

    const index = ids.indexOf(itemId);
    if (index === -1) return;

    if (direction === 'up' && index > 0) {
      const temp = ids[index - 1];
      ids[index - 1] = ids[index];
      ids[index] = temp;
    } else if (direction === 'down' && index < ids.length - 1) {
      const temp = ids[index + 1];
      ids[index + 1] = ids[index];
      ids[index] = temp;
    }

    saveCustomOrder({ ...itemCustomOrder, [dateStr]: ids });
  };

  // Drag Event Handlers
  const handleDragStart = (e: React.DragEvent, type: 'plan' | 'task', id: string, originDate: string, title: string) => {
    e.dataTransfer.setData('text/plain', JSON.stringify({ type, id, originDate, title }));
    e.dataTransfer.effectAllowed = 'move';
    setDraggedItem({ type, id, originDate, title });
  };

  const handleDragEnd = () => {
    setDraggedItem(null);
    setDragOverColDate(null);
  };

  const handleDragOver = (e: React.DragEvent, targetDate: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverColDate !== targetDate) {
      setDragOverColDate(targetDate);
    }
  };

  const handleDropOnDate = async (e: React.DragEvent, targetDate: string, targetItemId?: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverColDate(null);

    let item = draggedItem;
    if (!item) {
      try {
        const raw = e.dataTransfer.getData('text/plain');
        if (raw) item = JSON.parse(raw);
      } catch {}
    }

    if (!item) return;

    // If moving to a different date
    if (item.originDate !== targetDate) {
      try {
        if (item.type === 'task') {
          const updated = await updateTaskInDB(config, item.id, {
            due_date: targetDate
          });
          if (updated && onUpdateTask) {
            onUpdateTask(updated);
          }
        } else {
          const updated = await updateCalendarPlan(config, item.id, {
            date: targetDate
          });
          if (updated) {
            setPlans(prev => prev.map(p => (p.id === item.id ? updated : p)));
          } else {
            setPlans(prev => prev.map(p => (p.id === item.id ? { ...p, date: targetDate } : p)));
          }
        }
        playNotificationSound('success');
      } catch (err) {
        console.error('Failed to move item to new date:', err);
      }
    }

    // Handle priority reordering if dropped on top of another item
    if (targetItemId && targetItemId !== item.id) {
      const currentList = itemCustomOrder[targetDate] ? [...itemCustomOrder[targetDate]] : [];
      const cleanList = currentList.filter(id => id !== item.id);
      const targetIndex = cleanList.indexOf(targetItemId);
      if (targetIndex !== -1) {
        cleanList.splice(targetIndex, 0, item.id);
      } else {
        cleanList.push(item.id);
      }
      saveCustomOrder({ ...itemCustomOrder, [targetDate]: cleanList });
    }

    setDraggedItem(null);
  };

  // MeetingModal State
  const [isMeetingModalOpen, setIsMeetingModalOpen] = useState(false);
  const [selectedMeetingPlan, setSelectedMeetingPlan] = useState<CalendarPlan | null>(null);
  const [meetingModalMode, setMeetingModalMode] = useState<'view' | 'edit' | 'create'>('view');
  const [meetingModalInitialDate, setMeetingModalInitialDate] = useState<string>('');

  // Reschedule / Postpone Modal State
  const [rescheduleTarget, setRescheduleTarget] = useState<{
    type: 'task' | 'meeting';
    id: string;
    title: string;
    currentDate?: string;
    originalItem: Task | CalendarPlan;
  } | null>(null);
  const [customRescheduleDate, setCustomRescheduleDate] = useState<string>('');
  const [isRescheduling, setIsRescheduling] = useState<boolean>(false);

  // RSVP Quick Modal State for Banner
  const [rsvpModalPlan, setRsvpModalPlan] = useState<CalendarPlan | null>(null);
  const [rsvpAction, setRsvpAction] = useState<'decline' | 'reschedule' | null>(null);
  const [rsvpNote, setRsvpNote] = useState('');
  const [rsvpTime, setRsvpTime] = useState('');

  // Location arrival trigger simulation state
  const [simulatedArrivalLoc, setSimulatedArrivalLoc] = useState('');
  const [activeAlert, setActiveAlert] = useState<{ planTitle: string; location: string; tasks: Task[] } | null>(null);

  // Load plans & Realtime subscription
  const loadPlansData = async () => {
    const data = await fetchCalendarPlans(config);
    setPlans(data);
    onPlansChange?.(data);
  };

  useEffect(() => {
    loadPlansData();

    const supabase = getSupabaseClient(config);
    if (!supabase) return;

    const channel = supabase
      .channel('calendar-changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'calendar_plans' },
        (payload: any) => {
          if (payload.eventType === 'INSERT') {
            const raw = payload.new;
            if (!raw) return;

            const newPlan: CalendarPlan = {
              id: raw.id,
              organization_id: raw.organization_id || undefined,
              task_id: raw.task_id || undefined,
              created_by: raw.created_by || undefined,
              title: raw.title || '',
              description: raw.description || '',
              date: raw.date ? raw.date.slice(0, 10) : '',
              linked_task_ids: Array.isArray(raw.linked_task_ids) ? raw.linked_task_ids : [],
              reminder_type: raw.reminder_type || 'none',
              reminder_datetime: raw.reminder_datetime || undefined,
              reminder_location: raw.reminder_location || undefined,
              reminder_triggered: Boolean(raw.reminder_triggered),
              created_at: raw.created_at || new Date().toISOString(),
              meeting_type: raw.meeting_type || 'offline',
              meeting_link: raw.meeting_link || undefined,
              participants: Array.isArray(raw.participants) ? raw.participants : []
            };

            setPlans(prev => {
              const exists = prev.some(p => p.id === newPlan.id);
              if (exists) {
                return prev.map(p => (p.id === newPlan.id ? { ...p, ...newPlan } : p));
              }
              return [newPlan, ...prev];
            });

            playNotificationSound('meeting');
          } else if (payload.eventType === 'UPDATE') {
            const raw = payload.new;
            if (!raw) return;

            setPlans(prev =>
              prev.map(p => {
                if (p.id === raw.id) {
                  return {
                    ...p,
                    ...raw,
                    date: raw.date ? raw.date.slice(0, 10) : p.date,
                    linked_task_ids: Array.isArray(raw.linked_task_ids) ? raw.linked_task_ids : p.linked_task_ids,
                    participants: Array.isArray(raw.participants) ? raw.participants : p.participants
                  };
                }
                return p;
              })
            );
          } else if (payload.eventType === 'DELETE') {
            const deletedId = payload.old?.id;
            if (deletedId) {
              setPlans(prev => prev.filter(p => p.id !== deletedId));
            }
          }
          loadPlansData();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'calendar_plan_participants' },
        () => {
          loadPlansData();
        }
      )
      .subscribe();

    return () => {
      try {
        supabase.removeChannel(channel);
      } catch (_) {}
    };
  }, [config]);

  // Strict local date formatting: YYYY-MM-DD (immune to UTC date shift)
  const formatDateString = (date: Date) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  // Navigation handlers
  const handlePrev = () => {
    const nextDate = new Date(currentDate);
    if (currentView === 'month') {
      nextDate.setMonth(nextDate.getMonth() - 1);
    } else if (currentView === 'week') {
      nextDate.setDate(nextDate.getDate() - 7);
    } else if (currentView === 'day') {
      nextDate.setDate(nextDate.getDate() - 1);
    } else if (currentView === 'year') {
      nextDate.setFullYear(nextDate.getFullYear() - 1);
    }
    setCurrentDate(nextDate);
  };

  const handleNext = () => {
    const nextDate = new Date(currentDate);
    if (currentView === 'month') {
      nextDate.setMonth(nextDate.getMonth() + 1);
    } else if (currentView === 'week') {
      nextDate.setDate(nextDate.getDate() + 7);
    } else if (currentView === 'day') {
      nextDate.setDate(nextDate.getDate() + 1);
    } else if (currentView === 'year') {
      nextDate.setFullYear(nextDate.getFullYear() + 1);
    }
    setCurrentDate(nextDate);
  };

  // Date utilities
  const getDaysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
  const getFirstDayOfMonth = (year: number, month: number) => {
    let day = new Date(year, month, 1).getDay();
    return day === 0 ? 7 : day; // Monday = 1... Sunday = 7
  };

  const getWeekDays = (date: Date) => {
    const currentDay = date.getDay();
    const distanceToMonday = currentDay === 0 ? -6 : 1 - currentDay;
    const monday = new Date(date);
    monday.setDate(date.getDate() + distanceToMonday);

    const week: Date[] = [];
    for (let i = 0; i < 7; i++) {
      const day = new Date(monday);
      day.setDate(monday.getDate() + i);
      week.push(day);
    }
    return week;
  };

  // Open modal handlers
  const handleOpenCreateModal = (targetDateStr?: string) => {
    setSelectedMeetingPlan(null);
    setMeetingModalMode('create');
    setMeetingModalInitialDate(targetDateStr || formatDateString(selectedDate));
    setIsMeetingModalOpen(true);
  };

  const handleOpenViewModal = (plan: CalendarPlan) => {
    setSelectedMeetingPlan(plan);
    setMeetingModalMode('view');
    setIsMeetingModalOpen(true);
  };

  const handleOpenEditModal = (plan: CalendarPlan) => {
    setSelectedMeetingPlan(plan);
    setMeetingModalMode('edit');
    setIsMeetingModalOpen(true);
  };

  // Delete plan
  const handleDeletePlan = async (id: string) => {
    if (window.confirm('Удалить выбранное событие из календаря?')) {
      await deleteCalendarPlan(config, id);
      setPlans(prev => prev.filter(p => p.id !== id));
      if (selectedMeetingPlan?.id === id) {
        setIsMeetingModalOpen(false);
      }
    }
  };

  // Respond to invitation (RSVP) with Supabase status update and Toast notification
  const handleRespondToInvite = async (plan: CalendarPlan, status: CalendarParticipantStatus, note?: string) => {
    const effectiveProfileId = currentEmployeeId || localStorage.getItem('current_profile_id') || localStorage.getItem('currentEmployeeId') || (employees.length > 0 ? employees[0].id : '');
    if (!effectiveProfileId) {
      const errText = 'Не удалось определить ваш профиль для ответа на приглашение';
      showAppNotification('error', errText);
      onToast?.('error', errText);
      return;
    }

    setRespondingInviteId(plan.id);

    try {
      // 1. Update status in Supabase table calendar_plan_participants & local cache
      await updateCalendarParticipantStatus(config, plan.id, effectiveProfileId, status, note);

      // 2. Compute updated participants for React state
      const currentParticipants = plan.participants || [];
      let found = false;
      const updatedParticipants = currentParticipants.map(pt => {
        const ptId = pt.employee_id || (pt as any).profile_id || (pt as any).id;
        if (ptId === effectiveProfileId) {
          found = true;
          return {
            ...pt,
            employee_id: effectiveProfileId,
            status,
            decline_reason: note || pt.decline_reason,
            updated_at: new Date().toISOString()
          };
        }
        return pt;
      });

      if (!found) {
        updatedParticipants.push({
          employee_id: effectiveProfileId,
          status,
          decline_reason: note,
          updated_at: new Date().toISOString()
        });
      }

      const updatedPlan: CalendarPlan = {
        ...plan,
        participants: updatedParticipants
      };

      const nextPlans = plans.map(p => p.id === plan.id ? updatedPlan : p);
      setPlans(nextPlans);
      onPlansChange?.(nextPlans);

      // 3. Audio notification
      playNotificationSound(status === 'accepted' ? 'success' : 'meeting');

      // 4. Toast notification
      const statusText = status === 'accepted' 
        ? `Приглашение на встречу «${plan.title}» принято` 
        : status === 'declined'
        ? `Приглашение на встречу «${plan.title}» отклонено`
        : `Запрос на перенос встречи «${plan.title}» отправлен`;

      showAppNotification('success', statusText);
      onToast?.('success', statusText);
    } catch (e: any) {
      console.error('Error responding to invitation:', e);
      const errText = `Ошибка при ответе на приглашение: ${e?.message || 'Не удалось обновить статус'}`;
      showAppNotification('error', errText);
      onToast?.('error', errText);
    } finally {
      setRespondingInviteId(null);
      setRsvpModalPlan(null);
      setRsvpAction(null);
      setRsvpNote('');
    }
  };

  const RussianMonths = [
    'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
    'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
  ];

  const RussianWeekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

  const currentUser = employees.find(e => e.id === currentEmployeeId);
  const isCurrentUserOwner = currentUser?.role === 'owner' || currentUser?.role === 'admin';

  // Filter plans by Organization and Privacy/Access Control
  const scopedPlans = plans.filter(p => {
    if (selectedOrgId !== 'all' && p.organization_id && p.organization_id !== selectedOrgId) {
      return false;
    }

    // Always include explicitly deep-linked meeting
    if (initialMeetingId && p.id === initialMeetingId) {
      return true;
    }

    // Check if current user is the creator
    const isCreator = Boolean(
      (p.created_by && (
        p.created_by === currentEmployeeId ||
        (currentUser && p.created_by === currentUser.id) ||
        (currentUser && (currentUser as any).profile_id && p.created_by === (currentUser as any).profile_id)
      )) ||
      // If created_by is missing/null, owner is the author/creator
      (!p.created_by && isCurrentUserOwner)
    );

    // Check if current user is an invited participant
    const isParticipant = Array.isArray(p.participants) && p.participants.some(pt => {
      if (!pt) return false;
      const ptId = typeof pt === 'string' ? pt : (pt.employee_id || (pt as any).profile_id || (pt as any).id);
      if (ptId && (ptId === currentEmployeeId || (currentUser && ptId === currentUser.id))) return true;
      if (currentUser?.tg_username && typeof pt === 'object' && (pt as any).tg_username && String((pt as any).tg_username).toLowerCase() === currentUser.tg_username.toLowerCase()) return true;
      return false;
    });

    const isUserInvolved = isCreator || isParticipant;

    // Colleague (or any user who does NOT participate and is not creator) must NEVER see someone else's personal meeting
    if (!isUserInvolved) {
      return false;
    }

    if (filterMode === 'my' && currentEmployeeId) {
      return isUserInvolved;
    }

    return true;
  });

  // Filter tasks by Organization
  const scopedTasks = tasks.filter(t => {
    if (selectedOrgId === 'all') return true;
    return !t.organization_id || t.organization_id === selectedOrgId;
  });

  // Calculate urgent deadline tasks (expiring in <= 24h or overdue)
  const todayDateStr = formatDateString(new Date());

  const urgentDeadlineTasks = scopedTasks
    .map(t => ({ task: t, deadline: checkTaskDeadline(t) }))
    .filter((item): item is { task: Task; deadline: TaskDeadlineInfo } => item.deadline !== null && (item.deadline.isExpiring24h || item.deadline.isOverdue))
    .sort((a, b) => a.deadline.hoursLeft - b.deadline.hoursLeft);

  const overdueMeetings = scopedPlans.filter(p => {
    if (!p.date) return false;
    const cleanPDate = p.date.slice(0, 10);
    return cleanPDate < todayDateStr;
  });

  const totalUrgentOrOverdueCount = urgentDeadlineTasks.length + overdueMeetings.length;

  // Reschedule Action Handler (Task or Calendar Plan / Meeting)
  const handleExecuteReschedule = async (targetDateStr: string) => {
    if (!rescheduleTarget || !targetDateStr) return;
    setIsRescheduling(true);

    try {
      if (rescheduleTarget.type === 'task') {
        const task = rescheduleTarget.originalItem as Task;
        const updated = await updateTaskInDB(config, task.id, {
          due_date: targetDateStr
        });
        if (updated && onUpdateTask) {
          onUpdateTask(updated);
        }
      } else {
        const plan = rescheduleTarget.originalItem as CalendarPlan;
        const updated = await updateCalendarPlan(config, plan.id, {
          date: targetDateStr
        });
        if (updated) {
          setPlans(prev => prev.map(p => p.id === plan.id ? updated : p));
        } else {
          setPlans(prev => prev.map(p => p.id === plan.id ? { ...p, date: targetDateStr } : p));
        }
      }

      playNotificationSound('success');
      setRescheduleTarget(null);
      setCustomRescheduleDate('');
    } catch (err) {
      console.error('Error during reschedule:', err);
    } finally {
      setIsRescheduling(false);
    }
  };

  const getFutureDateStr = (daysToAdd: number) => {
    const d = new Date();
    d.setDate(d.getDate() + daysToAdd);
    return formatDateString(d);
  };

  // Pending invitations for current employee
  const effectiveUserId = currentEmployeeId || localStorage.getItem('current_profile_id') || localStorage.getItem('currentEmployeeId') || '';

  const pendingInvitations = scopedPlans.filter(p => {
    if (!effectiveUserId) return false;
    // The creator is never prompted for RSVP to their own meeting
    if (p.created_by && p.created_by === effectiveUserId) return false;
    const userParticipant = p.participants?.find(pt => {
      const ptId = pt.employee_id || (pt as any).profile_id || (pt as any).id;
      return ptId === effectiveUserId;
    });
    return userParticipant && userParticipant.status === 'pending';
  });

  // Helper to render participant status badges
  const renderParticipantBadges = (plan: CalendarPlan) => {
    if (!plan.participants || plan.participants.length === 0) return null;

    return (
      <div className="flex flex-wrap items-center gap-1.5 pt-1.5">
        <span className="text-[9px] font-mono text-zinc-500 uppercase tracking-widest flex items-center gap-1">
          <Users className="w-3 h-3 text-zinc-400" />
          <span>Участники ({plan.participants.length}):</span>
        </span>

        {plan.participants.map(pt => {
          const emp = employees.find(e => e.id === pt.employee_id);
          const name = emp ? emp.full_name : 'Сотрудник';
          const avatar = emp?.avatar_url;

          return (
            <div 
              key={pt.employee_id}
              className="group relative flex items-center gap-1 px-2 py-0.5 bg-zinc-950 border border-zinc-800 rounded-lg text-[10px]"
            >
              {avatar && (
                <img src={avatar} alt={name} className="w-3.5 h-3.5 rounded-full object-cover" />
              )}
              <span className="font-semibold text-zinc-300">{name}</span>

              {/* Status icon */}
              {pt.status === 'accepted' && (
                <span className="text-emerald-400 font-bold flex items-center gap-0.5" title="Принял приглашение">
                  <CheckCircle2 className="w-3 h-3" />
                </span>
              )}

              {pt.status === 'declined' && (
                <span className="text-rose-400 font-bold flex items-center gap-0.5" title={pt.decline_reason ? `Отклонил: ${pt.decline_reason}` : 'Отклонил'}>
                  <XCircle className="w-3 h-3" />
                </span>
              )}

              {pt.status === 'reschedule_requested' && (
                <span className="text-amber-400 font-bold flex items-center gap-0.5" title={pt.decline_reason ? `Просьба перенести: ${pt.decline_reason}` : 'Просьба пересмотреть график'}>
                  <RefreshCw className="w-3 h-3" />
                </span>
              )}

              {pt.status === 'pending' && (
                <span className="text-zinc-500 flex items-center gap-0.5" title="Ожидает ответа">
                  <Clock className="w-3 h-3 text-amber-500/80" />
                </span>
              )}

              {pt.decline_reason && (
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 hidden group-hover:flex flex-col bg-zinc-950 border border-zinc-700 text-zinc-200 text-[10px] p-2 rounded-lg shadow-xl z-30 whitespace-nowrap">
                  <span className="font-bold text-amber-400">
                    {pt.status === 'declined' ? 'Причина отказа:' : 'Просьба перенести:'}
                  </span>
                  <span className="italic max-w-[200px] truncate">{pt.decline_reason}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  // Render Month Grid
  const renderMonthGrid = () => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const totalDays = getDaysInMonth(year, month);
    const firstDay = getFirstDayOfMonth(year, month);

    const cells = [];
    for (let i = 1; i < firstDay; i++) {
      cells.push(<div key={`empty-${i}`} className="h-16 sm:h-20 border border-zinc-900/50 bg-zinc-950/10" />);
    }

    for (let day = 1; day <= totalDays; day++) {
      const cellDate = new Date(year, month, day);
      const dateStr = formatDateString(cellDate);
      const isToday = formatDateString(new Date()) === dateStr;
      const isSelected = formatDateString(selectedDate) === dateStr;
      
      const dayPlans = scopedPlans.filter(p => p.date && p.date.slice(0, 10) === dateStr);
      const dayEventTasks = scopedTasks.filter(t => 
        (t.type === 'event' || t.type === 'meeting') && 
        t.due_date && 
        t.due_date.slice(0, 10) === dateStr &&
        !dayPlans.some(p => p.linked_task_ids?.includes(t.id))
      );
      const dayStandardTasks = scopedTasks.filter(t => 
        t.type !== 'event' && 
        t.type !== 'meeting' && 
        t.due_date && 
        t.due_date.slice(0, 10) === dateStr
      );
      const totalEventsCount = dayPlans.length + dayEventTasks.length;
      const totalItemsCount = totalEventsCount + dayStandardTasks.length;
      const hasUrgentTasks = dayStandardTasks.some(t => checkTaskDeadline(t)?.isExpiring24h);

      // Explicitly sort day items chronologically ascending by time (morning -> evening)
      // e.g. 12:00 is above 14:00, 14:00 is above 16:00, items without time go to the very end
      const dayItems = [
        ...dayPlans.map(p => ({ kind: 'plan' as const, id: p.id, title: p.title, data: p })),
        ...dayEventTasks.map(t => ({ kind: 'eventTask' as const, id: t.id, title: t.title, data: t })),
        ...dayStandardTasks.map(t => ({ kind: 'task' as const, id: t.id, title: t.title, data: t }))
      ].sort((a, b) => compareEventTimesAscending(a.data, b.data));

      cells.push(
        <div 
          id={`month-day-cell-${day}`}
          key={`day-${day}`}
          onClick={() => {
            setSelectedDate(cellDate);
            setCurrentDate(cellDate);
            setCurrentView('day');
          }}
          className={`min-h-[110px] sm:min-h-[135px] border border-zinc-900 bg-zinc-950/30 p-2 flex flex-col justify-between cursor-pointer transition-all hover:bg-zinc-900/60 hover:border-emerald-500/40 relative ${
            isSelected ? 'border-emerald-500/50 bg-emerald-950/5' : ''
          }`}
        >
          <div className="flex justify-between items-center">
            <span className={`text-[10px] font-mono font-bold ${
              isToday 
                ? 'bg-emerald-500 text-black px-1.5 py-0.5 rounded font-bold shadow-[0_0_8px_rgba(16,185,129,0.4)]' 
                : 'text-zinc-400'
            }`}>
              {day}
            </span>
            <div className="flex items-center gap-1">
              {hasUrgentTasks && (
                <span className="flex items-center gap-0.5 px-1 py-0.2 bg-rose-500/20 border border-rose-500/40 text-rose-400 text-[8px] font-mono font-bold rounded animate-pulse" title="Горящий дедлайн в ближайшие 24 часа">
                  <Flame className="w-2.5 h-2.5 text-rose-500" />
                </span>
              )}
              {totalItemsCount > 0 && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_4px_#10b981]" />
              )}
            </div>
          </div>

          <div className="space-y-1 overflow-y-auto max-h-[85px] sm:max-h-[105px] pr-0.5 mt-1">
            {dayItems.map((item, idx) => {
              const displayTime = extractItemDisplayTime(item.data);

              if (item.kind === 'plan') {
                const p = item.data as CalendarPlan;
                const hasParticipants = p.participants && p.participants.length > 0;
                const userPart = currentEmployeeId ? p.participants?.find(pt => pt.employee_id === currentEmployeeId) : null;

                return (
                  <div 
                    key={`p-${item.id}-${idx}`} 
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenViewModal(p);
                    }}
                    className={`text-[8px] sm:text-[9px] px-1.5 py-0.5 rounded truncate border font-sans flex items-center justify-between transition-colors ${
                      userPart?.status === 'pending'
                        ? 'bg-amber-950/40 border-amber-500/50 text-amber-300 font-bold'
                        : 'bg-zinc-900 hover:bg-zinc-850 border-zinc-800 text-zinc-300'
                    }`}
                    title={`Событие: ${p.title}${displayTime ? ` в ${displayTime}` : ''}`}
                  >
                    <span className="truncate flex items-center gap-1">
                      {displayTime && (
                        <span className="font-mono font-bold text-amber-400 shrink-0 text-[8px]">{displayTime}</span>
                      )}
                      <span className="truncate">{p.title}</span>
                    </span>
                    {hasParticipants && <Users className="w-2.5 h-2.5 text-zinc-400 shrink-0 ml-0.5" />}
                  </div>
                );
              }

              if (item.kind === 'eventTask') {
                const t = item.data as Task;
                return (
                  <div 
                    key={`et-${item.id}-${idx}`} 
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectTask(t);
                    }}
                    className="text-[8px] sm:text-[9px] px-1.5 py-0.5 rounded truncate border font-sans cursor-pointer bg-indigo-950/40 border-indigo-500/30 text-indigo-300 flex items-center justify-between hover:bg-indigo-950/60"
                    title={`Встреча: ${t.title}${displayTime ? ` в ${displayTime}` : ''}`}
                  >
                    <span className="truncate flex items-center gap-1">
                      {displayTime && (
                        <span className="font-mono font-bold text-indigo-300 shrink-0 text-[8px]">{displayTime}</span>
                      )}
                      <span className="truncate">{t.title}</span>
                    </span>
                    <Calendar className="w-2.5 h-2.5 text-indigo-400 shrink-0 ml-0.5" />
                  </div>
                );
              }

              const t = item.data as Task;
              const dl = checkTaskDeadline(t);
              const isUrgent = dl?.isExpiring24h;

              return (
                <div 
                  key={`t-${item.id}-${idx}`} 
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectTask(t);
                  }}
                  className={`text-[8px] sm:text-[9px] px-1.5 py-0.5 rounded truncate border font-sans cursor-pointer transition-colors flex items-center justify-between ${
                    t.status === 'done'
                      ? 'bg-emerald-950/20 border-emerald-500/20 text-emerald-400/60 line-through'
                      : isUrgent
                        ? 'bg-rose-950/80 border-rose-500/80 text-rose-200 font-bold shadow-[0_0_6px_rgba(244,63,94,0.4)] animate-pulse'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-emerald-500/40'
                  }`}
                  title={isUrgent ? `🔥 Горящая задача: ${t.title} (${dl?.displayText})` : `Задача: ${t.title}${displayTime ? ` в ${displayTime}` : ''}`}
                >
                  <span className="truncate flex items-center gap-1">
                    {displayTime && (
                      <span className="font-mono font-bold text-emerald-400 shrink-0 text-[8px]">{displayTime}</span>
                    )}
                    <span className="truncate">{t.title}</span>
                  </span>
                  {isUrgent && <Flame className="w-2.5 h-2.5 text-rose-400 shrink-0 ml-0.5" />}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    return (
      <div className="grid grid-cols-7 border-t border-l border-zinc-900 rounded-xl overflow-hidden mt-2">
        {RussianWeekdays.map((wd, i) => (
          <div key={i} className="py-2 border-r border-zinc-900 bg-zinc-950/80 text-center text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest">
            {wd}
          </div>
        ))}
        {cells}
      </div>
    );
  };

  // Render Week View
  const renderWeekView = () => {
    const weekDays = getWeekDays(currentDate);

    return (
      <div className="grid grid-cols-1 md:grid-cols-7 gap-3 mt-4">
        {weekDays.map((day, idx) => {
          const dateStr = formatDateString(day);
          const isToday = formatDateString(new Date()) === dateStr;
          const isDragOver = dragOverColDate === dateStr;

          const dayPlans = scopedPlans.filter(p => p.date && p.date.slice(0, 10) === dateStr);
          const dayEventTasks = scopedTasks.filter(t => 
            (t.type === 'event' || t.type === 'meeting') && 
            t.due_date && 
            t.due_date.slice(0, 10) === dateStr &&
            !dayPlans.some(p => p.linked_task_ids?.includes(t.id))
          );
          const dayStandardTasks = scopedTasks.filter(t => 
            t.type !== 'event' && 
            t.type !== 'meeting' && 
            t.due_date && 
            t.due_date.slice(0, 10) === dateStr
          );

          // Build unified ordered list for priority sorting
          const rawItems = [
            ...dayPlans.map(p => ({ kind: 'plan' as const, id: p.id, title: p.title, data: p })),
            ...dayEventTasks.map(t => ({ kind: 'eventTask' as const, id: t.id, title: t.title, data: t })),
            ...dayStandardTasks.map(t => ({ kind: 'task' as const, id: t.id, title: t.title, data: t }))
          ];

          const customOrder = itemCustomOrder[dateStr] || [];
          const orderedItems = [...rawItems].sort((a, b) => {
            const indexA = customOrder.indexOf(a.id);
            const indexB = customOrder.indexOf(b.id);
            if (indexA !== -1 && indexB !== -1) return indexA - indexB;
            if (indexA !== -1) return -1;
            if (indexB !== -1) return 1;
            return compareEventTimesAscending(a.data, b.data);
          });

          const currentDayIds = orderedItems.map(item => item.id);

          return (
            <div 
              id={`week-day-col-${idx}`}
              key={idx}
              onDragOver={(e) => handleDragOver(e, dateStr)}
              onDragLeave={() => setDragOverColDate(null)}
              onDrop={(e) => handleDropOnDate(e, dateStr)}
              className={`p-3 bg-zinc-950/40 border rounded-2xl flex flex-col min-h-[580px] transition-all relative ${
                isDragOver
                  ? 'border-emerald-400 bg-emerald-950/25 ring-2 ring-emerald-500/40 scale-[1.01]'
                  : isToday
                    ? 'border-emerald-500/30 bg-emerald-950/5'
                    : 'border-zinc-900'
              }`}
            >
              {/* Header */}
              <div 
                onClick={() => {
                  setSelectedDate(day);
                  setCurrentDate(day);
                  setCurrentView('day');
                }}
                className="flex items-center justify-between border-b border-zinc-900 pb-2 mb-3 cursor-pointer hover:opacity-80 transition-opacity"
              >
                <span className="text-xs font-mono font-bold text-zinc-500">{RussianWeekdays[idx]}</span>
                <span className={`text-xs font-mono font-bold px-2 py-0.5 rounded ${
                  isToday ? 'bg-emerald-500 text-black shadow-[0_0_8px_rgba(16,185,129,0.3)]' : 'text-zinc-300'
                }`}>
                  {day.getDate()}
                </span>
              </div>

              {/* Day Items List with Drag & Priority Reorder */}
              <div className="flex-1 space-y-2 overflow-y-auto max-h-[520px] pr-0.5">
                {orderedItems.map((item, itemIdx) => {
                  const isDraggingThis = draggedItem?.id === item.id;

                  if (item.kind === 'plan') {
                    const plan = item.data as CalendarPlan;
                    return (
                      <div 
                        key={plan.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, 'plan', plan.id, dateStr, plan.title)}
                        onDragEnd={handleDragEnd}
                        onDragOver={(e) => handleDragOver(e, dateStr)}
                        onDrop={(e) => handleDropOnDate(e, dateStr, plan.id)}
                        onClick={() => handleOpenViewModal(plan)}
                        className={`group/card p-2 bg-zinc-950 hover:bg-zinc-900 border border-zinc-900 hover:border-zinc-750 rounded-xl space-y-1 cursor-grab active:cursor-grabbing transition-all relative ${
                          isDraggingThis ? 'opacity-40 border-dashed border-emerald-500' : ''
                        }`}
                        title="Перетащите для изменения даты или приоритета"
                      >
                        <div className="flex items-start justify-between gap-1">
                          <div className="flex items-center gap-1 min-w-0 flex-1">
                            <GripVertical className="w-3 h-3 text-zinc-600 opacity-40 group-hover/card:opacity-100 shrink-0 transition-opacity" />
                            <h4 className="text-[10px] font-semibold text-zinc-200 line-clamp-2">{plan.title}</h4>
                          </div>

                          {/* Quick Priority Reorder Buttons */}
                          <div className="hidden group-hover/card:flex items-center gap-0.5 shrink-0" onClick={e => e.stopPropagation()}>
                            {itemIdx > 0 && (
                              <button
                                type="button"
                                onClick={() => moveItemPriority(dateStr, plan.id, 'up', currentDayIds)}
                                className="p-0.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white rounded text-[8px]"
                                title="Поднять выше в списке"
                              >
                                <ArrowUp className="w-2.5 h-2.5" />
                              </button>
                            )}
                            {itemIdx < orderedItems.length - 1 && (
                              <button
                                type="button"
                                onClick={() => moveItemPriority(dateStr, plan.id, 'down', currentDayIds)}
                                className="p-0.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white rounded text-[8px]"
                                title="Опустить ниже в списке"
                              >
                                <ArrowDown className="w-2.5 h-2.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {plan.reminder_datetime && (
                          <div className="flex items-center gap-1 text-[8px] text-amber-400 font-mono pl-4">
                            <Clock className="w-2.5 h-2.5" />
                            <span>{plan.reminder_datetime}</span>
                          </div>
                        )}
                        {plan.participants && plan.participants.length > 0 && (
                          <div className="flex items-center gap-1 text-[8px] text-purple-400 font-mono pl-4">
                            <Users className="w-2.5 h-2.5" />
                            <span>{plan.participants.length} участ.</span>
                          </div>
                        )}
                      </div>
                    );
                  }

                  if (item.kind === 'eventTask') {
                    const task = item.data as Task;
                    return (
                      <div 
                        key={task.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, 'task', task.id, dateStr, task.title)}
                        onDragEnd={handleDragEnd}
                        onDragOver={(e) => handleDragOver(e, dateStr)}
                        onDrop={(e) => handleDropOnDate(e, dateStr, task.id)}
                        onClick={() => onSelectTask(task)}
                        className={`group/card p-2 bg-indigo-950/30 border border-indigo-500/30 rounded-xl space-y-1 cursor-grab active:cursor-grabbing hover:border-indigo-400 transition-all ${
                          isDraggingThis ? 'opacity-40 border-dashed border-indigo-500' : ''
                        }`}
                        title="Перетащите для изменения даты или приоритета"
                      >
                        <div className="flex items-start justify-between gap-1">
                          <div className="flex items-center gap-1 min-w-0 flex-1">
                            <GripVertical className="w-3 h-3 text-indigo-400/50 opacity-40 group-hover/card:opacity-100 shrink-0 transition-opacity" />
                            <h4 className="text-[10px] font-semibold text-indigo-200 line-clamp-2">{task.title}</h4>
                          </div>

                          <div className="hidden group-hover/card:flex items-center gap-0.5 shrink-0" onClick={e => e.stopPropagation()}>
                            {itemIdx > 0 && (
                              <button
                                type="button"
                                onClick={() => moveItemPriority(dateStr, task.id, 'up', currentDayIds)}
                                className="p-0.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white rounded text-[8px]"
                              >
                                <ArrowUp className="w-2.5 h-2.5" />
                              </button>
                            )}
                            {itemIdx < orderedItems.length - 1 && (
                              <button
                                type="button"
                                onClick={() => moveItemPriority(dateStr, task.id, 'down', currentDayIds)}
                                className="p-0.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white rounded text-[8px]"
                              >
                                <ArrowDown className="w-2.5 h-2.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 text-[8px] text-indigo-400 font-mono pl-4">
                          <Calendar className="w-2.5 h-2.5" />
                          <span>Событие</span>
                        </div>
                      </div>
                    );
                  }

                  const task = item.data as Task;
                  const dl = checkTaskDeadline(task);
                  const isUrgent = dl?.isExpiring24h;

                  return (
                    <div 
                      key={task.id}
                      draggable
                      onDragStart={(e) => handleDragStart(e, 'task', task.id, dateStr, task.title)}
                      onDragEnd={handleDragEnd}
                      onDragOver={(e) => handleDragOver(e, dateStr)}
                      onDrop={(e) => handleDropOnDate(e, dateStr, task.id)}
                      onClick={() => onSelectTask(task)}
                      className={`group/card p-2 border rounded-xl space-y-1 cursor-grab active:cursor-grabbing transition-all ${
                        isDraggingThis ? 'opacity-40 border-dashed border-emerald-500' : ''
                      } ${
                        task.status === 'done'
                          ? 'bg-emerald-950/10 border-emerald-500/10 text-zinc-500'
                          : isUrgent
                            ? 'bg-rose-950/40 border-rose-500/60 text-zinc-100 shadow-[0_0_10px_rgba(244,63,94,0.2)] animate-pulse-subtle hover:border-rose-400'
                            : 'bg-zinc-950 border-zinc-900 text-zinc-250 hover:border-emerald-500/30'
                      }`}
                      title="Перетащите для изменения даты или приоритета"
                    >
                      <div className="flex items-start justify-between gap-1">
                        <div className="flex items-center gap-1 min-w-0 flex-1">
                          <GripVertical className="w-3 h-3 text-zinc-600 opacity-40 group-hover/card:opacity-100 shrink-0 transition-opacity" />
                          <h4 className={`text-[10px] font-semibold line-clamp-2 ${
                            task.status === 'done'
                              ? 'line-through text-zinc-500'
                              : isUrgent
                                ? 'text-rose-300 font-bold'
                                : 'text-emerald-400'
                          }`}>
                            {task.title}
                          </h4>
                        </div>

                        <div className="hidden group-hover/card:flex items-center gap-0.5 shrink-0" onClick={e => e.stopPropagation()}>
                          {itemIdx > 0 && (
                            <button
                              type="button"
                              onClick={() => moveItemPriority(dateStr, task.id, 'up', currentDayIds)}
                              className="p-0.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white rounded text-[8px]"
                            >
                              <ArrowUp className="w-2.5 h-2.5" />
                            </button>
                          )}
                          {itemIdx < orderedItems.length - 1 && (
                            <button
                              type="button"
                              onClick={() => moveItemPriority(dateStr, task.id, 'down', currentDayIds)}
                              className="p-0.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white rounded text-[8px]"
                            >
                              <ArrowDown className="w-2.5 h-2.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {isUrgent && (
                        <div className="flex items-center gap-1 text-[8px] text-rose-300 font-mono font-bold bg-rose-500/20 px-1.5 py-0.5 rounded border border-rose-500/30 max-w-full box-border overflow-hidden mt-1">
                          <Flame className="w-2.5 h-2.5 text-rose-400 shrink-0" />
                          <span className="truncate overflow-hidden text-ellipsis whitespace-nowrap">{dl.displayText}</span>
                        </div>
                      )}
                    </div>
                  );
                })}

                {orderedItems.length === 0 && (
                  <div className="py-6 text-center text-[10px] text-zinc-600 italic">
                    Нет планов
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  // Render Day View
  const renderDayView = () => {
    const dateStr = formatDateString(currentDate);
    const dayPlans = scopedPlans
      .filter(p => p.date && p.date.slice(0, 10) === dateStr)
      .sort(compareEventTimesAscending);
    const dayEventTasks = scopedTasks
      .filter(t => 
        (t.type === 'event' || t.type === 'meeting') && 
        t.due_date && 
        t.due_date.slice(0, 10) === dateStr &&
        !dayPlans.some(p => p.linked_task_ids?.includes(t.id))
      )
      .sort(compareEventTimesAscending);
    const dayStandardTasks = scopedTasks
      .filter(t => 
        t.type !== 'event' && 
        t.type !== 'meeting' && 
        t.due_date && 
        t.due_date.slice(0, 10) === dateStr
      )
      .sort(compareEventTimesAscending);
    const totalEventsCount = dayPlans.length + dayEventTasks.length;

    // Explicitly sort day meetings and events chronologically ascending by time (from morning to evening)
    // e.g. 12:00 is above 14:00, 14:00 is above 16:00, items without time go to the very end
    const dayMeetingsAndEvents = [
      ...dayPlans.map(p => ({ kind: 'plan' as const, id: p.id, data: p })),
      ...dayEventTasks.map(t => ({ kind: 'eventTask' as const, id: t.id, data: t }))
    ].sort((a, b) => compareEventTimesAscending(a.data, b.data));

    return (
      <div className="border border-zinc-900 bg-zinc-950/20 rounded-2xl p-4 sm:p-6 mt-4 space-y-6">
        {/* Title & Back button */}
        <div className="flex flex-wrap justify-between items-center gap-3 border-b border-zinc-900 pb-3">
          <div className="flex items-center gap-3">
            <button
              id="day-back-to-month-btn"
              type="button"
              onClick={() => setCurrentView('month')}
              className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white text-xs font-mono font-bold rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4 text-emerald-400" />
              <span>К месяцу</span>
            </button>
            <div>
              <h3 className="text-xs font-mono font-bold text-zinc-500 uppercase tracking-widest">Детальный обзор дня</h3>
              <p className="text-sm font-semibold text-zinc-200 mt-0.5 capitalize">
                {currentDate.toLocaleDateString('ru-RU', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
              </p>
            </div>
          </div>
          <button
            id="day-add-plan-btn"
            onClick={() => handleOpenCreateModal(dateStr)}
            className="px-3 py-1.5 bg-emerald-500 text-black hover:bg-emerald-400 text-xs font-mono font-bold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-[0_0_10px_rgba(16,185,129,0.2)]"
          >
            <Plus className="w-3.5 h-3.5 stroke-[3]" />
            <span>Добавить встречу / событие</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Plans/Meetings column */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-[11px] font-mono font-bold text-zinc-400 uppercase tracking-widest flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 shadow-[0_0_4px_rgba(99,102,241,0.5)]" />
                <span>ВСТРЕЧИ И СОБЫТИЯ ({totalEventsCount})</span>
              </h4>
              {expandedDayAccordionId && expandedDayAccordionId.startsWith('plan-') && (
                <button
                  type="button"
                  onClick={() => setExpandedDayAccordionId(null)}
                  className="text-[10px] font-mono text-zinc-500 hover:text-zinc-300 transition-colors"
                >
                  Свернуть все
                </button>
              )}
            </div>

            <div className="space-y-2">
              {dayPlans.map(plan => {
                const linkedTasks = tasks.filter(t => plan.linked_task_ids?.includes(t.id));
                const creator = employees.find(e => e.id === plan.created_by);
                const userParticipant = currentEmployeeId ? plan.participants?.find(pt => pt.employee_id === currentEmployeeId) : null;
                const isCreator = plan.created_by === currentEmployeeId;
                const participantCount = plan.participants?.length || 0;
                const showRsvpInDay = userParticipant && !isCreator && participantCount > 1;
                const accordionId = `plan-${plan.id}`;
                const isExpanded = expandedDayAccordionId === accordionId;

                return (
                  <div 
                    id={`day-plan-card-${plan.id}`} 
                    key={plan.id} 
                    className={`border rounded-2xl overflow-hidden transition-all ${
                      isExpanded 
                        ? 'border-indigo-500/50 bg-zinc-950/90 shadow-xl shadow-indigo-950/20' 
                        : 'border-zinc-900 bg-zinc-950/40 hover:border-zinc-800 hover:bg-zinc-900/40'
                    }`}
                  >
                    {/* Compact Collapsed Row Header */}
                    <div 
                      onClick={() => setExpandedDayAccordionId(prev => prev === accordionId ? null : accordionId)}
                      className="p-3 flex items-center justify-between gap-2.5 cursor-pointer select-none"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {/* Time badge */}
                        <span className="px-2 py-0.5 rounded-lg bg-indigo-500/15 text-indigo-300 border border-indigo-500/25 text-[10px] font-mono font-bold shrink-0">
                          {plan.reminder_datetime || 'Весь день'}
                        </span>

                        {/* Type Icon */}
                        {plan.meeting_type === 'online' || plan.meeting_link ? (
                          <Video className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        ) : (
                          <Calendar className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                        )}

                        {/* Title */}
                        <h4 className="text-xs font-semibold text-zinc-100 truncate flex-1">
                          {plan.title}
                        </h4>

                        {/* Badges */}
                        {plan.meeting_type === 'online' || plan.meeting_link ? (
                          <span className="hidden sm:inline-flex px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[9px] font-mono shrink-0">
                            Онлайн
                          </span>
                        ) : plan.reminder_location ? (
                          <span className="hidden sm:inline-flex px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 text-[9px] font-mono shrink-0 truncate max-w-[90px]">
                            {plan.reminder_location}
                          </span>
                        ) : null}

                        {participantCount > 0 && (
                          <span className="hidden sm:flex items-center gap-1 text-[9px] text-purple-300 font-mono shrink-0">
                            <Users className="w-2.5 h-2.5 text-purple-400" />
                            <span>{participantCount}</span>
                          </span>
                        )}
                      </div>

                      {/* Right side actions & Chevron */}
                      <div className="flex items-center gap-1.5 shrink-0" onClick={e => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => handleOpenViewModal(plan)}
                          className="p-1 hover:bg-zinc-800 text-zinc-400 hover:text-white rounded-lg transition-colors text-[10px] font-mono flex items-center gap-1"
                          title="Открыть карточку встречи"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedDayAccordionId(prev => prev === accordionId ? null : accordionId)}
                          className="p-1 text-zinc-400 hover:text-white transition-colors"
                        >
                          <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isExpanded ? 'rotate-180 text-indigo-400' : ''}`} />
                        </button>
                      </div>
                    </div>

                    {/* Expanded Details Body */}
                    {isExpanded && (
                      <div className="p-4 pt-1 space-y-3.5 border-t border-zinc-900/80 bg-zinc-950/60">
                        {creator && (
                          <div className="text-[11px] font-mono text-zinc-400 flex items-center gap-1.5">
                            <span>Организатор:</span>
                            <strong className="text-zinc-200">{creator.full_name}</strong>
                          </div>
                        )}

                        {plan.description && (
                          <div className="text-xs text-zinc-300 bg-[#0c0c0e] p-3 rounded-xl border border-zinc-850 leading-relaxed">
                            <p className="whitespace-pre-wrap">{plan.description}</p>
                          </div>
                        )}

                        {/* Online Meeting Banner & Join Button */}
                        {(plan.meeting_type === 'online' || plan.meeting_link) && (
                          <div className="p-3 bg-sky-950/30 border border-sky-500/30 rounded-xl space-y-2">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-1.5">
                                <span className="relative flex h-2 w-2">
                                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75"></span>
                                  <span className="relative inline-flex rounded-full h-2 w-2 bg-sky-500"></span>
                                </span>
                                <span className="text-[10px] font-mono font-bold text-sky-300 uppercase tracking-wider flex items-center gap-1">
                                  <Video className="w-3.5 h-3.5 text-sky-400" />
                                  Онлайн-встреча
                                </span>
                              </div>
                              <span className="text-[9px] font-mono text-zinc-400 truncate max-w-[160px]">
                                {plan.meeting_link ? plan.meeting_link.replace(/^https?:\/\//, '') : 'Ссылка готова'}
                              </span>
                            </div>

                            {plan.meeting_link && (
                              <div className="pt-1">
                                <a
                                  href={plan.meeting_link}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-3 py-1.5 bg-sky-500 hover:bg-sky-400 text-black font-bold text-xs rounded-lg inline-flex items-center gap-1.5 transition-all shadow-md shadow-sky-500/20 cursor-pointer"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  <span>Подключиться к видеовстрече</span>
                                </a>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Clickable Location with Yandex Maps Link */}
                        {plan.reminder_location && (
                          <a
                            href={`https://yandex.ru/maps/?text=${encodeURIComponent(plan.reminder_location)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2.5 bg-indigo-950/30 hover:bg-indigo-950/50 border border-indigo-500/30 rounded-xl flex items-center justify-between gap-2 text-xs text-indigo-200 transition-colors group/loc"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <MapPin className="w-4 h-4 text-indigo-400 shrink-0" />
                              <span className="truncate font-sans">{plan.reminder_location}</span>
                            </div>
                            <span className="text-[10px] font-mono text-indigo-400 flex items-center gap-1 shrink-0 group-hover/loc:underline">
                              <span>Яндекс Карты</span>
                              <ExternalLink className="w-3 h-3" />
                            </span>
                          </a>
                        )}

                        {/* Render Participants Badges */}
                        {renderParticipantBadges(plan)}

                        {/* Reschedule proposals notification for organizer/participants */}
                        {plan.participants && plan.participants.some(p => p.status === 'reschedule_requested') && (
                          <div className="p-3 bg-amber-950/40 border border-amber-500/40 rounded-xl space-y-2 mt-1">
                            <div className="flex items-center justify-between text-[10px] font-mono">
                              <span className="text-amber-300 font-bold flex items-center gap-1.5">
                                <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
                                <span>Предложено другое время встречи:</span>
                              </span>
                              <span className="bg-amber-500/20 text-amber-400 border border-amber-500/30 px-1.5 py-0.5 rounded font-bold">
                                {plan.participants.filter(p => p.status === 'reschedule_requested').length}
                              </span>
                            </div>
                            <div className="space-y-1">
                              {plan.participants.filter(p => p.status === 'reschedule_requested').map(pt => {
                                const emp = employees.find(e => e.id === pt.employee_id);
                                const empName = emp ? (emp.full_name || emp.tg_username || 'Сотрудник') : 'Сотрудник';
                                return (
                                  <div key={pt.employee_id} className="text-xs text-zinc-300 bg-zinc-950/80 p-2 rounded-lg border border-zinc-900 flex flex-col gap-0.5">
                                    <span className="font-semibold text-zinc-200">{empName}:</span>
                                    <span className="text-amber-300 font-mono text-[11px]">{pt.decline_reason || 'Запрос переноса'}</span>
                                  </div>
                                );
                              })}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedMeetingPlan(plan);
                                setMeetingModalMode('view');
                                setIsMeetingModalOpen(true);
                              }}
                              className="w-full px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-black text-xs font-mono font-bold rounded-lg flex items-center justify-center gap-1.5 transition-all shadow-md shadow-amber-500/10 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Посмотреть и согласовать перенос</span>
                            </button>
                          </div>
                        )}

                        {/* RSVP Interactive Action Box (Only for invited participants in group meetings) */}
                        {showRsvpInDay && userParticipant && (
                          <div className="p-3 bg-[#0d0d0f] border border-purple-500/30 rounded-xl space-y-2">
                            <div className="flex items-center justify-between text-[10px] font-mono">
                              <span className="text-purple-300 font-bold flex items-center gap-1">
                                <UserCheck className="w-3.5 h-3.5 text-purple-400" />
                                <span>Ваш ответ на приглашение:</span>
                              </span>
                              <span className={`font-bold px-2 py-0.5 rounded uppercase ${
                                userParticipant.status === 'accepted' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' :
                                userParticipant.status === 'declined' ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30' :
                                userParticipant.status === 'reschedule_requested' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' :
                                'bg-zinc-800 text-amber-400 border border-amber-500/20'
                              }`}>
                                {userParticipant.status === 'accepted' && 'Принято'}
                                {userParticipant.status === 'declined' && 'Отклонено'}
                                {userParticipant.status === 'reschedule_requested' && 'Перенос'}
                                {userParticipant.status === 'pending' && 'Ожидает ответа'}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => handleRespondToInvite(plan, 'accepted')}
                                className="px-2.5 py-1 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold rounded-lg flex items-center gap-1 transition-all cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Принять</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setRsvpModalPlan(plan);
                                  setRsvpAction('decline');
                                  setRsvpNote('');
                                }}
                                className="px-2.5 py-1 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 text-[10px] font-bold rounded-lg flex items-center gap-1 transition-all cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5 text-rose-400" />
                                <span>Отклонить</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setRsvpModalPlan(plan);
                                  setRsvpAction('reschedule');
                                  setRsvpNote('');
                                }}
                                className="px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 text-[10px] font-bold rounded-lg flex items-center gap-1 transition-all cursor-pointer"
                              >
                                <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
                                <span>Предложить другое время</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Linked Tasks list */}
                        {linkedTasks.length > 0 && (
                          <div className="pt-1">
                            <span className="text-[10px] font-mono text-zinc-500 block mb-1">Связанные задачи:</span>
                            <div className="flex flex-wrap gap-1.5">
                              {linkedTasks.map(t => (
                                <button
                                  key={t.id}
                                  type="button"
                                  onClick={() => onSelectTask(t)}
                                  className="px-2 py-1 bg-zinc-900 hover:bg-zinc-800 text-[10px] text-emerald-400 rounded border border-zinc-800 transition-colors truncate max-w-[160px]"
                                >
                                  {t.title}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Actions */}
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-900">
                          <button
                            type="button"
                            onClick={() => handleOpenViewModal(plan)}
                            className="px-3 py-1.5 bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/30 text-xs font-mono font-bold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Детали встречи</span>
                          </button>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(plan)}
                              className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white rounded-xl text-xs font-mono flex items-center gap-1.5 transition-colors cursor-pointer"
                              title="Редактировать событие"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Изменить</span>
                            </button>

                            <button
                              type="button"
                              id={`delete-plan-btn-${plan.id}`}
                              onClick={() => handleDeletePlan(plan.id)}
                              className="px-2.5 py-1.5 bg-zinc-900 hover:bg-rose-950/40 border border-zinc-800 hover:border-rose-500/30 text-zinc-400 hover:text-rose-400 rounded-xl text-xs font-mono flex items-center gap-1.5 transition-colors cursor-pointer"
                              title="Удалить событие"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Удалить</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Day Event Tasks (type: 'event' or 'meeting') */}
              {dayEventTasks.map(t => {
                const assignee = employees.find(e => e.id === t.assigned_to);
                const creator = employees.find(e => e.id === t.created_by);
                const accordionId = `event-${t.id}`;
                const isExpanded = expandedDayAccordionId === accordionId;

                return (
                  <div
                    key={t.id}
                    className={`border rounded-2xl overflow-hidden transition-all ${
                      isExpanded 
                        ? 'border-indigo-500/50 bg-indigo-950/30 shadow-xl' 
                        : 'border-indigo-500/30 bg-indigo-950/20 hover:border-indigo-500/60'
                    }`}
                  >
                    <div 
                      onClick={() => setExpandedDayAccordionId(prev => prev === accordionId ? null : accordionId)}
                      className="p-3 flex items-center justify-between gap-2.5 cursor-pointer select-none"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="px-2 py-0.5 rounded-lg bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-[10px] font-mono font-bold shrink-0">
                          {t.due_date?.slice(11, 16) || 'Встреча'}
                        </span>
                        <Calendar className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                        <h4 className="text-xs font-semibold text-indigo-100 truncate flex-1">
                          {t.title}
                        </h4>
                        <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 text-[9px] font-mono shrink-0">
                          Встреча
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0" onClick={e => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => onSelectTask(t)}
                          className="p-1 hover:bg-zinc-800 text-zinc-400 hover:text-white rounded-lg transition-colors text-[10px] font-mono flex items-center gap-1"
                          title="Открыть задачу"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedDayAccordionId(prev => prev === accordionId ? null : accordionId)}
                          className="p-1 text-zinc-400 hover:text-white transition-colors"
                        >
                          <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isExpanded ? 'rotate-180 text-indigo-400' : ''}`} />
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="p-4 pt-1 space-y-3 border-t border-indigo-500/20 bg-zinc-950/60">
                        {t.description && (
                          <p className="text-xs text-zinc-300 bg-[#0c0c0e] p-3 rounded-xl border border-zinc-850 leading-relaxed whitespace-pre-wrap">
                            {t.description}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400 font-mono">
                          {creator && <span>Организатор: <strong className="text-zinc-200">{creator.full_name}</strong></span>}
                          {assignee && <span>Участник: <strong className="text-zinc-200">{assignee.full_name}</strong></span>}
                        </div>
                        <div className="pt-2 flex justify-end">
                          <button
                            type="button"
                            onClick={() => onSelectTask(t)}
                            className="px-3 py-1.5 bg-indigo-500 text-black font-bold text-xs rounded-xl flex items-center gap-1.5"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Открыть карточку встречи</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {totalEventsCount === 0 && (
                <div className="text-center py-8 bg-zinc-950/20 border border-zinc-900/60 rounded-xl text-zinc-500 space-y-1">
                  <CalendarDays className="w-6 h-6 mx-auto text-zinc-700" />
                  <p className="text-xs">Встреч или событий не запланировано.</p>
                </div>
              )}
            </div>
          </div>

          {/* Tasks Column with Compact Accordion UI */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-[11px] font-mono font-bold text-zinc-400 uppercase tracking-widest flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_4px_#10b981]" />
                <span>ЗАДАЧИ НА ДЕНЬ ({dayStandardTasks.length})</span>
              </h4>
              {expandedDayAccordionId && expandedDayAccordionId.startsWith('task-') && (
                <button
                  type="button"
                  onClick={() => setExpandedDayAccordionId(null)}
                  className="text-[10px] font-mono text-zinc-500 hover:text-zinc-300 transition-colors"
                >
                  Свернуть все
                </button>
              )}
            </div>

            <div className="space-y-2">
              {dayStandardTasks.map(t => {
                const dl = checkTaskDeadline(t);
                const isUrgent = dl?.isExpiring24h;
                const assignee = employees.find(e => e.id === t.assigned_to);
                const creator = employees.find(e => e.id === t.created_by);
                const accordionId = `task-${t.id}`;
                const isExpanded = expandedDayAccordionId === accordionId;

                return (
                  <div
                    key={t.id}
                    className={`border rounded-2xl overflow-hidden transition-all ${
                      isExpanded
                        ? isUrgent
                          ? 'border-rose-500/60 bg-zinc-950/90 shadow-xl shadow-rose-950/20'
                          : 'border-emerald-500/50 bg-zinc-950/90 shadow-xl shadow-emerald-950/20'
                        : t.status === 'done'
                          ? 'bg-zinc-950/25 border-zinc-900/60 opacity-60'
                          : isUrgent
                            ? 'bg-rose-950/30 border-rose-500/50 hover:border-rose-400 shadow-[0_0_10px_rgba(244,63,94,0.15)] animate-pulse-subtle'
                            : 'bg-zinc-950/40 border-zinc-900 hover:border-zinc-800'
                    }`}
                  >
                    {/* Collapsed Compact Row */}
                    <div 
                      onClick={() => setExpandedDayAccordionId(prev => prev === accordionId ? null : accordionId)}
                      className="p-3 flex items-center justify-between gap-2.5 cursor-pointer select-none"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${
                          t.status === 'done'
                            ? 'bg-emerald-500'
                            : isUrgent
                              ? 'bg-rose-500 shadow-[0_0_6px_#f43f5e] animate-pulse'
                              : 'bg-amber-400'
                        }`} />

                        <h5 className={`text-xs font-semibold truncate flex-1 ${
                          t.status === 'done'
                            ? 'line-through text-zinc-500'
                            : isUrgent
                              ? 'text-rose-200 font-bold'
                              : 'text-zinc-200'
                        }`}>
                          {t.title}
                        </h5>

                        {isUrgent && dl && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[9px] font-mono font-bold flex items-center gap-0.5 border border-rose-500/30 shrink-0">
                            <Flame className="w-2.5 h-2.5 text-rose-400" />
                            <span>{dl.displayText}</span>
                          </span>
                        )}

                        <span className="hidden sm:inline-flex px-1.5 py-0.5 rounded bg-zinc-850 text-zinc-400 text-[9px] font-mono shrink-0">
                          {t.status}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0" onClick={e => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => onSelectTask(t)}
                          className="p-1 hover:bg-zinc-800 text-zinc-400 hover:text-white rounded-lg transition-colors text-[10px] font-mono flex items-center gap-1"
                          title="Открыть задачу"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedDayAccordionId(prev => prev === accordionId ? null : accordionId)}
                          className="p-1 text-zinc-400 hover:text-white transition-colors"
                        >
                          <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isExpanded ? 'rotate-180 text-emerald-400' : ''}`} />
                        </button>
                      </div>
                    </div>

                    {/* Expanded Task Details */}
                    {isExpanded && (
                      <div className="p-4 pt-1 space-y-3.5 border-t border-zinc-900 bg-zinc-950/60">
                        {t.description && (
                          <div className="text-xs text-zinc-300 bg-[#0c0c0e] p-3 rounded-xl border border-zinc-850 leading-relaxed">
                            <p className="whitespace-pre-wrap">{t.description}</p>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono text-zinc-400">
                          <div>Исполнитель: <strong className="text-zinc-200">{assignee ? assignee.full_name : 'Не назначен'}</strong></div>
                          {creator && <div>Автор: <strong className="text-zinc-200">{creator.full_name}</strong></div>}
                          <div>Приоритет: <strong className="text-zinc-200">{t.priority || 'Обычный'}</strong></div>
                          <div>Дедлайн: <strong className="text-zinc-200">{t.due_date ? t.due_date.slice(0, 16).replace('T', ' ') : 'Без дедлайна'}</strong></div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-900">
                          <button
                            type="button"
                            onClick={() => {
                              setRescheduleTarget({
                                type: 'task',
                                id: t.id,
                                title: t.title,
                                currentDate: t.due_date,
                                originalItem: t
                              });
                            }}
                            className="px-2.5 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 text-xs font-mono font-bold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer"
                          >
                            <Clock className="w-3.5 h-3.5 text-amber-400" />
                            <span>Перенести дедлайн</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onSelectTask(t)}
                            className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer shadow-md shadow-emerald-500/20"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Открыть карточку задачи</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {dayStandardTasks.length === 0 && (
                <div className="text-center py-8 bg-zinc-950/20 border border-zinc-900/60 rounded-xl text-zinc-500 space-y-1">
                  <CheckCircle2 className="w-6 h-6 mx-auto text-zinc-700" />
                  <p className="text-xs">Нет задач на эту дату.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Pending Invitations Banner */}
      {pendingInvitations.length > 0 && (
        <div id="pending-invitations-banner" className="space-y-2">
          {pendingInvitations.map((invite) => (
            <div 
              key={`pending-invite-${invite.id}`}
              id={`pending-invite-${invite.id}`}
              className="bg-amber-950/30 border border-amber-500/40 p-4 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xl animate-pulse-subtle"
            >
              <div className="flex items-center gap-3">
                <div className="p-2 bg-amber-500/20 border border-amber-500/30 rounded-xl text-amber-400 shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs font-mono font-bold text-amber-300 uppercase tracking-wider flex items-center gap-2">
                    <span>Приглашение на встречу</span>
                    {invite.meeting_type && (
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/30 font-sans font-normal">
                        {invite.meeting_type === 'online' ? 'Онлайн' : invite.meeting_type === 'offline' ? 'Очно' : 'Звонок'}
                      </span>
                    )}
                  </h4>
                  <p className="text-xs text-zinc-300 mt-0.5">
                    Вас пригласили на: <strong className="text-white font-medium">«{invite.title}»</strong> {invite.date ? `(${invite.date})` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  id={`invite-accept-btn-${invite.id}`}
                  type="button"
                  disabled={respondingInviteId === invite.id}
                  onClick={() => handleRespondToInvite(invite, 'accepted')}
                  className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shadow-lg shadow-emerald-500/20 active:scale-95"
                >
                  {respondingInviteId === invite.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>Принять</span>
                </button>
                <button
                  id={`invite-decline-btn-${invite.id}`}
                  type="button"
                  disabled={respondingInviteId === invite.id}
                  onClick={() => handleRespondToInvite(invite, 'declined')}
                  className="px-3.5 py-1.5 bg-rose-500/20 hover:bg-rose-500/30 disabled:opacity-50 text-rose-300 border border-rose-500/30 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
                >
                  {respondingInviteId === invite.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-rose-400" />
                  )}
                  <span>Отклонить</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Urgent Deadlines & Overdue Events Banner (24 Hours & Overdue) */}
      {totalUrgentOrOverdueCount > 0 && (
        <div id="urgent-deadlines-banner" className="bg-gradient-to-r from-rose-950/70 via-amber-950/40 to-zinc-950 border border-rose-500/40 p-4 rounded-2xl shadow-xl space-y-3">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-rose-500/20 border border-rose-500/40 rounded-xl text-rose-400 shrink-0 animate-pulse">
                <Flame className="w-5 h-5 text-rose-500" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-xs font-mono font-bold text-rose-300 uppercase tracking-wider flex items-center gap-1.5">
                    Горящие дедлайны и просроченные события
                  </h4>
                  <span className="px-2 py-0.5 bg-rose-500 text-black font-mono font-bold text-[10px] rounded-full animate-pulse shadow-[0_0_8px_rgba(244,63,94,0.6)]">
                    {totalUrgentOrOverdueCount}
                  </span>
                </div>
                <p className="text-xs text-zinc-300 mt-0.5">
                  Задачи и встречи, требующие немедленного внимания или переноса даты:
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowUrgentList(!showUrgentList)}
              className="text-xs font-mono font-bold text-rose-300 hover:text-white bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 shrink-0"
            >
              <span>{showUrgentList ? 'Свернуть' : `Показать все (${totalUrgentOrOverdueCount})`}</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showUrgentList ? 'rotate-180' : ''}`} />
            </button>
          </div>

          {showUrgentList && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-rose-500/20">
              {/* Urgent / Overdue Tasks */}
              {urgentDeadlineTasks.map(({ task, deadline }) => {
                const assignee = employees.find(e => e.id === task.assigned_to);
                return (
                  <div
                    key={`urgent-task-${task.id}`}
                    onClick={() => onSelectTask(task)}
                    className="p-3 bg-zinc-950/80 border border-rose-500/30 hover:border-rose-400 rounded-xl cursor-pointer transition-all hover:bg-rose-950/30 space-y-2 group relative overflow-hidden"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 bg-rose-500/20 text-rose-300 text-[9px] font-mono font-bold rounded">
                            Задача
                          </span>
                          <h5 className="text-xs font-bold text-zinc-100 group-hover:text-rose-300 transition-colors truncate">
                            {task.title}
                          </h5>
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold shrink-0 flex items-center gap-1 ${
                        deadline.isOverdue
                          ? 'bg-rose-500 text-black font-bold animate-pulse'
                          : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                      }`}>
                        <Timer className="w-3 h-3" />
                        <span>{deadline.displayText}</span>
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400 pt-1 border-t border-zinc-900 gap-2">
                      <span className="truncate flex-1">
                        Исполнитель: <strong className="text-zinc-200">{assignee ? assignee.full_name : 'Не назначен'}</strong>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRescheduleTarget({
                              type: 'task',
                              id: task.id,
                              title: task.title,
                              currentDate: task.due_date,
                              originalItem: task
                            });
                          }}
                          className="px-2 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 text-[10px] font-mono font-bold rounded-lg flex items-center gap-1 transition-all cursor-pointer shadow-sm"
                          title="Отложить / перенести задачу"
                        >
                          <Clock className="w-3 h-3 text-amber-400" />
                          <span>Перенести</span>
                        </button>
                        <span className="text-rose-400 hover:underline font-bold">→</span>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Overdue Meetings / Plans */}
              {overdueMeetings.map((plan) => {
                const creator = employees.find(e => e.id === plan.created_by);
                return (
                  <div
                    key={`overdue-plan-${plan.id}`}
                    onClick={() => {
                      setSelectedMeetingPlan(plan);
                      setMeetingModalMode('view');
                      setIsMeetingModalOpen(true);
                    }}
                    className="p-3 bg-zinc-950/80 border border-amber-500/40 hover:border-amber-400 rounded-xl cursor-pointer transition-all hover:bg-amber-950/30 space-y-2 group relative overflow-hidden"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 bg-amber-500/20 text-amber-300 text-[9px] font-mono font-bold rounded">
                            Встреча
                          </span>
                          <h5 className="text-xs font-bold text-zinc-100 group-hover:text-amber-300 transition-colors truncate">
                            {plan.title}
                          </h5>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded text-[9px] font-mono font-bold shrink-0 flex items-center gap-1">
                        <CalendarIcon className="w-3 h-3 text-amber-400" />
                        <span>{plan.date} {plan.reminder_datetime || ''}</span>
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400 pt-1 border-t border-zinc-900 gap-2">
                      <span className="truncate flex-1">
                        Организатор: <strong className="text-zinc-200">{creator ? creator.full_name : 'Администратор'}</strong>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRescheduleTarget({
                              type: 'meeting',
                              id: plan.id,
                              title: plan.title,
                              currentDate: plan.date,
                              originalItem: plan
                            });
                          }}
                          className="px-2 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 text-[10px] font-mono font-bold rounded-lg flex items-center gap-1 transition-all cursor-pointer shadow-sm"
                          title="Отложить / перенести встречу"
                        >
                          <Clock className="w-3 h-3 text-amber-400" />
                          <span>Перенести</span>
                        </button>
                        <span className="text-amber-400 hover:underline font-bold">→</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Top Controls Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 bg-[#0d0d0e] border border-zinc-900 p-4 rounded-2xl">
        {/* Navigation Month/Year & Privacy Filter */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1">
            <button
              id="calendar-prev-btn"
              onClick={handlePrev}
              className="p-1.5 hover:bg-zinc-900 border border-zinc-850 rounded-xl text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              id="calendar-next-btn"
              onClick={handleNext}
              className="p-1.5 hover:bg-zinc-900 border border-zinc-850 rounded-xl text-zinc-400 hover:text-zinc-100 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <h2 className="text-base font-bold text-white font-mono">
            {RussianMonths[currentDate.getMonth()]} {currentDate.getFullYear()}
          </h2>

          {/* Privacy Access Control Filter: All vs My */}
          {currentEmployeeId && (
            <div className="flex items-center bg-zinc-950 p-0.5 rounded-xl border border-zinc-850 ml-2">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold transition-all cursor-pointer ${
                  filterMode === 'all'
                    ? 'bg-zinc-800 text-emerald-400 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Все встречи
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('my')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold transition-all cursor-pointer flex items-center gap-1 ${
                  filterMode === 'my'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <User className="w-3 h-3" />
                <span>Только мои</span>
              </button>
            </div>
          )}
        </div>

        {/* View mode switcher & Add Button */}
        <div className="flex items-center gap-2 flex-wrap">
          {totalUrgentOrOverdueCount > 0 && (
            <div className="flex items-center gap-1 px-2.5 py-1 bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-mono font-bold rounded-xl animate-pulse">
              <Flame className="w-3.5 h-3.5 text-rose-400" />
              <span>Горящие: {totalUrgentOrOverdueCount}</span>
            </div>
          )}
          <div className="flex items-center bg-zinc-950 p-1 rounded-xl border border-zinc-850">
            <button
              type="button"
              onClick={() => setCurrentView('month')}
              className={`px-3 py-1 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer ${
                currentView === 'month' ? 'bg-emerald-500 text-black shadow-md' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Месяц
            </button>
            <button
              type="button"
              onClick={() => setCurrentView('week')}
              className={`px-3 py-1 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer ${
                currentView === 'week' ? 'bg-emerald-500 text-black shadow-md' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Неделя
            </button>
            <button
              type="button"
              onClick={() => setCurrentView('day')}
              className={`px-3 py-1 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer ${
                currentView === 'day' ? 'bg-emerald-500 text-black shadow-md' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              День
            </button>
          </div>

          <button
            id="calendar-add-btn"
            onClick={() => handleOpenCreateModal()}
            className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold font-mono rounded-xl flex items-center gap-1.5 shadow-[0_0_12px_rgba(16,185,129,0.25)] transition-all cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>Новая встреча / план</span>
          </button>
        </div>
      </div>

      {/* Main Views Container */}
      <div id="calendar-views-wrapper">
        {currentView === 'month' && renderMonthGrid()}
        {currentView === 'week' && renderWeekView()}
        {currentView === 'day' && renderDayView()}
      </div>

      {/* --- UNIFIED MEETING MODAL --- */}
      {isMeetingModalOpen && (
        <MeetingModal
          isOpen={isMeetingModalOpen}
          onClose={() => setIsMeetingModalOpen(false)}
          plan={selectedMeetingPlan}
          mode={meetingModalMode}
          initialDate={meetingModalInitialDate}
          employees={employees || []}
          allTasks={tasks || []}
          currentEmployeeId={currentEmployeeId}
          config={config}
          selectedOrgId={selectedOrgId}
          onPlanUpdated={(updatedPlan) => {
            setPlans(prev => prev.map(p => p.id === updatedPlan.id ? updatedPlan : p));
            setSelectedMeetingPlan(updatedPlan);
          }}
          onPlanCreated={async (newPlanData) => {
            const created = await addCalendarPlan(config, newPlanData);
            if (created) {
              setPlans(prev => [created, ...prev]);
              const participantEmps = (employees || []).filter(e => created.participants?.some(p => p.employee_id === e.id));
              notifyCalendarMeetingInvitation(created, participantEmps);
            }
          }}
          onPlanDeleted={(deletedId) => {
            setPlans(prev => prev.filter(p => p.id !== deletedId));
            setIsMeetingModalOpen(false);
          }}
          onSelectTask={onSelectTask}
          onToast={onToast}
        />
      )}

      {/* --- QUICK RSVP MODAL --- */}
      {rsvpModalPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
          <div className="relative w-full max-w-md bg-[#0e0e10] border border-zinc-800 rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-900 pb-3">
              <div className="flex items-center gap-2">
                {rsvpAction === 'decline' ? (
                  <XCircle className="w-5 h-5 text-rose-400" />
                ) : (
                  <RefreshCw className="w-5 h-5 text-amber-400" />
                )}
                <h3 className="text-xs font-mono font-bold text-white uppercase tracking-wider">
                  {rsvpAction === 'decline' ? 'Отклонить приглашение' : 'Предложить другое время'}
                </h3>
              </div>
              <button 
                onClick={() => {
                  setRsvpModalPlan(null);
                  setRsvpTime('');
                  setRsvpNote('');
                }}
                className="text-zinc-500 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-zinc-300">
              Событие: <strong className="text-white">«{rsvpModalPlan.title}»</strong> ({rsvpModalPlan.date})
            </p>

            {rsvpAction === 'decline' ? (
              <div className="space-y-1.5">
                <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                  Укажите причину отклонения (необязательно)
                </label>
                <textarea
                  rows={3}
                  value={rsvpNote}
                  onChange={(e) => setRsvpNote(e.target.value)}
                  placeholder="Например: Занят на объекте №2 в это время..."
                  className="w-full p-3 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-rose-500 resize-none"
                />
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-mono font-bold text-amber-300 uppercase tracking-widest block">
                      Удобное время встречи:
                    </label>
                    <span className="text-[9px] font-mono text-zinc-500 lowercase">маска HH:MM (макс. 5 симв.)</span>
                  </div>
                  <TimeMaskInput
                    id="quick-rsvp-time-mask-input"
                    value={rsvpTime}
                    onChange={setRsvpTime}
                    placeholder="15:30"
                    className="border-amber-500/40 focus:border-amber-400 focus:ring-amber-500/20"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                    Комментарий к переносу (необязательно)
                  </label>
                  <textarea
                    rows={2}
                    value={rsvpNote}
                    onChange={(e) => setRsvpNote(e.target.value)}
                    placeholder="Например: Освобожусь после сдачи сметы..."
                    className="w-full p-3 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-amber-500 resize-none"
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-zinc-900">
              <button
                type="button"
                onClick={() => {
                  setRsvpModalPlan(null);
                  setRsvpTime('');
                  setRsvpNote('');
                }}
                className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 text-xs font-mono font-bold rounded-xl cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={respondingInviteId === rsvpModalPlan.id}
                onClick={() => {
                  let finalNote = '';
                  if (rsvpAction === 'decline') {
                    finalNote = rsvpNote.trim() || 'Отклонено';
                  } else {
                    if (rsvpTime.trim() && rsvpNote.trim()) {
                      finalNote = `Предложено время: ${rsvpTime.trim()} (${rsvpNote.trim()})`;
                    } else if (rsvpTime.trim()) {
                      finalNote = `Предложено время: ${rsvpTime.trim()}`;
                    } else {
                      finalNote = rsvpNote.trim() || 'Запрос переноса времени';
                    }
                  }
                  handleRespondToInvite(
                    rsvpModalPlan, 
                    rsvpAction === 'decline' ? 'declined' : 'reschedule_requested', 
                    finalNote
                  );
                }}
                className={`px-4 py-2 text-xs font-bold rounded-xl cursor-pointer disabled:opacity-50 flex items-center gap-1.5 ${
                  rsvpAction === 'decline'
                    ? 'bg-rose-500 hover:bg-rose-400 text-white shadow-lg shadow-rose-500/20'
                    : 'bg-amber-500 hover:bg-amber-400 text-black shadow-lg shadow-amber-500/20'
                }`}
              >
                {respondingInviteId === rsvpModalPlan.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : null}
                <span>Отправить ответ</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- RESCHEDULE / POSTPONE MODAL --- */}
      {rescheduleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
          <div className="relative w-full max-w-md bg-[#0d0d0f] border border-amber-500/40 rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-amber-500/20 rounded-xl text-amber-400">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-xs font-mono font-bold text-amber-300 uppercase tracking-wider">
                    {rescheduleTarget.type === 'task' ? 'Перенос дедлайна задачи' : 'Перенос даты встречи'}
                  </h3>
                  <span className="text-[10px] text-zinc-400 font-mono">
                    Текущая дата: {rescheduleTarget.currentDate || 'Не указана'}
                  </span>
                </div>
              </div>
              <button
                onClick={() => {
                  setRescheduleTarget(null);
                  setCustomRescheduleDate('');
                }}
                className="text-zinc-500 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-zinc-950/70 border border-zinc-850 rounded-xl">
              <p className="text-xs text-zinc-200 font-semibold truncate">
                «{rescheduleTarget.title}»
              </p>
            </div>

            <div className="space-y-3">
              <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                Быстрый выбор нового срока:
              </label>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={isRescheduling}
                  onClick={() => handleExecuteReschedule(getFutureDateStr(1))}
                  className="p-2.5 bg-zinc-900 hover:bg-zinc-800 hover:border-emerald-500/50 border border-zinc-800 rounded-xl text-center transition-all cursor-pointer group flex flex-col items-center gap-1"
                >
                  <span className="text-xs font-bold text-zinc-200 group-hover:text-emerald-400">На завтра</span>
                  <span className="text-[9px] font-mono text-zinc-500">{getFutureDateStr(1)}</span>
                </button>

                <button
                  type="button"
                  disabled={isRescheduling}
                  onClick={() => handleExecuteReschedule(getFutureDateStr(3))}
                  className="p-2.5 bg-zinc-900 hover:bg-zinc-800 hover:border-emerald-500/50 border border-zinc-800 rounded-xl text-center transition-all cursor-pointer group flex flex-col items-center gap-1"
                >
                  <span className="text-xs font-bold text-zinc-200 group-hover:text-emerald-400">На 3 дня</span>
                  <span className="text-[9px] font-mono text-zinc-500">{getFutureDateStr(3)}</span>
                </button>

                <button
                  type="button"
                  disabled={isRescheduling}
                  onClick={() => handleExecuteReschedule(getFutureDateStr(7))}
                  className="p-2.5 bg-zinc-900 hover:bg-zinc-800 hover:border-emerald-500/50 border border-zinc-800 rounded-xl text-center transition-all cursor-pointer group flex flex-col items-center gap-1"
                >
                  <span className="text-xs font-bold text-zinc-200 group-hover:text-emerald-400">На 7 дней</span>
                  <span className="text-[9px] font-mono text-zinc-500">{getFutureDateStr(7)}</span>
                </button>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-zinc-900">
                <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                  Или выберите точную дату:
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={customRescheduleDate}
                    min={formatDateString(new Date())}
                    onChange={(e) => setCustomRescheduleDate(e.target.value)}
                    className="flex-1 px-3 py-2 bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl text-xs text-zinc-100 font-mono font-bold outline-none cursor-pointer"
                  />
                  <button
                    type="button"
                    disabled={isRescheduling || !customRescheduleDate}
                    onClick={() => handleExecuteReschedule(customRescheduleDate)}
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-black text-xs font-mono font-bold rounded-xl disabled:opacity-50 transition-all cursor-pointer flex items-center gap-1.5 shrink-0 shadow-md shadow-amber-500/20"
                  >
                    {isRescheduling && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Применить</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
