export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high';
export type EmployeeRole = 'owner' | 'admin' | 'manager' | 'member' | 'employee' | 'pending';
export type UserStatus = 'active' | 'busy' | 'vacation' | 'offline' | 'blocked';

export function getRoleLevel(role: string): number {
  switch (role) {
    case 'owner': return 4;
    case 'admin': return 3;
    case 'manager': return 2;
    case 'member':
    case 'employee': return 1;
    default: return 0;
  }
}

export function getRoleLabel(role: string): string {
  switch (role) {
    case 'owner': return 'Владелец';
    case 'admin': return 'Администратор';
    case 'manager': return 'Руководитель';
    case 'member':
    case 'employee': return 'Участник';
    default: return 'В ожидании';
  }
}

export function getUserStatusLabel(status?: UserStatus): string {
  switch (status) {
    case 'active': return 'В сети';
    case 'busy': return 'Занят';
    case 'vacation': return 'В отпуске';
    case 'offline': return 'Оффлайн';
    case 'blocked': return 'Заблокирован';
    default: return 'В сети';
  }
}

export function getUserStatusBadgeColor(status?: UserStatus): { bg: string; text: string; dot: string } {
  switch (status) {
    case 'active':
      return { bg: 'bg-emerald-500/10 border-emerald-500/20', text: 'text-emerald-400', dot: 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]' };
    case 'busy':
      return { bg: 'bg-amber-500/10 border-amber-500/20', text: 'text-amber-400', dot: 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.8)]' };
    case 'vacation':
      return { bg: 'bg-purple-500/10 border-purple-500/20', text: 'text-purple-400', dot: 'bg-purple-400 shadow-[0_0_6px_rgba(192,132,252,0.8)]' };
    case 'offline':
      return { bg: 'bg-zinc-800/60 border-zinc-700/60', text: 'text-zinc-400', dot: 'bg-zinc-500' };
    case 'blocked':
      return { bg: 'bg-rose-500/10 border-rose-500/20', text: 'text-rose-400', dot: 'bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.8)]' };
    default:
      return { bg: 'bg-emerald-500/10 border-emerald-500/20', text: 'text-emerald-400', dot: 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]' };
  }
}

export interface Employee {
  id: string;
  full_name: string;
  tg_username: string;
  tg_id?: string;
  role: EmployeeRole;
  avatar_url?: string;
  created_at: string;
  updated_at?: string;
  user_status?: UserStatus;
  status_message?: string;
  is_approved?: boolean;
}

export function isEmployeeOnline(employee: Employee, currentEmployeeId?: string): boolean {
  if (currentEmployeeId && employee.id === currentEmployeeId) {
    return true; // Active logged in user in this session is always online
  }
  if (!employee.updated_at) return false;
  const lastActive = new Date(employee.updated_at).getTime();
  if (isNaN(lastActive)) return false;
  // Online if updated in the last 3 minutes (180,000 ms)
  return (Date.now() - lastActive) < 180000;
}

export interface ChecklistItem {
  id: string;
  title: string;
  is_completed: boolean;
}

export interface Attachment {
  id?: string;
  name: string;
  url: string;
  size?: string;
  added_at: string;
  content?: string;
  markdown?: string;
  file_type?: string;
}

export interface Task {
  id: string;
  organization_id?: string;
  parent_id?: string; // Subtask hierarchy
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assigned_to: string; // Employee ID (alias for assignee_id in UI)
  assignee_id?: string; // DB assignee profile_id
  due_date: string; // ISO string YYYY-MM-DD
  is_personal?: boolean; // Required in DB (is_nullable: NO)
  google_doc_url?: string;
  attachments?: Attachment[];
  checklist?: ChecklistItem[];
  created_by?: string;
  created_at: string;
  category?: 'work' | 'family';
  is_bill_payment?: boolean;
  bill_amount?: number;
  bill_status?: 'unpaid' | 'paid';
  type?: 'task' | 'bill_payment' | 'event' | 'meeting' | string;
  amount?: number;
  provider_name?: string;
  project_id?: string;
  project_name?: string;
  is_recurring?: boolean;
  recurrence_pattern?: 'monthly' | 'none' | string;
  price?: number;
}

