import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

// File-backed unified database configuration storage
const DB_CONFIG_FILE = path.join(process.cwd(), ".db-config.json");
const DEFAULT_SUPABASE_URL = "https://eqxqputfjzahurjyfruu.supabase.co";
const DEFAULT_SUPABASE_KEY = "sb_publishable_Y-SEXt2FzynKJmRLScaTTg_D5eo91Ei";

function isKongUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  return url.includes("supabase-kong") || url.includes("8000");
}

function getStoredDbConfig() {
  try {
    if (fs.existsSync(DB_CONFIG_FILE)) {
      const content = fs.readFileSync(DB_CONFIG_FILE, "utf-8");
      const parsed = JSON.parse(content);
      if (parsed && parsed.url && parsed.anonKey && !isKongUrl(parsed.url)) {
        return parsed;
      }
    }
  } catch (e) {
    console.error("Failed to read .db-config.json:", e);
  }
  const envUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const envKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  if (envUrl && envKey && !isKongUrl(envUrl)) {
    return { url: envUrl, anonKey: envKey };
  }
  return { url: DEFAULT_SUPABASE_URL, anonKey: DEFAULT_SUPABASE_KEY };
}

function saveStoredDbConfig(config: any) {
  try {
    if (config && config.url && config.anonKey) {
      fs.writeFileSync(DB_CONFIG_FILE, JSON.stringify(config, null, 2), "utf-8");
    } else {
      const defaultConfig = {
        url: DEFAULT_SUPABASE_URL,
        anonKey: DEFAULT_SUPABASE_KEY,
      };
      fs.writeFileSync(DB_CONFIG_FILE, JSON.stringify(defaultConfig, null, 2), "utf-8");
    }
  } catch (e) {
    console.error("Failed to write .db-config.json:", e);
  }
}

const LOGO_CONFIG_FILE = path.join(process.cwd(), ".app-logo.json");

function getStoredAppLogo() {
  try {
    if (fs.existsSync(LOGO_CONFIG_FILE)) {
      const content = fs.readFileSync(LOGO_CONFIG_FILE, "utf-8");
      return JSON.parse(content);
    }
  } catch (e) {
    console.error("Failed to read .app-logo.json:", e);
  }
  return { customLogo: null, logoScale: 100 };
}

function saveStoredAppLogo(data: { customLogo: string | null; logoScale: number }) {
  try {
    const existing = getStoredAppLogo();
    // Strict protection: Once a custom logo exists, it cannot be reset to null or deleted by anyone
    const effectiveLogo = data.customLogo || existing.customLogo || null;
    const effectiveScale = typeof data.logoScale === 'number' ? data.logoScale : (existing.logoScale || 100);
    fs.writeFileSync(LOGO_CONFIG_FILE, JSON.stringify({ customLogo: effectiveLogo, logoScale: effectiveScale }, null, 2), "utf-8");
  } catch (e) {
    console.error("Failed to write .app-logo.json:", e);
  }
}

// Initialize Express
const app = express();
const PORT = 3000;

app.use(express.json({ limit: '10mb' }));

// API: Unified Database Configuration Sync
app.get("/api/db-config", (req, res) => {
  const config = getStoredDbConfig();
  res.json({ config });
});

app.post("/api/db-config", (req, res) => {
  const { 
    url, 
    anonKey, 
    n8n_webhook_url, 
    n8n_api_key,
    telegram_bot_token,
    telegram_notify_tasks,
    telegram_notify_meetings,
    telegram_admin_chat_id
  } = req.body || {};
  
  const existing = getStoredDbConfig() || {};

  const cleanConfig = {
    url: url || existing.url || DEFAULT_SUPABASE_URL,
    anonKey: anonKey || existing.anonKey || DEFAULT_SUPABASE_KEY,
    n8n_webhook_url: n8n_webhook_url !== undefined ? n8n_webhook_url : existing.n8n_webhook_url,
    n8n_api_key: n8n_api_key !== undefined ? n8n_api_key : existing.n8n_api_key,
    telegram_bot_token: telegram_bot_token !== undefined ? telegram_bot_token : existing.telegram_bot_token,
    telegram_notify_tasks: telegram_notify_tasks !== undefined ? Boolean(telegram_notify_tasks) : (existing.telegram_notify_tasks ?? true),
    telegram_notify_meetings: telegram_notify_meetings !== undefined ? Boolean(telegram_notify_meetings) : (existing.telegram_notify_meetings ?? true),
    telegram_admin_chat_id: telegram_admin_chat_id !== undefined ? telegram_admin_chat_id : existing.telegram_admin_chat_id
  };

  saveStoredDbConfig(cleanConfig);
  res.json({ success: true, config: cleanConfig });
});

