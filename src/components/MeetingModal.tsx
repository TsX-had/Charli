import React, { useState, useEffect, useMemo } from 'react';
import { 
  X, 
  Calendar as CalendarIcon, 
  Clock, 
  MapPin, 
  Users, 
  Video, 
  ExternalLink, 
  Copy, 
  Check, 
  CheckCircle2, 
  XCircle, 
  RefreshCw, 
  Plus, 
  Edit3, 
  Trash2, 
  Sparkles, 
  Layers, 
  AlertCircle, 
  UserCheck, 
  Bell, 
  Building, 
  Globe, 
  Send, 
  MessageSquare,
  Link as LinkIcon,
  ChevronRight,
  ShieldAlert,
  Loader2
} from 'lucide-react';
import { CalendarPlan, Task, Employee, CalendarParticipantStatus, SupabaseConfig, CalendarParticipant } from '../types';
import TimeMaskInput from './TimeMaskInput';
import { addTaskToDB, updateCalendarPlan, deleteCalendarPlan, updateCalendarParticipantStatus, showAppNotification } from '../lib/db';
import { playNotificationSound } from '../lib/audioNotification';
import { notifyCalendarMeetingInvitation } from '../lib/telegramNotifications';

interface MeetingModalProps {
  isOpen: boolean;
  onClose: () => void;
  plan: CalendarPlan | null;
  mode?: 'view' | 'edit' | 'create';
  initialDate?: string;
  employees?: Employee[];
  allTasks?: Task[];
  currentEmployeeId?: string;
  config?: SupabaseConfig | null;
  selectedOrgId?: string;
  onPlanUpdated: (updatedPlan: CalendarPlan) => void;
  onPlanDeleted: (planId: string) => void;
  onPlanCreated: (newPlan: CalendarPlan) => void;
  onSelectTask?: (task: Task) => void;
  onToast?: (type: 'success' | 'error', text: string) => void;
}

