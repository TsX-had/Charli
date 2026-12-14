/*
  ==============================================================================
  ИНСТРУКЦИЯ И СКТРИПТ НАСТРОЙКИ БАЗЫ ДАННЫХ SUPABASE (ДЛЯ НОВЫХ ИНСТАЛЛЯЦИЙ)
  ==============================================================================

  ЛОГИКА АВТОРИЗАЦИИ:
  Каждый новый пользователь при регистрации получает связанный `auth_user_id` 
  в таблице `profiles` через Supabase Admin API. Вход осуществляется через 
  магик-линк (OTP/session token), проверенный по валидной подписи Telegram 
  `initData` через интеграционный сценарий n8n.

  НАЗНАЧЕНИЕ СКРИПТА:
  Данный SQL-скрипт содержит полный набор миграций, вспомогательных функций 
  и правил политики безопасности на уровне строк (RLS) для разворачивания 
  структуры БД на новых экземплярах приложения Charli.
  ==============================================================================
*/

-- === Дополнительные колонки ===
alter table profiles add column if not exists auth_user_id uuid unique references auth.users(id);
alter table tasks add column if not exists is_personal boolean not null default false;

-- === Таблица участников проекта ===
create table if not exists project_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  profile_id uuid not null references profiles(profile_id) on delete cascade,
  added_by uuid references profiles(profile_id),
  created_at timestamp with time zone default now(),
  unique(project_id, profile_id)
);

-- === Вспомогательные функции ===
create or replace function my_profile_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select profile_id from profiles where auth_user_id = auth.uid()
$$;

create or replace function is_org_admin(org_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from profile_organizations
    where profile_id = my_profile_id()
      and organization_id = org_id
      and user_role in ('owner','admin')
  )
$$;

create or replace function is_org_member(org_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from profile_organizations
    where profile_id = my_profile_id()
      and organization_id = org_id
  )
$$;

create or replace function is_project_member(p_project_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from project_members
    where project_id = p_project_id
      and profile_id = my_profile_id()
  )
$$;

-- === RLS: project_members ===
alter table project_members enable row level security;

create policy "project_members_select" on project_members
for select using (
  exists (select 1 from projects p where p.id = project_members.project_id
    and (is_org_admin(p.organization_id) or is_project_member(p.id)))
);

create policy "project_members_insert" on project_members
for insert with check (
  exists (select 1 from projects p where p.id = project_members.project_id
    and is_org_admin(p.organization_id))
);

create policy "project_members_delete" on project_members
for delete using (
  exists (select 1 from projects p where p.id = project_members.project_id
    and is_org_admin(p.organization_id))
);

-- === RLS: projects ===
alter table projects enable row level security;

create policy "projects_select" on projects
for select using (is_org_admin(organization_id) or is_project_member(id));

create policy "projects_insert" on projects
for insert with check (is_org_member(organization_id));

create policy "projects_update" on projects
for update using (is_org_admin(organization_id) or is_project_member(id));

create policy "projects_delete" on projects
for delete using (is_org_admin(organization_id));

-- === RLS: tasks ===
alter table tasks enable row level security;

create policy "tasks_select" on tasks
for select using (
  is_org_member(organization_id) and (
    (is_personal = true and (assignee_id = my_profile_id() or created_by = my_profile_id()))
    or (is_personal = false and (
      is_org_admin(organization_id) or is_project_member(project_id)
      or assignee_id = my_profile_id() or created_by = my_profile_id()
    ))
  )
);

create policy "tasks_insert" on tasks
for insert with check (is_org_member(organization_id) and created_by = my_profile_id());

create policy "tasks_update" on tasks
for update using (
  is_org_member(organization_id) and (
    (is_personal = true and (assignee_id = my_profile_id() or created_by = my_profile_id()))
    or (is_personal = false and (
      is_org_admin(organization_id) or is_project_member(project_id)
      or assignee_id = my_profile_id() or created_by = my_profile_id()
    ))
  )
);

create policy "tasks_delete" on tasks
for delete using (is_org_admin(organization_id) or created_by = my_profile_id());

-- === RLS: expenses ===
alter table expenses enable row level security;

create policy "expenses_select" on expenses
for select using (
  is_org_member(organization_id) and (
    is_org_admin(organization_id) or created_by = my_profile_id()
    or (project_id is not null and is_project_member(project_id))
  )
);

create policy "expenses_insert" on expenses
for insert with check (is_org_member(organization_id) and created_by = my_profile_id());

create policy "expenses_update" on expenses
for update using (is_org_admin(organization_id) or created_by = my_profile_id());

create policy "expenses_delete" on expenses
for delete using (is_org_admin(organization_id) or created_by = my_profile_id());
