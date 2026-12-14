import { Task, CalendarPlan, Employee } from '../types';

export interface TelegramNotificationPayload {
  event_type: 'task_assigned' | 'task_status_changed' | 'meeting_invitation' | 'calendar_reminder' | 'task_reminder';
  title: string;
  description?: string;
  assignee?: {
    name: string;
    telegram_id?: string;
    tg_username?: string;
  };
  target_chat_ids?: string[];
  target_chat_id?: string;
  event_date?: string;
  reminder_datetime?: string;
  location?: string;
  app_link: string;
  formatted_message: string;
  reply_markup?: any;
  disable_web_page_preview?: boolean;
  raw_entity: any;
}

export async function sendTelegramNotification(payload: TelegramNotificationPayload): Promise<boolean> {
  let anyDelivered = false;

  // 1. Check toggles for tasks and meetings
  const isTaskEvent = payload.event_type === 'task_assigned' || payload.event_type === 'task_status_changed' || payload.event_type === 'task_reminder';
  const isMeetingEvent = payload.event_type === 'meeting_invitation' || payload.event_type === 'calendar_reminder';

  const notifyTasksAllowed = typeof window !== 'undefined' ? localStorage.getItem('telegram_notify_tasks') !== 'false' : true;
  const notifyMeetingsAllowed = typeof window !== 'undefined' ? localStorage.getItem('telegram_notify_meetings') !== 'false' : true;

  if (isTaskEvent && !notifyTasksAllowed) {
    console.log('[Telegram Notifications] Уведомления по задачам отключены в настройках.');
    return false;
  }
  if (isMeetingEvent && !notifyMeetingsAllowed) {
    console.log('[Telegram Notifications] Уведомления по встречам отключены в настройках.');
    return false;
  }

  // 2. Telegram Bot Direct Delivery
  const botToken = typeof window !== 'undefined' ? (localStorage.getItem('telegram_bot_token') || '').trim() : '';
  const adminChatId = typeof window !== 'undefined' ? (localStorage.getItem('telegram_admin_chat_id') || '').trim() : '';

  // Collect recipient Telegram IDs
  const chatIds = new Set<string>();
  if (payload.target_chat_id) chatIds.add(String(payload.target_chat_id).trim());
  if (payload.target_chat_ids && Array.isArray(payload.target_chat_ids)) {
    payload.target_chat_ids.forEach(id => {
      if (id) chatIds.add(String(id).trim());
    });
  }
  if (payload.assignee?.telegram_id) {
    chatIds.add(String(payload.assignee.telegram_id).trim());
  }
  if (adminChatId) {
    chatIds.add(adminChatId);
  }

  if (botToken && chatIds.size > 0) {
    try {
      const response = await fetch('/api/telegram-notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: botToken,
          chat_ids: Array.from(chatIds),
          text: payload.formatted_message,
          parse_mode: 'Markdown',
          event_type: payload.event_type,
          reply_markup: payload.reply_markup,
          disable_web_page_preview: payload.disable_web_page_preview ?? true
        })
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          anyDelivered = true;
          console.log('[Telegram Bot] Уведомление успешно доставлено в Telegram:', Array.from(chatIds));
        }
      } else {
        // Fallback: direct Telegram Bot API calls from browser
        for (const chatId of chatIds) {
          try {
            const fallbackBody: any = {
              chat_id: chatId,
              text: payload.formatted_message,
              parse_mode: 'Markdown',
              disable_web_page_preview: payload.disable_web_page_preview ?? true
            };
            if (payload.reply_markup) {
              fallbackBody.reply_markup = payload.reply_markup;
            }
            const directRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(fallbackBody)
            });
            if (directRes.ok) anyDelivered = true;
          } catch (_) {}
        }
      }
    } catch (botErr) {
      console.warn('[Telegram Bot API Error]:', botErr);
    }
  }

  // 3. Optional N8N Webhook Delivery (if configured)
  try {
    const savedConfig = typeof window !== 'undefined' ? localStorage.getItem('n8n_agent_config') : null;
    let webhookUrl = '';
    let apiKey = '';

    if (savedConfig) {
      try {
        const parsed = JSON.parse(savedConfig);
        if (parsed.webhookUrl) webhookUrl = parsed.webhookUrl;
        if (parsed.apiKey) apiKey = parsed.apiKey;
      } catch (e) {
        console.warn('Failed to parse n8n_agent_config', e);
      }
    }

    if (webhookUrl) {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { 'Authorization': `Bearer ${apiKey}` } : {})
        },
        body: JSON.stringify(payload)
      });
      if (res.ok) anyDelivered = true;
    }
  } catch (err) {
    console.error('Failed to dispatch N8N notification:', err);
  }

  return anyDelivered;
}

