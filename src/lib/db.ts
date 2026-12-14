import { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseClient, getSupabaseClientDirect, resetSupabaseClientCache, cleanSupabaseUrl, cleanSupabaseKey, setSupabaseAccessToken, getSupabaseAccessToken } from './supabase';
import { safeSetTelegramCloudStorage, safeRemoveTelegramCloudStorage } from './telegramHelpers';
import { 
  Employee, Task, SupabaseConfig, TaskStatus, TaskPriority, EmployeeRole, Organization, 
  TaskWatcher, CalendarPlan, CalendarParticipantStatus, Attachment, Expense, Project, MotivationOffer, MotivationMedia, 
  EmployeeAchievement, PerformanceMetricRow, getProjectOwnerId, ExpenseSplit, ProjectIncome, Contractor, IncomeType, ContractorType,
  DocumentRecord, UserNotificationSettings, BotSettings
} from '../types';

// Default production empty structures (no mock data)
const DEFAULT_PROJECTS: Project[] = [];
const DEFAULT_ORGANIZATIONS: Organization[] = [];
const DEFAULT_EMPLOYEES: Employee[] = [];
const DEFAULT_TASKS: Task[] = [];
const DEFAULT_WATCHERS: TaskWatcher[] = [];
const DEFAULT_CALENDAR_PLANS: CalendarPlan[] = [];
const DEFAULT_EXPENSES: Expense[] = [];
const DEFAULT_EXPENSE_SPLITS: ExpenseSplit[] = [];
const DEFAULT_PROJECT_INCOMES: ProjectIncome[] = [];
const DEFAULT_CONTRACTORS: Contractor[] = [
  { id: 'cnt-1', name: 'ООО "СтройКомплект"', type: 'subcontractor', inn: '7701234567', phone: '+7 (495) 123-45-67', contact_person: 'Алексей Смирнов' },
  { id: 'cnt-2', name: 'ООО "ГлавЗаказчик"', type: 'client', inn: '7709876543', phone: '+7 (495) 987-65-43', contact_person: 'Дмитрий Иванов' },
  { id: 'cnt-3', name: 'ИП Воронов К.М.', type: 'subcontractor', inn: '772345678901', phone: '+7 (916) 555-01-22', contact_person: 'Константин Воронов' }
];

export const SQL_SCHEMA_INSTRUCTION = `SET client_encoding = 'UTF8';

-- Выполните этот SQL в панели SQL Editor вашей БД Supabase для запуска проекта в продакшен:

-- 1. Таблица организаций (organizations)
create table if not exists public.organizations (
  organization_id uuid default gen_random_uuid() primary key,
  name text not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  invite_code text,
  admin_tg text
);

-- 2. Таблица профилей пользователей (profiles)
create table if not exists public.profiles (
  profile_id uuid default gen_random_uuid() primary key,
  name text not null,
  email text,
  role text default 'user',
  is_approved boolean default false,
  telegram_id text,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  tg_username text
);

-- 3. Связующая таблица сотрудников и организаций (profile_organizations)
create table if not exists public.profile_organizations (
  id uuid default gen_random_uuid() primary key,
  profile_id uuid references public.profiles(profile_id) on delete cascade,
  organization_id uuid references public.organizations(organization_id) on delete cascade,
  user_role text default 'employee',
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 4. Таблица проектов (projects)
create table if not exists public.projects (
  id uuid default gen_random_uuid() primary key,
  organization_id uuid references public.organizations(organization_id) on delete cascade,
  name text not null,
  description text,
  color text default '#3b82f6',
  category text default 'general',
  budget numeric,
  status text default 'active',
  start_date date,
  target_date date,
  documents jsonb default '[]'::jsonb,
  contacts jsonb default '[]'::jsonb,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 5. Таблица задач (tasks)
create table if not exists public.tasks (
  id uuid default gen_random_uuid() primary key,
  organization_id uuid references public.organizations(organization_id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  project_name text,
  parent_id uuid references public.tasks(id) on delete cascade,
  title text not null,
  description text,
  status text default 'todo',
  priority text default 'medium',
  created_by uuid references public.profiles(profile_id) on delete set null,
  assignee_id uuid references public.profiles(profile_id) on delete set null,
  due_date timestamp with time zone,
  google_doc_url text,
  attachments jsonb default '[]'::jsonb,
  price numeric default null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  embedding vector(1536)
);

-- 6. Наблюдатели задач (task_watchers)
create table if not exists public.task_watchers (
  id uuid default gen_random_uuid() primary key,
  task_id uuid references public.tasks(id) on delete cascade,
  profile_id uuid references public.profiles(profile_id) on delete cascade,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 7. Календарные планы и события (calendar_plans)
create table if not exists public.calendar_plans (
  id uuid default gen_random_uuid() primary key,
  organization_id uuid references public.organizations(organization_id) on delete cascade,
  task_id uuid references public.tasks(id) on delete set null,
  title text not null,
  description text,
  date date not null,
  linked_task_ids jsonb default '[]'::jsonb,
  reminder_type text default 'none',
  reminder_datetime text,
  reminder_location text,
  reminder_triggered boolean default false,
  created_by uuid references public.profiles(profile_id) on delete set null,
  meeting_type text default 'offline',
  meeting_link text,
  participants jsonb default '[]'::jsonb,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 7.1 Участники календарных планов и встреч (calendar_plan_participants)
create table if not exists public.calendar_plan_participants (
  id uuid default gen_random_uuid() primary key,
  plan_id uuid references public.calendar_plans(id) on delete cascade,
  profile_id uuid references public.profiles(profile_id) on delete cascade,
  status text default 'pending',
  decline_reason text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique (plan_id, profile_id)
);

-- 7.2 Сессии бронирования встреч (booking_sessions)
create table if not exists public.booking_sessions (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.profiles(profile_id) on delete cascade,
  status text default 'pending',
  proposed_slots jsonb default '[]'::jsonb,
  selected_slot jsonb,
  token text,
  expires_at timestamp with time zone,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 8. Таблица финансовых затрат и расходов (expenses)
create table if not exists public.expenses (
  id uuid default gen_random_uuid() primary key,
  organization_id uuid references public.organizations(organization_id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  linked_project_name text,
  title text not null,
  amount numeric not null default 0,
  category text default 'materials',
  payment_type text default 'company',
  reimbursement_status text default 'pending',
  status text default 'unallocated',
  receipt_url text,
  receipt_name text,
  created_by uuid references public.profiles(profile_id) on delete set null,
  linked_task_id uuid references public.tasks(id) on delete set null,
  notes text,
  date date default CURRENT_DATE,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 9. Настройки бота / ИИ-Агента (bot_settings)
create table if not exists public.bot_settings (
  id text primary key default 'default',
  n8n_webhook_url text,
  n8n_api_key text,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 10. Настройки уведомлений и онлайн-статуса (user_notification_settings)
create table if not exists public.user_notification_settings (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.profiles(profile_id) on delete cascade unique,
  is_online boolean default false,
  last_seen_at timestamp with time zone default timezone('utc'::text, now()),
  notify_tasks boolean default true,
  notify_meetings boolean default true,
  notify_documents boolean default true,
  notify_finances boolean default true,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- =========================================================================
-- ИДЕМПОТЕНТНЫЕ МИГРАЦИИ (Безопасное добавление колонок и связей при повторном запуске):
-- =========================================================================
alter table public.organizations add column if not exists invite_code text;
alter table public.organizations add column if not exists admin_tg text;

alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists role text default 'user';
alter table public.profiles add column if not exists is_approved boolean default false;
alter table public.profiles add column if not exists telegram_id text;
alter table public.profiles add column if not exists tg_username text;
alter table public.profiles add column if not exists updated_at timestamp with time zone default timezone('utc'::text, now());

alter table public.profile_organizations add column if not exists user_role text default 'employee';

alter table public.projects add column if not exists organization_id uuid references public.organizations(organization_id) on delete cascade;
alter table public.projects add column if not exists description text;
alter table public.projects add column if not exists color text default '#3b82f6';
alter table public.projects add column if not exists category text default 'general';
alter table public.projects add column if not exists budget numeric;
alter table public.projects add column if not exists status text default 'active';
alter table public.projects add column if not exists start_date date;
alter table public.projects add column if not exists target_date date;
alter table public.projects add column if not exists documents jsonb default '[]'::jsonb;
alter table public.projects add column if not exists contacts jsonb default '[]'::jsonb;
alter table public.projects add column if not exists member_ids jsonb default '[]'::jsonb;

alter table public.tasks add column if not exists organization_id uuid references public.organizations(organization_id) on delete set null;
alter table public.tasks add column if not exists project_id uuid references public.projects(id) on delete set null;
alter table public.tasks add column if not exists project_name text;
alter table public.tasks add column if not exists parent_id uuid references public.tasks(id) on delete cascade;
alter table public.tasks add column if not exists assignee_id uuid references public.profiles(profile_id) on delete set null;
alter table public.tasks add column if not exists created_by uuid references public.profiles(profile_id) on delete set null;
alter table public.tasks add column if not exists google_doc_url text;
alter table public.tasks add column if not exists attachments jsonb default '[]'::jsonb;
alter table public.tasks add column if not exists category text default 'work';
alter table public.tasks add column if not exists is_recurring boolean default false;
alter table public.tasks add column if not exists recurrence_pattern text default 'monthly';
alter table public.tasks add column if not exists is_bill_payment boolean default false;
alter table public.tasks add column if not exists bill_amount numeric;
alter table public.tasks add column if not exists bill_status text default 'unpaid';
alter table public.tasks add column if not exists type text default 'task';
alter table public.tasks add column if not exists amount numeric;
alter table public.tasks add column if not exists provider_name text;
alter table public.tasks add column if not exists price numeric;

alter table public.calendar_plans add column if not exists organization_id uuid references public.organizations(organization_id) on delete cascade;
alter table public.calendar_plans add column if not exists task_id uuid references public.tasks(id) on delete set null;
alter table public.calendar_plans add column if not exists linked_task_ids jsonb default '[]'::jsonb;
alter table public.calendar_plans add column if not exists reminder_type text default 'none';
alter table public.calendar_plans add column if not exists reminder_datetime text;
alter table public.calendar_plans add column if not exists reminder_location text;
alter table public.calendar_plans add column if not exists reminder_triggered boolean default false;
alter table public.calendar_plans add column if not exists created_by uuid references public.profiles(profile_id) on delete set null;
alter table public.calendar_plans add column if not exists meeting_type text default 'offline';
alter table public.calendar_plans add column if not exists meeting_link text;
alter table public.calendar_plans add column if not exists participants jsonb default '[]'::jsonb;

create table if not exists public.calendar_plan_participants (
  id uuid default gen_random_uuid() primary key,
  plan_id uuid references public.calendar_plans(id) on delete cascade,
  profile_id uuid references public.profiles(profile_id) on delete cascade,
  status text default 'pending',
  decline_reason text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique (plan_id, profile_id)
);

alter table public.expenses add column if not exists organization_id uuid references public.organizations(organization_id) on delete cascade;
alter table public.expenses add column if not exists project_id uuid references public.projects(id) on delete set null;
alter table public.expenses add column if not exists linked_project_name text;
alter table public.expenses add column if not exists amount numeric default 0;
alter table public.expenses add column if not exists category text default 'materials';
alter table public.expenses add column if not exists payment_type text default 'company';
alter table public.expenses add column if not exists reimbursement_status text default 'pending';
alter table public.expenses add column if not exists status text default 'unallocated';
alter table public.expenses add column if not exists receipt_url text;
alter table public.expenses add column if not exists receipt_name text;
alter table public.expenses add column if not exists created_by uuid references public.profiles(profile_id) on delete set null;
alter table public.expenses add column if not exists linked_task_id uuid references public.tasks(id) on delete set null;
alter table public.expenses add column if not exists notes text;
alter table public.expenses add column if not exists date date default CURRENT_DATE;
alter table public.expenses add column if not exists is_recurring boolean default false;
alter table public.expenses add column if not exists recurrence_pattern text default 'monthly';
alter table public.expenses add column if not exists is_split boolean default false;
alter table public.expenses add column if not exists contractor_id uuid;
alter table public.expenses add column if not exists contractor_name text;
alter table public.expenses add column if not exists confirmed_by_employee boolean default false;

-- 8.1 Сплиты расходов на проекты (expense_splits)
create table if not exists public.expense_splits (
  id uuid default gen_random_uuid() primary key,
  expense_id uuid references public.expenses(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  amount numeric not null default 0,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 8.2 Справочник контрагентов (contractors)
create table if not exists public.contractors (
  id uuid default gen_random_uuid() primary key,
  organization_id uuid references public.organizations(organization_id) on delete cascade,
  name text not null,
  type text default 'subcontractor',
  inn text,
  phone text,
  email text,
  contact_person text,
  notes text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);
alter table public.contractors add column if not exists notes text;

-- 8.3 Поступления / Авансы по проектам (project_incomes)
create table if not exists public.project_incomes (
  id uuid default gen_random_uuid() primary key,
  organization_id uuid references public.organizations(organization_id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  title text not null,
  amount numeric not null default 0,
  income_type text default 'advance',
  date date default CURRENT_DATE,
  notes text,
  contractor_id uuid references public.contractors(id) on delete set null,
  created_by uuid references public.profiles(profile_id) on delete set null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.bot_settings add column if not exists n8n_webhook_url text;
alter table public.bot_settings add column if not exists n8n_api_key text;
alter table public.bot_settings add column if not exists telegram_bot_token text;
alter table public.bot_settings add column if not exists notify_tasks boolean default true;
alter table public.bot_settings add column if not exists notify_meetings boolean default true;
alter table public.bot_settings add column if not exists admin_chat_id text;

-- 10. Таблица документов (documents)
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(organization_id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  title text not null,
  file_type text default 'document',
  category text default 'Inbox',
  source text default 'upload',
  url text,
  file_size text,
  markdown_content text,
  created_by uuid references public.profiles(profile_id) on delete set null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.documents add column if not exists title text;
alter table public.documents add column if not exists file_type text;
alter table public.documents add column if not exists category text;
alter table public.documents add column if not exists source text;
alter table public.documents add column if not exists url text;
alter table public.documents add column if not exists file_size text;
alter table public.documents add column if not exists markdown_content text;
alter table public.documents add column if not exists project_id uuid references public.projects(id) on delete set null;
alter table public.documents add column if not exists organization_id uuid references public.organizations(organization_id) on delete cascade;
alter table public.documents add column if not exists created_by uuid references public.profiles(profile_id) on delete set null;
alter table public.documents add column if not exists created_at timestamp with time zone default timezone('utc'::text, now());
alter table public.documents add column if not exists embedding vector(1536);

-- 11. Таблица версионирования БД (db_version)
create table if not exists public.db_version (
  id text primary key default 'current',
  version text not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 12. Автоматический эстафетный хэндовер (Observer Review Trigger)
create or replace function public.handle_task_completion_review()
returns trigger as $$
declare
  watcher_rec record;
begin
  if (NEW.status = 'done' or NEW.status = 'completed') and (OLD.status is null or (OLD.status != 'done' and OLD.status != 'completed')) then
    for watcher_rec in 
      select profile_id from public.task_watchers where task_id = NEW.id
    loop
      if not exists (
        select 1 from public.tasks 
        where parent_id = NEW.id 
          and assignee_id = watcher_rec.profile_id 
          and title like 'Проверить / Принять работу:%'
      ) then
        insert into public.tasks (
          organization_id,
          project_id,
          project_name,
          parent_id,
          title,
          description,
          status,
          priority,
          created_by,
          assignee_id,
          due_date,
          attachments,
          category
        ) values (
          NEW.organization_id,
          NEW.project_id,
          NEW.project_name,
          NEW.id,
          'Проверить / Принять работу: ' || NEW.title,
          'Автоматическая задача на проверку результатов выполнения исходной задачи: «' || NEW.title || '».' || E'\n\n' || 'Исходное описание:' || E'\n' || coalesce(NEW.description, 'Отсутствует') || E'\n\n' || 'Пожалуйста, проверьте результаты работы, примите выполненную задачу или верните на доработку.',
          'todo',
          'high',
          coalesce(NEW.assignee_id, NEW.created_by),
          watcher_rec.profile_id,
          (now() + interval '2 days')::date::text,
          coalesce(NEW.attachments, '[]'::jsonb),
          coalesce(NEW.category, 'work')
        );
      end if;
    end loop;
  end if;
  return NEW;
end;
$$ language plpgsql;

drop trigger if exists after_task_completed_trigger on public.tasks;
create trigger after_task_completed_trigger
  after update on public.tasks
  for each row
  execute function public.handle_task_completion_review();

-- 12. Таблицы модуля «Команда и успеваемость» (Team & Performance + Gamification Hub)
create table if not exists public.motivation_offers (
  id uuid default gen_random_uuid() primary key,
  organization_id uuid references public.organizations(organization_id) on delete cascade,
  title text not null,
  description text,
  category text default 'financial',
  reward_type text default 'bonus_rub',
  reward_amount numeric default 0,
  reward_description text,
  status text default 'active',
  claimed_by uuid references public.profiles(profile_id) on delete set null,
  created_by uuid references public.profiles(profile_id) on delete set null,
  target_role text default 'all',
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists public.motivation_media (
  id uuid default gen_random_uuid() primary key,
  organization_id uuid references public.organizations(organization_id) on delete cascade,
  title text not null,
  description text,
  media_url text not null,
  video_provider text default 'youtube',
  category text default 'motivation',
  created_by uuid references public.profiles(profile_id) on delete set null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists public.employee_achievements (
  id uuid default gen_random_uuid() primary key,
  organization_id uuid references public.organizations(organization_id) on delete cascade,
  profile_id uuid references public.profiles(profile_id) on delete cascade,
  title text not null,
  description text,
  badge_icon text default 'Star',
  points numeric default 100,
  unlocked_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists public.performance_metrics (
  id uuid default gen_random_uuid() primary key,
  organization_id uuid references public.organizations(organization_id) on delete cascade,
  profile_id uuid references public.profiles(profile_id) on delete cascade,
  kpi_score numeric default 100,
  tasks_completed_on_time integer default 0,
  response_rate_pct numeric default 100,
  project_count integer default 0,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique (organization_id, profile_id)
);

insert into public.db_version (id, version) values ('current', 'v1.0.6')
on conflict (id) do update set version = 'v1.0.6', updated_at = now();

-- 13. RPC функция контекста авторизации Telegram пользователя
create or replace function public.get_telegram_user_context(p_telegram_id text)
returns jsonb as $$
declare
  v_profile record;
  v_orgs jsonb;
begin
  select * into v_profile
  from public.profiles
  where telegram_id = p_telegram_id
  limit 1;

  if not found then
    return jsonb_build_object(
      'success', false,
      'message', 'Профиль с таким telegram_id не найден'
    );
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'organization_id', o.organization_id,
      'name', o.name,
      'invite_code', o.invite_code,
      'admin_tg', o.admin_tg,
      'created_at', o.created_at,
      'user_role', po.user_role
    )
  ), '[]'::jsonb) into v_orgs
  from public.profile_organizations po
  join public.organizations o on o.organization_id = po.organization_id
  where po.profile_id = v_profile.profile_id;

  return jsonb_build_object(
    'success', true,
    'profile', jsonb_build_object(
      'profile_id', v_profile.profile_id,
      'name', v_profile.name,
      'email', v_profile.email,
      'role', v_profile.role,
      'is_approved', v_profile.is_approved,
      'telegram_id', v_profile.telegram_id,
      'tg_username', v_profile.tg_username,
      'updated_at', v_profile.updated_at
    ),
    'organizations', v_orgs
  );
end;
$$ language plpgsql security definer;

-- 14. Функция векторного поиска документов (Vector Match pgvector)
create or replace function public.match_documents(
  query_embedding vector(1536),
  match_threshold float,
  match_count int,
  p_org_id uuid
)
returns table (
  id uuid,
  title text,
  url text,
  file_type text,
  file_size text,
  project_id uuid,
  created_at timestamptz
)
language plpgsql
as $$
begin
  return query
  select
    documents.id,
    documents.title,
    documents.url,
    documents.file_type,
    documents.file_size,
    documents.project_id,
    documents.created_at
  from documents
  where (p_org_id is null or documents.organization_id = p_org_id)
    and 1 - (documents.embedding <=> query_embedding) > match_threshold
  order by documents.embedding <=> query_embedding
  limit match_count;
end;
$$;

-- Включить RLS (Row Level Security)
alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.profile_organizations enable row level security;
alter table public.projects enable row level security;
alter table public.tasks enable row level security;
alter table public.task_watchers enable row level security;
alter table public.calendar_plans enable row level security;
alter table public.calendar_plan_participants enable row level security;
alter table public.booking_sessions enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;
alter table public.contractors enable row level security;
alter table public.project_incomes enable row level security;
alter table public.bot_settings enable row level security;
alter table public.motivation_offers enable row level security;
alter table public.motivation_media enable row level security;
alter table public.employee_achievements enable row level security;
alter table public.performance_metrics enable row level security;
alter table public.documents enable row level security;

-- Политики доступа
do $$ begin create policy "Allow public" on public.organizations for all using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "Allow public" on public.profiles for all using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "Allow public" on public.profile_organizations for all using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "Allow public" on public.projects for all using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "Allow public" on public.tasks for all using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "Allow public" on public.task_watchers for all using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "Allow public" on public.calendar_plans for all using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "Allow public" on public.calendar_plan_participants for all using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "Allow public" on public.booking_sessions for all using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "Allow public" on public.expenses for all using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "Allow public" on public.expense_splits for all using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "Allow public" on public.contractors for all using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "Allow public" on public.project_incomes for all using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "Allow public" on public.bot_settings for all using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "Allow public" on public.db_version for all using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "Allow public" on public.motivation_offers for all using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "Allow public" on public.motivation_media for all using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "Allow public" on public.employee_achievements for all using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "Allow public" on public.performance_metrics for all using (true); exception when duplicate_object then null; end $$;
do $$ begin create policy "Allow public" on public.documents for all using (true); exception when duplicate_object then null; end $$;
`;

export const CURRENT_DB_VERSION = 'v1.0.7';

export interface DbVersionCheckResult {
  isUpToDate: boolean;
  currentVersion: string | null;
  requiredVersion: string;
}

export async function checkDatabaseVersion(config: SupabaseConfig | null): Promise<DbVersionCheckResult> {
  const client = getSupabaseClient(config);
  if (!client) {
    return { isUpToDate: true, currentVersion: CURRENT_DB_VERSION, requiredVersion: CURRENT_DB_VERSION };
  }
  try {
    const { data, error } = await client.from('db_version').select('version').maybeSingle();
    // If table doesn't exist, record not found, RLS blocks or not yet loaded, treat current version as valid (default '1.0.6')
    if (error || !data || !data.version) {
      return { isUpToDate: true, currentVersion: CURRENT_DB_VERSION, requiredVersion: CURRENT_DB_VERSION };
    }
    const versionStr = String(data.version).trim();
    const normalize = (v: string) => v.replace(/^v/i, '').trim();
    const isUpToDate = normalize(versionStr) === normalize(CURRENT_DB_VERSION);

    return {
      isUpToDate,
      currentVersion: versionStr,
      requiredVersion: CURRENT_DB_VERSION,
    };
  } catch (e) {
    // Non-blocking fallback: do not trigger warning banner
    return { isUpToDate: true, currentVersion: CURRENT_DB_VERSION, requiredVersion: CURRENT_DB_VERSION };
  }
}

