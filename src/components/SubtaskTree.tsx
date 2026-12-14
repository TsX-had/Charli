import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  CornerDownRight, 
  Plus, 
  CheckCircle, 
  ArrowRight, 
  ChevronDown, 
  ChevronRight, 
  Layers, 
  User, 
  CheckCircle2, 
  CircleDot 
} from 'lucide-react';
import { Task, Employee, SupabaseConfig } from '../types';
import { addTaskToDB, updateTaskInDB, showAppNotification } from '../lib/db';

interface SubtaskTreeProps {
  rootTask: Task;
  allTasks: Task[];
  config: SupabaseConfig | null;
  employees: Employee[];
  currentEmployeeId?: string;
  onUpdateTask: (task: Task) => void;
  onSelectTask: (task: Task) => void;
}

// Recursive helper to gather all descendant tasks
function getAllDescendants(parentId: string, tasks: Task[]): Task[] {
  const directChildren = tasks.filter((t) => t.parent_id === parentId);
  let all: Task[] = [...directChildren];
  for (const child of directChildren) {
    all = all.concat(getAllDescendants(child.id, tasks));
  }
  return all;
}

export default function SubtaskTree({
  rootTask,
  allTasks,
  config,
  employees,
  currentEmployeeId,
  onUpdateTask,
  onSelectTask,
}: SubtaskTreeProps) {
  const [showAddRootSubtask, setShowAddRootSubtask] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [addingParentId, setAddingParentId] = useState<string | null>(null);

  // Calculate stats for the entire tree under rootTask
  const allDescendants = getAllDescendants(rootTask.id, allTasks);
  const totalCount = allDescendants.length;
  const completedCount = allDescendants.filter((t) => t.status === 'done').length;
  const overallPercentage = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  // Handle adding a subtask under a specific parent task
  const handleCreateSubtask = async (parentId: string, title: string, desc: string) => {
    if (!title.trim()) return;
    const threeDaysLater = new Date();
    threeDaysLater.setDate(threeDaysLater.getDate() + 3);

    const createdSubtask = await addTaskToDB(config, {
      title: title.trim(),
      description: desc.trim(),
      status: 'todo',
      priority: 'medium',
      assigned_to: rootTask.assigned_to || '',
      organization_id: rootTask.organization_id || '',
      parent_id: parentId,
      due_date: threeDaysLater.toISOString().split('T')[0],
      category: rootTask.category || 'work',
      created_by: currentEmployeeId || rootTask.created_by,
      project_id: rootTask.project_id,
      project_name: rootTask.project_name,
    });

    if (createdSubtask) {
      onUpdateTask(createdSubtask);
      setNewTitle('');
      setNewDesc('');
      setShowAddRootSubtask(false);
      setAddingParentId(null);
    } else {
      showAppNotification('error', 'Ошибка при сохранении подзадачи в базе данных. Проверьте консоль (F12).');
    }
  };

  // Toggle subtask status
  const handleToggleStatus = async (sub: Task) => {
    const nextStatus = sub.status === 'done' ? 'todo' : 'done';
    const updated = await updateTaskInDB(config, sub.id, { status: nextStatus });
    if (updated) {
      onUpdateTask(updated);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Overall Progress */}
      <div className="space-y-2">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <span className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest flex items-center gap-1.5">
            <CornerDownRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            Иерархия подзадач ({totalCount})
          </span>
          <button
            id="toggle-add-root-subtask-btn"
            type="button"
            onClick={() => {
              setAddingParentId(null);
              setShowAddRootSubtask(!showAddRootSubtask);
            }}
            className="text-xs text-emerald-400 hover:text-emerald-300 font-mono font-semibold flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showAddRootSubtask ? 'Скрыть' : 'Создать подзадачу'}</span>
          </button>
        </div>

        {/* Overall Subtask Progress Bar */}
        {totalCount > 0 && (
          <div className="bg-zinc-950 border border-zinc-900 rounded-xl p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className="text-zinc-400 font-semibold flex items-center gap-1">
                <Layers className="w-3 h-3 text-emerald-400" /> Прогресс ветки:
              </span>
              <span className="text-emerald-400 font-bold">
                {completedCount} / {totalCount} ({overallPercentage}%)
              </span>
            </div>
            <div className="w-full bg-zinc-900 h-1.5 rounded-full overflow-hidden border border-zinc-800">
              <div
                className="bg-emerald-500 h-full rounded-full transition-all duration-300 shadow-[0_0_8px_rgba(16,185,129,0.4)]"
                style={{ width: `${overallPercentage}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Form for adding Root Subtask */}
      <AnimatePresence>
        {showAddRootSubtask && (
          <motion.form
            id="add-root-subtask-form"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            onSubmit={(e) => {
              e.preventDefault();
              handleCreateSubtask(rootTask.id, newTitle, newDesc);
            }}
            className="p-3.5 bg-zinc-950 border border-emerald-500/20 rounded-2xl space-y-2.5 shadow-lg"
          >
            <div className="text-[10px] font-mono text-emerald-400 font-bold uppercase">
              Новая подзадача в корневую задачу
            </div>
            <input
              id="root-subtask-title-input"
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Название подзадачи..."
              className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-emerald-500"
            />
            <textarea
              id="root-subtask-desc-input"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Описание требований..."
              rows={2}
              className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-zinc-300 placeholder-zinc-600 focus:outline-none focus:border-emerald-500 resize-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddRootSubtask(false)}
                className="px-3 py-1 bg-zinc-900 text-zinc-400 hover:text-zinc-200 rounded-lg text-[10px] font-bold cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="px-3 py-1 bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-lg text-[10px] cursor-pointer shadow-md shadow-emerald-500/20"
              >
                Создать
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Recursive Subtask Tree List */}
      <div className="space-y-2">
        {allTasks.filter((t) => t.parent_id === rootTask.id).length === 0 ? (
          <p className="text-[11px] text-zinc-600 italic px-1 py-2">
            Связанных технических подзадач пока нет.
          </p>
        ) : (
          allTasks
            .filter((t) => t.parent_id === rootTask.id)
            .map((sub) => (
              <SubtaskTreeNode
                key={sub.id}
                subtask={sub}
                allTasks={allTasks}
                level={0}
                config={config}
                employees={employees}
                onUpdateTask={onUpdateTask}
                onSelectTask={onSelectTask}
                onToggleStatus={handleToggleStatus}
                onCreateChildSubtask={handleCreateSubtask}
                addingParentId={addingParentId}
                setAddingParentId={setAddingParentId}
              />
            ))
        )}
      </div>
    </div>
  );
}

// Tree Node Component representing each subtask and its children
interface SubtaskTreeNodeProps {
  key?: string;
  subtask: Task;
  allTasks: Task[];
  level: number;
  config: SupabaseConfig | null;
  employees: Employee[];
  onUpdateTask: (task: Task) => void;
  onSelectTask: (task: Task) => void;
  onToggleStatus: (sub: Task) => void;
  onCreateChildSubtask: (parentId: string, title: string, desc: string) => void;
  addingParentId: string | null;
  setAddingParentId: (id: string | null) => void;
}

function SubtaskTreeNode({
  subtask,
  allTasks,
  level,
  config,
  employees,
  onUpdateTask,
  onSelectTask,
  onToggleStatus,
  onCreateChildSubtask,
  addingParentId,
  setAddingParentId,
}: SubtaskTreeNodeProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const [childTitle, setChildTitle] = useState('');
  const [childDesc, setChildDesc] = useState('');

  // Find children of this specific subtask node
  const directChildren = allTasks.filter((t) => t.parent_id === subtask.id);
  const allNodeDescendants = getAllDescendants(subtask.id, allTasks);
  const hasChildren = directChildren.length > 0;

  const nodeTotal = allNodeDescendants.length;
  const nodeDone = allNodeDescendants.filter((t) => t.status === 'done').length;
  const nodePercent = nodeTotal > 0 ? Math.round((nodeDone / nodeTotal) * 100) : 0;

  const isAddingToThisNode = addingParentId === subtask.id;
  const isDone = subtask.status === 'done';

  const assignee = employees.find((e) => e.id === ((subtask as any).assignee_id || subtask.assigned_to));

  return (
    <div className="space-y-1.5">
      {/* Node Card */}
      <div
        className={`group p-2.5 bg-zinc-950 border rounded-2xl transition-all ${
          isDone
            ? 'border-zinc-900 bg-zinc-950/60 opacity-80'
            : 'border-zinc-850 hover:border-emerald-500/30'
        }`}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap">
          {/* Left: Expand, Status check, Title */}
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {hasChildren ? (
              <button
                type="button"
                onClick={() => setIsExpanded(!isExpanded)}
                className="p-1 text-zinc-500 hover:text-emerald-400 transition-colors shrink-0 cursor-pointer"
                title={isExpanded ? 'Свернуть ветку' : 'Развернуть ветку'}
              >
                {isExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
            ) : (
              <CornerDownRight className="w-3 h-3 text-zinc-700 shrink-0 ml-1" />
            )}

            {/* Checkbox toggle */}
            <button
              type="button"
              onClick={() => onToggleStatus(subtask)}
              className={`p-0.5 rounded-full border transition-all shrink-0 cursor-pointer ${
                isDone
                  ? 'bg-emerald-500/10 border-emerald-500 text-emerald-400'
                  : 'border-zinc-700 text-zinc-600 hover:text-zinc-300 hover:border-emerald-500'
              }`}
              title={isDone ? 'Отметить невыполненной' : 'Отметить выполненной'}
            >
              <CheckCircle className="w-3.5 h-3.5" />
            </button>

            {/* Title & Info */}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  onClick={() => onSelectTask(subtask)}
                  className={`text-xs font-semibold cursor-pointer hover:text-emerald-400 transition-colors truncate ${
                    isDone ? 'line-through text-zinc-500' : 'text-zinc-200'
                  }`}
                >
                  {subtask.title}
                </span>

                {/* Sub-branch progress badge if node has children */}
                {hasChildren && (
                  <span className="px-1.5 py-0.5 bg-emerald-950/30 border border-emerald-500/20 text-emerald-400 text-[8px] font-mono font-bold rounded-md">
                    {nodeDone}/{nodeTotal} ({nodePercent}%)
                  </span>
                )}
              </div>

              {/* Description preview if exists */}
              {subtask.description && (
                <p className="text-[10px] text-zinc-500 truncate max-w-md mt-0.5 font-sans">
                  {subtask.description}
                </p>
              )}
            </div>
          </div>

          {/* Right: Actions, Badges */}
          <div className="flex items-center gap-1.5 shrink-0 ml-auto sm:ml-0">
            {/* Assignee pill */}
            {assignee && (
              <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 bg-zinc-900 border border-zinc-800 text-[9px] text-zinc-400 rounded-md font-mono">
                <User className="w-2.5 h-2.5 text-emerald-400" />
                <span className="truncate max-w-[70px]">{assignee.full_name}</span>
              </span>
            )}

            {/* Status Badge */}
            <span
              className={`text-[8px] px-1.5 py-0.5 rounded font-mono font-bold uppercase border ${
                isDone
                  ? 'bg-emerald-950/20 border-emerald-500/20 text-emerald-400'
                  : subtask.status === 'in_progress'
                  ? 'bg-amber-950/20 border-amber-500/20 text-amber-400'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400'
              }`}
            >
              {isDone ? 'Готово' : subtask.status === 'in_progress' ? 'В работе' : 'В планах'}
            </span>

            {/* Add Child Subtask Button */}
            <button
              type="button"
              onClick={() => {
                setAddingParentId(isAddingToThisNode ? null : subtask.id);
                setChildTitle('');
                setChildDesc('');
              }}
              className="p-1 hover:bg-zinc-900 text-zinc-500 hover:text-emerald-400 rounded-lg transition-colors cursor-pointer"
              title="Добавить вложенную подзадачу"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>

            {/* Open Drawer Button */}
            <button
              type="button"
              onClick={() => onSelectTask(subtask)}
              className="p-1 hover:bg-zinc-900 text-zinc-500 hover:text-zinc-200 rounded-lg transition-colors cursor-pointer"
              title="Детали подзадачи"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Node mini progress line if children exist */}
        {hasChildren && (
          <div className="w-full bg-zinc-900 h-1 rounded-full overflow-hidden mt-2">
            <div
              className="bg-emerald-500/80 h-full rounded-full transition-all duration-300"
              style={{ width: `${nodePercent}%` }}
            />
          </div>
        )}
      </div>

      {/* Form for adding child to THIS specific subtask */}
      <AnimatePresence>
        {isAddingToThisNode && (
          <motion.form
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            onSubmit={(e) => {
              e.preventDefault();
              onCreateChildSubtask(subtask.id, childTitle, childDesc);
            }}
            className="p-3 bg-zinc-950 border border-emerald-500/30 rounded-xl space-y-2 ml-4 shadow-md"
          >
            <div className="text-[10px] font-mono text-emerald-400 font-bold uppercase flex items-center gap-1">
              <CornerDownRight className="w-3 h-3 text-emerald-400" />
              Вложенная подзадача в "{subtask.title}"
            </div>
            <input
              type="text"
              required
              value={childTitle}
              onChange={(e) => setChildTitle(e.target.value)}
              placeholder="Название подзадачи..."
              className="w-full px-2.5 py-1.5 bg-zinc-900 border border-zinc-800 rounded-lg text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-emerald-500"
            />
            <textarea
              value={childDesc}
              onChange={(e) => setChildDesc(e.target.value)}
              placeholder="Описание..."
              rows={1}
              className="w-full px-2.5 py-1.5 bg-zinc-900 border border-zinc-800 rounded-lg text-xs text-zinc-300 placeholder-zinc-600 focus:outline-none focus:border-emerald-500 resize-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddingParentId(null)}
                className="px-2.5 py-1 bg-zinc-900 text-zinc-400 hover:text-zinc-200 rounded-md text-[10px] font-bold cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="px-2.5 py-1 bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-md text-[10px] cursor-pointer"
              >
                Добавить
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Render Child Subtasks Nested with Branch Border */}
      {hasChildren && isExpanded && (
        <div className="ml-3 sm:ml-4 pl-2 sm:pl-3 border-l-2 border-emerald-500/20 space-y-1.5 pt-1">
          {directChildren.map((child) => (
            <SubtaskTreeNode
              key={child.id}
              subtask={child}
              allTasks={allTasks}
              level={level + 1}
              config={config}
              employees={employees}
              onUpdateTask={onUpdateTask}
              onSelectTask={onSelectTask}
              onToggleStatus={onToggleStatus}
              onCreateChildSubtask={onCreateChildSubtask}
              addingParentId={addingParentId}
              setAddingParentId={setAddingParentId}
            />
          ))}
        </div>
      )}
    </div>
  );
}