// API: Check Telegram Bot Token & Information
app.post("/api/telegram-bot-info", async (req, res) => {
  const { token } = req.body || {};
  const storedConfig = getStoredDbConfig();
  const botToken = (token || storedConfig?.telegram_bot_token || process.env.TELEGRAM_BOT_TOKEN || '').trim();

  if (!botToken) {
    res.status(400).json({ success: false, error: "Токен Telegram-бота не указан" });
    return;
  }

  try {
    const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
    const data = await tgRes.json();
    if (data.ok && data.result) {
      res.json({
        success: true,
        bot: {
          id: data.result.id,
          first_name: data.result.first_name,
          username: data.result.username,
          can_join_groups: data.result.can_join_groups
        }
      });
    } else {
      res.status(400).json({
        success: false,
        error: data.description || "Неверный токен Telegram бота"
      });
    }
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || "Ошибка соединения с Telegram API" });
  }
});

// API: Send Telegram Message to user chat or admin
app.post("/api/telegram-notify", async (req, res) => {
  try {
    const { 
      token, 
      chat_id, 
      chat_ids, 
      text, 
      parse_mode = 'Markdown',
      event_type,
      reply_markup,
      disable_web_page_preview = true
    } = req.body || {};

    const storedConfig = getStoredDbConfig();
    const botToken = (token || storedConfig?.telegram_bot_token || process.env.TELEGRAM_BOT_TOKEN || '').trim();

    if (!botToken) {
      res.status(400).json({ success: false, error: "Telegram Bot Token не настроен." });
      return;
    }

    // Check notification filters
    if (event_type && (event_type === 'task_assigned' || event_type === 'task_status_changed' || event_type === 'task_reminder')) {
      const tasksAllowed = storedConfig?.telegram_notify_tasks ?? true;
      if (!tasksAllowed) {
        res.json({ success: true, skipped: true, reason: 'Уведомления по задачам отключены в настройках' });
        return;
      }
    }
    if (event_type && (event_type === 'meeting_invitation' || event_type === 'calendar_reminder')) {
      const meetingsAllowed = storedConfig?.telegram_notify_meetings ?? true;
      if (!meetingsAllowed) {
        res.json({ success: true, skipped: true, reason: 'Уведомления по встречам отключены в настройках' });
        return;
      }
    }

    if (!text || !text.trim()) {
      res.status(400).json({ success: false, error: "Текст сообщения пуст" });
      return;
    }

    // Collect recipient chat IDs
    const targets = new Set<string>();
    if (chat_id) targets.add(String(chat_id).trim());
    if (Array.isArray(chat_ids)) {
      chat_ids.forEach((c: any) => {
        if (c) targets.add(String(c).trim());
      });
    }
    if (storedConfig?.telegram_admin_chat_id) {
      targets.add(String(storedConfig.telegram_admin_chat_id).trim());
    }

    if (targets.size === 0) {
      res.status(400).json({ success: false, error: "Не указан Telegram chat_id получателя" });
      return;
    }

    const results: any[] = [];
    for (const targetId of targets) {
      try {
        // Build base message payload
        const basePayload: any = {
          chat_id: targetId,
          text,
          disable_web_page_preview: Boolean(disable_web_page_preview)
        };
        if (reply_markup) {
          basePayload.reply_markup = reply_markup;
        }

        // Try with requested parse_mode
        let sendRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...basePayload,
            parse_mode
          })
        });

        let data = await sendRes.json();

        // If markdown parsing failed, retry plain text
        if (!data.ok && parse_mode) {
          sendRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(basePayload)
          });
          data = await sendRes.json();
        }

        results.push({ chat_id: targetId, success: data.ok, data });
      } catch (err: any) {
        results.push({ chat_id: targetId, success: false, error: err.message });
      }
    }

    const anySuccess = results.some(r => r.success);
    res.json({
      success: anySuccess,
      results
    });
  } catch (err: any) {
    console.error("Error in /api/telegram-notify:", err);
    res.status(500).json({ success: false, error: err.message || "Ошибка отправки в Telegram" });
  }
});