export interface ProjectDocument {
  id: string;
  db_id?: string;
  title: string;
  type: 'smeta' | 'tz' | 'contract' | 'design' | 'link' | 'other' | string;
  url?: string;
  file_data?: string;
  file_name?: string;
  file_size?: number;
  file_mime?: string;
  notes?: string;
  created_at: string;
}

export type DocumentCategory = 'Договор' | 'Договоры' | 'Акт' | 'Акты' | 'ТЗ' | 'База знаний' | 'Inbox' | string;

export interface DocumentRecord {
  id: string;
  organization_id?: string | null;
  project_id?: string | null;
  task_id?: string | null;
  task_title?: string;
  title: string;
  file_type?: string;
  category?: DocumentCategory;
  source?: 'upload' | 'link' | 'google_doc' | 'n8n' | string;
  url?: string;
  file_size?: string;
  markdown_content?: string;
  created_by?: string | null;
  created_at: string;
  similarity?: number;
}

export interface ProjectContact {
  id: string;
  name: string;
  role: string; // e.g. "Заказчик", "Генподрядчик", "Тимлид", "Поставщик"
  phone?: string;
  telegram?: string;
  email?: string;
  notes?: string;
}

export interface Project {
  id: string;
  organization_id?: string;
  name: string;
  description?: string;
  color?: string; // HEX color or theme badge
  category?: 'it' | 'construction' | 'general' | string;
  budget?: number; // Target budget amount in RUB
  status?: 'active' | 'completed' | 'on_hold' | 'planning';
  documents?: ProjectDocument[];
  contacts?: ProjectContact[];
  member_ids?: string[]; // Allowed employee IDs who have access to this project
  created_by?: string; // Creator user profile ID
  owner_id?: string; // Project owner ID (fallback)
  user_id?: string; // Project user ID (fallback)
  start_date?: string;
  target_date?: string;
  created_at: string;
}

export const getProjectOwnerId = (project: Partial<Project> | null | undefined): string | undefined => {
  if (!project) return undefined;
  return project.owner_id || project.user_id || project.created_by || undefined;
};

export interface ProjectMember {
  id: string;
  project_id: string;
  profile_id: string;
  user_id?: string;
  added_by?: string;
  created_at?: string;
  can_view_expenses?: boolean;
}

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  n8n_webhook_url?: string;
  n8n_api_key?: string;
  telegram_bot_token?: string;
  telegram_notify_tasks?: boolean;
  telegram_notify_meetings?: boolean;
  telegram_admin_chat_id?: string;
}

export interface BotSettings {
  id: string;
  n8n_webhook_url?: string;
  n8n_api_key?: string;
  telegram_bot_token?: string;
  notify_tasks?: boolean;
  notify_meetings?: boolean;
  admin_chat_id?: string;
  updated_at?: string;
}

export interface Organization {
  id: string;
  name: string;
  invite_code: string;
  admin_tg: string;
  created_at: string;
}

export interface TaskWatcher {
  id: string;
  task_id: string;
  profile_id: string; // Employee ID
  created_at: string;
}

export type CalendarParticipantStatus = 'pending' | 'accepted' | 'declined' | 'reschedule_requested';

export interface CalendarParticipant {
  employee_id: string;
  status: CalendarParticipantStatus;
  decline_reason?: string;
  updated_at?: string;
}

export interface CalendarPlan {
  id: string;
  organization_id?: string;
  task_id?: string;
  created_by?: string; // Creator employee ID
  title: string;
  description?: string;
  date: string; // YYYY-MM-DD
  linked_task_ids: string[];
  participants?: CalendarParticipant[]; // Invited colleagues with RSVP status
  reminder_type: 'none' | 'datetime' | 'location';
  reminder_datetime?: string; // e.g. "12:00" or ISO
  reminder_location?: string; // location coords or address name
  reminder_triggered?: boolean;
  meeting_type?: 'offline' | 'online';
  meeting_link?: string;
  created_at: string;
}