export function notifyTaskAssigned(task: Task, assignee?: Employee | null, createdBy?: Employee | null) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const appLink = `${origin}/?task_id=${task.id}`;

  const assigneeHandle = assignee?.tg_username 
    ? `@${assignee.tg_username.replace(/^@/, '')}` 
    : assignee?.full_name || 'Не назначен';

  const creatorName = createdBy?.full_name || 'Руководитель';

  const message = [
    `📋 *Новое поручение на постановку!*`,
    ``,
    `📌 *Задача:* ${task.title}`,
    task.description ? `📝 *Описание:* ${task.description.slice(0, 200)}` : '',
    `👤 *Исполнитель:* ${assigneeHandle}`,
    `✍️ *Автор:* ${creatorName}`,
    task.due_date ? `⏰ *Срок выполнения:* ${new Date(task.due_date).toLocaleString('ru-RU')}` : '',
    task.google_doc_url ? `📄 *Google Doc:* ${task.google_doc_url}` : '',
    ``,
    `👉 [Перейти к задаче в приложении](${appLink})`
  ].filter(Boolean).join('\n');

  const targetIds: string[] = [];
  const assigneeTgId = assignee?.tg_id || (assignee as any)?.telegram_id;
  if (assigneeTgId) targetIds.push(String(assigneeTgId));

  return sendTelegramNotification({
    event_type: 'task_assigned',
    title: task.title,
    description: task.description,
    assignee: assignee ? {
      name: assignee.full_name,
      telegram_id: assigneeTgId,
      tg_username: assignee.tg_username
    } : undefined,
    target_chat_ids: targetIds,
    app_link: appLink,
    formatted_message: message,
    raw_entity: task
  });
}

export function notifyTaskStatusChanged(task: Task, newStatusLabel: string, updatedBy?: Employee | null, assignee?: Employee | null) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const appLink = `${origin}/?task_id=${task.id}`;

  const message = [
    `🔄 *Изменение статуса задачи!*`,
    ``,
    `📌 *Задача:* ${task.title}`,
    `📊 *Новый статус:* ${newStatusLabel}`,
    updatedBy ? `👤 *Изменил:* ${updatedBy.full_name}` : '',
    ``,
    `👉 [Открыть карточку задачи](${appLink})`
  ].filter(Boolean).join('\n');

  const targetIds: string[] = [];
  const assigneeTgId = assignee?.tg_id || (assignee as any)?.telegram_id;
  if (assigneeTgId) targetIds.push(String(assigneeTgId));

  return sendTelegramNotification({
    event_type: 'task_status_changed',
    title: task.title,
    description: `Статус изменен на: ${newStatusLabel}`,
    target_chat_ids: targetIds,
    app_link: appLink,
    formatted_message: message,
    raw_entity: task
  });
}

export function notifyCalendarMeetingInvitation(event: CalendarPlan, participants: Employee[] = []) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const appLink = `${origin}/?event_id=${event.id}&meeting_id=${event.id}`;

  const participantsList = participants.map(p => p.tg_username ? `@${p.tg_username.replace(/^@/, '')}` : p.full_name).join(', ');

  const message = [
    `📅 *Приглашение на встречу!*`,
    ``,
    `📌 *Тема:* ${event.title}`,
    event.description ? `📝 *Повестка:* ${event.description}` : '',
    `📆 *Дата:* ${new Date(event.date).toLocaleDateString('ru-RU')}`,
    event.reminder_datetime ? `⏰ *Время:* ${event.reminder_datetime}` : '',
    event.reminder_location ? `📍 *Локация:* ${event.reminder_location}` : '',
    event.meeting_link ? `🌐 *Ссылка на созвон:* ${event.meeting_link}` : '',
    participantsList ? `👥 *Участники:* ${participantsList}` : ''
  ].filter(Boolean).join('\n');

  const targetIds = participants
    .map(p => p.tg_id || (p as any).telegram_id)
    .filter(Boolean)
    .map(String);

  return sendTelegramNotification({
    event_type: 'meeting_invitation',
    title: event.title,
    description: event.description,
    event_date: event.date,
    reminder_datetime: event.reminder_datetime,
    location: event.reminder_location,
    target_chat_ids: targetIds,
    app_link: appLink,
    formatted_message: message,
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: 'Перейти',
            url: appLink
          }
        ]
      ]
    },
    disable_web_page_preview: true,
    raw_entity: event
  });
}

