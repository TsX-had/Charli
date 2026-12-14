import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Bot, Zap, CheckCircle2, AlertCircle, Send, Copy, Key, ExternalLink, Settings, Sparkles, Play } from 'lucide-react';
import { Task, Employee, Project, Organization } from '../types';
import { fetchBotSettings, saveBotSettings, isRolePrivileged } from '../lib/db';

interface N8nAgentModalProps {
  isOpen: boolean;
  onClose: () => void;
  tasks: Task[];
  employees: Employee[];
  projects: Project[];
  organizations: Organization[];
  onAddTask?: (task: Omit<Task, 'id' | 'created_at'>) => void;
  onUpdateTaskStatus?: (taskId: string, status: Task['status']) => void;
  isOwner?: boolean;
  isCurrentUserAdmin?: boolean;
  currentUserRole?: string;
  currentProfileId?: string;
}

export interface N8nConfig {
  webhookUrl: string;
  apiKey: string;
  autoSyncEvents: boolean;
  notifyTelegram: boolean;
}

export default function N8nAgentModal({
  isOpen,
  onClose,
  tasks,
  employees,
  projects,
  organizations,
  onAddTask,
  onUpdateTaskStatus,
  isOwner = true,
  isCurrentUserAdmin = false,
  currentUserRole,
  currentProfileId
}: N8nAgentModalProps) {
  const isPrivileged = isOwner || isCurrentUserAdmin || isRolePrivileged(currentUserRole);

  const [config, setConfig] = useState<N8nConfig>({
    webhookUrl: '',
    apiKey: '',
    autoSyncEvents: true,
    notifyTelegram: true,
  });

  const [activeTab, setActiveTab] = useState<'console' | 'settings' | 'guide'>('console');
  const [testStatus, setTestStatus] = useState<{ type: 'idle' | 'loading' | 'success' | 'error'; message: string }>({
    type: 'idle',
    message: ''
  });

  const [promptInput, setPromptInput] = useState('');
  const [isSendingPrompt, setIsSendingPrompt] = useState(false);
  const [agentLogs, setAgentLogs] = useState<{ role: 'user' | 'n8n' | 'system'; text: string; time: string; data?: any }[]>([]);
  const [copiedPayload, setCopiedPayload] = useState(false);

  // Load config from bot_settings and localStorage (only if privileged)
  useEffect(() => {
    if (!isOpen || !isPrivileged) return;

    const saved = localStorage.getItem('n8n_agent_config');
    if (saved) {
      try {
        setConfig(JSON.parse(saved));
      } catch (e) {
        console.error('Failed to parse n8n config', e);
      }
    }

    const effectiveRole = currentUserRole || (isOwner ? 'owner' : (isCurrentUserAdmin ? 'admin' : 'employee'));
    fetchBotSettings(null, effectiveRole, currentProfileId).then((botSettings) => {
      if (botSettings?.n8n_webhook_url) {
        setConfig(prev => ({
          ...prev,
          webhookUrl: botSettings.n8n_webhook_url || prev.webhookUrl,
          apiKey: botSettings.n8n_api_key || prev.apiKey
        }));
      }
    });
  }, [isOpen, isPrivileged, currentUserRole, isOwner, isCurrentUserAdmin, currentProfileId]);

  // Save config to bot_settings and localStorage
  const handleSaveConfig = async (newCfg: N8nConfig) => {
    if (!isPrivileged) {
      setTestStatus({ type: 'error', message: 'Ошибка прав доступа: только Владелец или Администратор может изменять настройки.' });
      return;
    }

    setConfig(newCfg);
    localStorage.setItem('n8n_agent_config', JSON.stringify(newCfg));

    const effectiveRole = currentUserRole || (isOwner ? 'owner' : (isCurrentUserAdmin ? 'admin' : 'employee'));
    const savedSuccess = await saveBotSettings(null, {
      n8n_webhook_url: newCfg.webhookUrl,
      n8n_api_key: newCfg.apiKey
    }, effectiveRole, currentProfileId);

    if (savedSuccess) {
      setTestStatus({ type: 'success', message: 'Настройки N8N успешно сохранены в базе данных!' });
    } else {
      setTestStatus({ type: 'success', message: 'Настройки N8N сохранены локально!' });
    }
  };

  // Test Webhook Connection
  const handleTestWebhook = async () => {
    if (!config.webhookUrl) {
      setTestStatus({ type: 'error', message: 'Укажите URL Webhook N8N в настройках.' });
      return;
    }

    setTestStatus({ type: 'loading', message: 'Отправка тестового запроса в N8N...' });

    try {
      const payload = {
        event: 'test_connection',
        timestamp: new Date().toISOString(),
        source: 'TASK_MANAGER_APP',
        summary: {
          total_tasks: tasks.length,
          pending_tasks: tasks.filter(t => t.status !== 'done').length,
          total_employees: employees.length,
          total_projects: projects.length,
        },
        sample_tasks: tasks.slice(0, 3).map(t => ({ id: t.id, title: t.title, status: t.status }))
      };

      const res = await fetch(config.webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(config.apiKey ? { 'Authorization': `Bearer ${config.apiKey}` } : {})
        },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        let resData = 'OK (200)';
        try {
          const json = await res.json();
          resData = JSON.stringify(json, null, 2);
        } catch (e) {
          // not json
        }
        setTestStatus({ type: 'success', message: `Связь с N8N успешна! Ответ сервера: ${resData.slice(0, 100)}` });
        setAgentLogs(prev => [
          ...prev,
          {
            role: 'system',
            text: 'Тестовое подключение к N8N выполнено успешно!',
            time: new Date().toLocaleTimeString('ru-RU')
          }
        ]);
      } else {
        setTestStatus({ type: 'error', message: `Ошибка N8N сервера (HTTP ${res.status}): ${res.statusText}` });
      }
    } catch (err: any) {
      setTestStatus({ type: 'error', message: `Не удалось связаться с N8N: ${err.message || 'Ошибка сети или CORS'}` });
    }
  };

  // Send instruction / task command to N8N Agent
  const handleSendPrompt = async (textToSend?: string) => {
    const prompt = textToSend || promptInput;
    if (!prompt.trim() || isSendingPrompt) return;

    if (!config.webhookUrl) {
      setActiveTab('settings');
      setTestStatus({ type: 'error', message: 'Сначала укажите URL вашего Webhook в N8N!' });
      return;
    }

    const userEntry = {
      role: 'user' as const,
      text: prompt.trim(),
      time: new Date().toLocaleTimeString('ru-RU')
    };

    setAgentLogs(prev => [...prev, userEntry]);
    if (!textToSend) setPromptInput('');
    setIsSendingPrompt(true);

    try {
      const payload = {
        event: 'user_agent_prompt',
        timestamp: new Date().toISOString(),
        prompt: prompt.trim(),
        context: {
          tasks: tasks.map(t => ({
            id: t.id,
            title: t.title,
            status: t.status,
            priority: t.priority,
            assigned_to: t.assigned_to,
            due_date: t.due_date,
          })),
          employees: employees.map(e => ({ id: e.id, name: e.full_name, role: e.role, tg: e.tg_username })),
          projects: projects.map(p => ({ id: p.id, name: p.name, budget: p.budget })),
          organizations: organizations.map(o => ({ id: o.id, name: o.name }))
        }
      };

      const res = await fetch(config.webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(config.apiKey ? { 'Authorization': `Bearer ${config.apiKey}` } : {})
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${res.statusText}`);
      }

      let responseText = 'Запрос обработан агентом N8N';
      let responseData: any = null;

      try {
        responseData = await res.json();
        if (responseData.message) responseText = responseData.message;
        else if (responseData.output) responseText = responseData.output;
        else if (typeof responseData === 'string') responseText = responseData;
        else responseText = JSON.stringify(responseData, null, 2);

        // Auto-action handling if N8N returns structured commands
        if (responseData.action === 'create_task' && responseData.task && onAddTask) {
          onAddTask(responseData.task);
          responseText += ' ✅ [Задача автоматически создана в Канбане]';
        } else if (responseData.action === 'update_task_status' && responseData.taskId && responseData.status && onUpdateTaskStatus) {
          onUpdateTaskStatus(responseData.taskId, responseData.status);
          responseText += ` ✅ [Статус задачи изменен на ${responseData.status}]`;
        }
      } catch (e) {
        responseText = await res.text();
      }

      setAgentLogs(prev => [
        ...prev,
        {
          role: 'n8n',
          text: responseText,
          time: new Date().toLocaleTimeString('ru-RU'),
          data: responseData
        }
      ]);
    } catch (err: any) {
      setAgentLogs(prev => [
        ...prev,
        {
          role: 'system',
          text: ` Ошибка вызова N8N: ${err.message}. Проверьте доступность URL и CORS настройки N8N Webhook.`,
          time: new Date().toLocaleTimeString('ru-RU')
        }
      ]);
    } finally {
      setIsSendingPrompt(false);
    }
  };

  const sampleJsonForN8n = JSON.stringify({
    event: "user_agent_prompt",
    prompt: "Проверь просроченные задачи и создай сводку",
    context: {
      tasks: [
        { id: "uuid-1", title: "Закупка оборудования", status: "todo", priority: "high", due_date: "2026-07-25" }
      ],
      employees: [
        { id: "emp-1", name: "Виктор", role: "owner", tg: "viktor_admin" }
      ]
    }
  }, null, 2);

  const handleCopyJson = () => {
    navigator.clipboard.writeText(sampleJsonForN8n);
    setCopiedPayload(true);
    setTimeout(() => setCopiedPayload(false), 2000);
  };

  if (!isOpen || !isPrivileged) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          className="w-full max-w-3xl bg-[#0c0c0e] border border-orange-500/20 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        >
          {/* Top Bar Header */}
          <div className="p-4 sm:p-5 border-b border-zinc-850 flex items-center justify-between bg-zinc-950/80">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-gradient-to-br from-orange-500/20 to-amber-500/10 border border-orange-500/30 text-orange-400 rounded-xl shadow-[0_0_15px_rgba(249,115,22,0.15)]">
                <Zap className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm sm:text-base font-bold text-white font-mono">
                    Подключение ИИ-Агента N8N
                  </h3>
                  <span className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold ${
                    config.webhookUrl ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400' : 'bg-amber-500/10 border border-amber-500/20 text-amber-400'
                  }`}>
                    {config.webhookUrl ? 'АКТИВЕН' : 'ТРЕБУЕТСЯ URL'}
                  </span>
                </div>
                <p className="text-xs text-zinc-400">Интеграция с вашей командой ИИ-агентов, сценариями и роботами N8N</p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="p-1.5 text-zinc-500 hover:text-white rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Navigation Tabs */}
          <div className="flex items-center gap-1 p-2 bg-zinc-950 border-b border-zinc-900 text-xs font-mono">
            <button
              onClick={() => setActiveTab('console')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'console'
                  ? 'bg-orange-500/20 border border-orange-500/30 text-orange-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Bot className="w-3.5 h-3.5 text-orange-400" />
              <span>Консоль Агента</span>
            </button>

            <button
              onClick={() => setActiveTab('settings')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'settings'
                  ? 'bg-orange-500/20 border border-orange-500/30 text-orange-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Settings className="w-3.5 h-3.5 text-orange-400" />
              <span>Настройки Webhook</span>
            </button>

            <button
              onClick={() => setActiveTab('guide')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'guide'
                  ? 'bg-orange-500/20 border border-orange-500/30 text-orange-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <ExternalLink className="w-3.5 h-3.5 text-orange-400" />
              <span>Инструкция & JSON</span>
            </button>
          </div>

          {/* Tab 1: Interactive Console */}
          {activeTab === 'console' && (
            <div className="flex-1 p-4 flex flex-col min-h-[350px] overflow-hidden space-y-3">
              {/* Quick Prompt Templates */}
              <div className="space-y-1">
                <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest block">
                  Быстрые команды для вашего N8N Агента:
                </span>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
                  <button
                    type="button"
                    onClick={() => handleSendPrompt('Проанализируй просроченные задачи и составь отчет')}
                    className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 rounded-lg shrink-0 transition-colors cursor-pointer text-[11px]"
                  >
                    🚨 Отчет по просроченным
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSendPrompt('Распредели новые задачи между свободной командой')}
                    className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 rounded-lg shrink-0 transition-colors cursor-pointer text-[11px]"
                  >
                    🎯 Назначить исполнителей
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSendPrompt('Проверь статус затрат и смет проектов')}
                    className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 rounded-lg shrink-0 transition-colors cursor-pointer text-[11px]"
                  >
                    💰 Сводка по затратам
                  </button>
                </div>
              </div>

              {/* Logs / Chat Container */}
              <div className="flex-1 bg-zinc-950/80 border border-zinc-850 rounded-xl p-3 overflow-y-auto space-y-2.5 font-mono text-xs">
                {agentLogs.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-6 text-zinc-500 space-y-2">
                    <Bot className="w-8 h-8 text-orange-500/40 animate-pulse" />
                    <p className="text-xs">
                      {config.webhookUrl
                        ? 'Отправьте команду, чтобы запустить сценарий в N8N.'
                        : 'Укажите URL вашего Webhook в N8N во вкладке «Настройки Webhook».'}
                    </p>
                  </div>
                ) : (
                  agentLogs.map((log, idx) => (
                    <div
                      key={idx}
                      className={`p-3 rounded-xl border ${
                        log.role === 'user'
                          ? 'bg-zinc-900/80 border-zinc-800 text-zinc-200 ml-6'
                          : log.role === 'n8n'
                          ? 'bg-orange-950/20 border-orange-500/30 text-orange-200 mr-6'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] text-zinc-500 mb-1">
                        <span className="font-bold flex items-center gap-1">
                          {log.role === 'user' ? (
                            '👤 ВЫ'
                          ) : log.role === 'n8n' ? (
                            <span className="text-orange-400 flex items-center gap-1"><Zap className="w-3 h-3" /> N8N АГЕНТ</span>
                          ) : (
                            '⚙️ СИСТЕМА'
                          )}
                        </span>
                        <span>{log.time}</span>
                      </div>
                      <p className="whitespace-pre-wrap leading-relaxed text-xs">{log.text}</p>
                    </div>
                  ))
                )}
              </div>

              {/* Input Form */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSendPrompt()}
                  placeholder="Напишите инструкцию для N8N (например: Сформируй задачи для Виктора)..."
                  disabled={isSendingPrompt}
                  className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-orange-500/50"
                />
                <button
                  type="button"
                  onClick={() => handleSendPrompt()}
                  disabled={isSendingPrompt || !promptInput.trim()}
                  className="px-4 py-2.5 bg-gradient-to-r from-orange-500 to-amber-500 text-black font-bold font-mono text-xs rounded-xl hover:opacity-90 transition-all disabled:opacity-50 flex items-center gap-1.5 cursor-pointer shrink-0 shadow-[0_0_15px_rgba(249,115,22,0.3)]"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Запустить</span>
                </button>
              </div>
            </div>
          )}

          {/* Tab 2: Settings & Connection Test */}
          {activeTab === 'settings' && (
            <div className="p-5 flex-1 overflow-y-auto space-y-4 text-xs">
              {!isOwner && (
                <div className="p-3.5 rounded-xl border border-amber-500/25 bg-amber-500/10 text-amber-300 text-xs font-medium flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>🔒 Режим просмотра для сотрудника. Настройки N8N может изменять только Владелец.</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-[10px] font-mono font-bold text-orange-400 uppercase tracking-widest block flex items-center justify-between">
                  <span>URL Webhook в N8N *</span>
                  {!isOwner && <span className="text-[9px] text-zinc-500 font-mono">🔒 Только для чтения</span>}
                </label>
                <div className="relative">
                  <input
                    type="url"
                    value={config.webhookUrl}
                    disabled={!isOwner}
                    onChange={(e) => setConfig(prev => ({ ...prev, webhookUrl: e.target.value }))}
                    placeholder="https://n8n.your-domain.com/webhook/task-agent"
                    className={`w-full bg-zinc-950 border border-zinc-850 rounded-xl px-3.5 py-2.5 text-xs font-mono text-white placeholder-zinc-600 focus:outline-none focus:border-orange-500/50 ${!isOwner ? 'opacity-70 cursor-not-allowed' : ''}`}
                  />
                </div>
                <p className="text-[10px] text-zinc-500">
                  Укажите адрес ноды <strong>Webhook (HTTP POST)</strong> в вашем рабочем процессе N8N.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Key className="w-3 h-3 text-zinc-500" />
                    <span>API Key / Authorization Token (Опционально)</span>
                  </span>
                  {!isOwner && <span className="text-[9px] text-amber-500 font-mono">🔒 Скрыто</span>}
                </label>
                <input
                  type="password"
                  value={isOwner ? config.apiKey : (config.apiKey ? '••••••••••••••••••••••••' : '')}
                  disabled={!isOwner}
                  onChange={(e) => setConfig(prev => ({ ...prev, apiKey: e.target.value }))}
                  placeholder="Bearer token или секретный ключ"
                  className={`w-full bg-zinc-950 border border-zinc-850 rounded-xl px-3.5 py-2.5 text-xs font-mono text-white placeholder-zinc-600 focus:outline-none focus:border-orange-500/50 ${!isOwner ? 'opacity-70 cursor-not-allowed text-zinc-500' : ''}`}
                />
              </div>

              {/* Event Toggles */}
              <div className="space-y-2 pt-2 border-t border-zinc-900">
                <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                  Триггеры автоматической отправки
                </label>

                <div className="flex items-center justify-between p-3 bg-zinc-950 border border-zinc-850 rounded-xl">
                  <div>
                    <span className="font-bold text-zinc-200 block">Отправлять новые и измененные задачи</span>
                    <span className="text-[10px] text-zinc-500">Автоматически вызывать N8N при изменении Канбана</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.autoSyncEvents}
                    disabled={!isOwner}
                    onChange={(e) => setConfig(prev => ({ ...prev, autoSyncEvents: e.target.checked }))}
                    className="w-4 h-4 accent-orange-500 cursor-pointer disabled:opacity-50"
                  />
                </div>

                <div className="flex items-center justify-between p-3 bg-zinc-950 border border-zinc-850 rounded-xl">
                  <div>
                    <span className="font-bold text-zinc-200 block">Передавать контакты сотрудников и Telegram ID</span>
                    <span className="text-[10px] text-zinc-500">Для персональных уведомлений в Telegram боте N8N</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.notifyTelegram}
                    disabled={!isOwner}
                    onChange={(e) => setConfig(prev => ({ ...prev, notifyTelegram: e.target.checked }))}
                    className="w-4 h-4 accent-orange-500 cursor-pointer disabled:opacity-50"
                  />
                </div>
              </div>

              {/* Status Message */}
              {testStatus.message && (
                <div className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                  testStatus.type === 'success'
                    ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-400'
                    : testStatus.type === 'error'
                    ? 'bg-rose-950/30 border-rose-500/30 text-rose-400'
                    : 'bg-amber-950/30 border-amber-500/30 text-amber-400'
                }`}>
                  {testStatus.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <div className="font-mono">{testStatus.message}</div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex items-center justify-between pt-3 border-t border-zinc-900">
                <button
                  type="button"
                  onClick={handleTestWebhook}
                  disabled={testStatus.type === 'loading'}
                  className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-bold font-mono text-xs rounded-xl transition-all cursor-pointer flex items-center gap-2"
                >
                  <Play className="w-3.5 h-3.5 text-orange-400" />
                  <span>Проверить соединение</span>
                </button>

                {isOwner ? (
                  <button
                    type="button"
                    onClick={() => handleSaveConfig(config)}
                    className="px-5 py-2 bg-gradient-to-r from-orange-500 to-amber-500 text-black font-bold font-mono text-xs rounded-xl hover:opacity-90 transition-all cursor-pointer shadow-[0_0_15px_rgba(249,115,22,0.3)]"
                  >
                    Сохранить настройки
                  </button>
                ) : (
                  <span className="text-[10px] font-mono text-zinc-500">🔒 Доступно Владельцу</span>
                )}
              </div>
            </div>
          )}

          {/* Tab 3: Instructions & Sample JSON */}
          {activeTab === 'guide' && (
            <div className="p-5 flex-1 overflow-y-auto space-y-4 text-xs font-mono">
              <div className="space-y-2">
                <h4 className="font-bold text-orange-400 text-sm flex items-center gap-2">
                  <span>🛠️ Как настроить агент в N8N за 3 шага:</span>
                </h4>
                <ol className="list-decimal list-inside space-y-2 text-zinc-300 leading-relaxed bg-zinc-950 p-4 border border-zinc-850 rounded-xl">
                  <li>В N8N создайте ноду <strong>Webhook</strong>. Выберите HTTP метод: <code>POST</code>.</li>
                  <li>Скопируйте полученный <strong>Production Webhook URL</strong> и вставьте его во вкладку «Настройки Webhook».</li>
                  <li>
                    Передавайте данные задачи из N8N обратно в приложение через вызов HTTP REST API или подключите ноду <strong>AI Agent (OpenAI / Gemini / Anthropic)</strong>.
                  </li>
                </ol>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-zinc-400 uppercase tracking-widest font-bold">
                    Пример входящего JSON от приложения в N8N:
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyJson}
                    className="px-2 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 rounded text-[10px] flex items-center gap-1 cursor-pointer border border-zinc-800"
                  >
                    <Copy className="w-3 h-3 text-orange-400" />
                    <span>{copiedPayload ? 'Скопировано!' : 'Скопировать JSON'}</span>
                  </button>
                </div>

                <pre className="p-3 bg-[#08080a] border border-zinc-850 rounded-xl text-[11px] text-amber-300/90 overflow-x-auto">
                  {sampleJsonForN8n}
                </pre>
              </div>

              <div className="p-3 bg-orange-950/20 border border-orange-500/20 rounded-xl text-zinc-300 space-y-1">
                <span className="font-bold text-orange-400 block">💡 Автоматические команды от N8N обратно в Канбан:</span>
                <p className="text-[11px] text-zinc-400">
                  Если ваш сценарий в N8N ответит структурированным JSON вида <code>{`{"action": "create_task", "task": {"title": "..."}}`}</code>, приложение автоматически создаст эту задачу в Канбане!
                </p>
              </div>
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