// API: Shared Application Logo Sync (Protected from reset)
app.get("/api/app-logo", (req, res) => {
  const logoData = getStoredAppLogo();
  res.json(logoData);
});

app.post("/api/app-logo", (req, res) => {
  const { customLogo, logoScale } = req.body || {};
  const existing = getStoredAppLogo();
  // Protected: never allow resetting existing logo to null
  const effectiveLogo = customLogo || existing.customLogo || null;
  const effectiveScale = typeof logoScale === 'number' ? logoScale : (existing.logoScale || 100);
  saveStoredAppLogo({ customLogo: effectiveLogo, logoScale: effectiveScale });
  res.json({ success: true, customLogo: effectiveLogo, logoScale: effectiveScale });
});

// API: Secure Voice Task Proxy for Employees & All Roles
app.post("/api/voice-task", async (req, res) => {
  try {
    const { audio_base64, audio_mime, filename, profile_id, organization_id, user_role } = req.body || {};
    
    // Find N8N webhook URL from stored db-config or environment
    const storedConfig = getStoredDbConfig();
    let webhookUrl = storedConfig?.n8n_webhook_url || process.env.N8N_WEBHOOK_URL;
    let n8nApiKey = storedConfig?.n8n_api_key || process.env.N8N_API_KEY;

    // If not in .db-config.json, attempt to retrieve from Supabase bot_settings using server config
    if (!webhookUrl && storedConfig?.url && storedConfig?.anonKey) {
      try {
        const fetchRes = await fetch(`${storedConfig.url}/rest/v1/bot_settings?id=eq.default&select=n8n_webhook_url,n8n_api_key`, {
          headers: {
            'apikey': storedConfig.anonKey,
            'Authorization': `Bearer ${storedConfig.anonKey}`
          }
        });
        if (fetchRes.ok) {
          const rows = await fetchRes.json();
          if (Array.isArray(rows) && rows[0]?.n8n_webhook_url) {
            webhookUrl = rows[0].n8n_webhook_url;
            if (rows[0]?.n8n_api_key) n8nApiKey = rows[0].n8n_api_key;
          }
        }
      } catch (e) {
        console.error("Failed to query bot_settings from server:", e);
      }
    }

    if (!webhookUrl) {
      res.status(400).json({ error: "⚠️ N8N вебхук не настроен или недоступен. Проверьте интеграцию в настройках." });
      return;
    }

    if (!audio_base64) {
      res.status(400).json({ error: "Аудиозапись отсутствует (audio_base64 is required)." });
      return;
    }

    // Convert base64 to buffer
    const cleanBase64 = audio_base64.replace(/^data:[^;]+;base64,/, '');
    const audioBuffer = Buffer.from(cleanBase64, 'base64');
    const mimeType = audio_mime || 'audio/webm';
    const finalFilename = filename || `voice_task_${Date.now()}.${mimeType.includes('ogg') ? 'ogg' : 'webm'}`;

    // Prepare FormData with Blob
    const formData = new FormData();
    const blob = new Blob([audioBuffer], { type: mimeType });
    formData.append('file', blob, finalFilename);
    formData.append('audio', blob, finalFilename);
    formData.append('user_id', profile_id || '');
    if (profile_id) formData.append('profile_id', profile_id);
    if (organization_id) formData.append('organization_id', organization_id);
    if (user_role) formData.append('user_role', user_role);
    formData.append('audio_base64', audio_base64);
    formData.append('timestamp', new Date().toISOString());

    const headers: Record<string, string> = {};
    if (n8nApiKey && n8nApiKey.trim()) {
      headers['Authorization'] = `Bearer ${n8nApiKey.trim()}`;
    }

    const n8nResponse = await fetch(webhookUrl, {
      method: 'POST',
      headers,
      body: formData
    });

    if (!n8nResponse.ok) {
      res.status(n8nResponse.status).json({ error: "⚠️ N8N вебхук не настроен или недоступен. Проверьте интеграцию в настройках." });
      return;
    }

    const contentType = n8nResponse.headers.get('content-type') || '';
    if (contentType.includes('audio/') || contentType.includes('application/octet-stream')) {
      const audioArrayBuffer = await n8nResponse.arrayBuffer();
      res.setHeader('Content-Type', contentType || 'audio/mpeg');
      res.send(Buffer.from(audioArrayBuffer));
    } else {
      const responseText = await n8nResponse.text();
      try {
        const json = JSON.parse(responseText);
        res.json(json);
      } catch (_) {
        res.json({ message: responseText });
      }
    }
  } catch (err: any) {
    console.error("Error in /api/voice-task:", err);
    res.status(500).json({ error: "⚠️ N8N вебхук не настроен или недоступен. Проверьте интеграцию в настройках." });
  }
});