export function notifyCalendarReminder(event: CalendarPlan, participants: Employee[] = []) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const appLink = `${origin}/?event_id=${event.id}&meeting_id=${event.id}`;

  const participantsList = participants.map(p => p.tg_username ? `@${p.tg_username.replace(/^@/, '')}` : p.full_name).join(', ');

  const message = [
    `⏰ *НАПОМИНАНИЕ О ВСТРЕЧЕ!*`,
    ``,
    `📌 *Событие:* ${event.title}`,
    `📆 *Дата:* ${new Date(event.date).toLocaleDateString('ru-RU')}`,
    event.reminder_datetime ? `⏰ *Время:* ${event.reminder_datetime}` : '',
    event.reminder_location ? `📍 *Место:* ${event.reminder_location}` : '',
    event.meeting_link ? `🌐 *Ссылка на созвон:* ${event.meeting_link}` : '',
    participantsList ? `👥 *Участники:* ${participantsList}` : '',
    event.description ? `📝 *Детали:* ${event.description}` : ''
  ].filter(Boolean).join('\n');

  const targetIds = participants
    .map(p => p.tg_id || (p as any).telegram_id)
    .filter(Boolean)
    .map(String);

  return sendTelegramNotification({
    event_type: 'calendar_reminder',
    title: `Напоминание о встрече: ${event.title}`,
    description: event.description,
    event_date: event.date,
    reminder_datetime: event.reminder_datetime,
    location: event.reminder_location,
    target_chat_ids: targetIds,
    app_link: appLink,
    formatted_message: message,
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: 'Перейти',
            url: appLink
          }
        ]
      ]
    },
    disable_web_page_preview: true,
    raw_entity: event
  });
}

export function notifyTaskReminder(task: Task, assignee?: Employee | null) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const appLink = `${origin}/?task_id=${task.id}`;

  const message = [
    `⏰ *НАПОМИНАНИЕ ПО СРОКУ ЗАДАЧИ!*`,
    ``,
    `📌 *Задача:* ${task.title}`,
    task.due_date ? `⏰ *Срок выполнения:* ${new Date(task.due_date).toLocaleString('ru-RU')}` : '',
    assignee ? `👤 *Исполнитель:* ${assignee.full_name}` : '',
    task.description ? `📝 *Описание:* ${task.description.slice(0, 200)}` : '',
    ``,
    `👉 [Открыть карточку задачи](${appLink})`
  ].filter(Boolean).join('\n');

  const targetIds: string[] = [];
  const assigneeTgId = assignee?.tg_id || (assignee as any)?.telegram_id;
  if (assigneeTgId) targetIds.push(String(assigneeTgId));

  return sendTelegramNotification({
    event_type: 'task_reminder',
    title: `Напоминание по задаче: ${task.title}`,
    description: task.description,
    target_chat_ids: targetIds,
    app_link: appLink,
    formatted_message: message,
    raw_entity: task
  });
}

export function notifyTaskHandoff(
  task: Task, 
  newAssignee: Employee, 
  handedOverBy: Employee, 
  handoffType: string, 
  note?: string
) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const appLink = `${origin}/?task_id=${task.id}`;

  const assigneeHandle = newAssignee.tg_username 
    ? `@${newAssignee.tg_username.replace(/^@/, '')}` 
    : newAssignee.full_name;

  const senderName = handedOverBy.full_name;

  const message = [
    `🔀 *Передача задачи / Направление на проверку!*`,
    ``,
    `📌 *Задача:* ${task.title}`,
    `👤 *Передал:* ${senderName}`,
    `🎯 *Кому передано:* ${assigneeHandle}`,
    `🏷️ *Тип передачи:* ${handoffType}`,
    note ? `💬 *Комментарий / Заметка:* ${note}` : '',
    ``,
    `👉 [Открыть задачу и приступить](${appLink})`
  ].filter(Boolean).join('\n');

  const targetIds: string[] = [];
  const assigneeTgId = newAssignee.tg_id || (newAssignee as any).telegram_id;
  if (assigneeTgId) targetIds.push(String(assigneeTgId));

  return sendTelegramNotification({
    event_type: 'task_assigned',
    title: `Передача задачи: ${task.title}`,
    description: note || handoffType,
    assignee: {
      name: newAssignee.full_name,
      telegram_id: assigneeTgId,
      tg_username: newAssignee.tg_username
    },
    target_chat_ids: targetIds,
    app_link: appLink,
    formatted_message: message,
    raw_entity: task
  });
}