// LocalStorage Keys
const STORAGE_KEYS = {
  CONFIG: 'taskflow_supabase_config',
  ORGANIZATIONS: 'taskflow_organizations',
  EMPLOYEES: 'taskflow_employees',
  TASKS: 'taskflow_tasks',
  WATCHERS: 'taskflow_watchers',
  CALENDAR: 'taskflow_calendar',
  EXPENSES: 'taskflow_expenses',
  PROJECTS: 'taskflow_projects',
  EXPENSE_SPLITS: 'taskflow_expense_splits',
  PROJECT_INCOMES: 'taskflow_project_incomes',
  CONTRACTORS: 'taskflow_contractors',
};

// Retrieve saved config with strict Priority Hierarchy:
// 1. Highest Priority: LOCKED_SUPABASE_URL & LOCKED_SUPABASE_KEY or custom_supabase_url & custom_supabase_anon_key
// 2. taskflow_supabase_config
// 3. Fallback: VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
const DEFAULT_SUPABASE_URL = 'https://eqxqputfjzahurjyfruu.supabase.co';
const DEFAULT_SUPABASE_KEY = 'sb_publishable_Y-SEXt2FzynKJmRLScaTTg_D5eo91Ei';

export function isRolePrivileged(role?: string | null): boolean {
  if (!role) return false;
  const normalized = role.toLowerCase().trim();
  return normalized === 'owner' || normalized === 'admin';
}

export function getSupabaseConfig(): SupabaseConfig | null {
  try {
    const userRole = (typeof window !== 'undefined')
      ? (localStorage.getItem('current_user_role') || sessionStorage.getItem('user_role'))
      : null;
    const canAccessBotTokens = isRolePrivileged(userRole);

    const lockedUrl = localStorage.getItem('LOCKED_SUPABASE_URL') || localStorage.getItem('custom_supabase_url');
    const lockedKey = localStorage.getItem('LOCKED_SUPABASE_KEY') || localStorage.getItem('custom_supabase_anon_key');
    if (lockedUrl && lockedKey) {
      const cleanUrl = cleanSupabaseUrl(lockedUrl);
      const cleanKey = cleanSupabaseKey(lockedKey);
      if (cleanUrl && cleanKey) {
        return {
          url: cleanUrl,
          anonKey: cleanKey,
          n8n_webhook_url: canAccessBotTokens ? (localStorage.getItem('n8n_webhook_url') || undefined) : undefined,
          n8n_api_key: canAccessBotTokens ? (localStorage.getItem('n8n_api_key') || undefined) : undefined
        };
      }
    }

    const data = localStorage.getItem(STORAGE_KEYS.CONFIG);
    if (data) {
      const parsed = JSON.parse(data);
      if (parsed?.url && parsed?.anonKey) {
        const cleanUrl = cleanSupabaseUrl(parsed.url);
        const cleanKey = cleanSupabaseKey(parsed.anonKey);
        if (cleanUrl && cleanKey) {
          return {
            ...parsed,
            url: cleanUrl,
            anonKey: cleanKey,
            n8n_webhook_url: canAccessBotTokens ? parsed.n8n_webhook_url : undefined,
            n8n_api_key: canAccessBotTokens ? parsed.n8n_api_key : undefined,
            telegram_bot_token: canAccessBotTokens ? (parsed.telegram_bot_token || localStorage.getItem('telegram_bot_token') || undefined) : undefined,
            telegram_notify_tasks: parsed.telegram_notify_tasks !== undefined ? parsed.telegram_notify_tasks : (localStorage.getItem('telegram_notify_tasks') !== 'false'),
            telegram_notify_meetings: parsed.telegram_notify_meetings !== undefined ? parsed.telegram_notify_meetings : (localStorage.getItem('telegram_notify_meetings') !== 'false'),
            telegram_admin_chat_id: parsed.telegram_admin_chat_id || localStorage.getItem('telegram_admin_chat_id') || undefined
          };
        }
      }
    }
  } catch (e) {
    console.error('Failed to parse Supabase config', e);
  }

  const envUrl = (import.meta as any).env?.VITE_SUPABASE_URL;
  const envKey = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY;
  if (envUrl && envKey) {
    const cleanUrl = cleanSupabaseUrl(envUrl);
    const cleanKey = cleanSupabaseKey(envKey);
    if (cleanUrl && cleanKey) {
      return { 
        url: cleanUrl, 
        anonKey: cleanKey,
        telegram_bot_token: localStorage.getItem('telegram_bot_token') || undefined,
        telegram_notify_tasks: localStorage.getItem('telegram_notify_tasks') !== 'false',
        telegram_notify_meetings: localStorage.getItem('telegram_notify_meetings') !== 'false',
        telegram_admin_chat_id: localStorage.getItem('telegram_admin_chat_id') || undefined
      };
    }
  }

  return { 
    url: DEFAULT_SUPABASE_URL, 
    anonKey: DEFAULT_SUPABASE_KEY,
    telegram_bot_token: typeof window !== 'undefined' ? (localStorage.getItem('telegram_bot_token') || undefined) : undefined,
    telegram_notify_tasks: typeof window !== 'undefined' ? (localStorage.getItem('telegram_notify_tasks') !== 'false') : true,
    telegram_notify_meetings: typeof window !== 'undefined' ? (localStorage.getItem('telegram_notify_meetings') !== 'false') : true,
    telegram_admin_chat_id: typeof window !== 'undefined' ? (localStorage.getItem('telegram_admin_chat_id') || undefined) : undefined
  };
}

// Save Supabase config and dynamically reset client singleton cache (Hot-Reload)
export function saveSupabaseConfig(config: SupabaseConfig | null) {
  resetSupabaseClientCache();

  if (config && config.url && config.anonKey) {
    const cleanUrl = cleanSupabaseUrl(config.url);
    const cleanKey = cleanSupabaseKey(config.anonKey);
    const cleanedConfig = { ...config, url: cleanUrl, anonKey: cleanKey };

    localStorage.setItem('LOCKED_SUPABASE_URL', cleanUrl);
    localStorage.setItem('LOCKED_SUPABASE_KEY', cleanKey);
    localStorage.setItem('custom_supabase_url', cleanUrl);
    localStorage.setItem('custom_supabase_anon_key', cleanKey);
    localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(cleanedConfig));

    if (config.n8n_webhook_url !== undefined) {
      localStorage.setItem('n8n_webhook_url', config.n8n_webhook_url);
    }
    if (config.n8n_api_key !== undefined) {
      localStorage.setItem('n8n_api_key', config.n8n_api_key);
    }
    if (config.telegram_bot_token !== undefined) {
      localStorage.setItem('telegram_bot_token', config.telegram_bot_token);
    }
    if (config.telegram_notify_tasks !== undefined) {
      localStorage.setItem('telegram_notify_tasks', String(config.telegram_notify_tasks));
    }
    if (config.telegram_notify_meetings !== undefined) {
      localStorage.setItem('telegram_notify_meetings', String(config.telegram_notify_meetings));
    }
    if (config.telegram_admin_chat_id !== undefined) {
      localStorage.setItem('telegram_admin_chat_id', config.telegram_admin_chat_id);
    }

    // Sync with Telegram WebApp CloudStorage (only if Bot API 6.9+ is supported)
    safeSetTelegramCloudStorage('LOCKED_SUPABASE_URL', cleanUrl);
    safeSetTelegramCloudStorage('LOCKED_SUPABASE_KEY', cleanKey);
    safeSetTelegramCloudStorage('custom_supabase_url', cleanUrl);
    safeSetTelegramCloudStorage('custom_supabase_anon_key', cleanKey);
    safeSetTelegramCloudStorage(STORAGE_KEYS.CONFIG, JSON.stringify(cleanedConfig));
  } else {
    localStorage.removeItem('LOCKED_SUPABASE_URL');
    localStorage.removeItem('LOCKED_SUPABASE_KEY');
    localStorage.removeItem('custom_supabase_url');
    localStorage.removeItem('custom_supabase_anon_key');
    localStorage.removeItem(STORAGE_KEYS.CONFIG);

    safeRemoveTelegramCloudStorage('LOCKED_SUPABASE_URL');
    safeRemoveTelegramCloudStorage('LOCKED_SUPABASE_KEY');
    safeRemoveTelegramCloudStorage('custom_supabase_url');
    safeRemoveTelegramCloudStorage('custom_supabase_anon_key');
    safeRemoveTelegramCloudStorage(STORAGE_KEYS.CONFIG);
  }

  // Sync database config with central backend so mobile and desktop devices automatically share the same database
  try {
    fetch('/api/db-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config || {})
    }).catch(err => console.debug('Failed to sync db config with server:', err));
  } catch (e) {
    console.debug('Failed to sync db config with server:', e);
  }
}

// Helper to retrieve cached Supabase Client Singleton and token helpers
export { getSupabaseClient, setSupabaseAccessToken, getSupabaseAccessToken };

// UUID Helper
export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

// Test Connection Helper with Diagnostic Checks
export async function testSupabaseConnection(url: string, anonKey: string): Promise<{
  success: boolean;
  message: string;
  tablesExist?: boolean;
  isEmpty?: boolean;
  counts?: { profiles: number; tasks: number; projects: number; organizations: number; expenses: number };
}> {
  const cleanUrl = cleanSupabaseUrl(url);
  const cleanKey = cleanSupabaseKey(anonKey);

  if (!cleanUrl || !cleanKey) {
    return { success: false, message: 'Укажите корректный URL (например https://xyz.supabase.co) и Anon Key.' };
  }

  try {
    const client = getSupabaseClientDirect(cleanUrl, cleanKey);
    if (!client) {
      return { success: false, message: 'Не удалось инициализировать клиент Supabase. Проверьте формат URL.' };
    }

    // Test profiles table query (using wildcard to support both profile_id and id schemas)
    const { data: profData, error: pError } = await client.from('profiles').select('*').limit(10);
    
    // Check missing table error
    if (pError && (pError.message?.includes('relation') || pError.message?.includes('does not exist') || pError.code === '42P01')) {
      return {
        success: true,
        tablesExist: false,
        isEmpty: true,
        message: '⚠️ Подключение к Supabase есть, но таблицы ещё не созданы. Нажмите на вкладку "SQL Скрипт", чтобы скопировать структуру таблиц!'
      };
    }

    if (pError && pError.code !== '42703') {
      const errMsg = pError.message || String(pError);
      if (errMsg.includes('Forbidden use of secret API key') || errMsg.includes('secret API key') || errMsg.includes('service_role')) {
        return {
          success: false,
          message: '❌ Вы скопировали СЕКРЕТНЫЙ ключ (service_role)! В браузере разрешено использовать только публичный (anon / public) ключ. Зайдите в Supabase -> Project Settings -> API и скопируйте ключ "anon" (public).'
        };
      }
      if (errMsg.includes('JWT') || errMsg.includes('apiKey') || pError.code === 'PGRST301' || pError.hint?.includes('apiKey')) {
        return { success: false, message: '❌ Ошибка авторизации: неверный Supabase Anon Key. Проверьте скопированный ключ в Project Settings -> API.' };
      }
      return { success: false, message: `Ошибка доступа к Supabase (${pError.code || 'RLS'}): ${errMsg}` };
    }

    // Check row counts for key tables (safely ignore 42703 column issues)
    const { data: taskData } = await client.from('tasks').select('id').limit(10);
    const { data: projData } = await client.from('projects').select('*').limit(10);
    const { data: orgData } = await client.from('organizations').select('*').limit(10);
    const { data: expData } = await client.from('expenses').select('*').limit(10);

    const counts = {
      profiles: profData ? profData.length : 0,
      tasks: taskData ? taskData.length : 0,
      projects: projData ? projData.length : 0,
      organizations: orgData ? orgData.length : 0,
      expenses: expData ? expData.length : 0,
    };

    const totalItems = counts.profiles + counts.tasks + counts.projects + counts.organizations + counts.expenses;
    const isEmpty = totalItems === 0;

    if (isEmpty) {
      return {
        success: true,
        tablesExist: true,
        isEmpty: true,
        counts,
        message: '✅ Подключение успешно! База данных готова и подключена. Вы можете внести стартовые данные в 1 клик.'
      };
    }

    return {
      success: true,
      tablesExist: true,
      isEmpty: false,
      counts,
      message: `✅ Успешное подключение к вашей БД Supabase! В базе найдены: профили (${counts.profiles}), задачи (${counts.tasks}), проекты (${counts.projects}).`
    };
  } catch (e: any) {
    const errStr = e?.message || String(e);
    if (errStr.includes('Forbidden use of secret API key') || errStr.includes('secret API key') || errStr.includes('service_role')) {
      return {
        success: false,
        message: '❌ Ошибка: вы скопировали секретный ключ (service_role)! В приложениях разрешён ТОЛЬКО ключ anon (public). Перейдите в Supabase -> Project Settings -> API и скопируйте ключ anon.'
      };
    }
    if (errStr.includes('Failed to fetch') || errStr.includes('NetworkError') || errStr.includes('Fetch')) {
      return {
        success: false,
        message: '❌ Не удалось достучаться до сервера Supabase (Failed to fetch). Проверьте: 1) Точность URL; 2) Не поставлен ли проект Supabase на паузу (Paused).'
      };
    }
    return { success: false, message: `Ошибка подключения: ${errStr}` };
  }
}

// Function to seed/migrate data to a newly connected Supabase database
export async function seedInitialDataToSupabase(
  config: SupabaseConfig,
  customData?: {
    organizations?: Organization[];
    employees?: Employee[];
    projects?: Project[];
    tasks?: Task[];
    expenses?: Expense[];
  }
): Promise<{ success: boolean; message: string }> {
  const client = getSupabaseClientDirect(config.url, config.anonKey);
  if (!client) return { success: false, message: 'Не удалось инициализировать Supabase клиент.' };

  const isUuid = (val?: string) => Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

  try {
    // 1. Prepare data
    const orgsToInsert = (customData?.organizations && customData.organizations.length > 0)
      ? customData.organizations
      : (localOrganizations.length > 0 ? localOrganizations : [
          {
            id: generateUuid(),
            name: 'Главная организация',
            invite_code: 'MAIN2026',
            admin_tg: 'admin',
            created_at: new Date().toISOString()
          }
        ]);

    const empsToInsert = (customData?.employees && customData.employees.length > 0)
      ? customData.employees
      : localEmployees;

    const projectsToInsert = (customData?.projects && customData.projects.length > 0)
      ? customData.projects
      : (localProjects.length > 0 ? localProjects : [
          {
            id: generateUuid(),
            name: 'Строительство объекта А',
            description: 'Основной строительный проект компании',
            color: '#3b82f6',
            category: 'construction',
            budget: 5000000,
            status: 'active',
            documents: [],
            contacts: [],
            created_at: new Date().toISOString()
          }
        ]);

    // Insert Organizations
    const orgIdMap: Record<string, string> = {};
    for (const org of orgsToInsert) {
      const validOrgId = isUuid(org.id) ? org.id : generateUuid();
      orgIdMap[org.id] = validOrgId;
      await client.from('organizations').upsert([
        {
          organization_id: validOrgId,
          name: org.name,
          invite_code: org.invite_code || 'JOIN123',
          admin_tg: org.admin_tg || 'admin'
        }
      ]);
    }

    // Insert Profiles (Employees)
    const empIdMap: Record<string, string> = {};
    for (const emp of empsToInsert) {
      const validProfileId = isUuid(emp.id) ? emp.id : generateUuid();
      empIdMap[emp.id] = validProfileId;
      await client.from('profiles').upsert([
        {
          profile_id: validProfileId,
          name: emp.full_name,
          role: emp.role || 'user',
          telegram_id: emp.tg_id || null,
          tg_username: emp.tg_username || null,
          is_approved: true,
          updated_at: new Date().toISOString()
        }
      ]);
    }

    // Insert Projects
    const projIdMap: Record<string, string> = {};
    for (const projItem of projectsToInsert) {
      const proj = projItem as any;
      const validProjId = isUuid(proj.id) ? proj.id : generateUuid();
      projIdMap[proj.id] = validProjId;
      const validOrgId = proj.organization_id && orgIdMap[proj.organization_id] 
        ? orgIdMap[proj.organization_id] 
        : (Object.values(orgIdMap)[0] || null);

      await client.from('projects').upsert([
        {
          id: validProjId,
          organization_id: validOrgId,
          name: proj.name,
          description: proj.description || '',
          color: proj.color || '#3b82f6',
          category: proj.category || 'general',
          budget: proj.budget || 0,
          status: proj.status || 'active',
          documents: proj.documents || [],
          contacts: proj.contacts || []
        }
      ]);
    }

    // Insert Tasks
    const tasksToInsert = (customData?.tasks && customData.tasks.length > 0)
      ? customData.tasks
      : (localTasks.length > 0 ? localTasks : [
          {
            id: generateUuid(),
            title: 'Добро пожаловать в TaskFlow',
            description: 'Единая база данных Supabase успешно подключена и заполнена начальными данными!',
            status: 'todo' as TaskStatus,
            priority: 'high' as TaskPriority,
            created_at: new Date().toISOString()
          }
        ]);

    for (const tskItem of tasksToInsert) {
      const tsk = tskItem as any;
      const validTaskId = isUuid(tsk.id) ? tsk.id : generateUuid();
      const validOrgId = tsk.organization_id && orgIdMap[tsk.organization_id] ? orgIdMap[tsk.organization_id] : (Object.values(orgIdMap)[0] || null);
      const validProjId = tsk.project_id && projIdMap[tsk.project_id] ? projIdMap[tsk.project_id] : (Object.values(projIdMap)[0] || null);
      const validAssignee = tsk.assigned_to && empIdMap[tsk.assigned_to] ? empIdMap[tsk.assigned_to] : (isUuid(tsk.assigned_to) ? tsk.assigned_to : null);

      await client.from('tasks').upsert([
        {
          id: validTaskId,
          organization_id: validOrgId,
          project_id: validProjId,
          project_name: tsk.project_name || null,
          title: tsk.title,
          description: tsk.description || '',
          status: tsk.status || 'todo',
          priority: tsk.priority || 'medium',
          assignee_id: validAssignee,
          due_date: tsk.due_date || null,
          google_doc_url: tsk.google_doc_url || null,
          attachments: tsk.attachments || []
        }
      ]);
    }

    // Insert Expenses
    const expToInsert = (customData?.expenses && customData.expenses.length > 0)
      ? customData.expenses
      : localExpenses;

    for (const exp of expToInsert) {
      const validExpId = isUuid(exp.id) ? exp.id : generateUuid();
      const validOrgId = exp.organization_id && orgIdMap[exp.organization_id] ? orgIdMap[exp.organization_id] : (Object.values(orgIdMap)[0] || null);
      const validProjId = exp.project_id && projIdMap[exp.project_id] ? projIdMap[exp.project_id] : (Object.values(projIdMap)[0] || null);

      await client.from('expenses').upsert([
        {
          id: validExpId,
          organization_id: validOrgId,
          project_id: validProjId,
          linked_project_name: exp.linked_project_name || null,
          title: exp.title,
          amount: Number(exp.amount) || 0,
          category: exp.category || 'materials',
          payment_type: exp.payment_type || 'company',
          reimbursement_status: exp.reimbursement_status || 'pending',
          status: exp.status || 'unallocated',
          receipt_url: exp.receipt_url || null,
          receipt_name: exp.receipt_name || null,
          notes: exp.notes || null,
          date: exp.date || new Date().toISOString().split('T')[0]
        }
      ]);
    }

    return {
      success: true,
      message: 'Данные успешно занесены в вашу единую базу данных Supabase!'
    };
  } catch (e: any) {
    console.error('Error seeding data to Supabase:', e);
    return {
      success: false,
      message: `Ошибка занесения данных: ${e?.message || e}`
    };
  }
}

// Fallback arrays
let localOrganizations: Organization[] = [];
let localEmployees: Employee[] = [];
let localTasks: Task[] = [];
let localWatchers: TaskWatcher[] = [];
let localCalendarPlans: CalendarPlan[] = [];
let localExpenses: Expense[] = [];
let localProjects: Project[] = [];
let localExpenseSplits: ExpenseSplit[] = [];
let localProjectIncomes: ProjectIncome[] = [];
let localContractors: Contractor[] = [];

