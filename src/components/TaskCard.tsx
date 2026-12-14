import React from 'react';
import { motion } from 'motion/react';
import { Calendar, CheckCircle2, Circle, ArrowLeft, ArrowRight, Edit3, Trash2, ShieldAlert, ArrowUpRight, Network, Eye, Coins } from 'lucide-react';
import { Task, Employee, TaskPriority, TaskStatus, Organization } from '../types';

interface TaskCardProps {
  key?: React.Key;
  task: Task;
  employees: Employee[];
  organizations: Organization[];
  allTasks: Task[];
  currentProfile?: Employee | null;
  onStatusChange: (taskId: string, newStatus: TaskStatus) => void;
  onEdit: (task: Task) => void;
  onDelete: (taskId: string) => void;
  onCardClick: (task: Task) => void;
  onFilterPriority?: (priority: TaskPriority | 'all') => void;
  onFilterAssignee?: (assigneeId: string | 'all') => void;
  onFilterOrg?: (orgId: string | 'all') => void;
  onToggleOverdue?: () => void;
  activePriority?: string;
  activeAssignee?: string;
  activeOrgId?: string;
}

export default function TaskCard({ 
  task, 
  employees, 
  organizations, 
  allTasks, 
  currentProfile,
  onStatusChange, 
  onEdit, 
  onDelete, 
  onCardClick,
  onFilterPriority,
  onFilterAssignee,
  onFilterOrg,
  onToggleOverdue,
  activePriority,
  activeAssignee,
  activeOrgId
}: TaskCardProps) {
  
  const assignee = employees.find(e => e.id === task.assigned_to);
  const org = organizations.find(o => o.id === task.organization_id);
  const parentTask = task.parent_id ? allTasks.find(t => t.id === task.parent_id) : null;

  // Role-based delete permission check: owner, admin, or task creator
  const canDelete = Boolean(
    currentProfile && (
      currentProfile.role === 'owner' ||
      currentProfile.role === 'admin' ||
      task.created_by === currentProfile.id
    )
  );
  
  // Find subtasks count
  const subtasks = allTasks.filter(t => t.parent_id === task.id);
  const completedSubtasks = subtasks.filter(t => t.status === 'done');

  // Priority styling
  const priorityColors = {
    high: {
      bg: 'bg-rose-950/20 border-rose-500/20 text-rose-400',
      dot: 'bg-rose-500',
      label: 'Критический'
    },
    medium: {
      bg: 'bg-amber-950/20 border-amber-500/20 text-amber-400',
      dot: 'bg-amber-500',
      label: 'Приоритет'
    },
    low: {
      bg: 'bg-zinc-900 border-zinc-800 text-zinc-400',
      dot: 'bg-zinc-500',
      label: 'Обычный'
    }
  };

  const isOverdue = task.status !== 'done' && new Date(task.due_date) < new Date(new Date().setHours(0,0,0,0));
  const isDueToday = task.status !== 'done' && new Date(task.due_date).toDateString() === new Date().toDateString();

  const getDaysRemaining = () => {
    if (!task.due_date) return null;
    try {
      const today = new Date();
      today.setHours(0,0,0,0);
      const dueDate = new Date(task.due_date);
      dueDate.setHours(0,0,0,0);
      const diffTime = dueDate.getTime() - today.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      return diffDays;
    } catch {
      return null;
    }
  };

  const daysRemaining = getDaysRemaining();
  const isUrgentBill = (task.type === 'bill_payment' || task.is_bill_payment) &&
                       task.status !== 'done' &&
                       daysRemaining !== null &&
                       daysRemaining <= 3;

  const formattedDate = () => {
    try {
      const date = new Date(task.due_date);
      return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
    } catch {
      return task.due_date;
    }
  };

  const getInitials = (name: string) => {
    if (!name) return '?';
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  };

  return (
    <motion.div
      id={`task-card-${task.id}`}
      layoutId={task.id}
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      whileHover={{ 
        y: -3, 
        borderColor: 'rgba(16, 185, 129, 0.45)', 
        boxShadow: '0 0 22px rgba(16, 185, 129, 0.35)',
        transition: { duration: 0.15 } 
      }}
      onClick={(e) => {
        // Prevent opening drawer if user clicks action buttons or links
        if ((e.target as HTMLElement).closest('button') || (e.target as HTMLElement).closest('a')) {
          return;
        }
        onCardClick(task);
      }}
      className="group relative bg-[#0d0d0d] border border-emerald-500/20 hover:border-emerald-500/40 p-5 rounded-2xl transition-all overflow-hidden flex flex-col justify-between min-h-[185px] cursor-pointer"
    >
      
      {/* Dynamic Cyber indicator at top edge */}
      <div className={`absolute top-0 left-0 right-0 h-[2px] transition-all ${
        task.status === 'done' ? 'bg-emerald-500' :
        task.priority === 'high' ? 'bg-rose-500' :
        task.priority === 'medium' ? 'bg-amber-500' :
        'bg-zinc-700'
      }`} />

      {/* Header section */}
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          
          <div className="flex items-center gap-1.5 flex-wrap">
            {/* Priority Badge */}
            <button
              type="button"
              id={`task-priority-filter-${task.id}`}
              onClick={(e) => {
                e.stopPropagation();
                if (onFilterPriority) {
                  onFilterPriority(activePriority === task.priority ? 'all' : task.priority);
                }
              }}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[9px] font-mono font-bold uppercase tracking-wider ${priorityColors[task.priority].bg} border hover:opacity-80 active:scale-95 transition-all cursor-pointer`}
              title={`Быстрый фильтр: ${priorityColors[task.priority].label}`}
            >
              <span className={`w-1 h-1 rounded-full ${priorityColors[task.priority].dot}`} />
              {priorityColors[task.priority].label}
            </button>

            {/* Category Badge */}
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[9px] font-mono font-bold uppercase tracking-wider border ${
              task.category === 'family' 
                ? 'bg-purple-950/20 border-purple-500/20 text-purple-400' 
                : 'bg-cyan-950/20 border-cyan-500/20 text-cyan-400'
            }`}>
              {task.category === 'family' ? 'Семья' : 'Работа'}
            </span>

            {/* Bill Payment Badge */}
            {(task.type === 'bill_payment' || task.is_bill_payment) && (
              <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[9px] font-mono font-bold uppercase tracking-wider border transition-all ${
                task.status === 'done'
                  ? 'bg-emerald-950/20 border-emerald-500/20 text-emerald-400'
                  : isUrgentBill
                    ? 'bg-rose-950/40 border-rose-500/40 text-rose-400 animate-pulse border-dashed font-extrabold shadow-[0_0_8px_rgba(244,63,94,0.15)]'
                    : 'bg-amber-950/20 border-amber-500/20 text-amber-400'
              }`}>
                {task.status === 'done' ? 'Оплачен' : 'Счет'}: {task.amount ?? task.bill_amount ?? 0} ₽
              </span>
            )}

            {/* Task Price / Unit Economics Badge */}
            {task.price !== undefined && task.price !== null && Number(task.price) > 0 && (
              <span 
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase tracking-wider bg-amber-500/10 border border-amber-500/25 text-amber-300"
                title={`Стоимость / Оценка задачи: ${Number(task.price).toLocaleString('ru-RU')} BYN`}
              >
                <Coins className="w-2.5 h-2.5 text-amber-400 shrink-0" />
                <span>{Number(task.price).toLocaleString('ru-RU')} BYN</span>
              </span>
            )}

            {/* Urgent Bill Indicator Badge */}
            {isUrgentBill && (
              <span 
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[8px] font-mono font-bold uppercase tracking-wider bg-rose-950/40 border border-rose-500/30 text-rose-400 animate-pulse max-w-full box-border overflow-hidden text-ellipsis whitespace-nowrap" 
                title="Срок оплаты истекает!"
              >
                <span className="truncate">
                  Срок {daysRemaining !== null && daysRemaining >= 0 ? `через ${daysRemaining} дн.` : 'истек!'}
                </span>
              </span>
            )}

            {/* Org Badge */}
            {org && (
              <button
                type="button"
                id={`task-org-filter-${task.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (onFilterOrg) {
                    onFilterOrg(activeOrgId === org.id ? 'all' : org.id);
                  }
                }}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-emerald-450 hover:border-emerald-500/20 active:scale-95 transition-all cursor-pointer text-[8px] font-mono max-w-[100px] truncate`}
                title={`Фильтр по организации: ${org.name}`}
              >
                <Network className="w-2.5 h-2.5 shrink-0 text-emerald-500" />
                <span className="truncate">{org.name}</span>
              </button>
            )}

            {/* Project Badge */}
            {task.project_name && (
              <span 
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-950/20 border border-amber-500/20 text-amber-400 text-[8px] font-mono max-w-[120px] truncate"
                title={`Проект: ${task.project_name}`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                <span className="truncate">{task.project_name}</span>
              </span>
            )}

            {/* Subtask / Parent Link Badge */}
            {parentTask && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[8px] font-mono font-bold uppercase tracking-wider bg-emerald-950/40 border border-emerald-500/20 text-emerald-400 max-w-[130px] truncate" title={`Подзадача для: ${parentTask.title}`}>
                <Network className="w-2.5 h-2.5 shrink-0 text-emerald-400 rotate-90" />
                <span className="truncate">{parentTask.title}</span>
              </span>
            )}
          </div>

          {/* Quick actions bar */}
          <div className="flex items-center gap-1 md:opacity-0 md:group-hover:opacity-100 transition-opacity shrink-0">
            <button
              id={`edit-task-btn-${task.id}`}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEdit(task);
              }}
              className="p-1.5 bg-zinc-950 hover:bg-zinc-900 border border-zinc-850 text-zinc-400 hover:text-white rounded-xl transition-colors cursor-pointer"
              title="Изменить параметры"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
            {canDelete && (
              <button
                id={`delete-task-btn-${task.id}`}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(task.id);
                }}
                className="p-1.5 bg-zinc-950 hover:bg-rose-950/40 border border-zinc-850 hover:border-rose-500/30 text-zinc-500 hover:text-rose-400 rounded-xl transition-colors cursor-pointer"
                title="Удалить задачу"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Title / Info */}
        <div className="space-y-1">
          <h4 className="text-xs font-display font-bold text-zinc-100 leading-snug group-hover:text-emerald-400 transition-colors flex items-start gap-2">
            {task.status !== 'done' ? (
              <button
                type="button"
                id={`complete-task-title-btn-${task.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onStatusChange(task.id, 'done');
                }}
                className="mt-0.5 p-0.5 hover:bg-zinc-900 text-zinc-500 hover:text-emerald-400 rounded transition-colors cursor-pointer shrink-0"
                title="Завершить задачу"
              >
                <Circle className="w-3.5 h-3.5" />
              </button>
            ) : (
              <span className="mt-0.5 text-emerald-500 shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5 animate-pulse" />
              </span>
            )}
            <span className={`flex-1 truncate ${task.status === 'done' ? 'line-through text-zinc-500' : ''}`}>
              {task.title}
            </span>
          </h4>
          {task.provider_name && (task.type === 'bill_payment' || task.is_bill_payment) && (
            <p className="text-[10px] font-mono text-zinc-400">
              Провайдер: <span className="text-zinc-200 font-semibold">{task.provider_name}</span>
            </p>
          )}
          <p className="text-[11px] text-zinc-500 line-clamp-2 leading-relaxed">
            {task.description || 'Документация и требования не заполнены.'}
          </p>
        </div>

        {/* Hierarchy progress bar if subtasks exist */}
        {subtasks.length > 0 && (
          <div className="pt-1.5">
            <div className="flex justify-between items-center text-[8px] font-mono text-zinc-500 mb-1">
              <span className="uppercase">ПОДЗАДАЧИ</span>
              <span>{completedSubtasks.length}/{subtasks.length}</span>
            </div>
            <div className="w-full h-[3px] bg-zinc-900 rounded-full overflow-hidden">
              <div 
                className="h-full bg-emerald-500 shadow-[0_0_6px_#10b981]" 
                style={{ width: `${(completedSubtasks.length / subtasks.length) * 100}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Card Footer */}
      <div className="mt-4 pt-3.5 border-t border-zinc-900 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
        
        {/* Assignee info */}
        <div className="flex items-center gap-2 max-w-full sm:max-w-[55%] min-w-0 shrink-0">
          {assignee ? (
            <button
              type="button"
              id={`task-assignee-filter-${task.id}`}
              onClick={(e) => {
                e.stopPropagation();
                if (onFilterAssignee) {
                  onFilterAssignee(activeAssignee === assignee.id ? 'all' : assignee.id);
                }
              }}
              className="flex items-center gap-2 text-left hover:opacity-85 active:scale-95 transition-all cursor-pointer max-w-full group/assignee"
              title={`Показать только задачи сотрудника: ${assignee.full_name}`}
            >
              {assignee.avatar_url ? (
                <img
                  src={assignee.avatar_url}
                  alt={assignee.full_name}
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded-full object-cover border border-zinc-800 shrink-0 group-hover/assignee:border-emerald-500/40 transition-colors"
                />
              ) : (
                <div className="w-5 h-5 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center text-[8px] font-bold text-zinc-400 shrink-0 group-hover/assignee:border-emerald-500/40 transition-colors">
                  {getInitials(assignee.full_name)}
                </div>
              )}
              <div className="truncate leading-none">
                <p className="text-[10px] font-semibold text-zinc-300 truncate group-hover/assignee:text-emerald-450 transition-colors">
                  {assignee.full_name}
                </p>
                <span className="text-[8px] text-zinc-600 truncate block mt-0.5 font-mono">
                  @{assignee.tg_username}
                </span>
              </div>
            </button>
          ) : (
            <div className="flex items-center gap-1 text-[9px] text-zinc-600 italic">
              <div className="w-5 h-5 rounded-full bg-zinc-950 border border-zinc-900 border-dashed flex items-center justify-center shrink-0">
                ?
              </div>
              <span>Не назначена</span>
            </div>
          )}
        </div>

        {/* Due Date & quick columns swapper */}
        <div className="flex items-center gap-1.5">
          {/* Due date Badge */}
          <button
            type="button"
            id={`task-due-date-filter-${task.id}`}
            onClick={(e) => {
              e.stopPropagation();
              if (isOverdue && onToggleOverdue) {
                onToggleOverdue();
              }
            }}
            disabled={!isOverdue}
            className={`inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded border transition-all ${
              isOverdue 
                ? 'bg-rose-950/20 text-rose-400 border-rose-500/20 hover:bg-rose-950/45 cursor-pointer active:scale-95' 
                : isDueToday
                ? 'bg-amber-950/20 text-amber-400 border-amber-500/20'
                : 'text-zinc-500 bg-zinc-950 border-zinc-900'
            }`}
            title={isOverdue ? 'Показать только просроченные задачи' : undefined}
          >
            <Calendar className="w-3 h-3 text-zinc-600" />
            <span className="truncate">{formattedDate()}</span>
          </button>

          {/* Quick status transition */}
          <div className="flex items-center border border-zinc-900 rounded bg-zinc-950 overflow-hidden shrink-0">
            {task.status !== 'todo' && (
              <button
                id={`move-left-${task.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onStatusChange(task.id, task.status === 'done' ? 'in_progress' : 'todo');
                }}
                className="p-1 hover:bg-zinc-900 text-zinc-600 hover:text-zinc-300 border-r border-zinc-900 transition-colors"
                title="Назад"
              >
                <ArrowLeft className="w-3 h-3" />
              </button>
            )}
            {task.status !== 'done' && (
              <button
                id={`move-right-${task.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onStatusChange(task.id, task.status === 'todo' ? 'in_progress' : 'done');
                }}
                className="p-1 hover:bg-zinc-900 text-zinc-600 hover:text-emerald-400 transition-colors"
                title="Вперед"
              >
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

      </div>

    </motion.div>
  );
}