// API: Secure N8N Message / Prompt Proxy (Frontend terminal for N8N)
app.post("/api/n8n-message", async (req, res) => {
  try {
    const { user_id, organization_id, text, prompt, audio_base64, attachments, profile_id } = req.body || {};

    const storedConfig = getStoredDbConfig();
    let webhookUrl = storedConfig?.n8n_webhook_url || process.env.N8N_WEBHOOK_URL;
    let n8nApiKey = storedConfig?.n8n_api_key || process.env.N8N_API_KEY;

    if (!webhookUrl && storedConfig?.url && storedConfig?.anonKey) {
      try {
        const fetchRes = await fetch(`${storedConfig.url}/rest/v1/bot_settings?id=eq.default&select=n8n_webhook_url,n8n_api_key`, {
          headers: {
            'apikey': storedConfig.anonKey,
            'Authorization': `Bearer ${storedConfig.anonKey}`
          }
        });
        if (fetchRes.ok) {
          const rows = await fetchRes.json();
          if (Array.isArray(rows) && rows[0]?.n8n_webhook_url) {
            webhookUrl = rows[0].n8n_webhook_url;
            if (rows[0]?.n8n_api_key) n8nApiKey = rows[0].n8n_api_key;
          }
        }
      } catch (e) {
        console.error("Failed to query bot_settings from server:", e);
      }
    }

    if (!webhookUrl) {
      res.status(404).json({ error: "⚠️ N8N вебхук не настроен или недоступен. Проверьте интеграцию в настройках." });
      return;
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (n8nApiKey && n8nApiKey.trim()) {
      headers['Authorization'] = `Bearer ${n8nApiKey.trim()}`;
    }

    const finalUserId = user_id || profile_id || '';
    const finalText = text || prompt || '';

    const n8nResponse = await fetch(webhookUrl.trim(), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        user_id: finalUserId,
        organization_id: organization_id || '',
        text: finalText,
        audio_base64: audio_base64 || null,
        ...(attachments && attachments.length > 0 ? { attachments } : {})
      })
    });

    if (!n8nResponse.ok) {
      res.status(n8nResponse.status).json({ error: "⚠️ N8N вебхук не настроен или недоступен. Проверьте интеграцию в настройках." });
      return;
    }

    const contentType = n8nResponse.headers.get('content-type') || '';
    if (contentType.includes('audio/') || contentType.includes('application/octet-stream')) {
      const audioArrayBuffer = await n8nResponse.arrayBuffer();
      res.setHeader('Content-Type', contentType || 'audio/mpeg');
      res.send(Buffer.from(audioArrayBuffer));
    } else {
      const responseText = await n8nResponse.text();
      try {
        const json = JSON.parse(responseText);
        res.json(json);
      } catch (_) {
        res.json({ message: responseText });
      }
    }
  } catch (err: any) {
    console.error("Error in /api/n8n-message:", err);
    res.status(500).json({ error: "⚠️ N8N вебхук не настроен или недоступен. Проверьте интеграцию в настройках." });
  }
});