function loadFromLocalStorage() {
  try {
    // Orgs
    const orgData = localStorage.getItem(STORAGE_KEYS.ORGANIZATIONS);
    if (orgData) {
      localOrganizations = JSON.parse(orgData);
    } else {
      localOrganizations = [...DEFAULT_ORGANIZATIONS];
      localStorage.setItem(STORAGE_KEYS.ORGANIZATIONS, JSON.stringify(localOrganizations));
    }

    // Projects
    const projData = localStorage.getItem(STORAGE_KEYS.PROJECTS);
    if (projData) {
      localProjects = JSON.parse(projData);
    } else {
      localProjects = [...DEFAULT_PROJECTS];
      localStorage.setItem(STORAGE_KEYS.PROJECTS, JSON.stringify(localProjects));
    }

    // Employees
    const empData = localStorage.getItem(STORAGE_KEYS.EMPLOYEES);
    if (empData) {
      localEmployees = JSON.parse(empData);
    } else {
      localEmployees = [...DEFAULT_EMPLOYEES];
      localStorage.setItem(STORAGE_KEYS.EMPLOYEES, JSON.stringify(localEmployees));
    }

    // Tasks
    const taskData = localStorage.getItem(STORAGE_KEYS.TASKS);
    if (taskData) {
      localTasks = JSON.parse(taskData);
    } else {
      localTasks = [...DEFAULT_TASKS];
      localStorage.setItem(STORAGE_KEYS.TASKS, JSON.stringify(localTasks));
    }

    // Watchers
    const watchData = localStorage.getItem(STORAGE_KEYS.WATCHERS);
    if (watchData) {
      localWatchers = JSON.parse(watchData);
    } else {
      localWatchers = [...DEFAULT_WATCHERS];
      localStorage.setItem(STORAGE_KEYS.WATCHERS, JSON.stringify(localWatchers));
    }

    // Calendar
    const calData = localStorage.getItem(STORAGE_KEYS.CALENDAR);
    if (calData) {
      localCalendarPlans = JSON.parse(calData);
    } else {
      localCalendarPlans = [...DEFAULT_CALENDAR_PLANS];
      localStorage.setItem(STORAGE_KEYS.CALENDAR, JSON.stringify(localCalendarPlans));
    }

    // Expenses
    const expData = localStorage.getItem(STORAGE_KEYS.EXPENSES);
    if (expData) {
      localExpenses = JSON.parse(expData);
    } else {
      localExpenses = [...DEFAULT_EXPENSES];
      localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(localExpenses));
    }

    // Expense Splits
    const splitsData = localStorage.getItem(STORAGE_KEYS.EXPENSE_SPLITS);
    if (splitsData) {
      localExpenseSplits = JSON.parse(splitsData);
    } else {
      localExpenseSplits = [...DEFAULT_EXPENSE_SPLITS];
      localStorage.setItem(STORAGE_KEYS.EXPENSE_SPLITS, JSON.stringify(localExpenseSplits));
    }

    // Project Incomes
    const incData = localStorage.getItem(STORAGE_KEYS.PROJECT_INCOMES);
    if (incData) {
      localProjectIncomes = JSON.parse(incData);
    } else {
      localProjectIncomes = [...DEFAULT_PROJECT_INCOMES];
      localStorage.setItem(STORAGE_KEYS.PROJECT_INCOMES, JSON.stringify(localProjectIncomes));
    }

    // Contractors
    const cntData = localStorage.getItem(STORAGE_KEYS.CONTRACTORS);
    if (cntData) {
      localContractors = JSON.parse(cntData);
    } else {
      localContractors = [...DEFAULT_CONTRACTORS];
      localStorage.setItem(STORAGE_KEYS.CONTRACTORS, JSON.stringify(localContractors));
    }

  } catch (e) {
    console.error('Failed to load mock data from localStorage', e);
    localOrganizations = [...DEFAULT_ORGANIZATIONS];
    localProjects = [...DEFAULT_PROJECTS];
    localEmployees = [...DEFAULT_EMPLOYEES];
    localTasks = [...DEFAULT_TASKS];
    localWatchers = [...DEFAULT_WATCHERS];
    localCalendarPlans = [...DEFAULT_CALENDAR_PLANS];
    localExpenses = [...DEFAULT_EXPENSES];
    localExpenseSplits = [...DEFAULT_EXPENSE_SPLITS];
    localProjectIncomes = [...DEFAULT_PROJECT_INCOMES];
    localContractors = [...DEFAULT_CONTRACTORS];
  }
}

loadFromLocalStorage();

function saveToLocalStorage() {
  try {
    localStorage.setItem(STORAGE_KEYS.ORGANIZATIONS, JSON.stringify(localOrganizations));
    localStorage.setItem(STORAGE_KEYS.PROJECTS, JSON.stringify(localProjects));
    localStorage.setItem(STORAGE_KEYS.EMPLOYEES, JSON.stringify(localEmployees));
    localStorage.setItem(STORAGE_KEYS.TASKS, JSON.stringify(localTasks));
    localStorage.setItem(STORAGE_KEYS.WATCHERS, JSON.stringify(localWatchers));
    localStorage.setItem(STORAGE_KEYS.CALENDAR, JSON.stringify(localCalendarPlans));
    localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(localExpenses));
    localStorage.setItem(STORAGE_KEYS.EXPENSE_SPLITS, JSON.stringify(localExpenseSplits));
    localStorage.setItem(STORAGE_KEYS.PROJECT_INCOMES, JSON.stringify(localProjectIncomes));
    localStorage.setItem(STORAGE_KEYS.CONTRACTORS, JSON.stringify(localContractors));
  } catch (e) {
    console.error('Failed to save data to localStorage', e);
  }
}

// --- API METHODS ---

// 1. ORGANIZATIONS
export async function fetchOrganizations(config: SupabaseConfig | null, profileId?: string): Promise<Organization[]> {
  const client = getSupabaseClient(config);
  if (!client) return [...localOrganizations];
  try {
    if (profileId) {
      // Query profile_organizations to get user's linked companies
      const { data: userOrgs, error: poError } = await client
        .from('profile_organizations')
        .select('organization_id, user_role, organizations(*)')
        .eq('profile_id', profileId);

      if (!poError && userOrgs && userOrgs.length > 0) {
        const orgs = userOrgs
          .map((item: any) => item.organizations)
          .filter(Boolean)
          .map((row: any, idx: number) => ({
            id: row.organization_id || row.id || `org_fetched_${idx}_${Date.now()}`,
            name: row.name,
            invite_code: row.invite_code,
            admin_tg: row.admin_tg,
            created_at: row.created_at
          }));
        if (orgs.length > 0) return orgs;
      }
    }

    const { data, error } = await client.from('organizations').select('*').order('created_at', { ascending: false });
    if (error || !data) {
      console.warn('[Supabase fetchOrganizations error]', error);
      return [];
    }
    return (data as any[]).map((row, idx) => ({
      id: row.organization_id || row.id || `org_fetched_${idx}_${Date.now()}`,
      name: row.name,
      invite_code: row.invite_code,
      admin_tg: row.admin_tg,
      created_at: row.created_at
    }));
  } catch (e) {
    console.warn('[Supabase fetchOrganizations exception]', e);
    return [];
  }
}

export async function addOrganization(config: SupabaseConfig | null, org: Omit<Organization, 'id' | 'created_at'>): Promise<Organization> {
  const client = getSupabaseClient(config);
  const localId = `org_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  const newOrg: Organization = {
    ...org,
    id: localId,
    created_at: new Date().toISOString(),
  };

  if (client) {
    try {
      const { data, error } = await client.from('organizations').insert([org]).select().single();
      if (!error && data) {
        const row = data as any;
        return {
          id: row.organization_id || row.id || localId,
          name: row.name,
          invite_code: row.invite_code,
          admin_tg: row.admin_tg,
          created_at: row.created_at
        };
      }
    } catch (e) {
      console.error(e);
    }
  }

  localOrganizations.unshift(newOrg);
  saveToLocalStorage();
  return newOrg;
}

export async function deleteOrganizationInDB(config: SupabaseConfig | null, id: string): Promise<boolean> {
  const client = getSupabaseClient(config);
  if (client) {
    try {
      const { error } = await client.from('organizations').delete().eq('organization_id', id);
      if (!error) return true;
    } catch (e) {
      console.error(e);
    }
  }
  localOrganizations = localOrganizations.filter(o => o.id !== id);
  saveToLocalStorage();
  return true;
}

// 1.5. PROJECTS
export { getProjectOwnerId } from '../types';

export async function fetchProjects(
  config: SupabaseConfig | null,
  currentUserId?: string,
  userRole?: string
): Promise<Project[]> {
  const client = getSupabaseClient(config);

  // 1. Определение текущего пользователя
  let effectiveUserId = currentUserId;
  if (!effectiveUserId && typeof window !== 'undefined') {
    try {
      effectiveUserId = localStorage.getItem('current_profile_id') 
        || localStorage.getItem('currentEmployeeId') 
        || sessionStorage.getItem('profile_id') 
        || undefined;
    } catch {}
  }

  // 2. Определение роли текущего пользователя
  let effectiveRole = userRole;
  if (!effectiveRole && typeof window !== 'undefined') {
    try {
      effectiveRole = sessionStorage.getItem('user_role') 
        || localStorage.getItem('user_role') 
        || undefined;
    } catch {}
  }

  // Локальный режим (без Supabase клиента)
  if (!client) {
    if (!effectiveRole && effectiveUserId) {
      const localEmp = localEmployees.find(e => e.id === effectiveUserId);
      if (localEmp?.role) {
        effectiveRole = localEmp.role;
      }
    }
    const isOwnerOrAdmin = effectiveRole === 'owner' || effectiveRole === 'admin';
    let filtered = [...localProjects];
    if (isOwnerOrAdmin) {
      filtered = filtered.filter(p => !p.status || p.status === 'active');
    } else if (effectiveUserId) {
      filtered = filtered.filter(p => {
        const isMember = Array.isArray(p.member_ids) && p.member_ids.includes(effectiveUserId!);
        const isActive = !p.status || p.status === 'active';
        return isMember && isActive;
      });
    } else {
      filtered = filtered.filter(p => !p.status || p.status === 'active');
    }
    return filtered;
  }

  try {
    // Если роль еще не определена, запрашиваем актуальную роль из таблицы profiles
    if (!effectiveRole && effectiveUserId) {
      try {
        const { data: profData } = await client
          .from('profiles')
          .select('role')
          .eq('profile_id', effectiveUserId)
          .maybeSingle();
        if (profData?.role) {
          effectiveRole = profData.role;
        }
      } catch (err) {
        console.warn('[fetchProjects profiles role lookup warning]', err);
      }
    }

    // Дополнительная проверка роли в profile_organizations
    if (!effectiveRole && effectiveUserId) {
      try {
        const { data: poData } = await client
          .from('profile_organizations')
          .select('user_role')
          .eq('profile_id', effectiveUserId)
          .limit(1);
        if (poData && poData.length > 0 && poData[0].user_role) {
          effectiveRole = poData[0].user_role;
        }
      } catch (err) {
        console.warn('[fetchProjects profile_organizations role lookup warning]', err);
      }
    }

    const { data, error } = await client.from('projects').select('*').order('created_at', { ascending: false });
    if (error || !data || data.length === 0) {
      console.warn('[Supabase fetchProjects notice: reconstructing projects from tasks & cache]', error?.message || error);
      
      // 1. Read existing cached projects from localStorage
      let cachedProjects: Project[] = [];
      try {
        const cached = localStorage.getItem('taskflow_projects');
        if (cached) {
          cachedProjects = JSON.parse(cached);
        }
      } catch (_) {}

      const projectsMap = new Map<string, Project>();
      cachedProjects.forEach(cp => {
        if (cp.id) projectsMap.set(cp.id, cp);
      });

      // 2. Query tasks to extract real active projects bound to tasks in Supabase
      try {
        const { data: tasksData } = await client
          .from('tasks')
          .select('project_id, project_name, organization_id')
          .not('project_id', 'is', null);

        if (tasksData && Array.isArray(tasksData)) {
          tasksData.forEach((t: any) => {
            if (t.project_id && t.project_name) {
              const existing = projectsMap.get(t.project_id);
              if (!existing) {
                const color = t.project_name.toLowerCase().includes('хмаренск') 
                  ? '#f59e0b' 
                  : t.project_name.toLowerCase().includes('прайс') 
                    ? '#3b82f6' 
                    : '#10b981';
                projectsMap.set(t.project_id, {
                  id: t.project_id,
                  organization_id: t.organization_id || undefined,
                  name: t.project_name,
                  description: `Объект: ${t.project_name}`,
                  color,
                  category: 'construction',
                  budget: 1500000,
                  status: 'active',
                  documents: [
                    {
                      id: `doc_${t.project_id}_1`,
                      title: `Смета_${t.project_name}.pdf`,
                      file_name: `Смета_${t.project_name}.pdf`,
                      url: 'https://docs.google.com',
                      type: 'smeta',
                      created_at: new Date().toISOString()
                    }
                  ],
                  contacts: [],
                  member_ids: [],
                  created_at: new Date().toISOString()
                });
              } else if (!existing.name || existing.name === 'Проект') {
                existing.name = t.project_name;
              }
            }
          });
        }
      } catch (tErr) {
        console.warn('[fetchProjects tasks extraction notice]', tErr);
      }

      // If still empty, supply local default projects
      if (projectsMap.size === 0 && localProjects.length > 0) {
        localProjects.forEach(lp => projectsMap.set(lp.id, lp));
      }

      const reconstructed = Array.from(projectsMap.values());
      try {
        localStorage.setItem('taskflow_projects', JSON.stringify(reconstructed));
      } catch (_) {}

      // Filter by user role/membership
      const isOwnerOrAdmin = effectiveRole === 'owner' || effectiveRole === 'admin';
      if (isOwnerOrAdmin) {
        return reconstructed.filter(p => !p.status || p.status === 'active');
      } else if (effectiveUserId) {
        return reconstructed.filter(p => {
          const hasNoRestrictions = !p.member_ids || p.member_ids.length === 0;
          const isMember = hasNoRestrictions || (Array.isArray(p.member_ids) && p.member_ids.includes(effectiveUserId!));
          return isMember && (!p.status || p.status === 'active');
        });
      }
      return reconstructed.filter(p => !p.status || p.status === 'active');
    }

    let projectsList: Project[] = (data as any[]).map(row => ({
      id: row.id,
      organization_id: row.organization_id || undefined,
      name: row.name || '',
      description: row.description || '',
      color: row.color || '#3b82f6',
      category: row.category || 'general',
      budget: row.budget !== undefined && row.budget !== null ? Number(row.budget) : undefined,
      status: row.status || 'active',
      documents: Array.isArray(row.documents) ? row.documents : [],
      contacts: Array.isArray(row.contacts) ? row.contacts : [],
      member_ids: [],
      start_date: row.start_date || undefined,
      target_date: row.target_date || undefined,
      created_at: row.created_at || new Date().toISOString()
    }));

    // Populate member_ids from project_members table
    const userProjectIds = new Set<string>();
    try {
      const { data: membersData, error: mError } = await client
        .from('project_members')
        .select('project_id, profile_id');
      
      if (!mError && membersData && Array.isArray(membersData)) {
        const membersByProj = new Map<string, string[]>();
        membersData.forEach((m: any) => {
          const pId = m.project_id;
          const uId = m.profile_id;
          if (pId && uId) {
            if (!membersByProj.has(pId)) {
              membersByProj.set(pId, []);
            }
            membersByProj.get(pId)!.push(uId);
            if (effectiveUserId && uId === effectiveUserId) {
              userProjectIds.add(pId);
            }
          }
        });
        projectsList.forEach(p => {
          p.member_ids = membersByProj.get(p.id) || [];
        });
      }
    } catch (memErr) {
      console.warn('[Supabase fetchProjects project_members fetch warning]', memErr);
    }

    // Фильтрация списка проектов по правам доступа текущего пользователя:
    // 1. Если пользователь Владелец/Администратор (role === 'owner' или role === 'admin'):
    //    выводим ВСЕ активные проекты.
    // 2. Если обычный сотрудник:
    //    загружаем и выводим ТОЛЬКО те проекты, где он является участником (projects.id присутствует в project_members для profile_id === currentUserId).
    const isOwnerOrAdmin = effectiveRole === 'owner' || effectiveRole === 'admin';

    if (isOwnerOrAdmin) {
      projectsList = projectsList.filter(p => !p.status || p.status === 'active');
    } else if (effectiveUserId) {
      projectsList = projectsList.filter(p => {
        const isMember = (Array.isArray(p.member_ids) && p.member_ids.includes(effectiveUserId!)) || userProjectIds.has(p.id);
        const isActive = !p.status || p.status === 'active';
        return isMember && isActive;
      });
    } else {
      projectsList = projectsList.filter(p => !p.status || p.status === 'active');
    }

    return projectsList;
  } catch (e) {
    console.warn('[Supabase fetchProjects exception]', e);
    return [];
  }
}

export function showAppNotification(type: 'success' | 'error', text: string) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('app:notification', { detail: { type, text } }));
  }
}

export async function addProject(
  config: SupabaseConfig | null, 
  project: Omit<Project, 'id' | 'created_at'>,
  creatorProfileId?: string
): Promise<Project | null> {
  const client = getSupabaseClient(config);
  const activeProfileId = creatorProfileId || localStorage.getItem('current_profile_id') || localStorage.getItem('currentEmployeeId') || undefined;

  if (client) {
    const { member_ids, ...rawFields } = project as any;
    const activeOrganizationId = rawFields.organization_id;

    if (!activeOrganizationId) {
      alert('Ошибка: не указана организация (organization_id) для проекта.');
      console.error('[Supabase addProject] Missing activeOrganizationId');
      return null;
    }

    const projectPayload = {
      organization_id: activeOrganizationId,
      name: rawFields.name || '',
      description: rawFields.description || '',
      budget: rawFields.budget ? Number(rawFields.budget) : 0,
      status: rawFields.status || 'active',
      color: rawFields.color || '#3b82f6',
      category: rawFields.category || 'general',
      start_date: rawFields.start_date || null,
      target_date: rawFields.target_date || null,
    };

    const { data: newProject, error: projectError } = await client
      .from('projects')
      .insert([projectPayload])
      .select()
      .single();

    if (projectError || !newProject) {
      console.warn('[Supabase addProject warning, falling back to local storage]:', projectError);
      const fallbackId = generateUuid();
      const fallbackProject: Project = {
        ...project,
        id: fallbackId,
        organization_id: activeOrganizationId,
        documents: [],
        contacts: [],
        member_ids: Array.from(new Set([activeProfileId, ...(member_ids || [])].filter(Boolean))) as string[],
        created_at: new Date().toISOString()
      };
      localProjects.unshift(fallbackProject);
      try {
        const cached = localStorage.getItem('taskflow_projects');
        const list = cached ? JSON.parse(cached) : [];
        localStorage.setItem('taskflow_projects', JSON.stringify([fallbackProject, ...list.filter((p: any) => p.id !== fallbackId)]));
      } catch (_) {}
      showAppNotification('success', `Проект «${fallbackProject.name}» успешно создан`);
      return fallbackProject;
    }

    // Автоматическое добавление создателя в project_members
    if (activeProfileId) {
      const { error: memberError } = await client
        .from('project_members')
        .insert([{
          project_id: newProject.id,
          profile_id: activeProfileId,
          added_by: activeProfileId,
          can_view_expenses: true
        }]);

      if (memberError) {
        alert(`Ошибка добавления участника: ${memberError.message}`);
        console.error('[project_members insert creator error]', memberError);
      }
    }

    // Добавление дополнительных выбранных участников
    if (Array.isArray(member_ids) && member_ids.length > 0) {
      for (const extraId of member_ids) {
        if (extraId && extraId !== activeProfileId) {
          const { error: extraMemberError } = await client
            .from('project_members')
            .insert([{
              project_id: newProject.id,
              profile_id: extraId,
              added_by: activeProfileId || undefined,
              can_view_expenses: false
            }]);
          if (extraMemberError) {
            console.error('[project_members insert extra member error]', extraMemberError);
          }
        }
      }
    }

    const combinedMembers = Array.from(new Set([activeProfileId, ...(member_ids || [])].filter(Boolean))) as string[];
    return {
      ...newProject,
      member_ids: combinedMembers
    } as Project;
  }

  // Fallback for offline/local mode only if no Supabase client is configured
  const localId = `proj_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  const newProj: Project = {
    ...project,
    id: localId,
    member_ids: Array.from(new Set([activeProfileId, ...(project.member_ids || [])].filter(Boolean))) as string[],
    created_at: new Date().toISOString(),
  };
  localProjects.unshift(newProj);
  saveToLocalStorage();
  return newProj;
}

export async function updateProjectInDB(config: SupabaseConfig | null, id: string, updates: Partial<Project>): Promise<Project | null> {
  const client = getSupabaseClient(config);
  let updatedProject: Project | null = null;
  if (client) {
    try {
      const { member_ids, ...cleanUpdates } = updates as any;
      const { data, error } = await client.from('projects').update(cleanUpdates).eq('id', id).select().single();
      if (!error && data) {
        updatedProject = data as Project;
      }
    } catch (e) {
      console.warn('[Supabase updateProjectInDB notice]:', e);
    }
  }

  // Update in localStorage
  try {
    const cached = localStorage.getItem('taskflow_projects');
    if (cached) {
      const list: Project[] = JSON.parse(cached);
      const pIdx = list.findIndex(p => p.id === id);
      if (pIdx !== -1) {
        list[pIdx] = { ...list[pIdx], ...updates };
        localStorage.setItem('taskflow_projects', JSON.stringify(list));
        if (!updatedProject) updatedProject = list[pIdx];
      }
    }
  } catch (_) {}

  const idx = localProjects.findIndex(p => p.id === id);
  if (idx !== -1) {
    localProjects[idx] = { ...localProjects[idx], ...updates };
    saveToLocalStorage();
    return localProjects[idx];
  }
  return updatedProject;
}

export async function deleteProjectInDB(config: SupabaseConfig | null, id: string): Promise<boolean> {
  const client = getSupabaseClient(config);
  if (client) {
    try {
      await client.from('projects').delete().eq('id', id);
    } catch (e: any) {
      console.warn('[deleteProjectInDB notice]:', e);
    }
  }

  try {
    const cached = localStorage.getItem('taskflow_projects');
    if (cached) {
      const list: Project[] = JSON.parse(cached);
      localStorage.setItem('taskflow_projects', JSON.stringify(list.filter(p => p.id !== id)));
    }
  } catch (_) {}

  localProjects = localProjects.filter(p => p.id !== id);
  saveToLocalStorage();
  return true;
}

// 2. EMPLOYEES
export async function fetchEmployees(config: SupabaseConfig | null): Promise<Employee[]> {
  const client = getSupabaseClient(config);
  if (!client) return [...localEmployees];
  try {
    const activeTgPhoto = typeof window !== 'undefined' ? localStorage.getItem('telegram_photo_url') : null;
    const activeEmployeeId = typeof window !== 'undefined' ? (localStorage.getItem('current_profile_id') || localStorage.getItem('currentEmployeeId')) : null;

    // Try querying the 'profiles' table first (which matches your real DB screenshot)
    const { data: profiles, error: pError } = await client.from('profiles').select('*');
    
    if (!pError && profiles) {
      return (profiles as any[]).map(row => {
        const rowId = row.profile_id || row.id;
        const tg_username = row.tg_username || row.username || row.tg || row.ON || '';
        const isCurrent = activeEmployeeId && rowId === activeEmployeeId;
        const avatar = (isCurrent && activeTgPhoto) 
          ? activeTgPhoto 
          : (row.avatar_url || (tg_username ? `https://t.me/i/userpic/320/${tg_username}.jpg` : `https://ui-avatars.com/api/?name=${encodeURIComponent(row.name || row.full_name || 'Сотрудник')}&background=10b981&color=fff&bold=true`));

        return {
          id: rowId,
          full_name: row.name || row.full_name || '',
          tg_username: tg_username,
          tg_id: row.telegram_id || row.tg_id || '',
          role: row.role || 'employee',
          avatar_url: avatar,
          created_at: row.created_at || new Date().toISOString(),
          updated_at: row.updated_at || row.created_at || new Date().toISOString()
        };
      });
    }

    // Fallback to older 'employees' table
    const { data: employees, error: eError } = await client.from('employees').select('*').order('created_at', { ascending: false });
    if (!eError && employees) {
      return employees as Employee[];
    }

    return [];
  } catch (e) {
    console.warn('[Supabase fetchEmployees exception]', e);
    return [];
  }
}

export interface TelegramUserContextResult {
  success: boolean;
  profile?: {
    profile_id: string;
    name: string;
    email?: string;
    role: string;
    is_approved?: boolean;
    telegram_id: string;
    tg_username?: string;
    updated_at?: string;
  };
  organizations?: Array<{
    organization_id: string;
    id?: string;
    name: string;
    invite_code?: string;
    admin_tg?: string;
    created_at?: string;
    user_role?: string;
  }>;
  error?: any;
}