export default function MeetingModal({
  isOpen,
  onClose,
  plan,
  mode: initialMode = 'view',
  initialDate,
  employees = [],
  allTasks = [],
  currentEmployeeId,
  config = null,
  selectedOrgId = 'all',
  onPlanUpdated,
  onPlanDeleted,
  onPlanCreated,
  onSelectTask,
  onToast
}: MeetingModalProps) {
  const safeEmployees = Array.isArray(employees) ? employees : [];
  const safeTasks = Array.isArray(allTasks) ? allTasks : [];

  const [currentMode, setCurrentMode] = useState<'view' | 'edit' | 'create'>(initialMode);
  
  // Edit / Create Form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [meetingType, setMeetingType] = useState<'offline' | 'online'>('offline');
  const [meetingLink, setMeetingLink] = useState('');
  const [location, setLocation] = useState('');
  const [enableReminder, setEnableReminder] = useState(false);
  const [selectedParticipantIds, setSelectedParticipantIds] = useState<string[]>([]);
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [participantSearch, setParticipantSearch] = useState('');
  const [taskSearch, setTaskSearch] = useState('');

  // RSVP Sub-modal / Action state
  const [rsvpAction, setRsvpAction] = useState<'decline' | 'reschedule' | null>(null);
  const [rsvpNote, setRsvpNote] = useState('');
  const [rescheduleTime, setRescheduleTime] = useState('');
  const [isSubmittingRsvp, setIsSubmittingRsvp] = useState(false);
  const [pendingRsvpStatus, setPendingRsvpStatus] = useState<CalendarParticipantStatus | null>(null);
  const [isProcessingReschedule, setIsProcessingReschedule] = useState<string | null>(null);

  // Create Task from Meeting state
  const [isCreatingLinkedTask, setIsCreatingLinkedTask] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskAssignee, setNewTaskAssignee] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [isSavingTask, setIsSavingTask] = useState(false);

  // General UI state
  const [copiedLink, setCopiedLink] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [meetingSummary, setMeetingSummary] = useState('');
  const [isSavingSummary, setIsSavingSummary] = useState(false);
  const [isCompletedMeeting, setIsCompletedMeeting] = useState(false);

  // Sync state with incoming plan or initialDate
  useEffect(() => {
    setCurrentMode(initialMode);
    if (plan && initialMode !== 'create') {
      setTitle(plan.title || '');
      setDescription(plan.description || '');
      // Check if description has summary or if meeting is completed
      const desc = plan.description || '';
      const summaryMatch = desc.match(/\[Резюме и выводы встречи\]:\s*([\s\S]*)$/i);
      if (summaryMatch) {
        setMeetingSummary(summaryMatch[1].trim());
      } else {
        setMeetingSummary((plan as any).meeting_summary || '');
      }
      setIsCompletedMeeting(Boolean((plan as any).is_completed || desc.includes('[Встреча завершена]')));

      // Ensure date is formatted YYYY-MM-DD
      const dateStr = plan.date ? plan.date.slice(0, 10) : (initialDate || '');
      setDate(dateStr);
      setTime(plan.reminder_datetime || '');
      setMeetingType(plan.meeting_type || (plan.meeting_link ? 'online' : 'offline'));
      setMeetingLink(plan.meeting_link || '');
      setLocation(plan.reminder_location || '');
      setEnableReminder(plan.reminder_type !== 'none' || Boolean(plan.reminder_datetime || plan.reminder_location));
      setSelectedParticipantIds(plan.participants?.map(p => p.employee_id) || []);
      setSelectedTaskIds(plan.linked_task_ids || []);
    } else {
      // Create new plan mode
      setTitle('');
      setDescription('');
      setMeetingSummary('');
      setIsCompletedMeeting(false);
      setDate(initialDate || new Date().toISOString().slice(0, 10));
      setTime('14:00');
      setMeetingType('offline');
      setMeetingLink('');
      setLocation('');
      setEnableReminder(false);
      setSelectedParticipantIds(currentEmployeeId ? [currentEmployeeId] : []);
      setSelectedTaskIds([]);
    }
    setRsvpAction(null);
    setRsvpNote('');
    setRescheduleTime('');
    setIsSubmittingRsvp(false);
    setPendingRsvpStatus(null);
    setIsCreatingLinkedTask(false);
  }, [plan, initialMode, initialDate, isOpen, currentEmployeeId]);

  if (!isOpen) return null;

  const effectiveProfileId = currentEmployeeId || (typeof localStorage !== 'undefined' ? (localStorage.getItem('current_profile_id') || localStorage.getItem('currentEmployeeId')) : '') || (safeEmployees.length > 0 ? safeEmployees[0].id : '');
  const creator = safeEmployees.find(e => e && e.id === plan?.created_by);
  const userParticipant = plan?.participants?.find(p => {
    const ptId = p.employee_id || (p as any).profile_id || (p as any).id;
    return ptId === effectiveProfileId;
  });
  const isCreator = plan ? (plan.created_by === effectiveProfileId || !plan.created_by) : true;
  const showRsvpBlock = Boolean(userParticipant && !isCreator);
  const rescheduleRequests = (plan?.participants || []).filter(p => p.status === 'reschedule_requested');

  // Helper to extract proposed time from reschedule note
  const extractTimeFromProposal = (text?: string): string | null => {
    if (!text) return null;
    const match = text.match(/(?:Предложено время:\s*|\bна\s+|\bв\s+)?(\b\d{1,2}:\d{2}\b)/i);
    if (match) {
      const parts = match[1].split(':');
      return `${parts[0].padStart(2, '0')}:${parts[1]}`;
    }
    return null;
  };

  // Helper to extract proposed date if present
  const extractDateFromProposal = (text?: string): string | null => {
    if (!text) return null;
    const isoMatch = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    if (isoMatch) return isoMatch[1];
    const ruMatch = text.match(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/);
    if (ruMatch) {
      return `${ruMatch[3]}-${ruMatch[2].padStart(2, '0')}-${ruMatch[1].padStart(2, '0')}`;
    }
    return null;
  };

  // Check if meeting has taken place or is already marked completed
  const isMeetingPastOrCompleted = useMemo(() => {
    if (isCompletedMeeting) return true;
    if (!plan?.date) return true;
    try {
      const datePart = plan.date.slice(0, 10);
      let hours = 23;
      let minutes = 59;
      if (plan.reminder_datetime) {
        const timeMatch = plan.reminder_datetime.match(/(\d{1,2}):(\d{2})/);
        if (timeMatch) {
          hours = parseInt(timeMatch[1], 10);
          minutes = parseInt(timeMatch[2], 10);
        }
      }
      const [y, m, d] = datePart.split('-').map(Number);
      if (!y || !m || !d) return true;
      const meetingDateTime = new Date(y, m - 1, d, hours, minutes, 0);
      return Date.now() >= meetingDateTime.getTime();
    } catch {
      return true;
    }
  }, [plan?.date, plan?.reminder_datetime, isCompletedMeeting]);

  // Format Russian Date
  const formatRussianDate = (dateStr: string) => {
    if (!dateStr) return '';
    try {
      const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
      const obj = new Date(y, m - 1, d, 12, 0, 0);
      return obj.toLocaleDateString('ru-RU', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
    } catch {
      return dateStr;
    }
  };

  // Copy link handler
  const handleCopyMeetingLink = (linkToCopy: string) => {
    if (!linkToCopy) return;
    navigator.clipboard.writeText(linkToCopy);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  // Toggle participant
  const toggleParticipant = (empId: string) => {
    setSelectedParticipantIds(prev =>
      prev.includes(empId) ? prev.filter(id => id !== empId) : [...prev, empId]
    );
  };

  // Toggle task link
  const toggleTaskLink = (taskId: string) => {
    setSelectedTaskIds(prev =>
      prev.includes(taskId) ? prev.filter(id => id !== taskId) : [...prev, taskId]
    );
  };

  // Save Plan (Create or Update)
  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !date) return;

    setIsSubmitting(true);
    try {
      // Build participants array retaining existing statuses
      const updatedParticipants: CalendarParticipant[] = selectedParticipantIds.map(empId => {
        const existing = plan?.participants?.find(p => p.employee_id === empId);
        if (existing) return existing;
        return {
          employee_id: empId,
          status: empId === currentEmployeeId ? 'accepted' : 'pending',
          updated_at: new Date().toISOString()
        };
      });

      const reminderTypeVal = enableReminder 
        ? (time ? 'datetime' : location ? 'location' : 'datetime') 
        : (time ? 'datetime' : 'none');

      if (currentMode === 'edit' && plan) {
        const updated = await updateCalendarPlan(config, plan.id, {
          title: title.trim(),
          description: description.trim(),
          date: date.slice(0, 10),
          linked_task_ids: selectedTaskIds,
          participants: updatedParticipants,
          reminder_type: reminderTypeVal,
          reminder_datetime: time || undefined,
          reminder_location: location ? location.trim() : undefined,
          meeting_type: meetingType,
          meeting_link: meetingType === 'online' && meetingLink.trim() ? meetingLink.trim() : undefined,
        });

        if (updated) {
          onPlanUpdated(updated);
          const participantEmps = safeEmployees.filter(e => e && selectedParticipantIds.includes(e.id));
          notifyCalendarMeetingInvitation(updated, participantEmps);
        }
        setCurrentMode('view');
      } else {
        // Create new
        const effectiveCreator = currentEmployeeId || (typeof window !== 'undefined' ? localStorage.getItem('current_profile_id') || localStorage.getItem('currentEmployeeId') : null) || undefined;
        const newPlanObj: Omit<CalendarPlan, 'id' | 'created_at'> = {
          title: title.trim(),
          description: description.trim(),
          date: date.slice(0, 10),
          created_by: effectiveCreator,
          organization_id: selectedOrgId !== 'all' ? selectedOrgId : undefined,
          linked_task_ids: selectedTaskIds,
          participants: updatedParticipants,
          reminder_type: reminderTypeVal,
          reminder_datetime: time || undefined,
          reminder_location: location ? location.trim() : undefined,
          meeting_type: meetingType,
          meeting_link: meetingType === 'online' && meetingLink.trim() ? meetingLink.trim() : undefined,
          reminder_triggered: false
        };

        const created = await onPlanCreated(newPlanObj as any);
        onClose();
      }
    } catch (err: any) {
      console.error('Error saving plan:', err);
      alert(`Ошибка при сохранении встречи: ${err?.message || 'Проверьте соединение с Supabase'}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle RSVP
  const handleRespondRSVP = async (status: CalendarParticipantStatus, note?: string) => {
    if (!plan) return;
    if (!effectiveProfileId) {
      const err = 'Не удалось определить профиль пользователя';
      showAppNotification('error', err);
      onToast?.('error', err);
      return;
    }

    setIsSubmittingRsvp(true);
    setPendingRsvpStatus(status);
    try {
      const cleanReason = note ? note.trim() : undefined;

      // 1. Update Supabase table calendar_plan_participants and local cache
      await updateCalendarParticipantStatus(config, plan.id, effectiveProfileId, status, cleanReason);

      // 2. Compute updated participants array for state
      const currentParticipants = plan.participants || [];
      let participantFound = false;
      const updatedParticipants = currentParticipants.map(pt => {
        const ptId = pt.employee_id || (pt as any).profile_id || (pt as any).id;
        if (ptId === effectiveProfileId) {
          participantFound = true;
          return {
            ...pt,
            employee_id: effectiveProfileId,
            status,
            decline_reason: cleanReason !== undefined ? cleanReason : pt.decline_reason,
            updated_at: new Date().toISOString()
          };
        }
        return pt;
      });

      if (!participantFound) {
        updatedParticipants.push({
          employee_id: effectiveProfileId,
          status,
          decline_reason: cleanReason,
          updated_at: new Date().toISOString()
        });
      }

      const updatedPlan: CalendarPlan = {
        ...plan,
        participants: updatedParticipants
      };

      // 3. Immediately notify parent component so UI updates
      onPlanUpdated(updatedPlan);

      // 4. Notifications & Audio feedback
      if (status === 'accepted') {
        playNotificationSound('success');
        showAppNotification('success', 'Вы подтвердили участие');
        onToast?.('success', 'Вы подтвердили участие');
      } else if (status === 'declined') {
        playNotificationSound('meeting');
        showAppNotification('success', 'Вы отклонили встречу');
        onToast?.('success', 'Вы отклонили встречу');
      } else if (status === 'reschedule_requested') {
        playNotificationSound('meeting');
        const feedbackMsg = cleanReason 
          ? `Запрос на перенос встречи отправлен (${cleanReason})`
          : 'Запрос на перенос встречи отправлен';
        showAppNotification('success', feedbackMsg);
        onToast?.('success', feedbackMsg);
      }

      setRsvpAction(null);
      setRsvpNote('');
      setRescheduleTime('');
    } catch (err: any) {
      console.error('Error in handleRespondRSVP:', err);
      const errMsg = `Ошибка при сохранении ответа: ${err?.message || 'Не удалось обновить статус'}`;
      showAppNotification('error', errMsg);
      onToast?.('error', errMsg);
    } finally {
      setIsSubmittingRsvp(false);
      setPendingRsvpStatus(null);
    }
  };

  // Organizer accepts proposed reschedule
  const handleAcceptReschedule = async (participant: CalendarParticipant) => {
    if (!plan) return;
    setIsProcessingReschedule(participant.employee_id);
    try {
      const proposedTime = extractTimeFromProposal(participant.decline_reason);
      const proposedDate = extractDateFromProposal(participant.decline_reason);

      const newTime = proposedTime || plan.reminder_datetime || '14:00';
      const newDate = proposedDate || plan.date;

      // Update participant status to 'accepted'
      const updatedParticipants: CalendarParticipant[] = (plan.participants || []).map(p => {
        if (p.employee_id === participant.employee_id) {
          return {
            ...p,
            status: 'accepted' as CalendarParticipantStatus,
            decline_reason: `Перенос согласован организатором на ${newTime}${proposedDate ? ` (${newDate})` : ''}`,
            updated_at: new Date().toISOString()
          };
        }
        return p;
      });

      // Update in Supabase / Local DB
      await updateCalendarParticipantStatus(
        config,
        plan.id,
        participant.employee_id,
        'accepted',
        `Перенос согласован на ${newTime}`
      );

      const planUpdates: Partial<CalendarPlan> = {
        reminder_datetime: newTime,
        participants: updatedParticipants
      };
      if (proposedDate) {
        planUpdates.date = proposedDate;
      }

      const updated = await updateCalendarPlan(config, plan.id, planUpdates);

      const updatedPlan: CalendarPlan = updated || {
        ...plan,
        ...planUpdates
      };

      setTime(newTime);
      if (proposedDate) setDate(proposedDate);

      onPlanUpdated(updatedPlan);
      playNotificationSound('success');
      const msg = `Предложенное время (${newTime}) принято! Время встречи обновлено.`;
      showAppNotification('success', msg);
      onToast?.('success', msg);
    } catch (err: any) {
      console.error('Error accepting reschedule proposal:', err);
      showAppNotification('error', `Ошибка при согласовании переноса: ${err?.message || 'Не удалось применить'}`);
    } finally {
      setIsProcessingReschedule(null);
    }
  };

  // Organizer declines proposed reschedule
  const handleDeclineReschedule = async (participant: CalendarParticipant) => {
    if (!plan) return;
    setIsProcessingReschedule(participant.employee_id);
    try {
      const originalTime = plan.reminder_datetime || '14:00';
      const note = `Организатор отклонил перенос: сохранено исходное время (${originalTime})`;

      // Keep participant status or reset
      const updatedParticipants: CalendarParticipant[] = (plan.participants || []).map(p => {
        if (p.employee_id === participant.employee_id) {
          return {
            ...p,
            status: 'declined' as CalendarParticipantStatus,
            decline_reason: note,
            updated_at: new Date().toISOString()
          };
        }
        return p;
      });

      await updateCalendarParticipantStatus(
        config,
        plan.id,
        participant.employee_id,
        'declined',
        note
      );

      const updatedPlan: CalendarPlan = {
        ...plan,
        participants: updatedParticipants
      };

      await updateCalendarPlan(config, plan.id, {
        participants: updatedParticipants
      });

      onPlanUpdated(updatedPlan);
      playNotificationSound('meeting');
      const msg = `Перенос отклонен. Сохранено исходное время встречи (${originalTime}).`;
      showAppNotification('success', msg);
      onToast?.('success', msg);
    } catch (err: any) {
      console.error('Error declining reschedule proposal:', err);
      showAppNotification('error', `Ошибка: ${err?.message || 'Не удалось отклонить запрос'}`);
    } finally {
      setIsProcessingReschedule(null);
    }
  };

  // Delete Plan
  const handleDelete = async () => {
    if (!plan) return;
    if (window.confirm(`Вы уверены, что хотите удалить встречу «${plan.title}»?`)) {
      await deleteCalendarPlan(config, plan.id);
      onPlanDeleted(plan.id);
      onClose();
    }
  };

  // Save Meeting Summary / Conclusions
  const handleSaveSummary = async (isCompleting: boolean = false) => {
    if (!plan) return;
    if (!isMeetingPastOrCompleted) {
      showAppNotification('error', 'Внесение выводов и завершение встречи доступны только после её проведения');
      onToast?.('error', 'Внесение выводов доступно только после проведения встречи');
      return;
    }
    setIsSavingSummary(true);
    try {
      let baseDesc = plan.description || '';
      // Strip old summary marker if present
      baseDesc = baseDesc.replace(/\n\n\[Резюме и выводы встречи\]:[\s\S]*$/i, '').trim();
      if (isCompleting && !baseDesc.includes('[Встреча завершена]')) {
        baseDesc = `[Встреча завершена]\n${baseDesc}`.trim();
      }

      const updatedDesc = meetingSummary.trim()
        ? `${baseDesc}\n\n[Резюме и выводы встречи]:\n${meetingSummary.trim()}`
        : baseDesc;

      const updated = await updateCalendarPlan(config, plan.id, {
        description: updatedDesc,
        ...((isCompleting ? { is_completed: true } : {}) as any)
      });

      if (updated) {
        onPlanUpdated(updated);
        if (isCompleting) {
          setIsCompletedMeeting(true);
        }
      }
    } catch (err) {
      console.error('Error saving meeting summary:', err);
    } finally {
      setIsSavingSummary(false);
    }
  };

  // Create Task from Meeting
  const handleCreateTaskFromMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan || !newTaskTitle.trim()) return;

    setIsSavingTask(true);
    try {
      const summaryContext = meetingSummary.trim() ? `\n\nВыводы встречи:\n${meetingSummary.trim()}` : '';
      const createdTask = await addTaskToDB(config, {
        title: newTaskTitle.trim(),
        description: `Задача сформирована по итогам встречи «${plan.title}» (${plan.date}).\n\nПовестка встречи:\n${plan.description || 'Не указана'}${summaryContext}`,
        status: 'todo',
        priority: newTaskPriority,
        due_date: plan.date ? plan.date.slice(0, 10) : undefined,
        type: 'task',
        is_personal: false,
        created_by: currentEmployeeId,
        assigned_to: newTaskAssignee || currentEmployeeId,
        organization_id: plan.organization_id || (selectedOrgId !== 'all' ? selectedOrgId : undefined),
        category: 'work'
      });

      if (createdTask && createdTask.id) {
        // Link to plan
        const updatedLinkedIds = Array.from(new Set([...(plan.linked_task_ids || []), createdTask.id]));
        const updatedPlan = await updateCalendarPlan(config, plan.id, {
          linked_task_ids: updatedLinkedIds
        });
        if (updatedPlan) {
          onPlanUpdated(updatedPlan);
        }
        setIsCreatingLinkedTask(false);
        setNewTaskTitle('');
        alert('Задача успешно создана и привязана к встрече!');
      }
    } catch (err) {
      console.error('Error creating task from meeting:', err);
      alert('Ошибка при создании задачи');
    } finally {
      setIsSavingTask(false);
    }
  };

  // Filtered lists for selection
  const filteredEmployees = safeEmployees.filter(e => {
    if (!e) return false;
    const name = String(e.full_name || (e as any).name || '').toLowerCase();
    const tg = String(e.tg_username || '').toLowerCase();
    const search = String(participantSearch || '').toLowerCase();
    return e.role !== 'pending' && (name.includes(search) || tg.includes(search));
  });

  const filteredTasks = safeTasks.filter(t => {
    if (!t) return false;
    const taskTitle = String(t.title || '').toLowerCase();
    const search = String(taskSearch || '').toLowerCase();
    return taskTitle.includes(search);
  });

  const linkedTasks = safeTasks.filter(t => t && plan?.linked_task_ids?.includes(t.id));

  return (
    <div 
      id="meeting-modal-overlay" 
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div 
        id="meeting-modal-content"
        className="bg-[#0c0c0e] border border-zinc-800 rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden relative animate-scale-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-zinc-900 flex items-center justify-between gap-3 bg-zinc-950/80 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 rounded-2xl shrink-0">
              <span className="text-xl leading-none">📅</span>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono font-bold text-indigo-400 uppercase tracking-widest block">
                  {currentMode === 'create' ? 'Новая встреча' : currentMode === 'edit' ? 'Редактирование встречи' : 'Детали встречи'}
                </span>
                {isCompletedMeeting && (
                  <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 rounded text-[9px] font-mono font-bold">
                    Завершена
                  </span>
                )}
              </div>
              <h2 className="text-base sm:text-lg font-bold text-zinc-100 truncate">
                {currentMode === 'create' ? 'Запланировать встречу' : plan?.title || 'Встреча'}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {currentMode === 'view' && plan && (
              <>
                <button
                  type="button"
                  id="meeting-edit-mode-btn"
                  onClick={() => setCurrentMode('edit')}
                  className="p-2 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white rounded-xl text-xs font-mono transition-colors cursor-pointer"
                  title="Редактировать встречу"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  id="meeting-delete-btn"
                  onClick={handleDelete}
                  className="p-2 bg-zinc-900 hover:bg-rose-950/40 border border-zinc-800 hover:border-rose-500/40 text-zinc-500 hover:text-rose-400 rounded-xl text-xs font-mono transition-colors cursor-pointer"
                  title="Удалить встречу"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              id="meeting-modal-close-btn"
              onClick={onClose}
              className="p-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white rounded-xl transition-colors cursor-pointer"
              title="Закрыть"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-6">
          {currentMode === 'view' && plan ? (
            /* VIEW MODE */
            <div className="space-y-6">
              {/* Date, Time & Format Badges */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Date & Time Box */}
                <div className="p-3.5 bg-zinc-950/60 border border-zinc-900 rounded-2xl space-y-1.5">
                  <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest flex items-center gap-1.5">
                    <CalendarIcon className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Дата и время</span>
                  </span>
                  <p className="text-xs sm:text-sm font-bold text-zinc-200 capitalize">
                    {formatRussianDate(plan.date)}
                  </p>
                  {plan.reminder_datetime && (
                    <div className="flex items-center gap-1.5 text-xs text-indigo-300 font-mono font-bold bg-indigo-950/40 px-2 py-1 rounded-lg border border-indigo-500/20 w-max">
                      <Clock className="w-3.5 h-3.5 text-indigo-400" />
                      <span>{plan.reminder_datetime}</span>
                    </div>
                  )}
                </div>

                {/* Location / Format Box */}
                <div className="p-3.5 bg-zinc-950/60 border border-zinc-900 rounded-2xl space-y-1.5">
                  <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest flex items-center gap-1.5">
                    {plan.meeting_type === 'online' || plan.meeting_link ? (
                      <Video className="w-3.5 h-3.5 text-sky-400" />
                    ) : (
                      <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                    <span>Формат проведения</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <span className={`text-xs font-bold px-2 py-0.5 rounded-md uppercase tracking-wider ${
                      plan.meeting_type === 'online' || plan.meeting_link
                        ? 'bg-sky-500/10 text-sky-400 border border-sky-500/30'
                        : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                    }`}>
                      {plan.meeting_type === 'online' || plan.meeting_link ? 'Онлайн-встреча' : 'Офлайн (личная)'}
                    </span>
                  </div>
                  {plan.reminder_location && (
                    <a
                      href={`https://yandex.ru/maps/?text=${encodeURIComponent(plan.reminder_location)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-emerald-400 hover:text-emerald-300 hover:underline flex items-center gap-1.5 pt-0.5 font-medium transition-colors"
                      title="Открыть локацию на Яндекс Картах"
                    >
                      <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span className="truncate">📍 {plan.reminder_location}</span>
                      <ExternalLink className="w-3 h-3 text-emerald-500 shrink-0 ml-0.5" />
                    </a>
                  )}
                </div>
              </div>

              {/* Reschedule Proposals Alert Box (Visible to organizer and participants) */}
              {rescheduleRequests.length > 0 && (
                <div className="p-4 bg-amber-950/30 border border-amber-500/40 rounded-2xl space-y-3 animate-fade-in">
                  <div className="flex items-center justify-between gap-2 border-b border-amber-500/20 pb-2.5">
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 bg-amber-500/20 text-amber-400 rounded-xl">
                        <RefreshCw className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-amber-300 uppercase tracking-wider font-mono">
                          Запрос на перенос времени встречи
                        </h4>
                        <span className="text-[10px] text-zinc-400">
                          {isCreator ? 'Участник предложил другое время. Вы можете согласиться или отклонить перенос.' : 'Один из участников предложил другое время встречи.'}
                        </span>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 bg-amber-500/20 text-amber-400 border border-amber-500/30 rounded uppercase">
                      {rescheduleRequests.length} запрос(ов)
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {rescheduleRequests.map(pt => {
                      const emp = safeEmployees.find(e => e && e.id === pt.employee_id);
                      const name = emp ? (emp.full_name || (emp as any).name || emp.tg_username || 'Участник') : 'Участник';
                      const avatar = emp?.avatar_url;
                      const initialChar = (name.trim()[0] || '?').toUpperCase();
                      const proposedTime = extractTimeFromProposal(pt.decline_reason);
                      const proposedDate = extractDateFromProposal(pt.decline_reason);
                      const isProcessing = isProcessingReschedule === pt.employee_id;

                      return (
                        <div key={pt.employee_id} className="p-3 bg-zinc-950/80 border border-amber-500/30 rounded-xl space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              {avatar ? (
                                <img src={avatar} alt={name} className="w-7 h-7 rounded-full object-cover shrink-0" />
                              ) : (
                                <div className="w-7 h-7 rounded-full bg-zinc-800 text-zinc-300 flex items-center justify-center font-bold text-xs shrink-0">
                                  {initialChar}
                                </div>
                              )}
                              <div className="min-w-0">
                                <span className="text-xs text-zinc-200 font-bold block truncate">{name}</span>
                                <span className="text-[10px] text-amber-400 font-mono flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  <span>{proposedTime ? `Предлагает время: ${proposedTime}` : 'Запрос переноса'}</span>
                                  {proposedDate ? ` (${proposedDate})` : ''}
                                </span>
                              </div>
                            </div>
                          </div>

                          {pt.decline_reason && (
                            <div className="p-2.5 bg-amber-950/40 border border-amber-500/20 rounded-lg text-xs text-zinc-200 leading-relaxed font-sans">
                              {pt.decline_reason}
                            </div>
                          )}

                          {isCreator && (
                            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-zinc-900">
                              <button
                                type="button"
                                disabled={Boolean(isProcessingReschedule)}
                                onClick={() => handleAcceptReschedule(pt)}
                                className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black text-xs font-mono font-bold rounded-xl flex items-center gap-1.5 transition-all shadow-md shadow-emerald-500/20 cursor-pointer"
                                title="Согласиться с предложением и перенести встречу"
                              >
                                {isProcessing ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                )}
                                <span>Согласиться с предложением {proposedTime ? `(${proposedTime})` : ''}</span>
                              </button>

                              <button
                                type="button"
                                disabled={Boolean(isProcessingReschedule)}
                                onClick={() => handleDeclineReschedule(pt)}
                                className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-850 disabled:opacity-50 text-rose-300 hover:text-rose-200 border border-rose-500/30 text-xs font-mono rounded-xl flex items-center gap-1.5 transition-all cursor-pointer"
                                title="Отклонить перенос и оставить текущее время встречи"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Отклонить перенос (оставить прежнее)</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Online Video Link Banner */}
              {(plan.meeting_type === 'online' || plan.meeting_link) && plan.meeting_link && (
                <div className="p-4 bg-sky-950/30 border border-sky-500/30 rounded-2xl space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="p-1.5 bg-sky-500/20 text-sky-400 rounded-xl shrink-0">
                        <Video className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[10px] font-mono font-bold text-sky-400 uppercase tracking-wider block">
                          Ссылка на видеоконференцию
                        </span>
                        <p className="text-xs text-zinc-300 truncate font-mono">
                          {plan.meeting_link}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <a
                      href={plan.meeting_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2 bg-sky-500 hover:bg-sky-400 text-black font-mono font-bold text-xs rounded-xl flex items-center gap-2 shadow-lg shadow-sky-500/20 transition-all cursor-pointer"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Подключиться к звонку</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => handleCopyMeetingLink(plan.meeting_link || '')}
                      className="px-3 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-700 text-xs font-mono rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-400 font-bold">Скопировано</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-zinc-400" />
                          <span>Скопировать</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Description / Agenda */}
              <div className="space-y-2">
                <span className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest block">
                  Повестка / Описание встречи
                </span>
                <div className="p-4 bg-zinc-950/40 border border-zinc-900 rounded-2xl text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap">
                  {plan.description || 'Повестка встречи не заполнена.'}
                </div>
              </div>

              {/* Organizer Info */}
              {creator && (
                <div className="flex items-center gap-3 p-3 bg-zinc-950/40 border border-zinc-900 rounded-2xl">
                  {creator.avatar_url ? (
                    <img src={creator.avatar_url} alt={creator.full_name || 'Организатор'} className="w-8 h-8 rounded-full object-cover border border-zinc-800" />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-zinc-800 text-zinc-300 flex items-center justify-center font-bold text-xs">
                      {((creator.full_name || (creator as any).name || 'О').trim()[0] || 'О').toUpperCase()}
                    </div>
                  )}
                  <div>
                    <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest block">Организатор</span>
                    <h4 className="text-xs font-bold text-zinc-200">{creator.full_name || (creator as any).name || 'Организатор'}</h4>
                  </div>
                </div>
              )}

              {/* Participants List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-purple-400" />
                    <span>Участники встречи ({plan.participants?.length || 0})</span>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {plan.participants && plan.participants.length > 0 ? (
                    plan.participants.map(pt => {
                      const emp = safeEmployees.find(e => e && e.id === pt.employee_id);
                      const name = emp ? (emp.full_name || (emp as any).name || emp.tg_username || 'Сотрудник') : 'Сотрудник';
                      const avatar = emp?.avatar_url;
                      const initialChar = (name.trim()[0] || '?').toUpperCase();

                      return (
                        <div key={pt.employee_id} className="p-2.5 bg-zinc-950/80 border border-zinc-900 rounded-xl flex flex-col gap-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              {avatar ? (
                                <img src={avatar} alt={name} className="w-6 h-6 rounded-full object-cover shrink-0" />
                              ) : (
                                <div className="w-6 h-6 rounded-full bg-zinc-800 text-zinc-300 flex items-center justify-center font-bold text-[10px] shrink-0">
                                  {initialChar}
                                </div>
                              )}
                              <span className="text-xs text-zinc-200 font-semibold truncate">{name}</span>
                            </div>

                            {/* Status Badge */}
                            <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded uppercase shrink-0 ${
                              pt.status === 'accepted' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' :
                              pt.status === 'declined' ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30' :
                              pt.status === 'reschedule_requested' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' :
                              'bg-zinc-900 text-zinc-400 border border-zinc-800'
                            }`}>
                              {pt.status === 'accepted' && 'Принято'}
                              {pt.status === 'declined' && 'Отклонено'}
                              {pt.status === 'reschedule_requested' && 'Перенос'}
                              {pt.status === 'pending' && 'Ожидает'}
                            </span>
                          </div>

                          {/* Reschedule Proposal Note & Organizer Action Buttons */}
                          {pt.status === 'reschedule_requested' && pt.decline_reason && (
                            <div className="p-2 bg-amber-950/40 border border-amber-500/25 rounded-lg text-xs space-y-1.5 mt-0.5">
                              <span className="text-[10px] font-mono text-amber-400 font-bold block uppercase tracking-wider">
                                Предложенное время / причина:
                              </span>
                              <p className="text-zinc-200 text-xs leading-relaxed font-sans">{pt.decline_reason}</p>
                              {isCreator && (
                                <div className="flex items-center gap-1.5 pt-1 border-t border-amber-500/20">
                                  <button
                                    type="button"
                                    disabled={Boolean(isProcessingReschedule)}
                                    onClick={() => handleAcceptReschedule(pt)}
                                    className="px-2 py-1 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black text-[10px] font-mono font-bold rounded-lg flex items-center gap-1 transition-all cursor-pointer shadow"
                                    title="Принять предложенное время"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>Принять</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={Boolean(isProcessingReschedule)}
                                    onClick={() => handleDeclineReschedule(pt)}
                                    className="px-2 py-1 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-rose-300 border border-rose-500/30 text-[10px] font-mono rounded-lg flex items-center gap-1 transition-all cursor-pointer"
                                    title="Отклонить перенос"
                                  >
                                    <XCircle className="w-3 h-3" />
                                    <span>Отклонить</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <p className="text-xs text-zinc-600 italic col-span-2">Участники не добавлены.</p>
                  )}
                </div>
              </div>

              {/* RSVP Action for current user if invited to group meeting (not creator) */}
              {showRsvpBlock && (
                <div className="p-4 bg-purple-950/20 border border-purple-500/30 rounded-2xl space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-bold text-purple-300 flex items-center gap-1.5">
                      <UserCheck className="w-4 h-4 text-purple-400" />
                      <span>Ваш ответ на приглашение:</span>
                    </span>
                    <span className={`text-[10px] font-mono font-bold px-2.5 py-1 rounded-lg uppercase tracking-wider ${
                      userParticipant.status === 'accepted' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' :
                      userParticipant.status === 'declined' ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40' :
                      userParticipant.status === 'reschedule_requested' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40' :
                      'bg-zinc-800 text-zinc-400 border border-zinc-700'
                    }`}>
                      {userParticipant.status === 'accepted' && 'ВЫ ПОДТВЕРДИЛИ УЧАСТИЕ'}
                      {userParticipant.status === 'declined' && 'ВЫ ОТКЛОНИЛИ ВСТРЕЧУ'}
                      {userParticipant.status === 'reschedule_requested' && 'ЗАПРОШЕН ПЕРЕНОС'}
                      {userParticipant.status === 'pending' && 'ТРЕБУЕТСЯ ПОДТВЕРЖДЕНИЕ'}
                    </span>
                  </div>

                  {userParticipant.decline_reason && (
                    <div className="p-2.5 bg-zinc-950/60 border border-zinc-800 rounded-xl text-xs flex items-start gap-2">
                      <MessageSquare className="w-3.5 h-3.5 text-zinc-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider block">
                          {userParticipant.status === 'reschedule_requested' ? 'Предложенный вариант переноса:' : 'Причина отклонения:'}
                        </span>
                        <p className="text-zinc-200 text-xs mt-0.5">{userParticipant.decline_reason}</p>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      id="meeting-modal-rsvp-accept-btn"
                      type="button"
                      disabled={isSubmittingRsvp}
                      onClick={() => handleRespondRSVP('accepted')}
                      className={`px-3.5 py-2 text-xs font-mono font-bold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shadow-sm active:scale-95 disabled:opacity-50 ${
                        userParticipant.status === 'accepted'
                          ? 'bg-emerald-500 text-black border border-emerald-400 shadow-emerald-500/20'
                          : 'bg-emerald-950/40 hover:bg-emerald-900/60 text-emerald-300 border border-emerald-500/30'
                      }`}
                    >
                      {isSubmittingRsvp && pendingRsvpStatus === 'accepted' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>Принять</span>
                    </button>

                    <button
                      id="meeting-modal-rsvp-decline-btn"
                      type="button"
                      disabled={isSubmittingRsvp}
                      onClick={() => {
                        if (rsvpAction === 'decline') {
                          setRsvpAction(null);
                        } else {
                          setRsvpAction('decline');
                          setRsvpNote(userParticipant.status === 'declined' ? (userParticipant.decline_reason || '') : '');
                        }
                      }}
                      className={`px-3.5 py-2 text-xs font-mono font-bold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 active:scale-95 border ${
                        rsvpAction === 'decline'
                          ? 'bg-rose-500 text-white border-rose-400 shadow-md shadow-rose-500/30'
                          : userParticipant.status === 'declined'
                          ? 'bg-rose-900/40 text-rose-200 border-rose-500/40'
                          : 'bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-500/30'
                      }`}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Отклонить</span>
                    </button>

                    <button
                      id="meeting-modal-rsvp-reschedule-btn"
                      type="button"
                      disabled={isSubmittingRsvp}
                      onClick={() => {
                        if (rsvpAction === 'reschedule') {
                          setRsvpAction(null);
                        } else {
                          setRsvpAction('reschedule');
                          setRescheduleTime('');
                          setRsvpNote('');
                        }
                      }}
                      className={`px-3.5 py-2 text-xs font-mono font-bold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 active:scale-95 border ${
                        rsvpAction === 'reschedule'
                          ? 'bg-amber-500 text-black border-amber-400 shadow-md shadow-amber-500/30'
                          : userParticipant.status === 'reschedule_requested'
                          ? 'bg-amber-900/40 text-amber-200 border-amber-500/40'
                          : 'bg-amber-950/40 hover:bg-amber-900/60 text-amber-300 border border-amber-500/30'
                      }`}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Предложить другое время</span>
                    </button>
                  </div>

                  {/* RSVP Decline Form */}
                  {rsvpAction === 'decline' && (
                    <div className="pt-3 border-t border-purple-500/20 space-y-2.5 animate-fade-in">
                      <label className="text-[10px] font-mono text-zinc-400 uppercase tracking-widest block font-medium">
                        Укажите причину отклонения (необязательно):
                      </label>
                      <input
                        id="meeting-modal-decline-input"
                        type="text"
                        value={rsvpNote}
                        onChange={(e) => setRsvpNote(e.target.value)}
                        placeholder="Например: Занят на объекте №2 в это время..."
                        className="w-full px-3.5 py-2 bg-zinc-950 border border-rose-500/30 rounded-xl text-xs text-zinc-200 outline-none focus:border-rose-400 placeholder-zinc-600 font-sans"
                      />
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setRsvpAction(null)}
                          className="px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 font-mono cursor-pointer"
                        >
                          Отмена
                        </button>
                        <button
                          id="meeting-modal-decline-submit-btn"
                          type="button"
                          disabled={isSubmittingRsvp}
                          onClick={() => handleRespondRSVP('declined', rsvpNote.trim() || 'Отклонено')}
                          className="px-4 py-1.5 bg-rose-500 hover:bg-rose-400 disabled:opacity-50 text-white font-mono font-bold text-xs rounded-xl flex items-center gap-1.5 transition-all shadow-md shadow-rose-500/20 active:scale-95 cursor-pointer"
                        >
                          {isSubmittingRsvp && pendingRsvpStatus === 'declined' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5" />
                          )}
                          <span>Отклонить встречу</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* RSVP Reschedule Form with TimeMaskInput */}
                  {rsvpAction === 'reschedule' && (
                    <div className="pt-3 border-t border-purple-500/20 space-y-3 animate-fade-in">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-[10px] font-mono text-amber-300 uppercase tracking-widest block font-bold">
                            Удобное время встречи:
                          </label>
                          <span className="text-[9px] font-mono text-zinc-500 lowercase">маска HH:MM (макс. 5 симв.)</span>
                        </div>
                        <TimeMaskInput
                          id="meeting-modal-reschedule-time-input"
                          value={rescheduleTime}
                          onChange={setRescheduleTime}
                          placeholder="15:30"
                          className="border-amber-500/40 focus:border-amber-400 focus:ring-amber-500/20"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-mono text-zinc-400 uppercase tracking-widest block font-medium">
                          Комментарий или пожелания (необязательно):
                        </label>
                        <input
                          id="meeting-modal-reschedule-comment-input"
                          type="text"
                          value={rsvpNote}
                          onChange={(e) => setRsvpNote(e.target.value)}
                          placeholder="Например: Смогу подключиться после планерки..."
                          className="w-full px-3.5 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-200 outline-none focus:border-amber-400 placeholder-zinc-600 font-sans"
                        />
                      </div>
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setRsvpAction(null)}
                          className="px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 font-mono cursor-pointer"
                        >
                          Отмена
                        </button>
                        <button
                          id="meeting-modal-reschedule-submit-btn"
                          type="button"
                          disabled={isSubmittingRsvp || (!rescheduleTime.trim() && !rsvpNote.trim())}
                          onClick={() => {
                            let proposal = '';
                            if (rescheduleTime.trim() && rsvpNote.trim()) {
                              proposal = `Предложено время: ${rescheduleTime.trim()} (${rsvpNote.trim()})`;
                            } else if (rescheduleTime.trim()) {
                              proposal = `Предложено время: ${rescheduleTime.trim()}`;
                            } else {
                              proposal = rsvpNote.trim() || 'Запрос переноса времени';
                            }
                            handleRespondRSVP('reschedule_requested', proposal);
                          }}
                          className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black font-mono font-bold text-xs rounded-xl flex items-center gap-1.5 transition-all shadow-md shadow-amber-500/20 active:scale-95 cursor-pointer"
                        >
                          {isSubmittingRsvp && pendingRsvpStatus === 'reschedule_requested' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5" />
                          )}
                          <span>Отправить</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Section: Conclusions & Meeting Summary */}
              <div className="p-4 bg-zinc-950/70 border border-zinc-850 rounded-2xl space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-xl">
                      <MessageSquare className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-zinc-100 uppercase tracking-wider font-mono">
                        Выводы и Резюме встречи
                      </h4>
                      <span className="text-[10px] text-zinc-500">
                        Зафиксируйте ключевые договоренности, решения и результаты
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      id="meeting-complete-btn"
                      disabled={isSavingSummary || !isMeetingPastOrCompleted}
                      onClick={() => handleSaveSummary(true)}
                      className={`px-3 py-1.5 text-xs font-mono font-bold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shadow-md ${
                        !isMeetingPastOrCompleted
                          ? 'bg-zinc-900 border border-zinc-800 text-zinc-600 opacity-60 cursor-not-allowed'
                          : isCompletedMeeting
                            ? 'bg-emerald-950/40 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-900/60'
                            : 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-emerald-500/20'
                      }`}
                      title={!isMeetingPastOrCompleted ? 'Выводы можно внести только после проведения встречи' : 'Завершить встречу и зафиксировать итоги'}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{isCompletedMeeting ? 'Встреча завершена ✓' : 'Завершить встречу'}</span>
                    </button>
                  </div>
                </div>

                {!isMeetingPastOrCompleted ? (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl flex items-start gap-2.5">
                    <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="text-xs">
                      <div className="font-bold text-amber-300 font-mono">
                        Внесение выводов доступно только после встречи
                      </div>
                      <div className="text-zinc-400 text-[11px] mt-0.5 leading-relaxed">
                        Встреча запланирована на{' '}
                        <span className="text-zinc-200 font-semibold">
                          {plan.date ? formatRussianDate(plan.date) : 'указанную дату'}
                        </span>
                        {plan.reminder_datetime ? ` в ${plan.reminder_datetime.slice(0, 5)}` : ''}.
                        Поле для фиксации итогов и завершения встречи станет активно после наступления времени встречи.
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <textarea
                      id="meeting-summary-textarea"
                      rows={3}
                      value={meetingSummary}
                      onChange={(e) => setMeetingSummary(e.target.value)}
                      placeholder="Например: Согласован график бетонирования, закупка арматуры поручена снабжению до пятницы..."
                      className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 focus:border-emerald-500 rounded-xl text-xs text-zinc-200 placeholder-zinc-700 outline-none resize-none leading-relaxed"
                    />

                    <div className="flex items-center justify-between text-[11px] pt-1">
                      <span className="text-zinc-500 font-mono text-[10px]">
                        {isCompletedMeeting ? 'Статус: Резюме сохранено' : 'Не забудьте сохранить выводы'}
                      </span>
                      <button
                        type="button"
                        id="save-summary-btn"
                        disabled={isSavingSummary}
                        onClick={() => handleSaveSummary(false)}
                        className="px-3 py-1 bg-zinc-900 hover:bg-zinc-800 border border-zinc-750 text-zinc-300 hover:text-white rounded-lg font-mono font-bold flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        {isSavingSummary && <Loader2 className="w-3 h-3 animate-spin" />}
                        <span>Сохранить резюме</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Linked Tasks Section */}
              <div className="space-y-3 pt-2 border-t border-zinc-900">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Связанные задачи ({linkedTasks.length})</span>
                  </span>

                  {!isCreatingLinkedTask && (
                    <button
                      type="button"
                      id="create-task-from-meeting-btn"
                      onClick={() => {
                        setNewTaskTitle(`По итогам встречи: «${plan.title}»`);
                        setNewTaskAssignee(currentEmployeeId || '');
                        setIsCreatingLinkedTask(true);
                      }}
                      className="px-3 py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-xl text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Создать задачу по итогам встречи</span>
                    </button>
                  )}
                </div>

                {/* Sub-form: Create Task from Meeting */}
                {isCreatingLinkedTask && (
                  <form onSubmit={handleCreateTaskFromMeeting} className="p-4 bg-emerald-950/20 border border-emerald-500/30 rounded-2xl space-y-3 animate-fade-in">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-bold text-emerald-400 uppercase tracking-wider">
                        Новая задача по итогам встречи
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsCreatingLinkedTask(false)}
                        className="text-zinc-500 hover:text-zinc-300 text-xs"
                      >
                        Отмена
                      </button>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-mono text-zinc-400 uppercase tracking-widest block">Название задачи</label>
                      <input
                        type="text"
                        value={newTaskTitle}
                        onChange={(e) => setNewTaskTitle(e.target.value)}
                        placeholder="Что необходимо выполнить..."
                        className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 focus:border-emerald-500 rounded-xl text-xs text-zinc-100 outline-none font-semibold"
                        required
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[10px] font-mono text-zinc-400 uppercase tracking-widest block">Ответственный</label>
                        <select
                          value={newTaskAssignee}
                          onChange={(e) => setNewTaskAssignee(e.target.value)}
                          className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-200 outline-none"
                        >
                          <option value="">Назначить позже</option>
                          {safeEmployees.filter(e => e && e.role !== 'pending').map(emp => (
                            <option key={emp.id} value={emp.id}>{emp.full_name || (emp as any).name || emp.tg_username || 'Сотрудник'}</option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-mono text-zinc-400 uppercase tracking-widest block">Приоритет</label>
                        <select
                          value={newTaskPriority}
                          onChange={(e) => setNewTaskPriority(e.target.value as any)}
                          className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-200 outline-none"
                        >
                          <option value="low">Обычный</option>
                          <option value="medium">Приоритет</option>
                          <option value="high">Критический</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setIsCreatingLinkedTask(false)}
                        className="px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 font-mono"
                      >
                        Отмена
                      </button>
                      <button
                        type="submit"
                        disabled={isSavingTask || !newTaskTitle.trim()}
                        className="px-4 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-mono font-bold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shadow-md disabled:opacity-50"
                      >
                        {isSavingTask && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>Создать и связать</span>
                      </button>
                    </div>
                  </form>
                )}

                {/* Linked Tasks List */}
                <div className="space-y-2">
                  {linkedTasks.length > 0 ? (
                    linkedTasks.map(t => (
                      <div
                        key={t.id}
                        onClick={() => {
                          if (onSelectTask) {
                            onSelectTask(t);
                            onClose();
                          }
                        }}
                        className="p-3 bg-zinc-950/60 hover:bg-zinc-900 border border-zinc-900 hover:border-emerald-500/40 rounded-xl flex items-center justify-between gap-3 cursor-pointer transition-all group"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <h5 className="text-xs font-bold text-zinc-200 group-hover:text-emerald-400 truncate">
                            {t.title}
                          </h5>
                          <div className="flex items-center gap-2 text-[10px] text-zinc-500 font-mono">
                            <span>Статус: {t.status}</span>
                            {t.due_date && <span>• Срок: {t.due_date}</span>}
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-zinc-600 group-hover:text-emerald-400 shrink-0" />
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-zinc-600 italic">Связанных задач пока нет.</p>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* CREATE / EDIT FORM MODE */
            <form id="meeting-create-edit-form" onSubmit={handleSaveForm} className="space-y-5">
              {/* Title Input */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                  Тема / Название встречи *
                </label>
                <input
                  id="meeting-title-input"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Например: Совещание по проекту Башня А..."
                  required
                  className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-900 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30 rounded-xl text-zinc-100 placeholder-zinc-700 text-xs font-semibold outline-none transition-all"
                />
              </div>

              {/* Date & Time Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Date Input */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                    Дата проведения *
                  </label>
                  <div className="relative">
                    <input
                      id="meeting-date-input"
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      required
                      className="w-full px-3.5 py-2 bg-zinc-950 border border-zinc-900 focus:border-indigo-500 rounded-xl text-zinc-100 text-xs font-mono font-bold outline-none cursor-pointer"
                    />
                  </div>
                </div>

                {/* Time Input with Mask */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                    Время встречи (маска HH:MM)
                  </label>
                  <TimeMaskInput
                    id="meeting-time-mask-input"
                    value={time}
                    onChange={setTime}
                    placeholder="14:20"
                  />
                </div>
              </div>

              {/* Format Toggle: Online vs Offline */}
              <div className="space-y-2">
                <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                  Формат встречи
                </label>
                <div className="grid grid-cols-2 gap-2 bg-zinc-950 p-1 border border-zinc-900 rounded-2xl">
                  <button
                    type="button"
                    id="meeting-type-offline-btn"
                    onClick={() => setMeetingType('offline')}
                    className={`py-2 text-xs font-mono font-bold rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      meetingType === 'offline'
                        ? 'bg-zinc-900 text-emerald-400 border border-zinc-800 shadow-md'
                        : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Офлайн (локация)</span>
                  </button>

                  <button
                    type="button"
                    id="meeting-type-online-btn"
                    onClick={() => setMeetingType('online')}
                    className={`py-2 text-xs font-mono font-bold rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer ${
                      meetingType === 'online'
                        ? 'bg-zinc-900 text-sky-400 border border-zinc-800 shadow-md'
                        : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    <Video className="w-3.5 h-3.5" />
                    <span>Онлайн (видеосвязь)</span>
                  </button>
                </div>
              </div>

              {/* Conditional Location or Online Link Input */}
              {meetingType === 'online' ? (
                <div className="space-y-2 animate-fade-in">
                  <label className="text-[10px] font-mono font-bold text-sky-400 uppercase tracking-widest block">
                    Ссылка на видеовстречу (Zoom / Google Meet / Яндекс Телемост)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="meeting-link-input"
                      type="url"
                      value={meetingLink}
                      onChange={(e) => setMeetingLink(e.target.value)}
                      placeholder="https://meet.google.com/abc-defg-hij"
                      className="flex-1 px-3.5 py-2 bg-zinc-950 border border-zinc-900 focus:border-sky-500 rounded-xl text-zinc-100 placeholder-zinc-700 text-xs font-mono outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const randomCode = Math.random().toString(36).substring(2, 6) + '-' + Math.random().toString(36).substring(2, 6);
                        setMeetingLink(`https://meet.google.com/${randomCode}`);
                      }}
                      className="px-3 py-2 bg-sky-950/40 hover:bg-sky-900/60 text-sky-300 border border-sky-500/30 text-xs font-mono font-bold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shrink-0"
                      title="Сгенерировать ссылку Meet"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Meet Link</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 animate-fade-in">
                  <label className="text-[10px] font-mono font-bold text-emerald-400 uppercase tracking-widest block">
                    Место проведения / Адрес объекта
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5 pointer-events-none" />
                    <input
                      id="meeting-location-input"
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="Например: Офис 402, ул. Строителей 10 или Блок Б"
                      className="w-full pl-9 pr-3.5 py-2 bg-zinc-950 border border-zinc-900 focus:border-emerald-500 rounded-xl text-zinc-100 placeholder-zinc-700 text-xs font-semibold outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Description / Agenda Textarea */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                  Повестка / Описание встречи
                </label>
                <textarea
                  id="meeting-description-input"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Вопросы к обсуждению, материалы, цели..."
                  className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-900 focus:border-indigo-500 rounded-xl text-zinc-200 placeholder-zinc-700 text-xs outline-none resize-none leading-relaxed"
                />
              </div>

              {/* Multi-select Participants */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-mono font-bold text-purple-400 uppercase tracking-widest block">
                    Участники ({selectedParticipantIds.length} выбрано)
                  </label>
                  {selectedParticipantIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedParticipantIds([])}
                      className="text-[10px] text-zinc-500 hover:text-zinc-300 font-mono"
                    >
                      Снять выбор
                    </button>
                  )}
                </div>

                {/* Search input for participants */}
                <input
                  type="text"
                  value={participantSearch}
                  onChange={(e) => setParticipantSearch(e.target.value)}
                  placeholder="Поиск сотрудника по имени..."
                  className="w-full px-3 py-1.5 bg-zinc-950 border border-zinc-900 rounded-xl text-xs text-zinc-300 placeholder-zinc-700 outline-none"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-1">
                  {filteredEmployees.map(emp => {
                    const isSelected = selectedParticipantIds.includes(emp.id);
                    const empName = emp.full_name || (emp as any).name || emp.tg_username || 'Сотрудник';
                    const initialChar = (empName.trim()[0] || '?').toUpperCase();
                    return (
                      <button
                        type="button"
                        key={emp.id}
                        onClick={() => toggleParticipant(emp.id)}
                        className={`p-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-purple-950/40 border-purple-500/50 text-purple-200'
                            : 'bg-zinc-950 border-zinc-900 text-zinc-400 hover:bg-zinc-900'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {emp.avatar_url ? (
                            <img src={emp.avatar_url} alt={empName} className="w-5 h-5 rounded-full object-cover shrink-0" />
                          ) : (
                            <div className="w-5 h-5 rounded-full bg-zinc-800 text-[10px] flex items-center justify-center font-bold shrink-0">
                              {initialChar}
                            </div>
                          )}
                          <span className="text-xs truncate">{empName}</span>
                        </div>
                        <div className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                          isSelected ? 'bg-purple-500 border-purple-400 text-white' : 'border-zinc-700'
                        }`}>
                          {isSelected && <Check className="w-3 h-3" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Link Existing Tasks (Optional) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-mono font-bold text-emerald-400 uppercase tracking-widest block">
                    Привязать задачи ({selectedTaskIds.length} выбрано)
                  </label>
                </div>

                <div className="max-h-32 overflow-y-auto space-y-1.5 pr-1">
                  {safeTasks.slice(0, 10).map(t => {
                    if (!t) return null;
                    const isLinked = selectedTaskIds.includes(t.id);
                    return (
                      <button
                        type="button"
                        key={t.id}
                        onClick={() => toggleTaskLink(t.id)}
                        className={`w-full p-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-all cursor-pointer ${
                          isLinked
                            ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-300'
                            : 'bg-zinc-950 border-zinc-900 text-zinc-400 hover:bg-zinc-900'
                        }`}
                      >
                        <span className="text-xs truncate">{t.title || 'Задача без названия'}</span>
                        <div className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                          isLinked ? 'bg-emerald-500 border-emerald-400 text-black font-bold' : 'border-zinc-700'
                        }`}>
                          {isLinked && <Check className="w-3 h-3" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Form Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-900">
                <button
                  type="button"
                  onClick={() => {
                    if (currentMode === 'edit') {
                      setCurrentMode('view');
                    } else {
                      onClose();
                    }
                  }}
                  className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white rounded-xl text-xs font-mono transition-colors cursor-pointer"
                >
                  Отмена
                </button>

                <button
                  type="submit"
                  id="meeting-save-submit-btn"
                  disabled={isSubmitting || !title.trim() || !date}
                  className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-mono font-bold text-xs rounded-xl flex items-center gap-2 transition-all shadow-lg shadow-emerald-500/20 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{currentMode === 'edit' ? 'Сохранить изменения' : 'Запланировать встречу'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