export interface BookingSession {
  id: string;
  user_id: string;
  status: 'pending' | 'confirmed' | 'cancelled' | 'expired';
  proposed_slots: any; // jsonb array of slots
  selected_slot?: any; // jsonb object
  token: string;
  expires_at: string;
  created_at: string;
}

export type ExpenseStatus = 'unallocated' | 'allocated' | 'completed';
export type ExpensePaymentType = 'personal' | 'company';
export type ExpenseReimbursementStatus = 'pending' | 'awaiting_confirmation' | 'confirmed' | 'reimbursed';
export type ExpenseCategory = 'materials' | 'transport' | 'food' | 'equipment' | 'communication' | 'rent' | 'other';

export interface ExpenseSplit {
  id: string;
  expense_id: string;
  project_id: string;
  amount: number;
  percentage?: number;
  notes?: string;
  project_name?: string;
  created_at?: string;
}

export type IncomeType = 'advance' | 'payment' | 'retention' | 'final' | 'other';
export type ProjectIncomeType = IncomeType;

export interface ProjectIncome {
  id: string;
  organization_id?: string;
  project_id: string;
  title: string;
  amount: number;
  income_type: IncomeType;
  date: string; // YYYY-MM-DD
  notes?: string;
  contractor_id?: string;
  created_by?: string;
  created_at: string;
}

export type ContractorType = 'client' | 'customer' | 'subcontractor' | 'supplier' | 'other';

export interface Contractor {
  id: string;
  organization_id?: string;
  name: string;
  type: ContractorType;
  inn?: string;
  phone?: string;
  email?: string;
  contact_person?: string;
  notes?: string;
  created_at?: string;
}

export interface Expense {
  id: string;
  organization_id?: string;
  title: string;
  amount: number;
  category: ExpenseCategory;
  payment_type: ExpensePaymentType;
  reimbursement_status?: ExpenseReimbursementStatus;
  confirmed_by_employee?: boolean;
  status: ExpenseStatus;
  receipt_url?: string;
  receipt_name?: string;
  created_by: string; // Employee ID
  assigned_employee_id?: string; // Employee to reimburse
  linked_task_id?: string; // Linked task ID if allocated
  project_id?: string; // Linked project ID
  linked_project_name?: string; // Project name if allocated
  contractor_id?: string;
  contractor_name?: string;
  is_split?: boolean;
  splits?: ExpenseSplit[];
  notes?: string;
  date: string; // YYYY-MM-DD
  is_recurring?: boolean;
  recurrence_pattern?: 'monthly' | 'none' | string;
  created_at: string;
}

export type MotivationCategory = 'financial' | 'career' | 'spiritual' | 'mindset';
export type RewardType = 'bonus_rub' | 'commission_pct' | 'promotion' | 'growth_perk';

export interface MotivationOffer {
  id: string;
  organization_id?: string;
  title: string;
  description: string;
  category: MotivationCategory;
  reward_type: RewardType;
  reward_amount?: number;
  reward_description?: string;
  status: 'active' | 'claimed' | 'completed';
  claimed_by?: string; // Employee ID who claimed/applied
  created_by?: string;
  target_role?: string;
  created_at: string;
}

export type MediaCategory = 'motivation' | 'masterclass' | 'announcement' | 'mindset';

export interface MotivationMedia {
  id: string;
  organization_id?: string;
  title: string;
  description?: string;
  media_url: string;
  video_provider?: 'youtube' | 'vk' | 'rutube' | 'direct';
  category: MediaCategory;
  created_by?: string;
  created_at: string;
}

export interface EmployeeAchievement {
  id: string;
  organization_id?: string;
  profile_id: string;
  title: string;
  description: string;
  badge_icon: string;
  points: number;
  unlocked_at: string;
}

export interface PerformanceMetricRow {
  id: string;
  organization_id?: string;
  profile_id: string;
  kpi_score: number;
  tasks_completed_on_time: number;
  response_rate_pct: number;
  project_count: number;
  updated_at: string;
}

export interface UserNotificationSettings {
  id?: string;
  user_id: string;
  is_online?: boolean;
  last_seen_at?: string;
  notify_tasks: boolean;
  notify_meetings: boolean;
  notify_documents: boolean;
  notify_finances: boolean;
  updated_at?: string;
}