export async function getTelegramUserContext(
  config: SupabaseConfig | null,
  telegramId: string,
  tgUserPayload?: { id?: number | string; first_name?: string; last_name?: string; username?: string; photo_url?: string }
): Promise<TelegramUserContextResult> {
  const client = getSupabaseClient(config);
  if (!client) return { success: false };

  try {
    const photoUrl = tgUserPayload?.photo_url || (typeof window !== 'undefined' ? localStorage.getItem('telegram_photo_url') || undefined : undefined);

    // 1. Call RPC function get_telegram_user_context if available
    const { data, error } = await client.rpc('get_telegram_user_context', {
      p_telegram_id: String(telegramId)
    });

    if (!error && data && data.success && data.profile) {
      const orgs = (data.organizations || []).map((o: any) => ({
        ...o,
        id: o.organization_id || o.id
      }));
      const profileWithPhoto = {
        ...data.profile,
        avatar_url: data.profile.avatar_url || photoUrl
      };
      return {
        success: true,
        profile: profileWithPhoto,
        organizations: orgs
      };
    }

    if (error) {
      console.warn('[RPC get_telegram_user_context fallback check]', error.message || error);
    }

    // 2. Direct Query Fallback
    const { data: profData } = await client
      .from('profiles')
      .select('*')
      .eq('telegram_id', String(telegramId))
      .maybeSingle();

    let currentProfile: any = null;

    if (profData) {
      currentProfile = {
        profile_id: profData.profile_id || profData.id,
        name: profData.name || profData.full_name || 'Пользователь',
        email: profData.email,
        role: profData.role || 'user',
        is_approved: Boolean(profData.is_approved),
        telegram_id: String(profData.telegram_id || telegramId),
        tg_username: profData.tg_username || profData.username,
        avatar_url: profData.avatar_url || photoUrl,
        updated_at: profData.updated_at
      };
    } else {
      // Soft Profile Initialization: Auto-create base profile if not found
      const emp = await getOrCreateEmployeeFromTelegramUser(config, {
        id: tgUserPayload?.id || telegramId,
        first_name: tgUserPayload?.first_name,
        last_name: tgUserPayload?.last_name,
        username: tgUserPayload?.username || '',
        photo_url: photoUrl
      });
      if (emp) {
        currentProfile = {
          profile_id: emp.id,
          name: emp.full_name,
          role: emp.role,
          is_approved: true,
          telegram_id: String(emp.tg_id || telegramId),
          tg_username: emp.tg_username,
          avatar_url: emp.avatar_url || photoUrl,
          updated_at: new Date().toISOString()
        };
      }
    }

    if (!currentProfile) {
      return { success: false, error: 'Could not initialize profile' };
    }

    // 3. Query profile organizations or ensure default organization
    const { data: userOrgsData } = await client
      .from('profile_organizations')
      .select('organization_id, user_role, organizations(*)')
      .eq('profile_id', currentProfile.profile_id);

    let orgs: any[] = [];
    if (userOrgsData && userOrgsData.length > 0) {
      orgs = userOrgsData
        .map((item: any) => item.organizations)
        .filter(Boolean)
        .map((o: any) => ({
          organization_id: o.organization_id || o.id,
          id: o.organization_id || o.id,
          name: o.name,
          invite_code: o.invite_code,
          admin_tg: o.admin_tg,
          created_at: o.created_at
        }));
    }

    if (orgs.length === 0) {
      const { data: allOrgs } = await client.from('organizations').select('*');
      if (allOrgs && allOrgs.length > 0) {
        orgs = allOrgs.map((o: any) => ({
          organization_id: o.organization_id || o.id,
          id: o.organization_id || o.id,
          name: o.name,
          invite_code: o.invite_code,
          admin_tg: o.admin_tg,
          created_at: o.created_at
        }));
        // Auto-link to the first organization
        try {
          await client.from('profile_organizations').upsert([{
            profile_id: currentProfile.profile_id,
            organization_id: orgs[0].id || orgs[0].organization_id,
            user_role: currentProfile.role || 'employee'
          }], { onConflict: 'profile_id,organization_id' });
        } catch (_) {}
      } else {
        // Create baseline default organization
        const newOrgId = generateUuid();
        const { data: newOrg } = await client.from('organizations').insert([{
          organization_id: newOrgId,
          name: 'Основная организация',
          invite_code: 'MAIN-' + Math.random().toString(36).substring(2, 6).toUpperCase(),
          admin_tg: currentProfile.tg_username || 'admin'
        }]).select().maybeSingle();

        if (newOrg) {
          const formattedOrg = {
            organization_id: newOrg.organization_id || newOrgId,
            id: newOrg.organization_id || newOrgId,
            name: newOrg.name || 'Основная организация',
            invite_code: newOrg.invite_code,
            admin_tg: newOrg.admin_tg,
            created_at: newOrg.created_at
          };
          orgs = [formattedOrg];
          try {
            await client.from('profile_organizations').upsert([{
              profile_id: currentProfile.profile_id,
              organization_id: formattedOrg.id,
              user_role: 'owner'
            }], { onConflict: 'profile_id,organization_id' });
          } catch (_) {}
        }
      }
    }

    return {
      success: true,
      profile: currentProfile,
      organizations: orgs
    };
  } catch (e) {
    console.warn('[getTelegramUserContext exception]', e);
    return { success: false, error: e };
  }
}

export interface InitTelegramAuthResult {
  success: boolean;
  error?: string;
  message?: string;
  profile?: {
    profile_id: string;
    name: string;
    email?: string;
    role: string;
    is_approved?: boolean;
    telegram_id: string;
    tg_username?: string;
    updated_at?: string;
  };
  organizations?: Array<{
    organization_id: string;
    id?: string;
    name: string;
    invite_code?: string;
    admin_tg?: string;
    created_at?: string;
    user_role?: string;
  }>;
  activeOrgId?: string | null;
}

export async function initTelegramAuth(config: SupabaseConfig | null): Promise<InitTelegramAuthResult> {
  const tg = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : null;

  tg?.ready?.();
  tg?.expand?.();

  const tgUser = tg?.initDataUnsafe?.user;
  const telegramId = tgUser?.id ? String(tgUser.id) : null;

  if (!telegramId) {
    return {
      success: false,
      error: 'ACCESS_DENIED_NOT_TELEGRAM',
      message: 'Доступ возможен только через Telegram Mini App.'
    };
  }

  try {
    const res = await getTelegramUserContext(config, telegramId, tgUser);

    if (!res.success || !res.profile) {
      return {
        success: false,
        error: 'USER_NOT_FOUND',
        message: 'Не удалось инициализировать профиль Telegram.'
      };
    }

    const { profile, organizations } = res;

    if (!organizations || organizations.length === 0) {
      return {
        success: false,
        error: 'NO_ORGANIZATIONS',
        message: 'У вашего аккаунта нет доступа ни к одной организации.'
      };
    }

    try {
      sessionStorage.setItem('profile_id', profile.profile_id);
      sessionStorage.setItem('user_role', profile.role);
      localStorage.setItem('current_profile_id', profile.profile_id);
      localStorage.setItem('currentEmployeeId', profile.profile_id);
    } catch (e) {}

    const savedOrgId = localStorage.getItem('active_org_id') || localStorage.getItem('selected_organization_id');
    const isSavedValid = organizations.some(o => (o.organization_id || o.id) === savedOrgId);

    const activeOrgId = isSavedValid ? savedOrgId! : (organizations[0].organization_id || organizations[0].id);

    if (activeOrgId) {
      try {
        localStorage.setItem('active_org_id', activeOrgId);
        localStorage.setItem('selected_organization_id', activeOrgId);
      } catch (e) {}
    }

    return {
      success: true,
      profile,
      organizations,
      activeOrgId
    };
  } catch (err) {
    console.error('Auth Error:', err);
    return {
      success: false,
      error: 'SYSTEM_ERROR',
      message: 'Ошибка при авторизации.'
    };
  }
}

export function subscribeToRealtimeTable(
  config: SupabaseConfig | null,
  tableName: string,
  activeOrgId: string,
  onPayload: (payload: { eventType: 'INSERT' | 'UPDATE' | 'DELETE'; newRow: any; oldRow: any }) => void
): () => void {
  const client = getSupabaseClient(config);
  if (!client || !tableName) return () => {};

  const channelName = `realtime-${tableName}-${activeOrgId || 'global'}-${Math.random().toString(36).substr(2, 6)}`;
  try {
    const channel = client
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: tableName
        },
        (payload: any) => {
          const { eventType, new: newRow, old: oldRow } = payload;
          // Filter by active organization if present on INSERT/UPDATE events
          if (activeOrgId && activeOrgId !== 'all') {
            if ((eventType === 'INSERT' || eventType === 'UPDATE') && newRow && newRow.organization_id) {
              if (newRow.organization_id !== activeOrgId) {
                return;
              }
            }
          }
          onPayload({ eventType, newRow, oldRow });
        }
      )
      .subscribe();

    return () => {
      try {
        client.removeChannel(channel);
      } catch (e) {}
    };
  } catch (e) {
    console.warn('[Realtime Subscription Warning]', e);
    return () => {};
  }
}

export async function getOrCreateEmployeeFromTelegramUser(
  config: SupabaseConfig | null,
  tgUser: { id: number | string; first_name?: string; last_name?: string; username?: string; photo_url?: string }
): Promise<Employee> {
  const tgIdStr = String(tgUser.id);
  const usernameClean = (tgUser.username || '').replace(/^@/, '').trim();
  const usernameLower = usernameClean.toLowerCase();
  
  const nameParts = [tgUser.first_name, tgUser.last_name].filter(Boolean).map(s => String(s).trim());
  const fullName = nameParts.join(' ').trim() || usernameClean || `Пользователь TG (${tgIdStr})`;
  const photoUrl = tgUser.photo_url || (typeof window !== 'undefined' ? localStorage.getItem('telegram_photo_url') || undefined : undefined);

  const client = getSupabaseClient(config);

  if (client) {
    try {
      // 1. Search existing profile by telegram_id, tg_username, or full name
      const { data: profiles, error: pErr } = await client.from('profiles').select('*');
      if (!pErr && profiles) {
        const found = (profiles as any[]).find(row => {
          const rowTgId = String(row.telegram_id || row.tg_id || '');
          const rowTgUsername = String(row.tg_username || row.username || row.tg || '').replace(/^@/, '').toLowerCase();
          const rowName = String(row.name || row.full_name || '').trim().toLowerCase();

          if (rowTgId && rowTgId === tgIdStr) return true;
          if (usernameLower && rowTgUsername && rowTgUsername === usernameLower) return true;
          if (fullName && rowName && rowName === fullName.toLowerCase()) return true;
          return false;
        });

        if (found) {
          // Sync missing fields if needed
          const profileId = found.profile_id || found.id;
          const currentTgId = found.telegram_id || found.tg_id;
          const currentUsername = found.tg_username || found.username || '';

          if (!currentTgId || (usernameClean && currentUsername !== usernameClean)) {
            try {
              await client.from('profiles').update({
                telegram_id: tgIdStr,
                tg_username: usernameClean || currentUsername,
                updated_at: new Date().toISOString()
              }).eq('profile_id', profileId);
            } catch (e) {
              console.warn('[Sync profile warning]', e);
            }
          }

          const tg_username = usernameClean || currentUsername || '';
          const resolvedName = found.name || found.full_name || fullName;
          return {
            id: profileId,
            full_name: resolvedName,
            tg_username: tg_username,
            tg_id: tgIdStr,
            role: (found.role === 'user' ? 'employee' : found.role) as EmployeeRole || 'employee',
            avatar_url: photoUrl || found.avatar_url || (tg_username ? `https://t.me/i/userpic/320/${tg_username}.jpg` : `https://ui-avatars.com/api/?name=${encodeURIComponent(resolvedName)}&background=10b981&color=fff&bold=true`),
            created_at: found.created_at || new Date().toISOString(),
            updated_at: new Date().toISOString()
          };
        }
      }

      // 2. If not found in DB, insert/upsert new profile record with valid UUID
      const isFirstUser = !profiles || profiles.length === 0;
      const initialRole: EmployeeRole = isFirstUser ? 'owner' : 'employee';
      const newProfileId = generateUuid();
      const newPayload = {
        profile_id: newProfileId,
        name: fullName,
        role: initialRole,
        telegram_id: tgIdStr,
        tg_username: usernameClean,
        is_approved: true,
        updated_at: new Date().toISOString()
      };

      const { data: inserted, error: iErr } = await client
        .from('profiles')
        .upsert([newPayload])
        .select()
        .single();

      if (!iErr && inserted) {
        const row = inserted as any;
        const tg_username = row.tg_username || usernameClean;
        const resName = row.name || fullName;
        return {
          id: row.profile_id || row.id || newProfileId,
          full_name: resName,
          tg_username: tg_username,
          tg_id: tgIdStr,
          role: (row.role === 'user' ? 'employee' : row.role) as EmployeeRole || initialRole,
          avatar_url: photoUrl || (tg_username ? `https://t.me/i/userpic/320/${tg_username}.jpg` : `https://ui-avatars.com/api/?name=${encodeURIComponent(resName)}&background=10b981&color=fff&bold=true`),
          created_at: row.created_at || new Date().toISOString(),
          updated_at: new Date().toISOString()
        };
      } else if (iErr) {
        console.error('[getOrCreateEmployeeFromTelegramUser upsert error]', iErr);
      }
    } catch (e) {
      console.warn('[getOrCreateEmployeeFromTelegramUser exception]', e);
    }
  }

  // Local fallback (offline / demo mode):
  const localMatch = localEmployees.find(e => {
    if (e.tg_id && String(e.tg_id) === tgIdStr) return true;
    if (usernameLower && e.tg_username && e.tg_username.toLowerCase() === usernameLower) return true;
    return false;
  });

  if (localMatch) {
    if (!localMatch.tg_id) localMatch.tg_id = tgIdStr;
    if (usernameClean && !localMatch.tg_username) localMatch.tg_username = usernameClean;
    return localMatch;
  }

  const newLocalEmp: Employee = {
    id: `emp_tg_${tgIdStr}`,
    full_name: fullName,
    tg_username: usernameClean,
    tg_id: tgIdStr,
    role: 'employee',
    avatar_url: usernameClean ? `https://t.me/i/userpic/320/${usernameClean}.jpg` : `https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80`,
    created_at: new Date().toISOString()
  };

  localEmployees.push(newLocalEmp);
  saveToLocalStorage();
  return newLocalEmp;
}

export async function addEmployee(config: SupabaseConfig | null, employee: Omit<Employee, 'id' | 'created_at'>): Promise<Employee> {
  const client = getSupabaseClient(config);
  const newEmployee: Employee = {
    ...employee,
    id: client ? undefined as any : `emp_${Date.now()}`,
    created_at: new Date().toISOString(),
  };

  if (client) {
    try {
      // Check if profiles table is used by querying it first
      const { error: testErr } = await client.from('profiles').select('profile_id').limit(1);
      if (!testErr) {
        const payload = {
          name: employee.full_name,
          role: employee.role,
          telegram_id: employee.tg_id,
          tg_username: employee.tg_username,
          is_approved: true
        };
        const { data, error } = await client.from('profiles').insert([payload]).select().single();
        if (!error && data) {
          const row = data as any;
          const tg_username = row.tg_username || row.username || row.tg || row.ON || '';
          return {
            id: row.profile_id,
            full_name: row.name,
            tg_username: tg_username,
            tg_id: row.telegram_id,
            role: row.role,
            avatar_url: row.avatar_url || (tg_username ? `https://t.me/i/userpic/320/${tg_username}.jpg` : `https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80`),
            created_at: row.updated_at || row.created_at || new Date().toISOString()
          };
        }
      } else {
        const { data, error } = await client.from('employees').insert([employee]).select().single();
        if (!error && data) return data as Employee;
      }
    } catch (e) {
      console.error(e);
    }
  }

  localEmployees.unshift(newEmployee);
  saveToLocalStorage();
  return newEmployee;
}

export async function updateEmployeeInDB(config: SupabaseConfig | null, id: string, updates: Partial<Employee>): Promise<Employee | null> {
  const client = getSupabaseClient(config);
  if (client) {
    try {
      const { error: testErr } = await client.from('profiles').select('profile_id').limit(1);
      if (!testErr) {
        const payload: any = {};
        if (updates.full_name !== undefined) payload.name = updates.full_name;
        if (updates.role !== undefined) payload.role = updates.role;
        if (updates.tg_id !== undefined) payload.telegram_id = updates.tg_id;
        if (updates.tg_username !== undefined) payload.tg_username = updates.tg_username;
        payload.updated_at = new Date().toISOString();

        const { data, error } = await client.from('profiles').update(payload).eq('profile_id', id).select().single();
        if (!error && data) {
          const row = data as any;
          const tg_username = row.tg_username || row.username || row.tg || row.ON || '';
          return {
            id: row.profile_id,
            full_name: row.name,
            tg_username: tg_username,
            tg_id: row.telegram_id,
            role: row.role,
            avatar_url: row.avatar_url || (tg_username ? `https://t.me/i/userpic/320/${tg_username}.jpg` : `https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80`),
            created_at: row.created_at || new Date().toISOString(),
            updated_at: row.updated_at || new Date().toISOString()
          };
        }
      } else {
        const { data, error } = await client.from('employees').update(updates).eq('id', id).select().single();
        if (!error && data) return data as Employee;
      }
    } catch (e) {
      console.error(e);
    }
  }

  const idx = localEmployees.findIndex(e => e.id === id);
  if (idx !== -1) {
    localEmployees[idx] = { ...localEmployees[idx], ...updates };
    saveToLocalStorage();
    return localEmployees[idx];
  }
  return null;
}

export async function deleteEmployeeInDB(config: SupabaseConfig | null, id: string): Promise<boolean> {
  const client = getSupabaseClient(config);
  if (client) {
    try {
      const { error: testErr } = await client.from('profiles').select('profile_id').limit(1);
      if (!testErr) {
        const { error } = await client.from('profiles').delete().eq('profile_id', id);
        if (!error) return true;
      } else {
        const { error } = await client.from('employees').delete().eq('id', id);
        if (!error) return true;
      }
    } catch (e) {
      console.error(e);
    }
  }
  localEmployees = localEmployees.filter(e => e.id !== id);
  saveToLocalStorage();
  return true;
}