// API: AI Chat forwarder strictly through N8N (No local Charli mock prompts)
app.post("/api/chat", async (req, res) => {
  const { message, text, user_id, organization_id } = req.body || {};
  const msgText = message || text || '';

  const storedConfig = getStoredDbConfig();
  let webhookUrl = storedConfig?.n8n_webhook_url || process.env.N8N_WEBHOOK_URL;
  let n8nApiKey = storedConfig?.n8n_api_key || process.env.N8N_API_KEY;

  if (!webhookUrl && storedConfig?.url && storedConfig?.anonKey) {
    try {
      const fetchRes = await fetch(`${storedConfig.url}/rest/v1/bot_settings?id=eq.default&select=n8n_webhook_url,n8n_api_key`, {
        headers: {
          'apikey': storedConfig.anonKey,
          'Authorization': `Bearer ${storedConfig.anonKey}`
        }
      });
      if (fetchRes.ok) {
        const rows = await fetchRes.json();
        if (Array.isArray(rows) && rows[0]?.n8n_webhook_url) {
          webhookUrl = rows[0].n8n_webhook_url;
          if (rows[0]?.n8n_api_key) n8nApiKey = rows[0].n8n_api_key;
        }
      }
    } catch (e) {
      console.error("Failed to query bot_settings from server:", e);
    }
  }

  if (!webhookUrl) {
    res.json({ text: "⚠️ N8N вебхук не настроен или недоступен. Проверьте интеграцию в настройках." });
    return;
  }

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (n8nApiKey && n8nApiKey.trim()) {
      headers['Authorization'] = `Bearer ${n8nApiKey.trim()}`;
    }

    const n8nResponse = await fetch(webhookUrl.trim(), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        user_id: user_id || '',
        organization_id: organization_id || '',
        text: msgText,
        audio_base64: null
      })
    });

    if (!n8nResponse.ok) {
      res.json({ text: "⚠️ N8N вебхук не настроен или недоступен. Проверьте интеграцию в настройках." });
      return;
    }

    const respText = await n8nResponse.text();
    try {
      const parsed = JSON.parse(respText);
      const textOutput = parsed.output || parsed.text || parsed.message || (typeof parsed === 'string' ? parsed : JSON.stringify(parsed));
      res.json({ text: textOutput });
    } catch {
      res.json({ text: respText });
    }
  } catch (err) {
    console.error("Error forwarding /api/chat to N8N:", err);
    res.json({ text: "⚠️ N8N вебхук не настроен или недоступен. Проверьте интеграцию в настройках." });
  }
});

// Initialize Gemini SDK for background expense analysis only if configured
const apiKey = process.env.GEMINI_API_KEY;
let ai: GoogleGenAI | null = null;

if (apiKey) {
  ai = new GoogleGenAI({
    apiKey: apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });
}

// 1. API: Health Check
app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

// API: Test Notification Trigger
app.post("/api/test-notification", async (req, res) => {
  const { userId, message } = req.body || {};
  const storedConfig = getStoredDbConfig();
  let webhookUrl = storedConfig?.n8n_webhook_url || process.env.N8N_WEBHOOK_URL;
  let n8nApiKey = storedConfig?.n8n_api_key || process.env.N8N_API_KEY;

  let webhookSuccess = false;
  let webhookMessage = '';

  if (webhookUrl) {
    try {
      const resp = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(n8nApiKey ? { 'Authorization': `Bearer ${n8nApiKey}`, 'X-N8N-API-KEY': n8nApiKey } : {})
        },
        body: JSON.stringify({
          event: 'test_notification',
          action: 'notify',
          userId: userId || 'test_user',
          message: message || '🔔 Тестовое уведомление из настроек TaskFlow / Charli',
          timestamp: new Date().toISOString()
        })
      });
      webhookSuccess = resp.ok;
      webhookMessage = resp.ok ? 'Уведомление успешно передано в N8N!' : `N8N статус: ${resp.status}`;
    } catch (e: any) {
      console.warn('Failed to send test notification to N8N:', e);
      webhookMessage = 'N8N вебхук временно недоступен';
    }
  }

  res.json({
    success: true,
    audio: true,
    webhookSent: webhookSuccess,
    webhookConfigured: Boolean(webhookUrl),
    message: webhookMessage || 'Локальный и системный тест уведомлений активирован.'
  });
});

