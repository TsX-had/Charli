import React, { useState, useEffect } from 'react';
import { Users, UserPlus, Trash2, Check, Shield, DollarSign, ChevronDown } from 'lucide-react';
import { Employee, ProjectMember, SupabaseConfig } from '../types';
import { getSupabaseClient } from '../lib/supabase';

interface ProjectMembersSectionProps {
  projectId: string;
  employees: Employee[];
  isCurrentUserAdmin: boolean;
  canManageMembers?: boolean;
  supabaseConfig?: SupabaseConfig | null;
  onMemberChanged?: () => void;
}

export const ProjectMembersSection: React.FC<ProjectMembersSectionProps> = ({
  projectId,
  employees,
  isCurrentUserAdmin,
  canManageMembers = false,
  supabaseConfig,
  onMemberChanged,
}) => {
  const [projectMembers, setProjectMembers] = useState<ProjectMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAdding, setIsAdding] = useState(false);
  const [selectedProfileId, setSelectedProfileId] = useState<string>('');
  const [canViewExpensesNew, setCanViewExpensesNew] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const canEdit = isCurrentUserAdmin || canManageMembers;

  const fetchProjectMembers = async () => {
    try {
      setLoading(true);
      const client = getSupabaseClient(supabaseConfig);
      if (!client) {
        setLoading(false);
        return;
      }

      const { data, error } = await client
        .from('project_members')
        .select('*')
        .eq('project_id', projectId);

      if (error) {
        console.error('Error fetching project members:', error);
      } else if (data) {
        setProjectMembers(data as ProjectMember[]);
      }
    } catch (err) {
      console.error('Error in fetchProjectMembers:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!projectId) return;
    fetchProjectMembers();

    const client = getSupabaseClient(supabaseConfig);
    if (!client) return;

    const channelName = `realtime-members-${projectId}-${Math.random().toString(36).substr(2, 6)}`;
    const channel = client
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'project_members'
        },
        (payload: any) => {
          if (payload.eventType === 'UPDATE') {
            fetchProjectMembers();
          } else {
            const { new: newRow, old: oldRow } = payload;
            const rowProjId = newRow?.project_id || oldRow?.project_id;
            if (!rowProjId || rowProjId === projectId) {
              fetchProjectMembers();
            }
          }
        }
      )
      .subscribe();

    return () => {
      try {
        client.removeChannel(channel);
      } catch (e) {}
    };
  }, [projectId, supabaseConfig]);

  // Filter employees that are not yet added to this project
  const memberProfileIds = new Set(projectMembers.map(m => m.profile_id));
  const availableEmployees = employees.filter(e => !memberProfileIds.has(e.id));

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProfileId || isSubmitting) return;

    try {
      setIsSubmitting(true);
      const client = getSupabaseClient(supabaseConfig);
      if (!client) return;

      const currentUserId = localStorage.getItem('current_profile_id') || localStorage.getItem('currentEmployeeId') || undefined;

      const { error } = await client
        .from('project_members')
        .insert([{
          project_id: projectId,
          profile_id: selectedProfileId,
          added_by: currentUserId || undefined,
          can_view_expenses: canViewExpensesNew,
        }]);

      if (error) {
        console.error('Error adding project member:', error);
        alert(`Ошибка добавления участника: ${error.message}`);
      } else {
        setSelectedProfileId('');
        setCanViewExpensesNew(false);
        setIsAdding(false);
        await fetchProjectMembers();
        onMemberChanged?.();
      }
    } catch (err: any) {
      console.error('Error in handleAddMember:', err);
      alert(`Ошибка добавления участника: ${err?.message || err}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleExpenses = async (member: ProjectMember, currentVal: boolean) => {
    if (!canEdit) return;
    const newValue = !currentVal;

    try {
      const supabase = getSupabaseClient(supabaseConfig);
      if (!supabase) return;

      console.log('Обновление участника ID:', member.id, 'Новое значение:', newValue);

      const { data, error } = await supabase
        .from('project_members')
        .update({ can_view_expenses: newValue })
        .eq('id', member.id);

      if (error) {
        console.error('Ошибка Supabase при UPDATE:', error);
        alert(`Ошибка изменения доступа: ${error.message}`);
        return;
      }

      console.log('Успешно обновлено в БД:', data);

      setProjectMembers(prev => prev.map(m => m.id === member.id ? { ...m, can_view_expenses: newValue } : m));
      onMemberChanged?.();
    } catch (err: any) {
      console.error('Supabase update error:', err);
      alert(`Ошибка изменения доступа: ${err?.message || err}`);
    }
  };

  const handleRemoveMember = async (member: ProjectMember) => {
    if (!canEdit) return;

    // Optimistic delete
    setProjectMembers(prev => prev.filter(m => m.id !== member.id && m.profile_id !== member.profile_id));

    try {
      const client = getSupabaseClient(supabaseConfig);
      if (!client) return;

      let query = client.from('project_members').delete();
      if (member.id) {
        query = query.eq('id', member.id);
      } else {
        query = query.eq('project_id', projectId).eq('profile_id', member.profile_id);
      }
      const { error } = await query;

      if (error) {
        console.error('Error removing project member:', error);
        await fetchProjectMembers(); // Refresh on error
      } else {
        onMemberChanged?.();
      }
    } catch (err) {
      console.error('Error in handleRemoveMember:', err);
      await fetchProjectMembers();
    }
  };

  return (
    <div className="space-y-3 pt-2">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-zinc-900 pb-2">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-emerald-400" />
          <h4 className="text-xs font-mono font-bold text-zinc-300 uppercase tracking-wider">
            Участники проекта ({projectMembers.length})
          </h4>
        </div>

        {canEdit && !isAdding && availableEmployees.length > 0 && (
          <button
            type="button"
            onClick={() => setIsAdding(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 rounded-lg text-xs font-mono font-semibold transition-all cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Добавить участника</span>
          </button>
        )}
      </div>

      {/* Add Member Form (Admin or Project Owner) */}
      {isAdding && canEdit && (
        <form onSubmit={handleAddMember} className="p-3 bg-[#0d0d0f] border border-emerald-500/30 rounded-xl space-y-3 animate-in fade-in duration-150">
          <div className="text-xs font-bold text-zinc-200 flex items-center justify-between">
            <span>Добавление участника в проект</span>
            <button
              type="button"
              onClick={() => { setIsAdding(false); setSelectedProfileId(''); setCanViewExpensesNew(false); }}
              className="text-zinc-500 hover:text-zinc-300 text-[11px]"
            >
              Отмена
            </button>
          </div>

          <div className="space-y-2">
            <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block">
              Выберите сотрудника *
            </label>
            <select
              value={selectedProfileId}
              onChange={(e) => setSelectedProfileId(e.target.value)}
              required
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
            >
              <option value="">-- Выберите из списка сотрудников --</option>
              {availableEmployees.map(emp => (
                <option key={emp.id} value={emp.id}>
                  {emp.full_name} {emp.tg_username ? `(@${emp.tg_username.replace(/^@/, '')})` : ''} - {emp.role === 'owner' ? 'Владелец' : emp.role === 'admin' ? 'Администратор' : 'Сотрудник'}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={canViewExpensesNew}
              onChange={(e) => setCanViewExpensesNew(e.target.checked)}
              className="w-4 h-4 rounded border-zinc-700 text-emerald-500 focus:ring-emerald-500 bg-zinc-950 cursor-pointer"
            />
            <span className="flex items-center gap-1.5">
              <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
              <span>Доступ к затратам</span>
            </span>
          </label>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => { setIsAdding(false); setSelectedProfileId(''); setCanViewExpensesNew(false); }}
              className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 rounded-lg text-xs font-medium transition-all"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={!selectedProfileId || isSubmitting}
              className="px-4 py-1.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-zinc-950 font-bold rounded-lg text-xs font-mono uppercase tracking-wider transition-all cursor-pointer"
            >
              {isSubmitting ? 'Сохранение...' : 'Добавить'}
            </button>
          </div>
        </form>
      )}

      {/* Member List */}
      {loading ? (
        <div className="py-3 text-xs text-zinc-500 italic font-mono text-center">
          Загрузка участников проекта...
        </div>
      ) : projectMembers.length === 0 ? (
        <p className="text-xs text-zinc-600 italic py-1">
          В проекте пока нет добавленных участников.
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {projectMembers.map(member => {
            const memberUserId = member.profile_id || (member as any).user_id;
            const emp = employees.find(e => e.id === memberUserId);
            const name = emp?.full_name || 'Участник';
            const username = emp?.tg_username ? `@${emp.tg_username.replace(/^@/, '')}` : null;
            const role = emp?.role === 'owner' ? 'Владелец' : emp?.role === 'admin' ? 'Админ' : 'Сотрудник';

            return (
              <div
                key={member.id}
                className="p-2.5 bg-[#0e0e10] border border-zinc-850 rounded-xl flex items-center justify-between gap-2 hover:border-zinc-700 transition-all"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-zinc-200 truncate">{name}</span>
                    <span className="px-1.5 py-0.5 bg-zinc-800/80 text-zinc-400 rounded text-[9px] font-mono">
                      {role}
                    </span>
                  </div>
                  {username && (
                    <div className="text-[10px] text-zinc-500 font-mono">
                      {username}
                    </div>
                  )}

                  {/* Can View Expenses Checkbox / Toggle */}
                  {canEdit ? (
                    <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer pt-0.5 select-none hover:text-zinc-200">
                      <input
                        type="checkbox"
                        checked={Boolean(member.can_view_expenses)}
                        onChange={() => handleToggleExpenses(member, Boolean(member.can_view_expenses))}
                        className="w-3.5 h-3.5 rounded border-zinc-700 text-emerald-500 focus:ring-emerald-500 bg-zinc-950 cursor-pointer"
                      />
                      <span className={member.can_view_expenses ? 'text-emerald-400 font-medium' : 'text-zinc-500'}>
                        Доступ к затратам {member.can_view_expenses ? 'активен' : 'отключен'}
                      </span>
                    </label>
                  ) : (
                    member.can_view_expenses && (
                      <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-mono">
                        <DollarSign className="w-3 h-3" />
                        Доступ к затратам
                      </span>
                    )
                  )}
                </div>

                {/* Remove button for Admin/Owner */}
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => handleRemoveMember(member)}
                    className="p-1.5 text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer shrink-0"
                    title="Удалить из проекта"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