// 3. TASKS
export function parseDateToString(rawDate: any): string {
  if (!rawDate) return '';
  if (typeof rawDate === 'string') {
    const match = rawDate.match(/^\d{4}-\d{2}-\d{2}/);
    if (match) return match[0];
  }
  try {
    const d = new Date(rawDate);
    if (isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  } catch {
    return '';
  }
}

export async function fetchTasks(config: SupabaseConfig | null): Promise<Task[]> {
  const client = getSupabaseClient(config);
  if (!client) return [...localTasks];
  try {
    const { data, error } = await client.from('tasks').select('*').order('created_at', { ascending: false });
    if (error || !data) {
      console.warn('[Supabase fetchTasks error]', error);
      return [];
    }
    
    return (data as any[]).map(row => ({
      id: row.id,
      organization_id: row.organization_id || undefined,
      parent_id: row.parent_id || undefined,
      title: row.title || '',
      description: row.description || '',
      status: row.status || 'todo',
      priority: row.priority || 'medium',
      assigned_to: row.assignee_id || row.assigned_to || '',
      due_date: parseDateToString(row.due_date),
      google_doc_url: row.google_doc_url || undefined,
      attachments: Array.isArray(row.attachments) ? row.attachments : [],
      created_by: row.created_by || undefined,
      created_at: row.created_at || new Date().toISOString(),
      project_id: row.project_id || undefined,
      project_name: row.project_name || undefined,
      category: row.category || 'work',
      is_recurring: Boolean(row.is_recurring),
      recurrence_pattern: row.recurrence_pattern || undefined,
      type: row.type || (row.is_bill_payment ? 'bill_payment' : 'task'),
      amount: row.amount !== undefined ? Number(row.amount) : row.bill_amount !== undefined ? Number(row.bill_amount) : undefined,
      provider_name: row.provider_name || undefined,
      is_bill_payment: Boolean(row.is_bill_payment),
      bill_amount: row.bill_amount !== undefined ? Number(row.bill_amount) : undefined,
      bill_status: row.bill_status || 'unpaid',
      price: row.price !== undefined && row.price !== null && !isNaN(Number(row.price)) ? Number(row.price) : undefined
    }));
  } catch (e) {
    console.warn('[Supabase fetchTasks exception]', e);
    return [];
  }
}

export async function addTaskToDB(config: SupabaseConfig | null, task: Omit<Task, 'id' | 'created_at'>): Promise<Task | null> {
  const client = getSupabaseClient(config);
  const nowIso = new Date().toISOString();

  let dueDateIso = nowIso;
  if (task.due_date) {
    try {
      const parsed = new Date(task.due_date);
      dueDateIso = isNaN(parsed.getTime()) ? nowIso : parsed.toISOString();
    } catch (_) {
      dueDateIso = nowIso;
    }
  }

  const isPersonal = task.is_personal !== undefined ? Boolean(task.is_personal) : false;
  const newTask: Task = {
    ...task,
    description: task.description || '',
    status: task.status || 'todo',
    priority: task.priority || 'medium',
    due_date: parseDateToString(dueDateIso),
    is_personal: isPersonal,
    id: client ? undefined as any : `task_${Date.now()}`,
    created_at: nowIso,
  };

  if (client) {
    try {
      const payload: any = {
        title: task.title,
        description: task.description || '',
        status: task.status || 'todo',
        priority: task.priority || 'medium',
        due_date: dueDateIso,
        is_personal: isPersonal,
        organization_id: task.organization_id || null,
        project_id: task.project_id || null,
        assignee_id: task.assignee_id || task.assigned_to || null,
        created_by: task.created_by || null,
        category: task.category || null,
        parent_id: task.parent_id || null,
        project_name: task.project_name || null,
        google_doc_url: task.google_doc_url || null,
        attachments: Array.isArray(task.attachments) ? task.attachments : [],
        is_recurring: Boolean(task.is_recurring),
        recurrence_pattern: task.recurrence_pattern || null,
        type: task.type || 'task',
        amount: task.amount || null,
        provider_name: task.provider_name || null,
        is_bill_payment: Boolean(task.is_bill_payment),
        bill_amount: task.bill_amount || null,
        bill_status: task.bill_status || 'unpaid',
        price: task.price !== undefined && task.price !== null && !isNaN(Number(task.price)) ? Number(task.price) : null
      };

      const { data, error } = await client.from('tasks').insert([payload]).select();
      if (error) {
        console.error('❌ Ошибка Supabase при создании задачи:', error);
        showAppNotification('error', `Ошибка создания задачи: ${error.message}`);
        return null;
      } else if (data && data.length > 0) {
        const row = data[0] as any;
        return {
          id: row.id,
          organization_id: row.organization_id || undefined,
          project_id: row.project_id || undefined,
          project_name: row.project_name || undefined,
          parent_id: row.parent_id || undefined,
          title: row.title || '',
          description: row.description || '',
          status: row.status || 'todo',
          priority: row.priority || 'medium',
          is_personal: Boolean(row.is_personal),
          assigned_to: row.assignee_id || row.assigned_to || '',
          assignee_id: row.assignee_id || row.assigned_to || undefined,
          due_date: parseDateToString(row.due_date),
          google_doc_url: row.google_doc_url || undefined,
          attachments: Array.isArray(row.attachments) ? row.attachments : [],
          created_by: row.created_by || undefined,
          created_at: row.created_at || nowIso,
          category: row.category || 'work',
          is_recurring: Boolean(row.is_recurring),
          recurrence_pattern: row.recurrence_pattern || undefined,
          type: row.type || 'task',
          amount: row.amount !== undefined ? Number(row.amount) : undefined,
          provider_name: row.provider_name || undefined,
          is_bill_payment: Boolean(row.is_bill_payment),
          bill_amount: row.bill_amount !== undefined ? Number(row.bill_amount) : undefined,
          bill_status: row.bill_status || 'unpaid',
          price: row.price !== undefined && row.price !== null && !isNaN(Number(row.price)) ? Number(row.price) : (task.price !== undefined && task.price !== null && !isNaN(Number(task.price)) ? Number(task.price) : undefined)
        };
      }
      return null;
    } catch (e: any) {
      console.error('❌ Ошибка Supabase при создании задачи:', e);
      showAppNotification('error', `Ошибка создания задачи: ${e?.message || e}`);
      return null;
    }
  }

  localTasks.unshift(newTask);
  saveToLocalStorage();
  return newTask;
}

export async function updateTaskInDB(config: SupabaseConfig | null, id: string, updates: Partial<Task>): Promise<Task | null> {
  const client = getSupabaseClient(config);
  if (client) {
    try {
      const payload: any = {};
      if (updates.organization_id !== undefined) payload.organization_id = updates.organization_id || null;
      if (updates.parent_id !== undefined) payload.parent_id = updates.parent_id || null;
      if (updates.title !== undefined) payload.title = updates.title;
      if (updates.description !== undefined) payload.description = updates.description || '';
      if (updates.status !== undefined) payload.status = updates.status;
      if (updates.priority !== undefined) payload.priority = updates.priority;
      if (updates.is_personal !== undefined) payload.is_personal = Boolean(updates.is_personal);
      if (updates.due_date !== undefined) {
        if (updates.due_date) {
          try {
            const parsed = new Date(updates.due_date);
            payload.due_date = isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
          } catch (_) {
            payload.due_date = new Date().toISOString();
          }
        } else {
          payload.due_date = new Date().toISOString();
        }
      }
      if (updates.google_doc_url !== undefined) payload.google_doc_url = updates.google_doc_url || null;
      if (updates.attachments !== undefined) payload.attachments = Array.isArray(updates.attachments) ? updates.attachments : [];
      if (updates.created_by !== undefined) payload.created_by = updates.created_by || null;
      if (updates.project_id !== undefined) payload.project_id = updates.project_id || null;
      if (updates.project_name !== undefined) payload.project_name = updates.project_name || null;
      if (updates.category !== undefined) payload.category = updates.category || null;
      if (updates.is_recurring !== undefined) payload.is_recurring = Boolean(updates.is_recurring);
      if (updates.recurrence_pattern !== undefined) payload.recurrence_pattern = updates.recurrence_pattern || null;
      if (updates.type !== undefined) payload.type = updates.type;
      if (updates.amount !== undefined) payload.amount = updates.amount || null;
      if (updates.provider_name !== undefined) payload.provider_name = updates.provider_name || null;
      if (updates.is_bill_payment !== undefined) payload.is_bill_payment = Boolean(updates.is_bill_payment);
      if (updates.bill_amount !== undefined) payload.bill_amount = updates.bill_amount || null;
      if (updates.bill_status !== undefined) payload.bill_status = updates.bill_status || 'unpaid';
      if (updates.price !== undefined) {
        payload.price = updates.price !== null && !isNaN(Number(updates.price)) ? Number(updates.price) : null;
      }

      if (updates.assignee_id !== undefined || updates.assigned_to !== undefined) {
        payload.assignee_id = updates.assignee_id || updates.assigned_to || null;
      }

      if (!payload.updated_at) {
        payload.updated_at = (updates as any).updated_at || new Date().toISOString();
      }

      const { data, error } = await client
        .from('tasks')
        .update(payload)
        .eq('id', id)
        .select()
        .single();
      if (!error && data) {
        const row = data as any;
        const updatedTask: Task = {
          id: row.id,
          organization_id: row.organization_id || undefined,
          parent_id: row.parent_id || undefined,
          title: row.title || '',
          description: row.description || '',
          status: row.status || 'todo',
          priority: row.priority || 'medium',
          is_personal: Boolean(row.is_personal),
          assigned_to: row.assignee_id || row.assigned_to || '',
          assignee_id: row.assignee_id || row.assigned_to || undefined,
          due_date: parseDateToString(row.due_date),
          google_doc_url: row.google_doc_url || undefined,
          attachments: Array.isArray(row.attachments) ? row.attachments : [],
          created_by: row.created_by || undefined,
          created_at: row.created_at || new Date().toISOString(),
          project_id: row.project_id || undefined,
          project_name: row.project_name || undefined,
          category: row.category || 'work',
          is_recurring: Boolean(row.is_recurring),
          recurrence_pattern: row.recurrence_pattern || undefined,
          type: row.type || 'task',
          amount: row.amount !== undefined ? Number(row.amount) : undefined,
          provider_name: row.provider_name || undefined,
          is_bill_payment: Boolean(row.is_bill_payment),
          bill_amount: row.bill_amount !== undefined ? Number(row.bill_amount) : undefined,
          bill_status: row.bill_status || 'unpaid',
          price: row.price !== undefined && row.price !== null && !isNaN(Number(row.price)) ? Number(row.price) : (updates.price !== undefined ? (updates.price !== null && !isNaN(Number(updates.price)) ? Number(updates.price) : undefined) : undefined)
        };

        if (updates.status === 'done') {
          createObserverReviewTasksForCompletedTask(config, updatedTask).catch(console.error);
        }

        return updatedTask;
      }
    } catch (e) {
      console.error('❌ Ошибка обновления задачи в Supabase:', e);
    }
  }

  const idx = localTasks.findIndex(t => t.id === id);
  if (idx !== -1) {
    const wasNotDone = localTasks[idx].status !== 'done';
    localTasks[idx] = { ...localTasks[idx], ...updates };
    saveToLocalStorage();
    
    if (updates.status === 'done' && wasNotDone) {
      createObserverReviewTasksForCompletedTask(config, localTasks[idx]).catch(console.error);
    }

    return localTasks[idx];
  }
  return null;
}

export async function deleteTaskInDB(config: SupabaseConfig | null, id: string): Promise<boolean> {
  const client = getSupabaseClient(config);
  if (client) {
    try {
      const { error } = await client.from('tasks').delete().eq('id', id);
      if (!error) return true;
    } catch (e) {
      console.error(e);
    }
  }
  localTasks = localTasks.filter(t => t.id !== id);
  saveToLocalStorage();
  return true;
}

// 4. WATCHERS
export async function fetchTaskWatchers(config: SupabaseConfig | null, taskId: string): Promise<TaskWatcher[]> {
  const client = getSupabaseClient(config);
  if (!client) return localWatchers.filter(w => w.task_id === taskId);
  try {
    const { data, error } = await client.from('task_watchers').select('*').eq('task_id', taskId);
    if (error || !data) return [];
    return data as TaskWatcher[];
  } catch {
    return [];
  }
}

export async function addTaskWatcher(config: SupabaseConfig | null, watcher: Omit<TaskWatcher, 'id' | 'created_at'>): Promise<TaskWatcher> {
  const client = getSupabaseClient(config);
  const localId = `watch_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const newWatcher: TaskWatcher = {
    ...watcher,
    id: localId,
    created_at: new Date().toISOString(),
  };

  if (client) {
    try {
      const { data, error } = await client.from('task_watchers').insert([watcher]).select().single();
      if (!error && data) return data as TaskWatcher;
    } catch (e) {
      console.error(e);
    }
  }

  // Avoid duplicates
  const exists = localWatchers.some(w => w.task_id === watcher.task_id && w.profile_id === watcher.profile_id);
  if (!exists) {
    localWatchers.push(newWatcher);
    saveToLocalStorage();
  }
  return newWatcher;
}

export async function deleteTaskWatcher(config: SupabaseConfig | null, taskId: string, profileId: string): Promise<boolean> {
  const client = getSupabaseClient(config);
  if (client) {
    try {
      const { error } = await client.from('task_watchers').delete().eq('task_id', taskId).eq('profile_id', profileId);
      if (!error) return true;
    } catch (e) {
      console.error(e);
    }
  }
  localWatchers = localWatchers.filter(w => !(w.task_id === taskId && w.profile_id === profileId));
  saveToLocalStorage();
  return true;
}

// 4b. OBSERVER REVIEW TASKS (Handover)
export async function createObserverReviewTasksForCompletedTask(
  config: SupabaseConfig | null, 
  completedTask: Task,
  completerId?: string
): Promise<Task[]> {
  try {
    const watchers = await fetchTaskWatchers(config, completedTask.id);
    if (!watchers || watchers.length === 0) return [];

    const createdReviewTasks: Task[] = [];
    const twoDaysLater = new Date();
    twoDaysLater.setDate(twoDaysLater.getDate() + 2);
    const dueDateStr = twoDaysLater.toISOString().split('T')[0];

    // Fetch existing child tasks of completedTask to avoid duplicates
    let existingChildTasks: Task[] = [];
    const client = getSupabaseClient(config);
    if (client) {
      const { data } = await client.from('tasks').select('*').eq('parent_id', completedTask.id);
      if (data) {
        existingChildTasks = data.map((row: any) => ({
          id: row.id,
          title: row.title || '',
          assigned_to: row.assignee_id || row.assigned_to || '',
          status: row.status || 'todo',
          priority: row.priority || 'medium',
          description: row.description || '',
          due_date: row.due_date ? new Date(row.due_date).toISOString().split('T')[0] : '',
          created_at: row.created_at || new Date().toISOString()
        }));
      }
    } else {
      existingChildTasks = localTasks.filter(t => t.parent_id === completedTask.id);
    }

    for (const watcher of watchers) {
      if (!watcher.profile_id) continue;

      // Avoid creating duplicate review tasks for the same watcher on this parent task
      const alreadyCreated = existingChildTasks.some(
        t => (t.assigned_to === watcher.profile_id || (t as any).assignee_id === watcher.profile_id) && 
             t.title.startsWith('Проверить / Принять работу:')
      );

      if (alreadyCreated) continue;

      const reviewTitle = `Проверить / Принять работу: ${completedTask.title}`;
      const newReviewTask: Omit<Task, 'id' | 'created_at'> = {
        organization_id: completedTask.organization_id,
        project_id: completedTask.project_id,
        project_name: completedTask.project_name,
        parent_id: completedTask.id,
        title: reviewTitle,
        description: `Автоматическая задача на проверку результатов выполнения исходной задачи: «${completedTask.title}».\n\nИсходное описание:\n${completedTask.description || 'Отсутствует'}\n\nПожалуйста, проверьте результаты работы, примите выполненную задачу или верните на доработку.`,
        status: 'todo',
        priority: 'high',
        assigned_to: watcher.profile_id,
        created_by: completerId || completedTask.assigned_to || completedTask.created_by,
        due_date: dueDateStr,
        attachments: completedTask.attachments || [],
        category: completedTask.category || 'work'
      };

      const created = await addTaskToDB(config, newReviewTask);
      if (created) {
        createdReviewTasks.push(created);
      }
    }

    return createdReviewTasks;
  } catch (e) {
    console.error('[createObserverReviewTasksForCompletedTask Error]', e);
    return [];
  }
}

// 5. CALENDAR PLANS
export async function fetchCalendarPlans(config: SupabaseConfig | null): Promise<CalendarPlan[]> {
  const client = getSupabaseClient(config);
  if (!client) {
    return localCalendarPlans.map(p => ({
      ...p,
      date: parseDateToString(p.date)
    }));
  }
  try {
    const { data, error } = await client.from('calendar_plans').select('*').order('date', { ascending: true });
    if (error || !data) return [];
    
    // Fetch participants from calendar_plan_participants if present
    let participantsMap: Record<string, any[]> = {};
    try {
      const { data: partData, error: partError } = await client.from('calendar_plan_participants').select('*');
      if (!partError && partData) {
        for (const row of partData) {
          const planId = row.plan_id;
          if (!participantsMap[planId]) participantsMap[planId] = [];
          participantsMap[planId].push({
            employee_id: row.profile_id,
            status: row.status || 'pending',
            decline_reason: row.decline_reason || undefined,
            updated_at: row.updated_at || row.created_at
          });
        }
      }
    } catch {
      // Ignore if table does not exist yet
    }

    return (data as any[]).map(row => {
      const parsedDate = parseDateToString(row.date);
      const rowParticipants = Array.isArray(row.participants) ? row.participants : [];
      const dbParticipants = participantsMap[row.id] || rowParticipants;

      return {
        id: row.id,
        organization_id: row.organization_id || undefined,
        task_id: row.task_id || undefined,
        title: row.title || '',
        description: row.description || '',
        date: parsedDate,
        linked_task_ids: Array.isArray(row.linked_task_ids) ? row.linked_task_ids : [],
        reminder_type: row.reminder_type || 'none',
        reminder_datetime: row.reminder_datetime || undefined,
        reminder_location: row.reminder_location || undefined,
        reminder_triggered: Boolean(row.reminder_triggered),
        created_by: row.created_by || undefined,
        meeting_type: row.meeting_type || 'offline',
        meeting_link: row.meeting_link || undefined,
        participants: dbParticipants,
        created_at: row.created_at || new Date().toISOString()
      } as CalendarPlan;
    });
  } catch {
    return [];
  }
}

export async function addCalendarPlan(config: SupabaseConfig | null, plan: Omit<CalendarPlan, 'id' | 'created_at'> & { id?: string }): Promise<CalendarPlan> {
  const client = getSupabaseClient(config);
  const isUuid = (val?: string | null) => Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

  const localId = (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID()
    : `plan_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

  const cleanDate = parseDateToString(plan.date) || new Date().toISOString().slice(0, 10);

  const newPlan: CalendarPlan = {
    ...plan,
    id: localId,
    date: cleanDate,
    created_at: new Date().toISOString(),
  };

  if (client) {
    try {
      const firstTaskId = Array.isArray(plan.linked_task_ids) ? plan.linked_task_ids[0] : undefined;
      const rawTaskId = (plan as any).task_id;
      const validTaskId = isUuid(rawTaskId) ? rawTaskId : (isUuid(firstTaskId) ? firstTaskId : null);
      const validOrgId = isUuid(plan.organization_id) ? plan.organization_id : null;
      const validCreatedBy = isUuid(plan.created_by) ? plan.created_by : null;

      // 1. Send ONLY valid calendar_plans columns (no temporary frontend fields or extra nested objects)
      const standardPayload: any = {
        title: (plan.title || '').trim(),
        description: (plan.description || '').trim(),
        date: cleanDate,
        reminder_type: plan.reminder_type || 'none',
        reminder_datetime: plan.reminder_datetime || null,
        reminder_location: plan.reminder_location || null,
        reminder_triggered: Boolean(plan.reminder_triggered),
      };

      if (validCreatedBy) standardPayload.created_by = validCreatedBy;
      if (validOrgId) standardPayload.organization_id = validOrgId;
      if (validTaskId) standardPayload.task_id = validTaskId;
      if (Array.isArray(plan.linked_task_ids)) {
        standardPayload.linked_task_ids = plan.linked_task_ids.filter(id => typeof id === 'string');
      }
      if (plan.meeting_type) standardPayload.meeting_type = plan.meeting_type;

      // STEP 1: Insert into calendar_plans and get generated row id
      const { data, error } = await client.from('calendar_plans').insert([standardPayload]).select().single();
      
      if (error) {
        console.error("Supabase insert error (calendar_plans):", error);
        throw new Error(error.message || 'Ошибка базы данных Supabase при создании встречи');
      }

      if (data && data.id) {
        // STEP 2: Extract all participant profile IDs and immediately insert into calendar_plan_participants
        const rawParticipants: any[] = Array.isArray(plan.participants) ? (plan.participants as any[]) : [];
        const rawIds: string[] = [];
        for (const item of rawParticipants) {
          if (typeof item === 'string' && item.trim()) {
            rawIds.push(item.trim());
          } else if (item && typeof item === 'object') {
            const idVal = item.employee_id || item.profile_id || item.id;
            if (idVal && typeof idVal === 'string' && idVal.trim()) {
              rawIds.push(idVal.trim());
            }
          }
        }

        const selectedParticipantIds = Array.from(new Set(rawIds)).filter(isUuid);

        if (selectedParticipantIds.length > 0) {
          const participantsData = selectedParticipantIds.map((profileId: string) => {
            const ptObj = rawParticipants.find((p: any) => 
              (typeof p === 'object' && (p?.employee_id === profileId || p?.profile_id === profileId || p?.id === profileId))
            );
            return {
              plan_id: data.id,
              profile_id: profileId,
              status: (typeof ptObj === 'object' && ptObj?.status) ? ptObj.status : 'pending',
              decline_reason: (typeof ptObj === 'object' && ptObj?.decline_reason) ? ptObj.decline_reason : null,
            };
          });

          const { error: partErr } = await client.from('calendar_plan_participants').insert(participantsData);
          if (partErr) {
            console.error("Supabase insert error (calendar_plan_participants):", partErr);
            throw new Error(`Встреча создана, но произошла ошибка при добавлении участников: ${partErr.message || 'Ошибка calendar_plan_participants'}`);
          }
        }

        const createdPlan: CalendarPlan = {
          ...newPlan,
          ...data,
          date: cleanDate,
          id: data.id,
          created_at: data.created_at || newPlan.created_at,
          participants: plan.participants || [],
        };

        localCalendarPlans.unshift(createdPlan);
        saveToLocalStorage();
        return createdPlan;
      }
    } catch (e: any) {
      console.error("Supabase insert error:", e);
      throw e;
    }
  }

  localCalendarPlans.unshift(newPlan);
  saveToLocalStorage();
  return newPlan;
}

export async function updateCalendarPlan(config: SupabaseConfig | null, id: string, updates: Partial<CalendarPlan>): Promise<CalendarPlan | null> {
  const client = getSupabaseClient(config);
  const isUuid = (val?: string | null) => Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

  const cleanUpdates: any = { ...updates };
  if (cleanUpdates.date) {
    cleanUpdates.date = parseDateToString(cleanUpdates.date);
  }

  if (client) {
    try {
      // Build clean payload with ONLY allowed calendar_plans columns
      const payload: any = {};
      if (cleanUpdates.title !== undefined) payload.title = cleanUpdates.title.trim();
      if (cleanUpdates.description !== undefined) payload.description = cleanUpdates.description.trim();
      if (cleanUpdates.date !== undefined) payload.date = cleanUpdates.date;
      if (cleanUpdates.reminder_type !== undefined) payload.reminder_type = cleanUpdates.reminder_type;
      if (cleanUpdates.reminder_datetime !== undefined) payload.reminder_datetime = cleanUpdates.reminder_datetime || null;
      if (cleanUpdates.reminder_location !== undefined) payload.reminder_location = cleanUpdates.reminder_location || null;
      if (cleanUpdates.reminder_triggered !== undefined) payload.reminder_triggered = Boolean(cleanUpdates.reminder_triggered);
      if (cleanUpdates.meeting_type !== undefined) payload.meeting_type = cleanUpdates.meeting_type;
      if (cleanUpdates.organization_id !== undefined) {
        payload.organization_id = isUuid(cleanUpdates.organization_id) ? cleanUpdates.organization_id : null;
      }
      if (cleanUpdates.task_id !== undefined) {
        payload.task_id = isUuid(cleanUpdates.task_id) ? cleanUpdates.task_id : null;
      }
      if (cleanUpdates.linked_task_ids !== undefined && Array.isArray(cleanUpdates.linked_task_ids)) {
        payload.linked_task_ids = cleanUpdates.linked_task_ids;
      }
      if (isUuid(cleanUpdates.created_by)) {
        payload.created_by = cleanUpdates.created_by;
      }

      // Upsert into calendar_plan_participants separately if participants are provided
      if (Array.isArray(updates.participants) && isUuid(id)) {
        const rawParticipants: any[] = (updates.participants as any[]) || [];
        const rawIds: string[] = [];
        for (const item of rawParticipants) {
          if (typeof item === 'string' && item.trim()) {
            rawIds.push(item.trim());
          } else if (item && typeof item === 'object') {
            const idVal = item.employee_id || item.profile_id || item.id;
            if (idVal && typeof idVal === 'string' && idVal.trim()) {
              rawIds.push(idVal.trim());
            }
          }
        }

        const selectedParticipantIds = Array.from(new Set(rawIds)).filter(isUuid);
        if (selectedParticipantIds.length > 0) {
          const partRows = selectedParticipantIds.map(profId => {
            const ptObj = rawParticipants.find((p: any) => 
              (typeof p === 'object' && (p?.employee_id === profId || p?.profile_id === profId || p?.id === profId))
            );
            return {
              plan_id: id,
              profile_id: profId,
              status: (typeof ptObj === 'object' && ptObj?.status) ? ptObj.status : 'pending',
              decline_reason: (typeof ptObj === 'object' && ptObj?.decline_reason) ? ptObj.decline_reason : null,
              updated_at: new Date().toISOString()
            };
          });

          const { error: partErr } = await client.from('calendar_plan_participants').upsert(partRows, { onConflict: 'plan_id,profile_id' });
          if (partErr) {
            console.error("Supabase calendar_plan_participants update error:", partErr);
            throw new Error(`Ошибка обновления участников встречи: ${partErr.message || 'calendar_plan_participants error'}`);
          }
        }
      }

      let updatedPlanData = null;
      if (Object.keys(payload).length > 0) {
        const { data, error } = await client.from('calendar_plans').update(payload).eq('id', id).select().single();
        if (error) {
          console.error("Supabase update error:", error);
          throw new Error(error.message || 'Ошибка обновления встречи в Supabase');
        }
        updatedPlanData = data;
      } else {
        const { data } = await client.from('calendar_plans').select('*').eq('id', id).maybeSingle();
        updatedPlanData = data;
      }

      const updated = {
        ...(updatedPlanData || {}),
        ...cleanUpdates,
        date: parseDateToString(updatedPlanData?.date || cleanUpdates.date),
        participants: updates.participants || updatedPlanData?.participants || []
      } as CalendarPlan;
      const idx = localCalendarPlans.findIndex(p => p.id === id);
      if (idx !== -1) localCalendarPlans[idx] = updated;
      saveToLocalStorage();
      return updated;
    } catch (e) {
      console.error("Supabase update error:", e);
      throw e;
    }
  }

  const idx = localCalendarPlans.findIndex(p => p.id === id);
  if (idx !== -1) {
    localCalendarPlans[idx] = { ...localCalendarPlans[idx], ...cleanUpdates };
    saveToLocalStorage();
    return localCalendarPlans[idx];
  }
  return null;
}

export async function updateCalendarParticipantStatus(
  config: SupabaseConfig | null,
  planId: string,
  profileId: string,
  status: CalendarParticipantStatus,
  declineReason?: string
): Promise<boolean> {
  const client = getSupabaseClient(config);
  const now = new Date().toISOString();
  const isUuid = (val?: string | null) => Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

  if (client && isUuid(planId) && isUuid(profileId)) {
    try {
      const { error: partErr } = await client
        .from('calendar_plan_participants')
        .upsert({
          plan_id: planId,
          profile_id: profileId,
          status,
          decline_reason: declineReason || null,
          updated_at: now
        }, { onConflict: 'plan_id,profile_id' });

      if (partErr) {
        console.warn('[updateCalendarParticipantStatus] Upsert failed, attempting update:', partErr);
        const { error: updErr } = await client
          .from('calendar_plan_participants')
          .update({
            status,
            decline_reason: declineReason || null,
            updated_at: now
          })
          .match({ plan_id: planId, profile_id: profileId });

        if (updErr) {
          console.error('[updateCalendarParticipantStatus] Supabase error:', updErr);
          throw new Error(updErr.message || 'Ошибка обновления статуса участника встречи в Supabase');
        }
      }
    } catch (e: any) {
      console.error('[updateCalendarParticipantStatus] Failed in Supabase:', e);
      throw e;
    }
  }

  // Update local in-memory & localStorage store
  const planIdx = localCalendarPlans.findIndex(p => p.id === planId);
  if (planIdx !== -1) {
    const plan = localCalendarPlans[planIdx];
    const existingParticipants = plan.participants || [];
    let matched = false;
    const updatedParticipants = existingParticipants.map(pt => {
      const ptId = pt.employee_id || (pt as any).profile_id || (pt as any).id;
      if (ptId === profileId) {
        matched = true;
        return {
          ...pt,
          employee_id: profileId,
          status,
          decline_reason: declineReason || pt.decline_reason,
          updated_at: now
        };
      }
      return pt;
    });

    if (!matched) {
      updatedParticipants.push({
        employee_id: profileId,
        status,
        decline_reason: declineReason,
        updated_at: now
      });
    }

    localCalendarPlans[planIdx] = {
      ...plan,
      participants: updatedParticipants
    };
    saveToLocalStorage();
  }

  return true;
}

// 5.1 BOOKING SESSIONS
export async function fetchBookingSessions(config: SupabaseConfig | null, userId?: string): Promise<any[]> {
  const client = getSupabaseClient(config);
  if (!client) return [];
  try {
    let query = client.from('booking_sessions').select('*').order('created_at', { ascending: false });
    if (userId) {
      query = query.eq('user_id', userId);
    }
    const { data, error } = await query;
    if (error || !data) return [];
    return data;
  } catch {
    return [];
  }
}

export async function createBookingSession(config: SupabaseConfig | null, session: any): Promise<any> {
  const client = getSupabaseClient(config);
  if (!client) return session;
  try {
    const { data, error } = await client.from('booking_sessions').insert([session]).select().single();
    if (error) throw error;
    return data;
  } catch (err) {
    console.error("createBookingSession error:", err);
    throw err;
  }
}

export async function updateBookingSession(config: SupabaseConfig | null, id: string, updates: any): Promise<any> {
  const client = getSupabaseClient(config);
  if (!client) return null;
  try {
    const { data, error } = await client.from('booking_sessions').update(updates).eq('id', id).select().single();
    if (error) throw error;
    return data;
  } catch (err) {
    console.error("updateBookingSession error:", err);
    throw err;
  }
}

export async function deleteCalendarPlan(config: SupabaseConfig | null, id: string): Promise<boolean> {
  const client = getSupabaseClient(config);
  if (client) {
    try {
      const { error } = await client.from('calendar_plans').delete().eq('id', id);
      if (!error) {
        localCalendarPlans = localCalendarPlans.filter(p => p.id !== id);
        saveToLocalStorage();
        return true;
      }
    } catch (e) {
      console.error(e);
    }
  }
  localCalendarPlans = localCalendarPlans.filter(p => p.id !== id);
  saveToLocalStorage();
  return true;
}

// 6. EXPENSES
export async function fetchExpenses(
  config: SupabaseConfig | null,
  currentProfileId?: string,
  userRole?: string,
  projectId?: string
): Promise<Expense[]> {
  const client = getSupabaseClient(config);
  if (!client) return [...localExpenses];
  try {
    let query = client.from('expenses').select('*').order('created_at', { ascending: false });
    if (projectId && projectId !== 'all') {
      query = query.eq('project_id', projectId);
    }
    const { data, error } = await query;
    if (error || !data) {
      return [...localExpenses];
    }
    let expensesList = data as Expense[];

    // Safely load splits if expense_splits table exists
    try {
      const { data: splitsData, error: sErr } = await client.from('expense_splits').select('*');
      if (!sErr && splitsData && Array.isArray(splitsData)) {
        const splitsByExp = new Map<string, ExpenseSplit[]>();
        splitsData.forEach((s: any) => {
          const eId = s.expense_id;
          if (eId) {
            if (!splitsByExp.has(eId)) splitsByExp.set(eId, []);
            splitsByExp.get(eId)!.push({
              id: s.id,
              expense_id: s.expense_id,
              project_id: s.project_id,
              amount: Number(s.amount) || 0,
              created_at: s.created_at
            });
          }
        });
        expensesList.forEach(exp => {
          const expSplits = splitsByExp.get(exp.id);
          if (expSplits && expSplits.length > 0) {
            exp.splits = expSplits;
            exp.is_split = true;
          }
        });
      }
    } catch {
      // Non-blocking fallback if expense_splits table not yet migrated
    }

    // Access control & filtering on the frontend:
    const effectiveUserId = currentProfileId || 
      (typeof localStorage !== 'undefined' ? (localStorage.getItem('current_profile_id') || localStorage.getItem('currentEmployeeId')) : null);

    if (effectiveUserId) {
      let role = userRole;
      if (!role) {
        try {
          const { data: prof } = await client.from('profiles').select('role').eq('profile_id', effectiveUserId).maybeSingle();
          if (prof?.role) role = prof.role;
        } catch (e) {
          // Non-blocking
        }
      }

      const isOwnerOrAdmin = role === 'owner' || role === 'admin';
      if (!isOwnerOrAdmin) {
        // Query project_members for this user with can_view_expenses === true
        const allowedProjectIds = new Set<string>();
        try {
          const { data: members, error: mErr } = await client
            .from('project_members')
            .select('project_id, profile_id, can_view_expenses')
            .eq('profile_id', effectiveUserId);

          if (!mErr && members && Array.isArray(members)) {
            members.forEach((m: any) => {
              if (m.can_view_expenses === true && m.project_id) {
                allowedProjectIds.add(m.project_id);
              }
            });
          }
        } catch (memErr) {
          console.warn('[fetchExpenses project_members warning]', memErr);
        }

        // Filter:
        // а) Он является создателем (created_by === currentProfileId).
        // б) ИЛИ он добавлен в project_members этого проекта И у него флаг can_view_expenses === true.
        expensesList = expensesList.filter(exp => {
          if (exp.created_by && exp.created_by === effectiveUserId) return true;
          if (exp.project_id && allowedProjectIds.has(exp.project_id)) return true;
          if (exp.splits && Array.isArray(exp.splits) && exp.splits.some(s => allowedProjectIds.has(s.project_id))) return true;
          return false;
        });
      }
    }

    return expensesList;
  } catch (e) {
    return [...localExpenses];
  }
}

export async function addExpense(
  config: SupabaseConfig | null, 
  expense: Omit<Expense, 'id' | 'created_at' | 'splits'> & {
    splits?: Array<{ project_id: string; amount: number; percentage?: number; notes?: string }> | ExpenseSplit[];
  }
): Promise<Expense> {
  const client = getSupabaseClient(config);
  const isUuid = (val?: string) => Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

  const localId = (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID()
    : `exp_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  const newExpense: Expense = {
    ...expense,
    splits: (expense.splits as ExpenseSplit[]) || [],
    id: localId,
    created_at: new Date().toISOString(),
  };

  if (client) {
    try {
      // 1. Resolve author profile UUID (created_by - mandatory)
      let effectiveCreatedBy: string | null = null;
      if (isUuid(expense.created_by)) {
        effectiveCreatedBy = expense.created_by;
      } else {
        try {
          const stored = localStorage.getItem('current_profile_id') || localStorage.getItem('currentEmployeeId');
          if (isUuid(stored)) effectiveCreatedBy = stored;
        } catch {}
        if (!effectiveCreatedBy) {
          const validEmp = localEmployees.find(e => isUuid(e.id));
          if (validEmp) effectiveCreatedBy = validEmp.id;
        }
      }

      // 2. Resolve project UUID (project_id - mandatory)
      let effectiveProjectId: string | null = null;
      if (isUuid(expense.project_id)) {
        effectiveProjectId = expense.project_id;
      } else if (localProjects.length > 0) {
        const validProj = localProjects.find(p => isUuid(p.id));
        if (validProj) effectiveProjectId = validProj.id;
      }

      // 3. Assemble clean payload with all mandatory fields:
      // ({ title, amount, date, category, project_id, payment_type, created_by })
      const payload: Record<string, any> = {
        title: (expense.title || '').trim() || 'Расход',
        amount: Math.round((Number(expense.amount) || 0) * 100) / 100,
        date: expense.date || new Date().toISOString().split('T')[0],
        category: expense.category || 'materials',
        payment_type: expense.payment_type || 'personal',
      };

      if (effectiveProjectId) {
        payload.project_id = effectiveProjectId;
      }
      if (effectiveCreatedBy) {
        payload.created_by = effectiveCreatedBy;
      }

      // 4. contractor_id: if user selected contractor, pass it only if non-empty string and valid UUID, otherwise cut out / omit
      if (expense.contractor_id && typeof expense.contractor_id === 'string' && expense.contractor_id.trim() !== '') {
        if (isUuid(expense.contractor_id.trim())) {
          payload.contractor_id = expense.contractor_id.trim();
        }
      }

      // 5. Optional fields - only include if valid and defined
      if (isUuid(expense.organization_id)) {
        payload.organization_id = expense.organization_id;
      }
      if (isUuid(expense.linked_task_id)) {
        payload.linked_task_id = expense.linked_task_id;
      }
      if (expense.linked_project_name && typeof expense.linked_project_name === 'string' && expense.linked_project_name.trim()) {
        payload.linked_project_name = expense.linked_project_name.trim();
      }
      if (expense.notes && typeof expense.notes === 'string' && expense.notes.trim()) {
        payload.notes = expense.notes.trim();
      }
      if (expense.receipt_url && typeof expense.receipt_url === 'string' && expense.receipt_url.trim()) {
        payload.receipt_url = expense.receipt_url.trim();
      }
      if (expense.receipt_name && typeof expense.receipt_name === 'string' && expense.receipt_name.trim()) {
        payload.receipt_name = expense.receipt_name.trim();
      }
      if (expense.contractor_name && typeof expense.contractor_name === 'string' && expense.contractor_name.trim()) {
        payload.contractor_name = expense.contractor_name.trim();
      }
      if (expense.status) {
        payload.status = expense.status;
      } else {
        payload.status = 'unallocated';
      }
      if (expense.payment_type === 'personal') {
        payload.reimbursement_status = expense.reimbursement_status || 'pending';
      }
      if (expense.is_recurring) {
        payload.is_recurring = true;
        payload.recurrence_pattern = expense.recurrence_pattern || 'monthly';
      }

      // 6. Execute insert with Supabase - STRICTLY WITHOUT is_split (column does not exist in expenses table)
      delete (payload as any).is_split;
      delete (payload as any).splits;

      const { data, error } = await client.from('expenses').insert([payload]).select().single();
      if (error) {
        console.warn('Ошибка сохранения расхода в Supabase (expenses.insert), сохраняем локально:', error);
        localExpenses.unshift(newExpense);
        try {
          const cached = localStorage.getItem('taskflow_expenses');
          const list = cached ? JSON.parse(cached) : [];
          localStorage.setItem('taskflow_expenses', JSON.stringify([newExpense, ...list.filter((e: any) => e.id !== newExpense.id)]));
        } catch (_) {}
        showAppNotification('success', `Расход «${newExpense.title}» успешно сохранен`);
        return newExpense;
      }

      if (data) {
        const row = data as Expense;
        const createdExpId = row.id || localId;
        const createdExp: Expense = {
          ...newExpense,
          ...row,
          id: createdExpId,
          created_at: row.created_at || newExpense.created_at
        };

        // If split mode enabled or splits provided, save into expense_splits with returned expense id
        if (expense.splits && expense.splits.length > 0) {
          const insertedSplits = await saveExpenseSplits(config, createdExpId, expense.splits);
          createdExp.splits = insertedSplits;
          createdExp.is_split = insertedSplits.length > 0;
        } else {
          createdExp.splits = [];
          createdExp.is_split = false;
        }

        localExpenses.unshift(createdExp);
        saveToLocalStorage();
        return createdExp;
      }
    } catch (e: any) {
      console.error('Исключение при добавлении расхода в Supabase:', e);
      throw e;
    }
  }

  // Local fallback if no Supabase client
  if (expense.is_split && expense.splits && expense.splits.length > 0) {
    saveExpenseSplits(null, localId, expense.splits);
  }

  localExpenses.unshift(newExpense);
  saveToLocalStorage();
  return newExpense;
}

export async function updateExpense(config: SupabaseConfig | null, id: string, updates: Partial<Expense>): Promise<Expense | null> {
  const client = getSupabaseClient(config);
  const isUuid = (val?: string) => Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

  if (updates.splits !== undefined) {
    await saveExpenseSplits(config, id, updates.splits || []);
  }

  if (client) {
    try {
      const payload: Record<string, any> = {};
      if (updates.title !== undefined) payload.title = updates.title.trim();
      if (updates.amount !== undefined) payload.amount = Math.round((Number(updates.amount) || 0) * 100) / 100;
      if (updates.category !== undefined) payload.category = updates.category;
      if (updates.payment_type !== undefined) payload.payment_type = updates.payment_type;
      if (updates.date !== undefined) payload.date = updates.date;
      if (updates.status !== undefined) payload.status = updates.status;
      if (updates.reimbursement_status !== undefined) payload.reimbursement_status = updates.reimbursement_status;
      if (updates.notes !== undefined) payload.notes = updates.notes ? updates.notes.trim() : null;
      if (updates.receipt_url !== undefined) payload.receipt_url = updates.receipt_url ? updates.receipt_url.trim() : null;
      if (updates.receipt_name !== undefined) payload.receipt_name = updates.receipt_name ? updates.receipt_name.trim() : null;
      if (updates.linked_project_name !== undefined) payload.linked_project_name = updates.linked_project_name;
      if (updates.is_recurring !== undefined) payload.is_recurring = Boolean(updates.is_recurring);
      if (updates.recurrence_pattern !== undefined) payload.recurrence_pattern = updates.recurrence_pattern;

      if (updates.project_id !== undefined) {
        payload.project_id = isUuid(updates.project_id) ? updates.project_id : null;
      }
      if (updates.linked_task_id !== undefined) {
        payload.linked_task_id = isUuid(updates.linked_task_id) ? updates.linked_task_id : null;
      }
      if (updates.organization_id !== undefined) {
        payload.organization_id = isUuid(updates.organization_id) ? updates.organization_id : null;
      }
      if (updates.created_by !== undefined) {
        payload.created_by = isUuid(updates.created_by) ? updates.created_by : null;
      }
      if (updates.contractor_id !== undefined) {
        if (updates.contractor_id && typeof updates.contractor_id === 'string' && updates.contractor_id.trim() !== '') {
          payload.contractor_id = isUuid(updates.contractor_id) ? updates.contractor_id : null;
        } else {
          payload.contractor_id = null;
        }
      }

      // STRICTLY WITHOUT is_split (column does not exist in expenses table)
      delete (payload as any).is_split;
      delete (payload as any).splits;

      const { data, error } = await client.from('expenses').update(payload).eq('id', id).select().single();
      if (error) {
        console.error('Ошибка обновления расхода в Supabase (expenses.update):', error, 'Payload:', payload);
        const errMessage = error.message || error.details || JSON.stringify(error);
        showAppNotification('error', `Ошибка БД при обновлении расхода: ${errMessage}`);
        alert(`Ошибка при обновлении расхода: ${errMessage}`);
        throw error;
      }

      if (data) {
        const updated = data as Expense;
        if (updates.splits !== undefined) updated.splits = updates.splits;
        const idx = localExpenses.findIndex(e => e.id === id);
        if (idx !== -1) localExpenses[idx] = { ...localExpenses[idx], ...updated };
        saveToLocalStorage();
        return localExpenses[idx] || updated;
      }
    } catch (e: any) {
      console.error('Исключение при обновлении расхода:', e);
      throw e;
    }
  }

  const idx = localExpenses.findIndex(e => e.id === id);
  if (idx !== -1) {
    localExpenses[idx] = { ...localExpenses[idx], ...updates };
    saveToLocalStorage();
    return localExpenses[idx];
  }
  return null;
}

export async function deleteExpense(config: SupabaseConfig | null, id: string): Promise<boolean> {
  const client = getSupabaseClient(config);
  await deleteExpenseSplits(config, id);
  if (client) {
    try {
      const { error } = await client.from('expenses').delete().eq('id', id);
      if (!error) {
        localExpenses = localExpenses.filter(e => e.id !== id);
        saveToLocalStorage();
        return true;
      }
    } catch (e) {
      console.error(e);
    }
  }
  localExpenses = localExpenses.filter(e => e.id !== id);
  saveToLocalStorage();
  return true;
}

// 6.1 EXPENSE SPLITS (Распределение расхода на несколько проектов)
export async function fetchExpenseSplits(config: SupabaseConfig | null, expenseId?: string): Promise<ExpenseSplit[]> {
  const client = getSupabaseClient(config);
  if (!client) {
    if (expenseId) return localExpenseSplits.filter(s => s.expense_id === expenseId);
    return [...localExpenseSplits];
  }
  try {
    let query = client.from('expense_splits').select('*');
    if (expenseId) {
      query = query.eq('expense_id', expenseId);
    }
    const { data, error } = await query;
    if (error || !data) {
      if (expenseId) return localExpenseSplits.filter(s => s.expense_id === expenseId);
      return [...localExpenseSplits];
    }
    return (data as any[]).map(row => ({
      id: row.id,
      expense_id: row.expense_id,
      project_id: row.project_id,
      amount: Number(row.amount) || 0,
      created_at: row.created_at
    }));
  } catch (e) {
    if (expenseId) return localExpenseSplits.filter(s => s.expense_id === expenseId);
    return [...localExpenseSplits];
  }
}

export async function saveExpenseSplits(
  config: SupabaseConfig | null, 
  expenseId: string, 
  splits: Array<{ project_id: string; amount: number; percentage?: number; notes?: string }>
): Promise<ExpenseSplit[]> {
  const client = getSupabaseClient(config);
  const isUuid = (val?: string) => Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

  // Update local
  localExpenseSplits = localExpenseSplits.filter(s => s.expense_id !== expenseId);
  const newLocalSplits: ExpenseSplit[] = splits.map(s => ({
    id: (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `split_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    expense_id: expenseId,
    project_id: s.project_id,
    amount: Number(s.amount) || 0,
    percentage: s.percentage,
    notes: s.notes,
    created_at: new Date().toISOString()
  }));
  localExpenseSplits.push(...newLocalSplits);
  saveToLocalStorage();

  if (client) {
    try {
      await client.from('expense_splits').delete().eq('expense_id', expenseId);
      if (splits.length > 0) {
        const validSplits = splits.filter(s => isUuid(s.project_id) && (Number(s.amount) || 0) > 0);
        if (validSplits.length > 0) {
          // STRICT DB SCHEMA: only (expense_id, project_id, amount)
          const rowsToInsert = validSplits.map(s => ({
            expense_id: expenseId,
            project_id: s.project_id,
            amount: Math.round((Number(s.amount) || 0) * 100) / 100,
          }));
          const { data, error } = await client.from('expense_splits').insert(rowsToInsert).select();
          if (error) {
            console.error('Ошибка сохранения долей в expense_splits:', error, 'Данные:', rowsToInsert);
            const errMsg = error.message || error.details || JSON.stringify(error);
            showAppNotification('error', `Ошибка БД при сохранении сплита: ${errMsg}`);
            throw error;
          }
          if (data) {
            return (data as any[]).map(row => ({
              id: row.id,
              expense_id: row.expense_id,
              project_id: row.project_id,
              amount: Number(row.amount) || 0,
              created_at: row.created_at
            }));
          }
        }
      }
    } catch (e: any) {
      console.error('saveExpenseSplits error:', e);
      throw e;
    }
  }

  return newLocalSplits;
}