// 3. API: AI Expense & Budget Efficiency Analysis Endpoint
app.post("/api/expenses/analyze", async (req, res) => {
  const { expenses = [], projects = [], organizations = [] } = req.body;

  // Compute key figures for intelligent analysis
  const totalSpent = expenses.reduce((acc: number, e: any) => acc + (Number(e.amount) || 0), 0);
  const unallocatedCount = expenses.filter((e: any) => e.status === 'unallocated').length;
  const unallocatedSpent = expenses.filter((e: any) => e.status === 'unallocated').reduce((acc: number, e: any) => acc + (Number(e.amount) || 0), 0);

  // Per project breakdown calculation
  const projectStats = projects.map((proj: any) => {
    const projExpenses = expenses.filter((e: any) => e.project_id === proj.id || (e.linked_project_name && e.linked_project_name.toLowerCase() === proj.name.toLowerCase()));
    const spent = projExpenses.reduce((acc: number, e: any) => acc + (Number(e.amount) || 0), 0);
    const budget = Number(proj.budget) || 0;
    const usagePct = budget > 0 ? Math.round((spent / budget) * 100) : 0;
    return {
      name: proj.name,
      budget,
      spent,
      usagePct,
      isOverbudget: budget > 0 && spent > budget,
      expenseCount: projExpenses.length
    };
  });

  if (!ai) {
    // Structured smart offline report fallback
    const totalBudget = projects.reduce((acc: number, p: any) => acc + (Number(p.budget) || 0), 0);
    
    let report = `### 📊 Финансовый отчёт и ИИ-Аудит Расходов

**Общий обзор**:
- **Всего зафиксировано расходов**: **${totalSpent.toLocaleString('ru-RU')} ₽** (${expenses.length} позиций)
- **Суммарный плановый бюджет проектов**: **${totalBudget.toLocaleString('ru-RU')} ₽**
- **Неразнесенные расходы**: **${unallocatedSpent.toLocaleString('ru-RU')} ₽** (${unallocatedCount} чеков требуют привязки к проектам)

---

### 🚨 Анализ ИИ по проектам и бюджетам:

`;

    projectStats.forEach((p: any) => {
      const statusEmoji = p.isOverbudget ? '🚨' : p.usagePct > 80 ? '⚠️' : '✅';
      report += `\n${statusEmoji} **${p.name}**:
- Бюджет: **${p.budget.toLocaleString('ru-RU')} ₽** | Израсходовано: **${p.spent.toLocaleString('ru-RU')} ₽** (${p.usagePct}% бюджета)
- Зафиксировано чеков/расходов: **${p.expenseCount}**
${p.isOverbudget ? `⚠️ **ВНИМАНИЕ**: Превышение бюджета на **${(p.spent - p.budget).toLocaleString('ru-RU')} ₽**!` : p.usagePct > 80 ? `💡 Близко к лимиту (осталось ${(p.budget - p.spent).toLocaleString('ru-RU')} ₽).` : `👍 В пределах установленного лимита.`}\n`;
    });

    report += `
---

### 💡 Рекомендации ИИ по управлению финансами:
1. **Привязка чеков**: Распределите ${unallocatedCount} неразнесенных платежей на сумму ${unallocatedSpent.toLocaleString('ru-RU')} ₽ по конкретным задачам или проектам для прозрачного учета.
2. **Контроль закупок**: По проектам с освоением >80% требуется предварительное согласование дополнительных смет с техническим директором.
3. **Экономия ГСМ и материалов**: Ввести обязательное прикрепление фото чеков/актов перед компенсацией подотчетных сумм.
`;

    res.json({ text: report });
    return;
  }

  try {
    const contextPrompt = `
Вы — главный финансовый аудитор и ИИ-аналитик расходов в строительной и IT компании.
Ваша задача — провести детальный глубокий финансовый анализ представленных расходов компании, сопоставить их с бюджетами проектов, оценить эффективность трат и выявить риски перерасхода.

Сводка данных:
- Общая сумма расходов: ${totalSpent} ₽
- Расходы по проектам: ${JSON.stringify(projectStats)}
- Все расходы: ${JSON.stringify(expenses)}

Сформулируйте профессиональный отчёт на русском языке с использованием Markdown.
Структура отчёта:
1. **Общий финансовый статус**: итоги по закупкам, неразнесенным чекам и выплатам.
2. **Анализ эффективности бюджетов проектов**: выделите проекты с превышением или рисками кассового разрыва.
3. **Анализ категорий трат**: материалы, оборудование, транспорт, софт.
4. **Конкретные 3-5 рекомендаций руководству по оптимизации расходов**.
`;

    const response = await ai.models.generateContent({
      model: "gemini-3.6-flash",
      contents: "Проведи глубокий аудит расходов и бюджетов проектов.",
      config: {
        systemInstruction: contextPrompt,
        temperature: 0.6,
      },
    });

    res.json({ text: response.text });
  } catch (error: any) {
    console.error("Gemini Expenses Analysis API Error:", error);
    res.status(500).json({ error: error?.message || "Internal server error during expense analysis" });
  }
});

// Vite middleware configuration for development vs static asset serving for production
async function setupServer() {
  if (process.env.NODE_ENV !== "production") {
    console.log("Setting up Vite development server middleware...");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    console.log("Serving production static assets...");
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

setupServer();
