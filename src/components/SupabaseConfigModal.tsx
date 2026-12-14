import React, { useState, useRef, useEffect } from 'react';
import { Database, Key, Globe, CheckCircle, XCircle, AlertCircle, Copy, Check, X, Terminal, HelpCircle, Image, Trash2, Upload, Zap, Volume2, Play, Sliders, Eye, EyeOff, Sparkles, ShieldAlert, Send, Bell, CheckSquare, Calendar, Bot } from 'lucide-react';
import { SupabaseConfig } from '../types';
import { testSupabaseConnection, seedInitialDataToSupabase, SQL_SCHEMA_INSTRUCTION } from '../lib/db';
import { cleanSupabaseUrl, cleanSupabaseKey, verifyAndLockSupabase } from '../lib/supabase';
import { playTtsVoice } from '../lib/tts';

interface SupabaseConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: SupabaseConfig | null;
  onSave: (config: SupabaseConfig | null) => void;
  customLogo: string | null;
  onLogoChange: (base64: string | null) => void;
  logoScale: number;
  onLogoScaleChange: (scale: number) => void;
  isOwner?: boolean;
}

export default function SupabaseConfigModal({ 
  isOpen, 
  onClose, 
  config, 
  onSave, 
  customLogo, 
  onLogoChange,
  logoScale,
  onLogoScaleChange,
  isOwner = true
}: SupabaseConfigModalProps) {
  const [url, setUrl] = useState(config?.url || '');
  const [anonKey, setAnonKey] = useState(config?.anonKey || '');
  const [n8nWebhookUrl, setN8nWebhookUrl] = useState(config?.n8n_webhook_url || '');
  const [n8nApiKey, setN8nApiKey] = useState(config?.n8n_api_key || '');

  // Telegram Bot Token and Notifications for Tasks & Meetings
  const [telegramBotToken, setTelegramBotToken] = useState(() => config?.telegram_bot_token || (typeof window !== 'undefined' ? localStorage.getItem('telegram_bot_token') : '') || '');
  const [telegramNotifyTasks, setTelegramNotifyTasks] = useState<boolean>(() => config?.telegram_notify_tasks ?? ((typeof window !== 'undefined' ? localStorage.getItem('telegram_notify_tasks') : null) !== 'false'));
  const [telegramNotifyMeetings, setTelegramNotifyMeetings] = useState<boolean>(() => config?.telegram_notify_meetings ?? ((typeof window !== 'undefined' ? localStorage.getItem('telegram_notify_meetings') : null) !== 'false'));
  const [telegramAdminChatId, setTelegramAdminChatId] = useState(() => config?.telegram_admin_chat_id || (typeof window !== 'undefined' ? localStorage.getItem('telegram_admin_chat_id') : '') || '');
  const [showTgToken, setShowTgToken] = useState(false);
  const [testingTgBot, setTestingTgBot] = useState(false);
  const [tgBotTestResult, setTgBotTestResult] = useState<{ success: boolean; message: string; username?: string; botName?: string } | null>(null);
  const [testingTgNotify, setTestingTgNotify] = useState(false);
  const [tgNotifyTestResult, setTgNotifyTestResult] = useState<{ success: boolean; message: string } | null>(null);
  
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string; tablesExist?: boolean; isEmpty?: boolean } | null>(null);
  
  const [seeding, setSeeding] = useState(false);
  const [seedResult, setSeedResult] = useState<{ success: boolean; message: string } | null>(null);

  const [testingN8n, setTestingN8n] = useState(false);
  const [n8nTestResult, setN8nTestResult] = useState<{ success: boolean; message: string } | null>(null);

  const [copied, setCopied] = useState(false);
  const [showSql, setShowSql] = useState(false);

  // Voice synthesis settings & external providers
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceProvider, setVoiceProvider] = useState<string>(() => localStorage.getItem('ai_voice_provider') || 'browser');
  const [voiceApiKey, setVoiceApiKey] = useState<string>(() => localStorage.getItem('ai_voice_api_key') || '');
  const [voiceExternalId, setVoiceExternalId] = useState<string>(() => localStorage.getItem('ai_voice_external_id') || '');
  const [selectedVoiceName, setSelectedVoiceName] = useState<string>(() => localStorage.getItem('ai_voice_name') || '');
  const [voiceRate, setVoiceRate] = useState<number>(() => Number(localStorage.getItem('ai_voice_rate')) || 1.0);
  const [voicePitch, setVoicePitch] = useState<number>(() => Number(localStorage.getItem('ai_voice_pitch')) || 1.0);
  const [showApiKey, setShowApiKey] = useState(false);
  const [isPlayingTest, setIsPlayingTest] = useState(false);

  // Sync state whenever modal opens or config prop updates
  useEffect(() => {
    if (isOpen) {
      setUrl(config?.url || '');
      setAnonKey(config?.anonKey || '');
      setN8nWebhookUrl(config?.n8n_webhook_url || '');
      setN8nApiKey(config?.n8n_api_key || '');
      setTelegramBotToken(config?.telegram_bot_token || (typeof window !== 'undefined' ? localStorage.getItem('telegram_bot_token') : '') || '');
      setTelegramNotifyTasks(config?.telegram_notify_tasks ?? ((typeof window !== 'undefined' ? localStorage.getItem('telegram_notify_tasks') : null) !== 'false'));
      setTelegramNotifyMeetings(config?.telegram_notify_meetings ?? ((typeof window !== 'undefined' ? localStorage.getItem('telegram_notify_meetings') : null) !== 'false'));
      setTelegramAdminChatId(config?.telegram_admin_chat_id || (typeof window !== 'undefined' ? localStorage.getItem('telegram_admin_chat_id') : '') || '');
      setTestResult(null);
      setSeedResult(null);
      setTgBotTestResult(null);
      setTgNotifyTestResult(null);
    }
  }, [isOpen, config]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load available speech synthesis voices
  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const updateVoices = () => {
        const available = window.speechSynthesis.getVoices();
        if (available && available.length > 0) {
          setVoices(available);
          if (!selectedVoiceName) {
            const defaultRu = available.find(v => v.lang.includes('ru') || v.lang.includes('RU'));
            if (defaultRu) setSelectedVoiceName(defaultRu.name);
          }
        }
      };
      updateVoices();
      window.speechSynthesis.onvoiceschanged = updateVoices;
    }
  }, []);

  if (!isOpen) return null;

  const handleTestVoice = async () => {
    setIsPlayingTest(true);
    const sampleText = "Привет! Я твой голосовой ИИ-ассистент, готов помогать решать задачи и управлять проектами!";
    await playTtsVoice(
      sampleText,
      () => setIsPlayingTest(true),
      () => setIsPlayingTest(false)
    );
  };

  const handleSaveVoiceSettings = (
    provider: string = voiceProvider,
    apiKey: string = voiceApiKey,
    extId: string = voiceExternalId,
    voiceName: string = selectedVoiceName,
    rate: number = voiceRate,
    pitch: number = voicePitch
  ) => {
    localStorage.setItem('ai_voice_provider', provider);
    localStorage.setItem('ai_voice_api_key', apiKey);
    localStorage.setItem('ai_voice_external_id', extId);
    localStorage.setItem('ai_voice_name', voiceName);
    localStorage.setItem('ai_voice_rate', rate.toString());
    localStorage.setItem('ai_voice_pitch', pitch.toString());
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const reader = new FileReader();
      reader.onload = (event) => {
        const base64 = event.target?.result as string;
        onLogoChange(base64);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleTest = async () => {
    const cleanUrl = cleanSupabaseUrl(url);
    const cleanKey = cleanSupabaseKey(anonKey);

    if (!cleanUrl || !cleanKey) {
      setTestResult({ success: false, message: 'Заполните оба поля (URL и Ключ API)' });
      return;
    }
    setUrl(cleanUrl);
    setAnonKey(cleanKey);

    setTesting(true);
    setTestResult(null);
    try {
      const lockRes = await verifyAndLockSupabase(cleanUrl, cleanKey);
      if (lockRes.success) {
        const testRes = await testSupabaseConnection(cleanUrl, cleanKey);
        setTestResult(testRes);
        // Persist immediately so app state and server update right away
        onSave({
          url: cleanUrl,
          anonKey: cleanKey,
          n8n_webhook_url: n8nWebhookUrl.trim(),
          n8n_api_key: n8nApiKey.trim()
        });
      } else {
        setTestResult({ success: false, message: lockRes.message });
      }
    } catch (e: any) {
      setTestResult({ success: false, message: e?.message || 'Неизвестная ошибка при тестировании' });
    } finally {
      setTesting(false);
    }
  };

  const handleSeed = async () => {
    const cleanUrl = cleanSupabaseUrl(url);
    const cleanKey = cleanSupabaseKey(anonKey);

    if (!cleanUrl || !cleanKey) {
      setSeedResult({ success: false, message: 'Сначала заполните URL и Anon Key Supabase' });
      return;
    }
    setUrl(cleanUrl);
    setAnonKey(cleanKey);

    setSeeding(true);
    setSeedResult(null);
    try {
      const res = await seedInitialDataToSupabase({ url: cleanUrl, anonKey: cleanKey });
      setSeedResult(res);
      if (res.success) {
        onSave({ url: cleanUrl, anonKey: cleanKey, n8n_webhook_url: n8nWebhookUrl, n8n_api_key: n8nApiKey });
      }
    } catch (e: any) {
      setSeedResult({ success: false, message: e?.message || 'Ошибка генерации данных' });
    } finally {
      setSeeding(false);
    }
  };

  const handleTestN8n = async () => {
    if (!n8nWebhookUrl.trim()) {
      setN8nTestResult({ success: false, message: 'Укажите N8N Webhook URL' });
      return;
    }
    setTestingN8n(true);
    setN8nTestResult(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (n8nApiKey.trim()) {
        headers['Authorization'] = `Bearer ${n8nApiKey.trim()}`;
      }
      const response = await fetch(n8nWebhookUrl.trim(), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          event: 'test_connection',
          message: 'Тест соединения ИИ-Агента N8N из Charli Task Manager',
          timestamp: new Date().toISOString()
        })
      });

      if (response.ok) {
        setN8nTestResult({ success: true, message: 'Успешный ответ от N8N Webhook (HTTP ' + response.status + ')' });
      } else {
        setN8nTestResult({ success: false, message: `Ошибка N8N Webhook: HTTP ${response.status} ${response.statusText}` });
      }
    } catch (e: any) {
      setN8nTestResult({ success: false, message: `Не удалось связаться с N8N: ${e?.message || 'CORS / Ошибка сети'}` });
    } finally {
      setTestingN8n(false);
    }
  };

  const handleTestTgBot = async () => {
    if (!telegramBotToken.trim()) {
      setTgBotTestResult({ success: false, message: 'Сначала введите токен Telegram-бота' });
      return;
    }
    setTestingTgBot(true);
    setTgBotTestResult(null);
    try {
      const res = await fetch('/api/telegram-bot-info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: telegramBotToken.trim() })
      });
      const data = await res.json();
      if (res.ok && data.success && data.bot) {
        setTgBotTestResult({
          success: true,
          message: `✅ Бот найден: @${data.bot.username || ''} (${data.bot.first_name || 'Бот'})`,
          username: data.bot.username,
          botName: data.bot.first_name
        });
      } else {
        setTgBotTestResult({
          success: false,
          message: data.error || 'Неверный токен бота или ошибка Telegram API'
        });
      }
    } catch (e: any) {
      setTgBotTestResult({
        success: false,
        message: e?.message || 'Ошибка связи с сервером Telegram'
      });
    } finally {
      setTestingTgBot(false);
    }
  };

  const handleTestTgNotification = async () => {
    if (!telegramBotToken.trim()) {
      setTgNotifyTestResult({ success: false, message: 'Сначала введите токен Telegram-бота' });
      return;
    }
    setTestingTgNotify(true);
    setTgNotifyTestResult(null);
    try {
      const targetChat = telegramAdminChatId.trim() || localStorage.getItem('telegram_user_id') || localStorage.getItem('current_user_tg_id') || '';
      if (!targetChat) {
        setTgNotifyTestResult({
          success: false,
          message: 'Укажите Chat ID получателя ниже для отправки тестового напоминания'
        });
        setTestingTgNotify(false);
        return;
      }
      const res = await fetch('/api/telegram-notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: telegramBotToken.trim(),
          chat_id: targetChat,
          text: `🔔 *Тестовое напоминание из настроек БД!*\n\nБот успешно подключен к TaskFlow / Charli. Уведомления по задачам и встречам активированы.\n⏰ Время: ${new Date().toLocaleTimeString('ru-RU')}`,
          parse_mode: 'Markdown'
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setTgNotifyTestResult({ success: true, message: `✅ Тестовое напоминание успешно доставлено в Telegram (Chat: ${targetChat})!` });
      } else {
        setTgNotifyTestResult({ success: false, message: data.error || 'Не удалось отправить сообщение в Telegram' });
      }
    } catch (e: any) {
      setTgNotifyTestResult({ success: false, message: e?.message || 'Ошибка сети при отправке' });
    } finally {
      setTestingTgNotify(false);
    }
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) {
      e.preventDefault();
    }
    const cleanUrl = cleanSupabaseUrl(url);
    const cleanKey = cleanSupabaseKey(anonKey);

    // Save Telegram settings to localStorage directly
    localStorage.setItem('telegram_bot_token', telegramBotToken.trim());
    localStorage.setItem('telegram_notify_tasks', String(telegramNotifyTasks));
    localStorage.setItem('telegram_notify_meetings', String(telegramNotifyMeetings));
    localStorage.setItem('telegram_admin_chat_id', telegramAdminChatId.trim());

    if (!cleanUrl || !cleanKey) {
      onSave({
        url: '',
        anonKey: '',
        n8n_webhook_url: n8nWebhookUrl.trim(),
        n8n_api_key: n8nApiKey.trim(),
        telegram_bot_token: telegramBotToken.trim(),
        telegram_notify_tasks: telegramNotifyTasks,
        telegram_notify_meetings: telegramNotifyMeetings,
        telegram_admin_chat_id: telegramAdminChatId.trim()
      });
    } else {
      await verifyAndLockSupabase(cleanUrl, cleanKey);
      onSave({
        url: cleanUrl,
        anonKey: cleanKey,
        n8n_webhook_url: n8nWebhookUrl.trim(),
        n8n_api_key: n8nApiKey.trim(),
        telegram_bot_token: telegramBotToken.trim(),
        telegram_notify_tasks: telegramNotifyTasks,
        telegram_notify_meetings: telegramNotifyMeetings,
        telegram_admin_chat_id: telegramAdminChatId.trim()
      });
    }
    onClose();
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(SQL_SCHEMA_INSTRUCTION);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div id="supabase-config-modal" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
      <form onSubmit={handleSave} className="relative w-full max-w-2xl max-h-[90vh] flex flex-col bg-zinc-950 border border-zinc-900 rounded-2xl shadow-2xl overflow-hidden">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-900 bg-zinc-950/40">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-500/10 text-emerald-400 rounded-xl border border-emerald-500/20">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-display font-bold text-zinc-100 uppercase tracking-wider">Подключение к Supabase</h3>
              <p className="text-[10px] text-zinc-500 font-mono mt-0.5 uppercase tracking-wide">Синхронизация задач и сотрудников с вашей БД</p>
            </div>
          </div>
          <button 
            id="close-config-btn"
            onClick={onClose}
            className="p-1.5 hover:bg-zinc-900 text-zinc-400 hover:text-zinc-100 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          
          {/* Current Status Banner */}
          <div className={`p-4 rounded-xl border text-xs font-semibold ${
            config 
              ? 'bg-emerald-950/20 border-emerald-500/20 text-emerald-400' 
              : 'bg-amber-950/20 border-amber-500/15 text-amber-400'
          } flex items-start gap-3`}>
            {config ? (
              <CheckCircle className="w-5 h-5 mt-0.5 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 mt-0.5 shrink-0" />
            )}
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider">
                {config ? 'Подключено к внешней БД Supabase' : 'Режим автономного демо-режима'}
              </h4>
              <p className="text-[11px] text-zinc-400 mt-1.5 leading-relaxed font-medium">
                {config 
                  ? 'Все изменения автоматически синхронизируются с вашей базой данных в режиме реального времени.'
                  : 'Данные сохраняются локально в вашем браузере (localStorage). Подключите Supabase для единой синхронизации команды.'
                }
              </p>
            </div>
          </div>

          {/* Owner Protection Banner */}
          {!isOwner && (
            <div className="p-3.5 rounded-xl border border-amber-500/25 bg-amber-500/10 text-amber-300 text-xs font-medium flex items-center gap-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0 text-amber-400" />
              <div>
                <span className="font-bold block">Режим просмотра для сотрудника</span>
                <span className="text-[11px] text-amber-400/80">Параметры базы данных и секретные токены защищены. Изменять конфигурацию БД и N8N имеет право только Владелец.</span>
              </div>
            </div>
          )}

          {/* Form */}
          <div className="space-y-4">
            <div>
              <label className="block text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest mb-2 flex items-center justify-between">
                <span className="flex items-center gap-2"><Globe className="w-3.5 h-3.5" /> Supabase URL</span>
                {(url || anonKey) && (
                  <button
                    type="button"
                    onClick={() => {
                      setUrl('');
                      setAnonKey('');
                      setTestResult(null);
                    }}
                    className="text-[10px] text-amber-400 hover:text-amber-300 font-mono font-semibold underline cursor-pointer"
                  >
                    [ Очистить и подключить другую БД ]
                  </button>
                )}
              </label>
              <input
                id="supabase-url-input"
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://your-project.supabase.co"
                className="w-full px-4 py-2.5 bg-zinc-900/40 border border-zinc-900 rounded-xl text-zinc-200 placeholder-zinc-700 focus:outline-none focus:border-emerald-500 transition-colors text-xs font-semibold"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest mb-2 flex items-center justify-between">
                <span className="flex items-center gap-2"><Key className="w-3.5 h-3.5" /> Supabase Anon Key (Публичный API Ключ)</span>
                <span className="text-[10px] text-emerald-400 font-mono">Нужен ключ `anon` (public)</span>
              </label>
              <input
                id="supabase-key-input"
                type="text"
                value={anonKey}
                onChange={(e) => setAnonKey(e.target.value)}
                placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                className={`w-full px-4 py-2.5 bg-zinc-900/40 border rounded-xl text-zinc-200 placeholder-zinc-700 focus:outline-none transition-colors text-xs font-mono ${
                  anonKey.includes('service_role')
                    ? 'border-rose-500/80 bg-rose-950/20 text-rose-200'
                    : 'border-zinc-900 focus:border-emerald-500'
                }`}
              />
              {anonKey.includes('service_role') && (
                <div className="mt-2 p-2.5 bg-rose-500/10 border border-rose-500/30 rounded-lg text-rose-300 text-xs font-medium flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>
                    <strong>Внимание:</strong> Вы вставили <code>service_role</code> (секретный ключ). Supabase блокирует его в браузере. Замените его на <code>anon</code> (public) ключ!
                  </span>
                </div>
              )}
              <p className="mt-1.5 text-[10px] text-zinc-500 font-medium">
                Где взять: Supabase Dashboard &rarr; <strong>Project Settings</strong> &rarr; <strong>API</strong> &rarr; скопируйте <strong>anon (public)</strong>.
              </p>
            </div>

            {/* N8N Bot & Agent Configuration */}
            <div className="pt-4 border-t border-zinc-900/80 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-mono font-bold text-orange-400 uppercase tracking-widest flex items-center gap-2">
                  <Zap className="w-3.5 h-3.5" /> Интеграция N8N ИИ-Агента (Бот Задач, Проектов и Расходов)
                </label>
                <span className="text-[9px] font-mono text-zinc-500 uppercase bg-orange-500/10 border border-orange-500/20 text-orange-400 px-2 py-0.5 rounded-full">
                  Только для Админа/Владельца
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 font-medium leading-relaxed">
                Задайте Webhook и токен вашей связки N8N. ИИ-Агент будет работать прямо в едином диалоговом окне Charli, умея создавать задачи, проекты и финансовые расходы.
              </p>

              <div className="space-y-3 bg-orange-950/10 border border-orange-500/20 p-4 rounded-2xl">
                <div>
                  <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest mb-1">
                    N8N Webhook URL
                  </label>
                  <input
                    id="n8n-webhook-url-input"
                    type="text"
                    value={n8nWebhookUrl}
                    disabled={!isOwner}
                    onChange={(e) => setN8nWebhookUrl(e.target.value)}
                    placeholder="https://n8n.your-domain.com/webhook/charli-agent"
                    className={`w-full px-3.5 py-2 bg-zinc-950 border border-zinc-850 rounded-xl text-zinc-200 placeholder-zinc-700 focus:outline-none focus:border-orange-500 transition-colors text-xs font-mono ${!isOwner ? 'opacity-70 cursor-not-allowed' : ''}`}
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest mb-1 flex items-center justify-between">
                    <span>N8N API Token / Secret (Опционально)</span>
                    {!isOwner && <span className="text-[9px] text-amber-500 font-mono">🔒 Скрыто</span>}
                  </label>
                  <input
                    id="n8n-api-key-input"
                    type="password"
                    value={isOwner ? n8nApiKey : (n8nApiKey ? '••••••••••••••••••••••••' : '')}
                    disabled={!isOwner}
                    onChange={(e) => setN8nApiKey(e.target.value)}
                    placeholder="Bearer token или секретный ключ вебхука"
                    className={`w-full px-3.5 py-2 bg-zinc-950 border border-zinc-850 rounded-xl text-zinc-200 placeholder-zinc-700 focus:outline-none focus:border-orange-500 transition-colors text-xs font-mono ${!isOwner ? 'opacity-70 cursor-not-allowed text-zinc-500' : ''}`}
                  />
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleTestN8n}
                    disabled={testingN8n}
                    className="px-3.5 py-2 bg-orange-500/10 hover:bg-orange-500/20 text-orange-400 border border-orange-500/30 rounded-xl text-xs font-mono font-bold transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>{testingN8n ? 'Проверка...' : 'Проверить N8N Webhook'}</span>
                  </button>

                  {n8nTestResult && (
                    <div className={`flex items-center gap-1.5 text-xs font-semibold ${n8nTestResult.success ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {n8nTestResult.success ? <CheckCircle className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
                      <span>{n8nTestResult.message}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Telegram Bot & Real-Time Reminders Configuration */}
            <div className="pt-4 border-t border-zinc-900/80 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-mono font-bold text-sky-400 uppercase tracking-widest flex items-center gap-2">
                  <Send className="w-3.5 h-3.5 text-sky-400" /> Интеграция Telegram-бота и Напоминаний
                </label>
                <span className="text-[9px] font-mono uppercase bg-sky-500/10 border border-sky-500/20 text-sky-400 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <Bell className="w-2.5 h-2.5" /> Задачи & Встречи
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 font-medium leading-relaxed">
                Введите токен вашего бота Telegram и включите напоминания. Бот будет автоматически отправлять личные уведомления сотрудникам по новым поручениям, дедлайнам и назначенным встречам.
              </p>

              <div className="space-y-4 bg-sky-950/15 border border-sky-500/20 p-4 rounded-2xl">
                {/* Bot Token Input */}
                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="text-[10px] font-mono font-bold text-zinc-300 uppercase tracking-widest flex items-center gap-1.5">
                      <Key className="w-3 h-3 text-sky-400" /> Токен Telegram-бота (Bot Token)
                    </label>
                    <span className="text-[9px] text-zinc-500 font-mono">Получите у @BotFather</span>
                  </div>
                  <div className="relative">
                    <input
                      id="telegram-bot-token-input"
                      type={showTgToken ? 'text' : 'password'}
                      value={isOwner ? telegramBotToken : (telegramBotToken ? '••••••••••••••••••••••••••••••••••••••••' : '')}
                      disabled={!isOwner}
                      onChange={(e) => setTelegramBotToken(e.target.value)}
                      placeholder="1234567890:ABCdefGhIJKlmNoPQRsTUVwxyZ..."
                      className={`w-full pl-3.5 pr-10 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-zinc-200 placeholder-zinc-700 focus:outline-none focus:border-sky-500 transition-colors text-xs font-mono ${!isOwner ? 'opacity-70 cursor-not-allowed' : ''}`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowTgToken(!showTgToken)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 p-0.5 cursor-pointer"
                    >
                      {showTgToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <p className="mt-1 text-[10px] text-zinc-500 font-medium">
                    Создайте бота через команду <code>/newbot</code> в <a href="https://t.me/BotFather" target="_blank" rel="noreferrer" className="text-sky-400 hover:underline">@BotFather</a> и скопируйте HTTP API токен.
                  </p>
                </div>

                {/* Notification Toggles */}
                <div className="space-y-2.5 pt-1 border-t border-sky-900/30">
                  <div className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest mb-1">
                    Каналы оповещений и напоминаний:
                  </div>

                  {/* Tasks Toggle */}
                  <label className="flex items-start gap-3 p-3 bg-zinc-900/40 hover:bg-zinc-900/60 border border-zinc-850 rounded-xl cursor-pointer transition-colors">
                    <input
                      type="checkbox"
                      id="toggle-telegram-notify-tasks"
                      checked={telegramNotifyTasks}
                      disabled={!isOwner}
                      onChange={(e) => setTelegramNotifyTasks(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-zinc-700 text-sky-500 focus:ring-sky-500 bg-zinc-950 accent-sky-500 cursor-pointer"
                    />
                    <div className="flex-1 text-xs">
                      <div className="flex items-center gap-1.5 font-bold text-zinc-200">
                        <CheckSquare className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Уведомления и напоминания по задачам</span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                        Оповещать исполнителей при постановке новых задач, смене статусов, направлении на проверку и наступлении дедлайнов.
                      </p>
                    </div>
                  </label>

                  {/* Meetings Toggle */}
                  <label className="flex items-start gap-3 p-3 bg-zinc-900/40 hover:bg-zinc-900/60 border border-zinc-850 rounded-xl cursor-pointer transition-colors">
                    <input
                      type="checkbox"
                      id="toggle-telegram-notify-meetings"
                      checked={telegramNotifyMeetings}
                      disabled={!isOwner}
                      onChange={(e) => setTelegramNotifyMeetings(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-zinc-700 text-sky-500 focus:ring-sky-500 bg-zinc-950 accent-sky-500 cursor-pointer"
                    />
                    <div className="flex-1 text-xs">
                      <div className="flex items-center gap-1.5 font-bold text-zinc-200">
                        <Calendar className="w-3.5 h-3.5 text-sky-400" />
                        <span>Уведомления и напоминания по встречам</span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                        Отправлять приглашения участникам, напоминания перед началом запланированных встреч и запросы на перенос слотов.
                      </p>
                    </div>
                  </label>
                </div>

                {/* Admin Chat ID & Test Controls */}
                <div className="space-y-2 pt-1 border-t border-sky-900/30">
                  <div className="flex justify-between items-center">
                    <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest">
                      Chat ID администратора / Для тестов (Опционально)
                    </label>
                    <span className="text-[9px] text-zinc-500 font-mono">Ваш Telegram ID</span>
                  </div>
                  <input
                    type="text"
                    value={telegramAdminChatId}
                    disabled={!isOwner}
                    onChange={(e) => setTelegramAdminChatId(e.target.value)}
                    placeholder="Например: 123456789 или username"
                    className={`w-full px-3.5 py-1.5 bg-zinc-950 border border-zinc-800 rounded-xl text-zinc-200 placeholder-zinc-700 text-xs font-mono focus:outline-none focus:border-sky-500 transition-colors ${!isOwner ? 'opacity-70 cursor-not-allowed' : ''}`}
                  />
                </div>

                {/* Bot Verification and Test Send Buttons */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleTestTgBot}
                    disabled={testingTgBot || !telegramBotToken.trim()}
                    className="px-3 py-2 bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 border border-sky-500/30 rounded-xl text-xs font-mono font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Bot className="w-3.5 h-3.5" />
                    <span>{testingTgBot ? 'Проверка...' : 'Проверить токен бота'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleTestTgNotification}
                    disabled={testingTgNotify || !telegramBotToken.trim()}
                    className="px-3 py-2 bg-zinc-900 hover:bg-zinc-850 text-zinc-300 hover:text-zinc-100 border border-zinc-800 rounded-xl text-xs font-mono font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5 text-sky-400" />
                    <span>{testingTgNotify ? 'Отправка...' : 'Отправить тест в Telegram'}</span>
                  </button>
                </div>

                {/* Feedback Banners */}
                {tgBotTestResult && (
                  <div className={`p-2.5 rounded-xl border flex items-center gap-2 text-xs font-semibold ${tgBotTestResult.success ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-400' : 'bg-rose-950/20 border-rose-500/30 text-rose-400'}`}>
                    {tgBotTestResult.success ? <CheckCircle className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
                    <span>{tgBotTestResult.message}</span>
                  </div>
                )}

                {tgNotifyTestResult && (
                  <div className={`p-2.5 rounded-xl border flex items-center gap-2 text-xs font-semibold ${tgNotifyTestResult.success ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-400' : 'bg-rose-950/20 border-rose-500/30 text-rose-400'}`}>
                    {tgNotifyTestResult.success ? <CheckCircle className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
                    <span>{tgNotifyTestResult.message}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Logo Upload Section */}
            <div className="pt-4 border-t border-zinc-900/80 space-y-3">
              <label className="block text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-2">
                <Image className="w-3.5 h-3.5 text-emerald-400" /> Логотип организации
              </label>
                            <div className="flex flex-col sm:flex-row items-center gap-4 bg-zinc-900/20 p-4 border border-zinc-900 rounded-2xl">
                <div 
                  className="w-14 h-14 rounded-2xl bg-zinc-950 border border-zinc-850 flex items-center justify-center text-emerald-400 font-bold overflow-hidden relative shrink-0 p-1"
                >
                  {customLogo ? (
                    <img 
                      src={customLogo} 
                      alt="Company Logo Preview" 
                      referrerPolicy="no-referrer"
                      className="max-w-full max-h-full object-contain" 
                      style={{ transform: `scale(${logoScale / 100})`, transformOrigin: 'center' }}
                    />
                  ) : (
                    <svg 
                      style={{ transform: `scale(${logoScale / 100})`, transformOrigin: 'center' }}
                      className="w-8 h-8 text-emerald-400" 
                      viewBox="0 0 24 24" 
                      fill="currentColor" 
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path d="M12 3C9.5 3 7.5 4.5 7.1 7H16.9C16.5 4.5 14.5 3 12 3Z" />
                      <path d="M3 9C4.5 9 5 8.5 6.5 8C8.5 7.3 10.5 7 12 7C13.5 7 15.5 7.3 17.5 8C19 8.5 19.5 9 21 9C22 9 22.5 8.5 21.5 8C19.5 7 17.5 6 12 6C6.5 6 4.5 7 2.5 8C1.5 8.5 2 9 3 9Z" />
                      <path d="M7.5 10C7.5 12 6.8 13.5 5.5 14C4.2 14.5 3.8 15.8 4.8 16.8C6.2 17.8 7.2 18.8 5.8 20.2C5.1 20.9 4.1 21.6 3.5 22C6.5 23.5 11 23 14.5 20.5C17.5 18.5 18 15.5 16.5 13C15 10.5 12.5 9.5 9.5 9.5H7.5V10Z" />
                    </svg>
                  )}
                </div>

                <div className="flex-1 space-y-1 text-center sm:text-left">
                  <p className="text-xs font-bold text-zinc-300">Брендирование рабочей области</p>
                  <p className="text-[10px] text-zinc-500 font-medium leading-relaxed">
                    Загрузите квадратный логотип вашей компании. Он будет отображаться в шапке и на кнопке ИИ-помощника.
                  </p>
                </div>

                <div className="flex sm:flex-col gap-2 shrink-0 w-full sm:w-auto">
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleLogoUpload}
                    accept="image/*"
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 sm:flex-initial px-3 py-1.5 bg-zinc-900 hover:bg-zinc-850 text-emerald-400 border border-zinc-800 hover:border-emerald-500/20 rounded-xl text-[10px] font-bold uppercase tracking-wider font-mono flex items-center justify-center gap-1 transition-all cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Загрузить новый логотип</span>
                  </button>
                </div>
              </div>

              {customLogo && (
                <div className="bg-zinc-950 border border-zinc-900 p-4 rounded-2xl space-y-3">
                  <div className="flex justify-between items-center text-xs font-mono">
                    <span className="text-zinc-400">Масштаб/процент отображения логотипа:</span>
                    <span className="text-emerald-400 font-bold">{logoScale}%</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-[10px] font-mono text-zinc-650">20%</span>
                    <input
                      type="range"
                      min="20"
                      max="400"
                      value={logoScale}
                      onChange={(e) => onLogoScaleChange(Number(e.target.value))}
                      className="flex-1 h-1.5 bg-zinc-900 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                    />
                    <span className="text-[10px] font-mono text-zinc-650">400%</span>
                  </div>
                  <p className="text-[9px] text-zinc-650 font-medium">
                    Отрегулируйте ползунок, чтобы идеально вписать картинку в круглые и квадратные элементы интерфейса (как в настройках аватара в мессенджерах).
                  </p>
                </div>
              )}
            </div>

            {/* AI Voice Synthesizer Configuration Section */}
            <div className="pt-4 border-t border-zinc-900/80 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-mono font-bold text-emerald-400 uppercase tracking-widest flex items-center gap-2">
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400" /> Настройка Голоса ИИ-Агента (Синтез Речи)
                </label>
                <span className="text-[9px] font-mono uppercase bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <Sparkles className="w-2.5 h-2.5" /> Голосовой Ассистент
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 font-medium leading-relaxed">
                Выберите провайдер синтеза речи (системный браузерный или внешние нейросети ElevenLabs / OpenAI TTS) для максимально реалистичной и красивой озвучки ответов.
              </p>

              <div className="space-y-4 bg-zinc-900/20 border border-zinc-900 p-4 rounded-2xl">
                {/* Provider Selector */}
                <div>
                  <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest mb-1.5">
                    Сервис Синтеза Речи (Провайдер)
                  </label>
                  <select
                    id="ai-voice-provider-select"
                    value={voiceProvider}
                    onChange={(e) => {
                      const newProv = e.target.value;
                      setVoiceProvider(newProv);
                      handleSaveVoiceSettings(newProv, voiceApiKey, voiceExternalId, selectedVoiceName, voiceRate, voicePitch);
                    }}
                    className="w-full px-3.5 py-2 bg-zinc-950 border border-zinc-850 rounded-xl text-zinc-200 text-xs font-semibold focus:outline-none focus:border-emerald-500 transition-colors cursor-pointer"
                  >
                    <option value="browser">🔊 Встроенный системный (Web Speech API) — Бесплатно</option>
                    <option value="elevenlabs">✨ ElevenLabs AI (Ультра-реалистичные ИИ-голоса)</option>
                    <option value="openai">🤖 OpenAI TTS (Нейронные дикторы Nova, Alloy, Onyx)</option>
                    <option value="yandex">⚡ Yandex SpeechKit (Яндекс Облако)</option>
                  </select>
                </div>

                {/* External API Key Input */}
                {voiceProvider !== 'browser' && (
                  <div className="space-y-3 p-3 bg-zinc-950/60 border border-zinc-850 rounded-xl">
                    <div>
                      <div className="flex justify-between items-center mb-1">
                        <label className="text-[10px] font-mono font-bold text-emerald-400 uppercase tracking-widest">
                          API Key ({voiceProvider === 'elevenlabs' ? 'ElevenLabs' : voiceProvider === 'openai' ? 'OpenAI' : 'Yandex'})
                        </label>
                        <span className="text-[9px] text-zinc-500 font-mono">Сохраняется локально</span>
                      </div>
                      <div className="relative">
                        <input
                          type={showApiKey ? 'text' : 'password'}
                          value={voiceApiKey}
                          onChange={(e) => {
                            const val = e.target.value;
                            setVoiceApiKey(val);
                            handleSaveVoiceSettings(voiceProvider, val, voiceExternalId, selectedVoiceName, voiceRate, voicePitch);
                          }}
                          placeholder={
                            voiceProvider === 'elevenlabs'
                              ? 'xi-api-key...'
                              : voiceProvider === 'openai'
                              ? 'sk-proj-...'
                              : 'AQVN...'
                          }
                          className="w-full pl-3 pr-10 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-zinc-200 text-xs font-mono focus:outline-none focus:border-emerald-500 transition-colors"
                        />
                        <button
                          type="button"
                          onClick={() => setShowApiKey(!showApiKey)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 p-1 cursor-pointer"
                        >
                          {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    {/* Voice Selection for ElevenLabs / OpenAI / Yandex */}
                    <div>
                      <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest mb-1.5">
                        {voiceProvider === 'elevenlabs' ? 'Голос ElevenLabs (Voice ID)' : voiceProvider === 'openai' ? 'Модель / Голос OpenAI' : 'Голос Яндекс'}
                      </label>
                      {voiceProvider === 'openai' ? (
                        <select
                          value={voiceExternalId || 'nova'}
                          onChange={(e) => {
                            const val = e.target.value;
                            setVoiceExternalId(val);
                            handleSaveVoiceSettings(voiceProvider, voiceApiKey, val, selectedVoiceName, voiceRate, voicePitch);
                          }}
                          className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-zinc-200 text-xs font-semibold focus:outline-none focus:border-emerald-500 cursor-pointer"
                        >
                          <option value="nova">Nova (Нейро диктор, женский мягкий)</option>
                          <option value="alloy">Alloy (Нейро диктор, универсальный)</option>
                          <option value="echo">Echo (Нейро диктор, мужской)</option>
                          <option value="fable">Fable (Нейро диктор, выразительный)</option>
                          <option value="onyx">Onyx (Нейро диктор, глубокий баритон)</option>
                          <option value="shimmer">Shimmer (Нейро диктор, четкий женский)</option>
                        </select>
                      ) : voiceProvider === 'elevenlabs' ? (
                        <div className="space-y-2">
                          <select
                            value={voiceExternalId || '21m00Tcm4TlvDq8ikWAM'}
                            onChange={(e) => {
                              const val = e.target.value;
                              setVoiceExternalId(val);
                              handleSaveVoiceSettings(voiceProvider, voiceApiKey, val, selectedVoiceName, voiceRate, voicePitch);
                            }}
                            className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-zinc-200 text-xs font-semibold focus:outline-none focus:border-emerald-500 cursor-pointer"
                          >
                            <option value="21m00Tcm4TlvDq8ikWAM">Rachel (Премиум женский)</option>
                            <option value="AZnzlk1XvdvUeBnXmlld">Domi (Живой динамичный)</option>
                            <option value="EXAVITQu4vr4xnSDxMaL">Bella (Выразительный женский)</option>
                            <option value="ErXwobaYiN019PkySvjV">Antoni (Мужской профессиональный)</option>
                            <option value="pNInz6obpgDQGcFmaJgB">Adam (Мужской глубокий)</option>
                            <option value="custom">-- Свой Voice ID (указать вручную) --</option>
                          </select>
                          <input
                            type="text"
                            value={voiceExternalId}
                            onChange={(e) => {
                              const val = e.target.value;
                              setVoiceExternalId(val);
                              handleSaveVoiceSettings(voiceProvider, voiceApiKey, val, selectedVoiceName, voiceRate, voicePitch);
                            }}
                            placeholder="Вставьте ваш кастомный Voice ID из ElevenLabs..."
                            className="w-full px-3 py-1.5 bg-zinc-900 border border-zinc-800 rounded-lg text-zinc-200 text-xs font-mono focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                      ) : (
                        <select
                          value={voiceExternalId || 'filipp'}
                          onChange={(e) => {
                            const val = e.target.value;
                            setVoiceExternalId(val);
                            handleSaveVoiceSettings(voiceProvider, voiceApiKey, val, selectedVoiceName, voiceRate, voicePitch);
                          }}
                          className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-lg text-zinc-200 text-xs font-semibold focus:outline-none focus:border-emerald-500 cursor-pointer"
                        >
                          <option value="filipp">Филипп (Яндекс Мужской)</option>
                          <option value="alyss">Алёна (Яндекс Женский)</option>
                          <option value="ermil">Ермил (Яндекс Мужской)</option>
                          <option value="jane">Джейн (Яндекс Женский)</option>
                        </select>
                      )}
                    </div>
                  </div>
                )}

                {/* System Browser Voices & Controls */}
                {voiceProvider === 'browser' && (
                  <>
                    <div>
                      <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest mb-1.5">
                        Системный Диктор Браузера
                      </label>
                      {voices.length > 0 ? (
                        <select
                          id="ai-voice-select"
                          value={selectedVoiceName}
                          onChange={(e) => {
                            const newVoice = e.target.value;
                            setSelectedVoiceName(newVoice);
                            handleSaveVoiceSettings(voiceProvider, voiceApiKey, voiceExternalId, newVoice, voiceRate, voicePitch);
                          }}
                          className="w-full px-3.5 py-2 bg-zinc-950 border border-zinc-850 rounded-xl text-zinc-200 text-xs font-semibold focus:outline-none focus:border-emerald-500 transition-colors cursor-pointer"
                        >
                          {voices
                            .sort((a, b) => (a.lang.includes('ru') ? -1 : b.lang.includes('ru') ? 1 : 0))
                            .map((v, i) => (
                              <option key={`${v.name}-${i}`} value={v.name}>
                                {v.name} ({v.lang}) {v.default ? '— Стандартный' : ''}
                              </option>
                            ))}
                        </select>
                      ) : (
                        <div className="p-2.5 bg-zinc-950 border border-zinc-850 rounded-xl text-xs text-zinc-500 font-mono">
                          Загрузка системных голосов... (Используется русский диктор по умолчанию)
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <div className="flex justify-between items-center text-[10px] font-mono">
                          <span className="text-zinc-400">Скорость речи:</span>
                          <span className="text-emerald-400 font-bold">{voiceRate.toFixed(1)}x</span>
                        </div>
                        <input
                          type="range"
                          min="0.7"
                          max="1.5"
                          step="0.1"
                          value={voiceRate}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setVoiceRate(val);
                            handleSaveVoiceSettings(voiceProvider, voiceApiKey, voiceExternalId, selectedVoiceName, val, voicePitch);
                          }}
                          className="w-full h-1.5 bg-zinc-950 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex justify-between items-center text-[10px] font-mono">
                          <span className="text-zinc-400">Высота тона:</span>
                          <span className="text-emerald-400 font-bold">{voicePitch.toFixed(1)}</span>
                        </div>
                        <input
                          type="range"
                          min="0.7"
                          max="1.3"
                          step="0.1"
                          value={voicePitch}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setVoicePitch(val);
                            handleSaveVoiceSettings(voiceProvider, voiceApiKey, voiceExternalId, selectedVoiceName, voiceRate, val);
                          }}
                          className="w-full h-1.5 bg-zinc-950 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                        />
                      </div>
                    </div>
                  </>
                )}

                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={handleTestVoice}
                    disabled={isPlayingTest}
                    className="px-4 py-2 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-xl text-xs font-mono font-bold transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Play className={`w-3.5 h-3.5 ${isPlayingTest ? 'animate-spin' : ''}`} />
                    <span>{isPlayingTest ? 'Озвучивание...' : 'Прослушать выбранный голос'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Action Row & Test Connection & Seed Data */}
          <div className="space-y-3 pt-2">
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                id="test-connection-btn"
                type="button"
                onClick={handleTest}
                disabled={testing}
                className="px-4 py-2.5 bg-zinc-900 hover:bg-zinc-850 text-zinc-200 hover:text-zinc-100 rounded-xl border border-zinc-800 font-bold text-xs uppercase tracking-wider font-mono transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {testing ? 'Проверка...' : 'Проверить соединение'}
              </button>

              {isOwner && (
                <button
                  id="seed-supabase-btn"
                  type="button"
                  onClick={handleSeed}
                  disabled={seeding || !url || !anonKey}
                  className="px-4 py-2.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-xl font-bold text-xs uppercase tracking-wider font-mono transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Database className={`w-3.5 h-3.5 ${seeding ? 'animate-spin' : ''}`} />
                  <span>{seeding ? 'Занесение данных...' : '⚡ Заполнить данные в Supabase'}</span>
                </button>
              )}
            </div>

            {testResult && (
              <div className={`p-3 rounded-xl border ${testResult.success ? 'bg-emerald-950/20 border-emerald-500/20 text-emerald-400' : 'bg-rose-950/20 border-rose-500/20 text-rose-400'} flex items-start gap-2 text-xs`}>
                {testResult.success ? (
                  <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <div>
                  <span className="font-semibold block">{testResult.message}</span>
                  {testResult.tablesExist === false && (
                    <button
                      type="button"
                      onClick={() => setShowSql(true)}
                      className="mt-1.5 text-[10px] font-mono underline text-amber-400 hover:text-amber-300 font-bold block cursor-pointer"
                    >
                      [ Нажмите здесь, чтобы открыть и скопировать SQL-скрипт создания таблиц ]
                    </button>
                  )}
                  {testResult.isEmpty && (
                    <button
                      type="button"
                      onClick={handleSeed}
                      disabled={seeding}
                      className="mt-1.5 text-[10px] font-mono underline text-emerald-300 hover:text-emerald-200 font-bold block cursor-pointer"
                    >
                      [ Нажмите здесь, чтобы автоматически внести стартовые проекты и задачи в вашу БД ]
                    </button>
                  )}
                </div>
              </div>
            )}

            {seedResult && (
              <div className={`p-3 rounded-xl border ${seedResult.success ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300' : 'bg-rose-950/30 border-rose-500/30 text-rose-300'} flex items-center gap-2 text-xs font-semibold`}>
                {seedResult.success ? <CheckCircle className="w-4 h-4 shrink-0 text-emerald-400" /> : <XCircle className="w-4 h-4 shrink-0 text-rose-400" />}
                <span>{seedResult.message}</span>
              </div>
            )}
          </div>

          {/* SQL Setup Instructions Accordion */}
          <div className="border border-zinc-900 rounded-xl overflow-hidden">
            <button
              id="toggle-sql-btn"
              type="button"
              onClick={() => setShowSql(!showSql)}
              className="w-full px-4 py-3 bg-zinc-900/30 hover:bg-zinc-900 flex items-center justify-between text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5 text-xs font-bold uppercase tracking-wider text-zinc-300 font-mono">
                <Terminal className="w-4 h-4 text-emerald-400" />
                <span>Инструкция по настройке таблиц Supabase</span>
              </div>
              <span className="text-[10px] text-zinc-500 font-mono">
                {showSql ? '[ скрыть ]' : '[ показать SQL ]'}
              </span>
            </button>
            
            {showSql && (
              <div className="p-4 bg-zinc-950 border-t border-zinc-900">
                <p className="text-[11px] text-zinc-500 mb-3 leading-relaxed font-medium">
                  Для того, чтобы приложение могло сохранять задачи, создайте необходимые таблицы в вашем проекте Supabase. Скопируйте SQL-скрипт ниже и выполните его в разделе <strong className="text-zinc-300">SQL Editor</strong> вашего кабинета Supabase:
                </p>
                
                <div className="relative">
                  <pre className="p-3 bg-zinc-900/30 border border-zinc-900 rounded-lg text-[10px] text-zinc-300 font-mono overflow-x-auto max-h-60 leading-normal">
                    {SQL_SCHEMA_INSTRUCTION}
                  </pre>
                  <button
                    id="copy-sql-btn"
                    onClick={handleCopySql}
                    className="absolute top-2 right-2 p-1.5 bg-zinc-950 hover:bg-zinc-900 border border-zinc-850 text-zinc-300 hover:text-zinc-100 rounded-md transition-all flex items-center gap-1.5 text-[10px] font-mono cursor-pointer"
                    title="Копировать в буфер"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-400">Скопировано</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-zinc-400" />
                        <span>Копировать</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>

        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-zinc-900 bg-zinc-950/40">
          {isOwner ? (
            <button
              id="reset-local-btn"
              type="button"
              onClick={() => {
                setUrl('');
                setAnonKey('');
                onSave(null);
                setTestResult({ success: true, message: 'Настройки подключения сброшены на значения по умолчанию.' });
              }}
              className="text-[11px] font-mono font-bold uppercase tracking-wider text-rose-400 hover:text-rose-300 transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Сбросить настройки подключения</span>
            </button>
          ) : (
            <div className="text-[10px] font-mono text-zinc-500 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
              <span>Режим чтения (Только Владелец)</span>
            </div>
          )}
          
          <div className="flex gap-3">
            <button
              id="cancel-config-btn"
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-zinc-900 hover:bg-zinc-850 text-zinc-300 rounded-xl text-xs font-bold uppercase tracking-wider font-mono border border-zinc-800 hover:border-zinc-700 transition-colors cursor-pointer"
            >
              Закрыть
            </button>
            {isOwner && (
              <button
                id="save-config-btn"
                type="submit"
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-black rounded-xl text-xs font-bold uppercase tracking-wider font-mono shadow-[0_0_12px_rgba(16,185,129,0.2)] hover:shadow-[0_0_20px_rgba(16,185,129,0.35)] transition-all cursor-pointer"
              >
                Подключить / Сохранить
              </button>
            )}
          </div>
        </div>

      </form>
    </div>
  );
}