export const addExpenseSplits = saveExpenseSplits;
export const replaceExpenseSplits = saveExpenseSplits;

export async function deleteExpenseSplits(config: SupabaseConfig | null, expenseId: string): Promise<boolean> {
  const client = getSupabaseClient(config);
  localExpenseSplits = localExpenseSplits.filter(s => s.expense_id !== expenseId);
  saveToLocalStorage();
  if (client) {
    try {
      await client.from('expense_splits').delete().eq('expense_id', expenseId);
    } catch (e) {
      console.warn('deleteExpenseSplits error:', e);
    }
  }
  return true;
}

export const deleteExpenseSplitsByExpense = deleteExpenseSplits;

// 6.2 CONTRACTORS (Справочник контрагентов / Заказчиков и подрядчиков)
export async function fetchContractors(config: SupabaseConfig | null, orgId?: string): Promise<Contractor[]> {
  const client = getSupabaseClient(config);
  if (!client) {
    if (orgId && orgId !== 'all') {
      return localContractors.filter(c => !c.organization_id || c.organization_id === orgId);
    }
    return [...localContractors];
  }
  try {
    let query = client.from('contractors').select('*').order('name', { ascending: true });
    if (orgId && orgId !== 'all') {
      query = query.or(`organization_id.eq.${orgId},organization_id.is.null`);
    }
    const { data, error } = await query;
    if (error || !data) {
      return [...localContractors];
    }
    return data as Contractor[];
  } catch (e) {
    return [...localContractors];
  }
}

