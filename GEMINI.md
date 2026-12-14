# Архитектура базы данных PostgreSQL (Supabase)

Данный документ содержит актуальную, полностью синхронизированную схему структуры данных со всеми связями (Foreign Keys), а также системные инструкции по формированию запросов.

---

## Спецификация таблиц

### 1. Таблица `profiles` (Пользователи / Профили)
- `profile_id` (uuid, primary key) — Уникальный ID профиля.
- `name` (text, not null) — Имя пользователя.
- `email` (text) — Электронная почта.
- `role` (user_role enum / text) — Роль пользователя в системе.
- `is_approved` (boolean) — Статус подтверждения/активации аккаунта.
- `telegram_id` (text) — Telegram ID пользователя.
- `tg_username` (text) — Username в Telegram (без @).
- `updated_at` (timestamptz) — Время последнего обновления.

### 2. Таблица `organizations` (Организации)
- `organization_id` (uuid, primary key) — Уникальный ID организации.
- `name` (text, not null) — Название организации.
- `created_at` (timestamptz) — Дата создания.
- `invite_code` (text) — Код приглашения в организацию.
- `admin_tg` (text) — Telegram ID или username администратора.

### 3. Таблица `profile_organizations` (Связь пользователей и организаций)
- `id` (uuid, primary key)
- `profile_id` (uuid) — FK -> `profiles.profile_id`
- `organization_id` (uuid) — FK -> `organizations.organization_id`
- `user_role` (text) — Роль пользователя внутри конкретной организации.
- `created_at` (timestamptz)

### 4. Таблица `tasks` (Задачи)
- `id` (uuid, primary key) — Уникальный ID задачи.
- `organization_id` (uuid) — FK -> `organizations.organization_id` (ON DELETE CASCADE)
- `project_id` (uuid) — FK -> `projects.id` (ON DELETE SET NULL)
- `project_name` (text) — Название привязанного проекта.
- `parent_id` (uuid) — FK -> `tasks.id` (для подзадач/иерархии)
- `title` (text, not null) — Название задачи.
- `description` (text) — Подробное описание.
- `status` (task_status enum / text) — Текущий статус задачи.
- `priority` (text) — Приоритет задачи.
- `created_by` (uuid) — FK -> `profiles.profile_id` (Автор задачи)
- `assignee_id` (uuid) — FK -> `profiles.profile_id` (Исполнитель)
- `due_date` (timestamptz) — Срок выполнения (дедлайн).
- `google_doc_url` (text) — Ссылка на документацию/Google Doc.
- `attachments` (jsonb) — Вложения и прикрепленные файлы.
- `created_at` (timestamptz)
- `embedding` (vector) — Векторное представление для семантического поиска.

### 5. Таблица `task_watchers` (Наблюдатели задач)
- `id` (uuid, primary key)
- `task_id` (uuid) — FK -> `tasks.id` (ON DELETE CASCADE)
- `profile_id` (uuid) — FK -> `profiles.profile_id` (ON DELETE CASCADE)
- `created_at` (timestamptz)

### 6. Таблица `calendar_plans` (Календарные планы и напоминания)
- `id` (uuid, primary key)
- `organization_id` (uuid) — FK -> `organizations.organization_id` (ON DELETE CASCADE)
- `task_id` (uuid) — FK -> `tasks.id` (ON DELETE SET NULL)
- `title` (text, not null) — Название события / плана.
- `description` (text) — Описание события.
- `date` (date, not null) — Дата проведения.
- `linked_task_ids` (jsonb, default `'[]'::jsonb`) — Массив UUID связанных задач.
- `reminder_type` (text, default `'none'`) — Тип напоминания.
- `reminder_datetime` (text) — Дата и время срабатывания напоминания.
- `reminder_location` (text) — Локация события / напоминания.
- `reminder_triggered` (boolean, default `false`) — Флаг срабатывания.
- `created_at` (timestamptz)

### 7. Таблица `projects` (Проекты)
- `id` (uuid, primary key)
- `organization_id` (uuid) — FK -> `organizations.organization_id` (ON DELETE CASCADE)
- `name` (text, not null) — Название проекта.
- `description` (text) — Подробное описание проекта.
- `color` (text, default `'#3b82f6'`) — Цветовая плашка проекта.
- `category` (text, default `'general'`) — Категория проекта (construction, it, general).
- `budget` (numeric) — Бюджет проекта.
- `status` (text, default `'active'`) — Статус проекта (active, paused, completed).
- `start_date` (date) — Дата начала.
- `target_date` (date) — Планируемая дата завершения.
- `documents` (jsonb, default `'[]'::jsonb`) — Сметы, ТЗ и прикрепленные документы.
- `contacts` (jsonb, default `'[]'::jsonb`) — Контакты заказчиков и технадзора.
- `created_at` (timestamptz)

### 8. Таблица `expenses` (Финансовые затраты / Расходы)
- `id` (uuid, primary key)
- `organization_id` (uuid) — FK -> `organizations.organization_id` (ON DELETE CASCADE)
- `project_id` (uuid) — FK -> `projects.id` (ON DELETE SET NULL)
- `linked_project_name` (text) — Название связанного проекта.
- `title` (text, not null) — Статья расходов / наименование закупки.
- `amount` (numeric, not null, default 0) — Сумма расхода в рублях.
- `category` (text, default `'materials'`) — Категория расхода (materials, transport, food, equipment, communication, rent, other).
- `payment_type` (text, default `'company'`) — Тип оплаты (company, personal).
- `reimbursement_status` (text, default `'pending'`) — Статус компенсации наличных (pending, reimbursed, not_required).
- `status` (text, default `'unallocated'`) — Статус разнесения по смете (allocated, unallocated).
- `receipt_url` (text) — Ссылка на фото чека или накладной.
- `receipt_name` (text) — Имя файла чека.
- `created_by` (uuid) — FK -> `profiles.profile_id` (Сотрудник, зафиксировавший расход)
- `linked_task_id` (uuid) — FK -> `tasks.id` (Связанная задача)
- `notes` (text) — Примечания и комментарии.
- `date` (date, default CURRENT_DATE) — Дата совершения расхода.
- `created_at` (timestamptz)

### 9. Таблица `bot_settings` (Настройки N8N ИИ-Агента)
- `id` (text, primary key, default `'default'`) — Идентификатор настроек.
- `n8n_webhook_url` (text) — Webhook URL вашего N8N агента.
- `n8n_api_key` (text) — Секретный токен N8N.
- `updated_at` (timestamptz)

---

## Правила и зависимости SQL запросов (Системная инструкция)

1. **Зависимости связей в календарных планах**:
   - Таблица `calendar_plans` каскадно привязана к `organizations` (при удалении организации автоматически удаляются все связанные календарные планы).
   - `calendar_plans` мягко привязана к `tasks` (при удалении задачи поле `task_id` сбрасывается в `NULL`, то есть используется `ON DELETE SET NULL`).
2. **Формирование SQL-запросов и аналитической логики**:
   - Всегда учитывай наличие внешних ключей и связей между `calendar_plans`, `tasks` и `organizations` при формировании сложных JOIN-запросов и фильтрации.
3. **Строгое соответствие полей**:
   - Обязательно используй только указанные выше точные названия полей, связей и типов данных (например, `profile_id` в `profiles` и `assignee_id` в `tasks`, `tg_username` в `profiles` без символа `@`) при генерации любого кода, API-интеграций и SQL-миграций.