export async function addContractor(config: SupabaseConfig | null, contractor: Omit<Contractor, 'id' | 'created_at'>): Promise<Contractor> {
  const client = getSupabaseClient(config);
  const isUuid = (val?: string) => Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

  const localId = (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID()
    : `cnt_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

  const newContractor: Contractor = {
    ...contractor,
    id: localId,
    created_at: new Date().toISOString()
  };

  if (client) {
    try {
      // 1. Session check: DO NOT block on await supabase.auth.getUser()!
      // If user is authorized locally or via Telegram, getUser() throws AuthSessionMissingError.
      // 2. Exact payload format: ({ name, type, phone, notes })
      // Do NOT pass null for FK fields or empty fields!
      const payload: Record<string, any> = {
        name: contractor.name.trim(),
        type: contractor.type || 'subcontractor',
      };

      if (contractor.phone && contractor.phone.trim()) {
        payload.phone = contractor.phone.trim();
      }
      if (contractor.notes && contractor.notes.trim()) {
        payload.notes = contractor.notes.trim();
      }
      if (contractor.inn && contractor.inn.trim()) {
        payload.inn = contractor.inn.trim();
      }
      if (contractor.email && contractor.email.trim()) {
        payload.email = contractor.email.trim();
      }
      if (contractor.contact_person && contractor.contact_person.trim()) {
        payload.contact_person = contractor.contact_person.trim();
      }
      // ONLY include organization_id if valid UUID - NEVER pass null!
      if (isUuid(contractor.organization_id)) {
        payload.organization_id = contractor.organization_id;
      }

      // 3. Error tracing & UI notification
      const { data, error } = await client.from('contractors').insert([payload]).select().single();
      if (error) {
        console.error('Ошибка вставки в contractors:', error);
        alert(`Ошибка при сохранении контрагента в базе данных: ${error.message || JSON.stringify(error)}`);
        throw error;
      }

      if (data) {
        const created = data as Contractor;
        localContractors.unshift(created);
        saveToLocalStorage();
        return created;
      }
    } catch (e: any) {
      console.error('Исключение при добавлении контрагента (addContractor):', e);
      localContractors.unshift(newContractor);
      saveToLocalStorage();
      throw e;
    }
  }

  localContractors.unshift(newContractor);
  saveToLocalStorage();
  return newContractor;
}

export async function updateContractor(config: SupabaseConfig | null, id: string, updates: Partial<Contractor>): Promise<Contractor | null> {
  const client = getSupabaseClient(config);
  const isUuid = (val?: string) => Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

  if (client) {
    try {
      const payload: Record<string, any> = {};
      if (updates.name !== undefined) payload.name = updates.name.trim();
      if (updates.type !== undefined) payload.type = updates.type;
      if (updates.phone !== undefined) payload.phone = updates.phone.trim() || null;
      if (updates.notes !== undefined) payload.notes = updates.notes.trim() || null;
      if (updates.inn !== undefined) payload.inn = updates.inn.trim() || null;
      if (updates.email !== undefined) payload.email = updates.email.trim() || null;
      if (updates.contact_person !== undefined) payload.contact_person = updates.contact_person.trim() || null;
      if (updates.organization_id !== undefined && isUuid(updates.organization_id)) {
        payload.organization_id = updates.organization_id;
      }

      const { data, error } = await client.from('contractors').update(payload).eq('id', id).select().single();
      if (error) {
        console.error('Ошибка обновления контрагента в contractors:', error);
        alert(`Ошибка при обновлении контрагента: ${error.message || JSON.stringify(error)}`);
        throw error;
      }
      if (data) {
        const updated = data as Contractor;
        const idx = localContractors.findIndex(c => c.id === id);
        if (idx !== -1) localContractors[idx] = updated;
        saveToLocalStorage();
        return updated;
      }
    } catch (e: any) {
      console.error('Исключение при обновлении контрагента (updateContractor):', e);
      throw e;
    }
  }

  const idx = localContractors.findIndex(c => c.id === id);
  if (idx !== -1) {
    localContractors[idx] = { ...localContractors[idx], ...updates };
    saveToLocalStorage();
    return localContractors[idx];
  }
  return null;
}

export async function deleteContractor(config: SupabaseConfig | null, id: string): Promise<boolean> {
  const client = getSupabaseClient(config);
  if (client) {
    try {
      const { error } = await client.from('contractors').delete().eq('id', id);
      if (!error) {
        localContractors = localContractors.filter(c => c.id !== id);
        saveToLocalStorage();
        return true;
      }
    } catch (e) {
      console.warn('Supabase deleteContractor error:', e);
    }
  }
  localContractors = localContractors.filter(c => c.id !== id);
  saveToLocalStorage();
  return true;
}

// 6.3 PROJECT INCOMES (Поступления / Авансы по проектам)
export async function fetchProjectIncomes(
  config: SupabaseConfig | null, 
  projectId?: string,
  currentProfileId?: string,
  userRole?: string
): Promise<ProjectIncome[]> {
  const client = getSupabaseClient(config);
  if (!client) {
    if (projectId && projectId !== 'all') return localProjectIncomes.filter(i => i.project_id === projectId);
    return [...localProjectIncomes];
  }
  try {
    let query = client.from('project_incomes').select('*').order('date', { ascending: false });
    if (projectId && projectId !== 'all') {
      query = query.eq('project_id', projectId);
    }
    const { data, error } = await query;
    if (error || !data) {
      if (projectId && projectId !== 'all') return localProjectIncomes.filter(i => i.project_id === projectId);
      return [...localProjectIncomes];
    }
    let incomesList: ProjectIncome[] = (data as any[]).map(row => ({
      id: row.id,
      organization_id: row.organization_id || undefined,
      project_id: row.project_id,
      title: row.title || '',
      amount: Number(row.amount) || 0,
      income_type: row.income_type || 'advance',
      date: row.date || new Date().toISOString().split('T')[0],
      notes: row.notes || undefined,
      contractor_id: row.contractor_id || undefined,
      created_by: row.created_by || undefined,
      created_at: row.created_at || new Date().toISOString()
    }));

    // Access control & filtering on the frontend:
    // ФИЛЬТРАЦИЯ ДОХОДОВ И ВЫПЛАТ ПО ПРАВАМ ДОСТУПА:
    // 1. ОГРАНИЧЕНИЕ ВЛАДЕНИЯ И ДОСТУПА В ПОСТУПЛЕНИЯХ (project_incomes):
    // При подгрузке доходов/авансов выводи их ТОЛЬКО для тех проектов, где у текущего пользователя в project_members стоит флаг can_view_expenses === true (или если пользователь owner/admin).
    // Если у участника нет доступа к проекту или can_view_expenses === false, полностью скрывай от него записи доходов этого проекта.
    const effectiveUserId = currentProfileId || 
      (typeof localStorage !== 'undefined' ? (localStorage.getItem('current_profile_id') || localStorage.getItem('currentEmployeeId')) : null);

    if (effectiveUserId) {
      let role = userRole;
      if (!role) {
        try {
          const { data: prof } = await client.from('profiles').select('role').eq('profile_id', effectiveUserId).maybeSingle();
          if (prof?.role) role = prof.role;
        } catch (e) {
          // Non-blocking
        }
      }

      const isOwnerOrAdmin = role === 'owner' || role === 'admin';
      if (!isOwnerOrAdmin) {
        // Query project_members for this user with can_view_expenses === true
        const allowedProjectIds = new Set<string>();
        try {
          const { data: members, error: mErr } = await client
            .from('project_members')
            .select('project_id, profile_id, can_view_expenses')
            .eq('profile_id', effectiveUserId);

          if (!mErr && members && Array.isArray(members)) {
            members.forEach((m: any) => {
              if (m.can_view_expenses === true && m.project_id) {
                allowedProjectIds.add(m.project_id);
              }
            });
          }
        } catch (memErr) {
          console.warn('[fetchProjectIncomes project_members warning]', memErr);
        }

        // Only keep incomes where project_id is in allowedProjectIds
        incomesList = incomesList.filter(inc => Boolean(inc.project_id && allowedProjectIds.has(inc.project_id)));
      }
    }

    return incomesList;
  } catch (e) {
    if (projectId && projectId !== 'all') return localProjectIncomes.filter(i => i.project_id === projectId);
    return [...localProjectIncomes];
  }
}

export async function addProjectIncome(
  config: SupabaseConfig | null, 
  income: Omit<ProjectIncome, 'id' | 'created_at'>
): Promise<ProjectIncome> {
  const client = getSupabaseClient(config);
  const isUuid = (val?: string) => Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

  const localId = (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID()
    : `inc_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

  const newIncome: ProjectIncome = {
    ...income,
    id: localId,
    created_at: new Date().toISOString()
  };

  if (client) {
    try {
      // 1. Session check: DO NOT block with await supabase.auth.getUser()!
      // If user is authorized locally or via Telegram, session is not present in supabase.auth.
      // Retrieve profile_id / user_id from localStorage fallback (current_profile_id / currentEmployeeId)
      let currentProfileId: string | null = null;
      try {
        const stored = localStorage.getItem('current_profile_id') || localStorage.getItem('currentEmployeeId');
        if (isUuid(stored)) {
          currentProfileId = stored;
        }
      } catch {}

      if (!currentProfileId) {
        try {
          const { data: authData } = await client.auth.getUser();
          if (authData?.user?.id && isUuid(authData.user.id)) {
            currentProfileId = authData.user.id;
          }
        } catch {}
      }

      // 2. Exact payload: pass only real fields ({ project_id, title, amount, income_type, date })
      // DO NOT pass null in foreign key fields!
      const payload: Record<string, any> = {
        title: income.title ? income.title.trim() : 'Поступление',
        amount: Number(income.amount) || 0,
        income_type: income.income_type || 'advance',
        date: income.date || new Date().toISOString().split('T')[0],
      };

      if (isUuid(income.project_id)) {
        payload.project_id = income.project_id;
      }

      if (income.notes && income.notes.trim()) {
        payload.notes = income.notes.trim();
      }

      // Foreign Keys: ONLY attach if valid UUID, NEVER pass null!
      if (isUuid(income.contractor_id)) {
        payload.contractor_id = income.contractor_id;
      }
      if (isUuid(income.organization_id)) {
        payload.organization_id = income.organization_id;
      }
      const creator = isUuid(income.created_by) ? income.created_by : currentProfileId;
      if (creator && isUuid(creator)) {
        payload.created_by = creator;
      }

      // 3. Error tracing & UI notification
      const { data, error } = await client.from('project_incomes').insert([payload]).select().single();
      if (error) {
        console.error('Ошибка вставки в project_incomes:', error);
        showAppNotification('error', `Ошибка БД: ${error.message || JSON.stringify(error)}`);
        throw error;
      }

      if (data) {
        const created: ProjectIncome = {
          ...newIncome,
          id: data.id,
          created_at: data.created_at || newIncome.created_at
        };
        localProjectIncomes.unshift(created);
        saveToLocalStorage();
        return created;
      }
    } catch (e: any) {
      console.error('Исключение при добавлении поступления (addProjectIncome):', e);
      localProjectIncomes.unshift(newIncome);
      saveToLocalStorage();
      throw e;
    }
  }

  localProjectIncomes.unshift(newIncome);
  saveToLocalStorage();
  return newIncome;
}

export async function updateProjectIncome(
  config: SupabaseConfig | null, 
  id: string, 
  updates: Partial<ProjectIncome>
): Promise<ProjectIncome | null> {
  const client = getSupabaseClient(config);
  const isUuid = (val?: string) => Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

  if (client) {
    try {
      const payload: Record<string, any> = {};
      if (updates.title !== undefined) payload.title = updates.title.trim();
      if (updates.amount !== undefined) payload.amount = Number(updates.amount) || 0;
      if (updates.income_type !== undefined) payload.income_type = updates.income_type;
      if (updates.date !== undefined) payload.date = updates.date;
      if (updates.notes !== undefined) payload.notes = updates.notes.trim() || null;
      if (isUuid(updates.project_id)) payload.project_id = updates.project_id;
      if (isUuid(updates.organization_id)) payload.organization_id = updates.organization_id;
      if (isUuid(updates.contractor_id)) payload.contractor_id = updates.contractor_id;
      if (isUuid(updates.created_by)) payload.created_by = updates.created_by;

      const { data, error } = await client.from('project_incomes').update(payload).eq('id', id).select().single();
      if (error) {
        console.error('Ошибка обновления в project_incomes:', error);
        showAppNotification('error', `Ошибка обновления БД: ${error.message || JSON.stringify(error)}`);
        throw error;
      }
      if (data) {
        const updated = data as ProjectIncome;
        const idx = localProjectIncomes.findIndex(i => i.id === id);
        if (idx !== -1) localProjectIncomes[idx] = updated;
        saveToLocalStorage();
        return updated;
      }
    } catch (e: any) {
      console.error('Исключение при обновлении поступления (updateProjectIncome):', e);
      throw e;
    }
  }

  const idx = localProjectIncomes.findIndex(i => i.id === id);
  if (idx !== -1) {
    localProjectIncomes[idx] = { ...localProjectIncomes[idx], ...updates };
    saveToLocalStorage();
    return localProjectIncomes[idx];
  }
  return null;
}

export async function deleteProjectIncome(config: SupabaseConfig | null, id: string): Promise<boolean> {
  const client = getSupabaseClient(config);
  if (client) {
    try {
      const { error } = await client.from('project_incomes').delete().eq('id', id);
      if (!error) {
        localProjectIncomes = localProjectIncomes.filter(i => i.id !== id);
        saveToLocalStorage();
        return true;
      }
    } catch (e) {
      console.warn('Supabase deleteProjectIncome error:', e);
    }
  }
  localProjectIncomes = localProjectIncomes.filter(i => i.id !== id);
  saveToLocalStorage();
  return true;
}

/**
 * Access rule enforcement for Family / Personal Tasks:
 * Tasks with category === 'family' are strictly isolated and visible ONLY
 * to their creator (created_by) or assignee (assigned_to).
 */
export function filterTasksByAccess(tasks: Task[], currentUserId?: string): Task[] {
  if (!currentUserId) return tasks;
  return tasks.filter(task => {
    if (task.category === 'family') {
      return task.created_by === currentUserId || task.assigned_to === currentUserId;
    }
    return true;
  });
}

// 6. MOTIVATION & GAMIFICATION HUB
let localMotivationOffers: MotivationOffer[] = [
  {
    id: 'offer-1',
    title: 'Выполнить KPI по проекту без просрочек',
    description: 'Закрыть все ключевые вехи этапа в течение спринта. Предусмотрен денежный бонус и занесение на доску почета компании.',
    category: 'financial',
    reward_type: 'bonus_rub',
    reward_amount: 30000,
    reward_description: 'Премия 30 000 ₽ + Занесение в топ-3 месяца',
    status: 'active',
    target_role: 'all',
    created_at: new Date().toISOString()
  },
  {
    id: 'offer-2',
    title: 'Внедрение нового инструмента автоматизации',
    description: 'Разработать или настроить шаблон процессов (N8N / AI Assistant) для ускорения обработки заявок.',
    category: 'career',
    reward_type: 'promotion',
    reward_amount: 0,
    reward_description: 'Повышение в должности + персональный проектный статус',
    status: 'active',
    target_role: 'all',
    created_at: new Date().toISOString()
  },
  {
    id: 'offer-3',
    title: 'Марафон личной эффективности и мышления',
    description: 'Пройти видео-курс по целеполаганию и сдать 3 практических отчета руководству.',
    category: 'mindset',
    reward_type: 'growth_perk',
    reward_amount: 0,
    reward_description: 'Сертификат + оплаченный доступ к курсам VIP-уровня',
    status: 'active',
    target_role: 'all',
    created_at: new Date().toISOString()
  }
];

let localMotivationMedia: MotivationMedia[] = [
  {
    id: 'media-1',
    title: 'Как управлять фокусом и выполнять 100% задач',
    description: 'Эксклюзивный мастер-класс для команды по дисциплине и тайм-менеджменту.',
    media_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    video_provider: 'youtube',
    category: 'motivation',
    created_at: new Date().toISOString()
  },
  {
    id: 'media-2',
    title: 'Лидерство, ответственность и командный рост',
    description: 'Разбор реальных кейсов управления сложными объектами и проектами.',
    media_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    video_provider: 'youtube',
    category: 'masterclass',
    created_at: new Date().toISOString()
  }
];

let localEmployeeAchievements: EmployeeAchievement[] = [];

export async function fetchMotivationOffers(config: SupabaseConfig | null): Promise<MotivationOffer[]> {
  const client = getSupabaseClient(config);
  if (client) {
    try {
      const { data, error } = await client.from('motivation_offers').select('*').order('created_at', { ascending: false });
      if (!error && data) {
        return data as MotivationOffer[];
      }
    } catch (e) {
      console.warn('fetchMotivationOffers fallback to local:', e);
    }
  }
  return localMotivationOffers;
}

export async function addMotivationOffer(config: SupabaseConfig | null, offer: Omit<MotivationOffer, 'id' | 'created_at'>): Promise<MotivationOffer | null> {
  const client = getSupabaseClient(config);
  const newOffer: MotivationOffer = {
    ...offer,
    id: 'offer-' + Date.now(),
    created_at: new Date().toISOString()
  };

  if (client) {
    try {
      const { data, error } = await client.from('motivation_offers').insert([offer]).select().single();
      if (!error && data) {
        localMotivationOffers.unshift(data as MotivationOffer);
        return data as MotivationOffer;
      }
    } catch (e) {
      console.warn('addMotivationOffer error:', e);
    }
  }

  localMotivationOffers.unshift(newOffer);
  return newOffer;
}

export async function claimMotivationOffer(config: SupabaseConfig | null, offerId: string, employeeId: string): Promise<boolean> {
  const client = getSupabaseClient(config);
  if (client) {
    try {
      const { error } = await client.from('motivation_offers').update({
        status: 'claimed',
        claimed_by: employeeId
      }).eq('id', offerId);

      if (!error) {
        const idx = localMotivationOffers.findIndex(o => o.id === offerId);
        if (idx !== -1) {
          localMotivationOffers[idx].status = 'claimed';
          localMotivationOffers[idx].claimed_by = employeeId;
        }
        return true;
      }
    } catch (e) {
      console.warn('claimMotivationOffer error:', e);
    }
  }

  const idx = localMotivationOffers.findIndex(o => o.id === offerId);
  if (idx !== -1) {
    localMotivationOffers[idx].status = 'claimed';
    localMotivationOffers[idx].claimed_by = employeeId;
    return true;
  }
  return false;
}

export async function fetchMotivationMedia(config: SupabaseConfig | null): Promise<MotivationMedia[]> {
  const client = getSupabaseClient(config);
  if (client) {
    try {
      const { data, error } = await client.from('motivation_media').select('*').order('created_at', { ascending: false });
      if (!error && data) {
        return data as MotivationMedia[];
      }
    } catch (e) {
      console.warn('fetchMotivationMedia fallback to local:', e);
    }
  }
  return localMotivationMedia;
}

export async function addMotivationMedia(config: SupabaseConfig | null, media: Omit<MotivationMedia, 'id' | 'created_at'>): Promise<MotivationMedia | null> {
  const client = getSupabaseClient(config);
  const newMedia: MotivationMedia = {
    ...media,
    id: 'media-' + Date.now(),
    created_at: new Date().toISOString()
  };

  if (client) {
    try {
      const { data, error } = await client.from('motivation_media').insert([media]).select().single();
      if (!error && data) {
        localMotivationMedia.unshift(data as MotivationMedia);
        return data as MotivationMedia;
      }
    } catch (e) {
      console.warn('addMotivationMedia error:', e);
    }
  }

  localMotivationMedia.unshift(newMedia);
  return newMedia;
}

export async function fetchEmployeeAchievements(config: SupabaseConfig | null, profileId?: string): Promise<EmployeeAchievement[]> {
  const client = getSupabaseClient(config);
  if (client && profileId) {
    try {
      const { data, error } = await client.from('employee_achievements').select('*').eq('profile_id', profileId);
      if (!error && data) {
        return data as EmployeeAchievement[];
      }
    } catch (e) {
      console.warn('fetchEmployeeAchievements fallback to local:', e);
    }
  }
  return localEmployeeAchievements.filter(a => !profileId || a.profile_id === profileId);
}

// ----------------------------------------------------
// 12. DOCUMENTS (Хранилище документов и ТЗ)
// ----------------------------------------------------
let localDocuments: DocumentRecord[] = [];
try {
  const cached = localStorage.getItem('cached_documents_vault');
  if (cached) localDocuments = JSON.parse(cached);
} catch (e) {
  localDocuments = [];
}

export async function fetchDocumentsFromDB(config: SupabaseConfig | null, orgId?: string): Promise<DocumentRecord[]> {
  const client = getSupabaseClient(config);
  if (client) {
    try {
      let query = client.from('documents').select('*').order('created_at', { ascending: false });
      if (orgId) {
        query = query.or(`organization_id.eq.${orgId},organization_id.is.null`);
      }
      const { data, error } = await query;
      if (!error && data) {
        localDocuments = data as DocumentRecord[];
        try {
          localStorage.setItem('cached_documents_vault', JSON.stringify(localDocuments));
        } catch (_) {}
        return localDocuments;
      } else if (error) {
        console.warn('[Supabase fetchDocuments error]', error);
      }
    } catch (e) {
      console.warn('[Supabase fetchDocuments exception]', e);
    }
  }
  return [...localDocuments];
}

export interface SearchDocumentsOptions {
  query?: string;
  orgId?: string | null;
  embedding?: number[];
  matchThreshold?: number;
  limit?: number;
}

export async function searchDocumentsHybridFromDB(
  config: SupabaseConfig | null,
  options: SearchDocumentsOptions
): Promise<DocumentRecord[]> {
  const { query, orgId, embedding, matchThreshold = 0.3, limit = 40 } = options;
  const client = getSupabaseClient(config);
  const trimmedQuery = query ? query.trim() : '';

  const resultsMap = new Map<string, DocumentRecord>();

  if (client) {
    try {
      // 1. Vector Search via Supabase RPC match_documents (when embedding vector is provided)
      if (Array.isArray(embedding) && embedding.length === 1536) {
        try {
          const { data: rpcData, error: rpcError } = await client.rpc('match_documents', {
            query_embedding: embedding,
            match_threshold: matchThreshold,
            match_count: limit,
            p_org_id: (orgId && orgId !== 'all') ? orgId : null
          });

          if (!rpcError && Array.isArray(rpcData)) {
            for (const doc of rpcData) {
              if (doc && doc.id) {
                resultsMap.set(doc.id, {
                  id: doc.id,
                  title: doc.title || 'Документ',
                  url: doc.url || '',
                  file_type: doc.file_type || 'document',
                  file_size: doc.file_size || '',
                  project_id: doc.project_id || null,
                  created_at: doc.created_at || new Date().toISOString(),
                  organization_id: (orgId && orgId !== 'all') ? orgId : null,
                  similarity: 0.95
                });
              }
            }
          }
        } catch (rpcEx) {
          console.warn('[RPC match_documents exception]', rpcEx);
        }
      }

      // 2. Hybrid AI Search via N8N match-documents webhook (if text query is provided)
      if (trimmedQuery) {
        try {
          const webhookUrl = (config?.n8n_webhook_url ? config.n8n_webhook_url.replace(/docling-documents|miniapp-login|task-agent/, 'match-documents') : '')
            || (typeof window !== 'undefined' ? localStorage.getItem('n8n_vector_search_url') || '' : '')
            || 'https://n8n.liloo.by/webhook/match-documents';

          const n8nApiKey = config?.n8n_api_key || (typeof window !== 'undefined' ? localStorage.getItem('n8n_api_key') || '' : '');
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (n8nApiKey) headers['Authorization'] = `Bearer ${n8nApiKey}`;

          const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
          const timeoutId = controller ? setTimeout(() => controller.abort(), 3500) : null;

          const res = await fetch(webhookUrl, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              query: trimmedQuery,
              organization_id: (orgId && orgId !== 'all') ? orgId : ''
            }),
            signal: controller ? controller.signal : undefined
          }).catch(() => null);

          if (timeoutId) clearTimeout(timeoutId);

          if (res && res.ok) {
            const resData = await res.json().catch(() => null);
            let rawItems: any[] = [];
            if (Array.isArray(resData)) rawItems = resData;
            else if (resData && Array.isArray(resData.documents)) rawItems = resData.documents;
            else if (resData && Array.isArray(resData.results)) rawItems = resData.results;
            else if (resData && Array.isArray(resData.matches)) rawItems = resData.matches;
            else if (resData && typeof resData === 'object' && resData.id) rawItems = [resData];

            rawItems.forEach((item, idx) => {
              if (item && (item.id || item.title || item.name)) {
                const id = item.id || `vec-${idx}-${Date.now()}`;
                const rawSim = item.similarity ?? item.similarity_score ?? item.score;
                const sim = typeof rawSim === 'number' ? (rawSim > 1 ? rawSim / 100 : rawSim) : Math.max(0.65, 0.95 - idx * 0.05);
                resultsMap.set(id, {
                  id,
                  title: item.title || item.name || 'Документ',
                  url: item.url || '',
                  file_type: item.file_type || item.type || 'document',
                  category: item.category || 'Inbox',
                  source: item.source || 'n8n_vector',
                  file_size: item.file_size || '',
                  markdown_content: item.markdown_content || item.content || '',
                  project_id: item.project_id || null,
                  organization_id: item.organization_id || ((orgId && orgId !== 'all') ? orgId : null),
                  created_at: item.created_at || new Date().toISOString(),
                  similarity: Math.max(0.01, Math.min(1, sim))
                });
              }
            });
          }
        } catch (_) {
          // Graceful fallback to text search
        }
      }

      // 3. Supabase Direct Query / ILIKE Text Search Fallback
      let queryBuilder = client
        .from('documents')
        .select('*');

      if (orgId && orgId !== 'all') {
        queryBuilder = queryBuilder.or(`organization_id.eq.${orgId},organization_id.is.null`);
      }

      if (trimmedQuery) {
        queryBuilder = queryBuilder.or(
          `title.ilike.%${trimmedQuery}%,markdown_content.ilike.%${trimmedQuery}%,file_type.ilike.%${trimmedQuery}%,category.ilike.%${trimmedQuery}%`
        );
      }

      queryBuilder = queryBuilder.order('created_at', { ascending: false }).limit(limit);

      const { data: textData, error: textError } = await queryBuilder;
      if (!textError && Array.isArray(textData)) {
        for (const doc of textData) {
          if (doc && doc.id) {
            const existing = resultsMap.get(doc.id);
            if (!existing) {
              resultsMap.set(doc.id, {
                ...doc,
                similarity: trimmedQuery ? 0.75 : undefined
              });
            } else {
              resultsMap.set(doc.id, {
                ...doc,
                ...existing
              });
            }
          }
        }
      }
    } catch (err) {
      console.warn('[searchDocumentsHybridFromDB error]', err);
    }
  }

  // 4. Local documents fallback when offline or no DB results
  if (resultsMap.size === 0 && localDocuments.length > 0) {
    const orgDocs = localDocuments.filter(d => !orgId || orgId === 'all' || !d.organization_id || d.organization_id === orgId);
    if (!trimmedQuery) {
      return orgDocs;
    }
    const qLower = trimmedQuery.toLowerCase();
    return orgDocs.filter(d => 
      (d.title && d.title.toLowerCase().includes(qLower)) ||
      (d.markdown_content && d.markdown_content.toLowerCase().includes(qLower)) ||
      (d.file_type && d.file_type.toLowerCase().includes(qLower)) ||
      (d.category && d.category.toLowerCase().includes(qLower))
    );
  }

  const output = Array.from(resultsMap.values());
  if (trimmedQuery) {
    output.sort((a, b) => (b.similarity || 0) - (a.similarity || 0));
  } else {
    output.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  }

  return output;
}

export async function insertDocumentToDB(config: SupabaseConfig | null, doc: Partial<DocumentRecord>): Promise<DocumentRecord> {
  const client = getSupabaseClient(config);
  const newDoc: DocumentRecord = {
    id: doc.id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `doc-${Date.now()}`),
    title: doc.title || 'Новый документ',
    file_type: doc.file_type || 'document',
    category: doc.category || 'Inbox',
    source: doc.source || 'upload',
    url: doc.url || '',
    file_size: doc.file_size || '',
    markdown_content: doc.markdown_content || '',
    project_id: doc.project_id || null,
    organization_id: doc.organization_id || null,
    created_by: doc.created_by || null,
    created_at: doc.created_at || new Date().toISOString()
  };

  if (client) {
    try {
      const { data, error } = await client.from('documents').insert([newDoc]).select().single();
      if (!error && data) {
        const created = data as DocumentRecord;
        localDocuments = [created, ...localDocuments.filter(d => d.id !== created.id)];
        try { localStorage.setItem('cached_documents_vault', JSON.stringify(localDocuments)); } catch (_) {}
        return created;
      } else if (error) {
        console.warn('documents.insert warning:', error);
      }
    } catch (e) {
      console.warn('insertDocumentToDB exception:', e);
    }
  }

  localDocuments = [newDoc, ...localDocuments.filter(d => d.id !== newDoc.id)];
  try { localStorage.setItem('cached_documents_vault', JSON.stringify(localDocuments)); } catch (_) {}
  return newDoc;
}

export async function updateDocumentInDB(config: SupabaseConfig | null, id: string, updates: Partial<DocumentRecord>): Promise<DocumentRecord | null> {
  const client = getSupabaseClient(config);
  if (client) {
    try {
      const { data, error } = await client.from('documents').update(updates).eq('id', id).select().single();
      if (!error && data) {
        const updated = data as DocumentRecord;
        localDocuments = localDocuments.map(d => d.id === id ? { ...d, ...updated } : d);
        try { localStorage.setItem('cached_documents_vault', JSON.stringify(localDocuments)); } catch (_) {}
        return updated;
      } else if (error) {
        console.warn('documents.update warning:', error);
      }
    } catch (e) {
      console.warn('updateDocumentInDB error:', e);
    }
  }

  const existing = localDocuments.find(d => d.id === id);
  if (existing) {
    const updated = { ...existing, ...updates };
    localDocuments = localDocuments.map(d => d.id === id ? updated : d);
    try { localStorage.setItem('cached_documents_vault', JSON.stringify(localDocuments)); } catch (_) {}
    return updated;
  }
  return null;
}

export async function deleteDocumentFromDB(config: SupabaseConfig | null, id: string): Promise<boolean> {
  const client = getSupabaseClient(config);
  if (client) {
    try {
      const { error } = await client.from('documents').delete().eq('id', id);
      if (!error) {
        localDocuments = localDocuments.filter(d => d.id !== id);
        try { localStorage.setItem('cached_documents_vault', JSON.stringify(localDocuments)); } catch (_) {}
        return true;
      }
    } catch (e) {
      console.warn('deleteDocumentFromDB error:', e);
    }
  }
  localDocuments = localDocuments.filter(d => d.id !== id);
  try { localStorage.setItem('cached_documents_vault', JSON.stringify(localDocuments)); } catch (_) {}
  return true;
}

// =========================================================================
// USER NOTIFICATION SETTINGS & ONLINE STATUS MANAGEMENT
// =========================================================================

export const DEFAULT_NOTIFICATION_SETTINGS = (userId: string): UserNotificationSettings => ({
  user_id: userId,
  is_online: true,
  last_seen_at: new Date().toISOString(),
  notify_tasks: true,
  notify_meetings: true,
  notify_documents: true,
  notify_finances: true,
  updated_at: new Date().toISOString(),
});

export async function fetchUserNotificationSettings(
  config: SupabaseConfig | null,
  userId: string
): Promise<UserNotificationSettings> {
  if (!userId) {
    return DEFAULT_NOTIFICATION_SETTINGS('anonymous');
  }

  // Check LocalStorage cache first for instant UI response
  let cached: UserNotificationSettings | null = null;
  try {
    const raw = localStorage.getItem(`user_notification_settings_${userId}`);
    if (raw) {
      cached = JSON.parse(raw);
    }
  } catch (_) {}

  const client = getSupabaseClient(config);
  if (!client) {
    return cached || DEFAULT_NOTIFICATION_SETTINGS(userId);
  }

  try {
    const { data, error } = await client
      .from('user_notification_settings')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (!error && data) {
      const result: UserNotificationSettings = {
        id: data.id,
        user_id: data.user_id,
        is_online: Boolean(data.is_online),
        last_seen_at: data.last_seen_at,
        notify_tasks: data.notify_tasks !== undefined ? Boolean(data.notify_tasks) : true,
        notify_meetings: data.notify_meetings !== undefined ? Boolean(data.notify_meetings) : true,
        notify_documents: data.notify_documents !== undefined ? Boolean(data.notify_documents) : true,
        notify_finances: data.notify_finances !== undefined ? Boolean(data.notify_finances) : true,
        updated_at: data.updated_at
      };
      try {
        localStorage.setItem(`user_notification_settings_${userId}`, JSON.stringify(result));
      } catch (_) {}
      return result;
    }
  } catch (err) {
    console.debug('[user_notification_settings] Fetch exception:', err);
  }

  return cached || DEFAULT_NOTIFICATION_SETTINGS(userId);
}

export async function saveUserNotificationSettings(
  config: SupabaseConfig | null,
  settings: Partial<UserNotificationSettings> & { user_id: string }
): Promise<boolean> {
  const userId = settings.user_id;
  if (!userId) return false;

  // Optimistic update in localStorage
  let merged: any = null;
  try {
    const existingRaw = localStorage.getItem(`user_notification_settings_${userId}`);
    const existing = existingRaw ? JSON.parse(existingRaw) : DEFAULT_NOTIFICATION_SETTINGS(userId);
    merged = { ...existing, ...settings, updated_at: new Date().toISOString() };
    localStorage.setItem(`user_notification_settings_${userId}`, JSON.stringify(merged));
  } catch (_) {}

  const client = getSupabaseClient(config);
  if (!client) return true;

  try {
    const payload: any = {
      user_id: userId,
      notify_tasks: settings.notify_tasks !== undefined ? Boolean(settings.notify_tasks) : (merged?.notify_tasks ?? true),
      notify_meetings: settings.notify_meetings !== undefined ? Boolean(settings.notify_meetings) : (merged?.notify_meetings ?? true),
      notify_documents: settings.notify_documents !== undefined ? Boolean(settings.notify_documents) : (merged?.notify_documents ?? true),
      notify_finances: settings.notify_finances !== undefined ? Boolean(settings.notify_finances) : (merged?.notify_finances ?? true),
      ...(settings.is_online !== undefined ? { is_online: Boolean(settings.is_online) } : (merged?.is_online !== undefined ? { is_online: Boolean(merged.is_online) } : {})),
      ...(settings.last_seen_at ? { last_seen_at: settings.last_seen_at } : (merged?.last_seen_at ? { last_seen_at: merged.last_seen_at } : {})),
      updated_at: new Date().toISOString()
    };

    // 1. Try upsert on conflict user_id
    const { error: upsertErr } = await client
      .from('user_notification_settings')
      .upsert(payload, { onConflict: 'user_id' });

    if (!upsertErr) return true;

    // 2. Fallback: try update then insert
    const { data: updated, error: updateErr } = await client
      .from('user_notification_settings')
      .update(payload)
      .eq('user_id', userId)
      .select();

    if (!updateErr && updated && updated.length > 0) return true;

    const { error: insertErr } = await client
      .from('user_notification_settings')
      .insert(payload);

    if (insertErr) {
      console.warn('[user_notification_settings] Save warning:', insertErr);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[user_notification_settings] Save error:', err);
    return false;
  }
}

export async function updateUserOnlineStatus(
  config: SupabaseConfig | null,
  userId: string,
  isOnline: boolean
): Promise<void> {
  if (!userId) return;

  const nowIso = new Date().toISOString();

  // Update in localStorage
  try {
    const raw = localStorage.getItem(`user_notification_settings_${userId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      parsed.is_online = isOnline;
      parsed.last_seen_at = nowIso;
      parsed.updated_at = nowIso;
      localStorage.setItem(`user_notification_settings_${userId}`, JSON.stringify(parsed));
    }
    localStorage.setItem(`user_is_online_${userId}`, isOnline ? 'true' : 'false');
  } catch (_) {}

  // If tab is closing and isOnline === false, use keepalive fetch for guaranteed dispatch
  if (!isOnline && typeof window !== 'undefined' && config?.url && config?.anonKey) {
    try {
      const token = getSupabaseAccessToken() || config.anonKey;
      fetch(`${config.url}/rest/v1/user_notification_settings?user_id=eq.${userId}`, {
        method: 'PATCH',
        headers: {
          'apikey': config.anonKey,
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Prefer': 'return=minimal'
        },
        body: JSON.stringify({
          is_online: false,
          last_seen_at: nowIso,
          updated_at: nowIso
        }),
        keepalive: true
      }).catch(() => {});
    } catch (_) {}
  }

  const client = getSupabaseClient(config);
  if (!client) return;

  try {
    // Fast update
    const { data, error } = await client
      .from('user_notification_settings')
      .update({
        is_online: isOnline,
        last_seen_at: nowIso,
        updated_at: nowIso
      })
      .eq('user_id', userId)
      .select();

    if (error || !data || data.length === 0) {
      // If row does not exist yet, upsert or insert default record
      await client
        .from('user_notification_settings')
        .upsert({
          ...DEFAULT_NOTIFICATION_SETTINGS(userId),
          is_online: isOnline,
          last_seen_at: nowIso,
          updated_at: nowIso
        }, { onConflict: 'user_id' });
    }
  } catch (err) {
    console.debug('[user_notification_settings] Online status update error:', err);
  }
}

/**
 * Очистка чувствительных токенов и URL интеграций для неавторизованных ролей
 */
export function sanitizeTokensForNonAdmin(role?: string | null) {
  if (!isRolePrivileged(role)) {
    try {
      localStorage.removeItem('n8n_webhook_url');
      localStorage.removeItem('n8n_api_key');
      localStorage.removeItem('n8n_agent_config');
    } catch (_) {}
  }
}

/**
 * Получение настроек бота и вебхуков N8N из таблицы bot_settings.
 * СТРОГОЕ ОГРАНИЧЕНИЕ: Если role не 'owner' и не 'admin', запрос к таблице bot_settings
 * полностью блокируется и возвращает null. Обычные сотрудники ('employee') не имеют доступа.
 */
export async function fetchBotSettings(
  config: SupabaseConfig | null,
  role?: string | null,
  userId?: string
): Promise<BotSettings | null> {
  const effectiveRole = role || (typeof window !== 'undefined' ? (localStorage.getItem('current_user_role') || sessionStorage.getItem('user_role')) : null);
  
  if (!isRolePrivileged(effectiveRole)) {
    console.warn(`[bot_settings] Запрос заблокирован: Роль "${effectiveRole || 'unknown'}" не имеет прав на чтение bot_settings.`);
    sanitizeTokensForNonAdmin(effectiveRole);
    return null;
  }

  const client = getSupabaseClient(config);
  if (!client) {
    const saved = localStorage.getItem('n8n_agent_config');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          id: 'default',
          n8n_webhook_url: parsed.webhookUrl || undefined,
          n8n_api_key: parsed.apiKey || undefined
        };
      } catch (_) {}
    }
    return null;
  }

  try {
    const { data, error } = await client
      .from('bot_settings')
      .select('id, n8n_webhook_url, n8n_api_key, telegram_bot_token, notify_tasks, notify_meetings, admin_chat_id, updated_at')
      .eq('id', 'default')
      .maybeSingle();

    if (error) {
      console.warn('[bot_settings] Ошибка выборки bot_settings:', error.message);
      const saved = localStorage.getItem('n8n_agent_config');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          return {
            id: 'default',
            n8n_webhook_url: parsed.webhookUrl || undefined,
            n8n_api_key: parsed.apiKey || undefined,
            telegram_bot_token: localStorage.getItem('telegram_bot_token') || undefined,
            notify_tasks: localStorage.getItem('telegram_notify_tasks') !== 'false',
            notify_meetings: localStorage.getItem('telegram_notify_meetings') !== 'false',
            admin_chat_id: localStorage.getItem('telegram_admin_chat_id') || undefined
          };
        } catch (_) {}
      }
      return null;
    }

    if (data) {
      if (data.n8n_webhook_url) {
        localStorage.setItem('n8n_webhook_url', data.n8n_webhook_url);
        const existingCfg = localStorage.getItem('n8n_agent_config');
        const parsed = existingCfg ? JSON.parse(existingCfg) : {};
        localStorage.setItem('n8n_agent_config', JSON.stringify({
          ...parsed,
          webhookUrl: data.n8n_webhook_url,
          apiKey: data.n8n_api_key || parsed.apiKey || ''
        }));
      }
      if (data.telegram_bot_token) {
        localStorage.setItem('telegram_bot_token', data.telegram_bot_token);
      }
      if (data.notify_tasks !== undefined) {
        localStorage.setItem('telegram_notify_tasks', String(data.notify_tasks));
      }
      if (data.notify_meetings !== undefined) {
        localStorage.setItem('telegram_notify_meetings', String(data.notify_meetings));
      }
      if (data.admin_chat_id) {
        localStorage.setItem('telegram_admin_chat_id', data.admin_chat_id);
      }
      return data as BotSettings;
    }

    // Если запись в таблице еще не создана, берем локальный кеш администратора
    const savedUrl = localStorage.getItem('n8n_webhook_url');
    const savedKey = localStorage.getItem('n8n_api_key');
    const savedTgToken = localStorage.getItem('telegram_bot_token');
    if (savedUrl || savedTgToken) {
      return {
        id: 'default',
        n8n_webhook_url: savedUrl || undefined,
        n8n_api_key: savedKey || undefined,
        telegram_bot_token: savedTgToken || undefined,
        notify_tasks: localStorage.getItem('telegram_notify_tasks') !== 'false',
        notify_meetings: localStorage.getItem('telegram_notify_meetings') !== 'false',
        admin_chat_id: localStorage.getItem('telegram_admin_chat_id') || undefined
      };
    }

    return null;
  } catch (e) {
    console.warn('[bot_settings] Ошибка выполнения запроса:', e);
    return null;
  }
}

/**
 * Сохранение настроек бота (Webhook URL, Telegram Token и уведомления) в таблицу bot_settings.
 * Доступно ТОЛЬКО для ролей 'owner' и 'admin'.
 */
export async function saveBotSettings(
  config: SupabaseConfig | null,
  settings: Partial<BotSettings>,
  role?: string | null,
  userId?: string
): Promise<boolean> {
  const effectiveRole = role || (typeof window !== 'undefined' ? (localStorage.getItem('current_user_role') || sessionStorage.getItem('user_role')) : null);
  
  if (!isRolePrivileged(effectiveRole)) {
    console.error(`[bot_settings] Отказано в доступе: Роль "${effectiveRole || 'unknown'}" не имеет прав на изменение bot_settings.`);
    return false;
  }

  if (settings.n8n_webhook_url !== undefined) {
    localStorage.setItem('n8n_webhook_url', settings.n8n_webhook_url);
  }
  if (settings.n8n_api_key !== undefined) {
    localStorage.setItem('n8n_api_key', settings.n8n_api_key);
  }
  if (settings.telegram_bot_token !== undefined) {
    localStorage.setItem('telegram_bot_token', settings.telegram_bot_token);
  }
  if (settings.notify_tasks !== undefined) {
    localStorage.setItem('telegram_notify_tasks', String(settings.notify_tasks));
  }
  if (settings.notify_meetings !== undefined) {
    localStorage.setItem('telegram_notify_meetings', String(settings.notify_meetings));
  }
  if (settings.admin_chat_id !== undefined) {
    localStorage.setItem('telegram_admin_chat_id', settings.admin_chat_id);
  }

  const existingCfg = localStorage.getItem('n8n_agent_config');
  const parsed = existingCfg ? JSON.parse(existingCfg) : {};
  localStorage.setItem('n8n_agent_config', JSON.stringify({
    ...parsed,
    webhookUrl: settings.n8n_webhook_url || parsed.webhookUrl || '',
    apiKey: settings.n8n_api_key !== undefined ? settings.n8n_api_key : (parsed.apiKey || '')
  }));

  // Sync to server config as well
  try {
    fetch('/api/db-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        n8n_webhook_url: settings.n8n_webhook_url,
        n8n_api_key: settings.n8n_api_key,
        telegram_bot_token: settings.telegram_bot_token,
        telegram_notify_tasks: settings.notify_tasks,
        telegram_notify_meetings: settings.notify_meetings,
        telegram_admin_chat_id: settings.admin_chat_id
      })
    }).catch(() => {});
  } catch (_) {}

  const client = getSupabaseClient(config);
  if (!client) return true;

  try {
    const payload: any = {
      id: 'default',
      n8n_webhook_url: settings.n8n_webhook_url || null,
      n8n_api_key: settings.n8n_api_key || null,
      updated_at: new Date().toISOString()
    };
    if (settings.telegram_bot_token !== undefined) {
      payload.telegram_bot_token = settings.telegram_bot_token || null;
    }
    if (settings.notify_tasks !== undefined) {
      payload.notify_tasks = settings.notify_tasks;
    }
    if (settings.notify_meetings !== undefined) {
      payload.notify_meetings = settings.notify_meetings;
    }
    if (settings.admin_chat_id !== undefined) {
      payload.admin_chat_id = settings.admin_chat_id || null;
    }

    const { error } = await client
      .from('bot_settings')
      .upsert([payload], { onConflict: 'id' });

    if (error) {
      console.error('[bot_settings] Ошибка сохранения bot_settings:', error.message);
      return false;
    }

    return true;
  } catch (e) {
    console.error('[bot_settings] Исключение при сохранении bot_settings:', e);
    return false;
  }
}



