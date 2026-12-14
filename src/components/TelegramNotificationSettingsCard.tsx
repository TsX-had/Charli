import React, { useState, useEffect } from 'react';
import { 
  Bell, 
  CheckSquare, 
  Calendar, 
  FolderOpen, 
  Receipt, 
  Volume2, 
  Check, 
  Loader2, 
  Sparkles,
  Send,
  Radio,
  AlertCircle
} from 'lucide-react';
import { SupabaseConfig, UserNotificationSettings } from '../types';
import { 
  fetchUserNotificationSettings, 
  saveUserNotificationSettings, 
  DEFAULT_NOTIFICATION_SETTINGS 
} from '../lib/db';
import { playAudioBeep, playNotificationSound } from '../lib/audioNotification';
import { triggerTelegramHaptic, safeTelegramShowAlert } from '../lib/telegramHelpers';

interface TelegramNotificationSettingsCardProps {
  userId: string;
  config: SupabaseConfig | null;
  isOnline?: boolean;
}

export const TelegramNotificationSettingsCard: React.FC<TelegramNotificationSettingsCardProps> = ({
  userId,
  config,
  isOnline = true,
}) => {
  const [settings, setSettings] = useState<UserNotificationSettings>(() => DEFAULT_NOTIFICATION_SETTINGS(userId));
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{ type: 'success' | 'warning' | 'info'; message: string } | null>(null);

  useEffect(() => {
    let isMounted = true;
    if (!userId) return;

    setLoading(true);
    fetchUserNotificationSettings(config, userId)
      .then((loaded) => {
        if (isMounted && loaded) {
          setSettings(loaded);
        }
      })
      .catch((err) => {
        console.warn('Failed to load user notification settings:', err);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [userId, config]);

  const handleToggle = async (key: keyof Pick<UserNotificationSettings, 'notify_tasks' | 'notify_meetings' | 'notify_documents' | 'notify_finances'>) => {
    const newValue = !settings[key];
    const updatedSettings: UserNotificationSettings = {
      ...settings,
      [key]: newValue,
      user_id: userId,
      updated_at: new Date().toISOString()
    };

    // Optimistic UI state
    setSettings(updatedSettings);
    setSavingKey(key);

    // Haptic feedback & audio feedback
    triggerTelegramHaptic('light');

    try {
      await saveUserNotificationSettings(config, {
        user_id: userId,
        [key]: newValue
      });
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 2000);
    } catch (err) {
      console.error('Failed to save notification toggle:', err);
    } finally {
      setSavingKey(null);
    }
  };

  const handleTestNotification = async () => {
    setTesting(true);
    setTestFeedback(null);

    try {
      // 1. Web Audio: Unlock & Synthesize a prominent melodic chime sequence
      try {
        const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtxClass) {
          const ctx = new AudioCtxClass();
          if (ctx.state === 'suspended') {
            await ctx.resume().catch(() => {});
          }
          const now = ctx.currentTime;
          const notes = [
            { freq: 587.33, start: 0, dur: 0.12 },    // D5
            { freq: 880.00, start: 0.1, dur: 0.15 },  // A5
            { freq: 1174.66, start: 0.22, dur: 0.35 } // D6
          ];

          notes.forEach(({ freq, start, dur }) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now + start);

            gain.gain.setValueAtTime(0.001, now + start);
            gain.gain.exponentialRampToValueAtTime(0.25, now + start + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);

            osc.connect(gain);
            gain.connect(ctx.destination);

            osc.start(now + start);
            osc.stop(now + start + dur + 0.01);
          });
        }
      } catch (audioErr) {
        console.warn('AudioContext test warning:', audioErr);
      }

      // Also invoke standard app chimes and haptics
      playNotificationSound('success');
      playAudioBeep(880, 0.2);
      triggerTelegramHaptic('success');

      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate([120, 60, 120]);
        } catch (_) {}
      }

      // 2. System / Browser Desktop Notification
      let pushDelivered = false;
      if (typeof window !== 'undefined' && 'Notification' in window) {
        try {
          let permission = Notification.permission;
          if (permission === 'default') {
            permission = await Notification.requestPermission();
          }
          if (permission === 'granted') {
            new Notification('🔔 Charli / TaskFlow: Тест уведомлений', {
              body: 'Тестовое уведомление доставлено! Звуковой сигнал и системные оповещения активны.',
              icon: '/favicon.ico'
            });
            pushDelivered = true;
          }
        } catch (pushErr) {
          console.warn('Notification API permission/dispatch error:', pushErr);
        }
      }

      // 3. Telegram WebApp alert if running inside Telegram (guarded for API version >= 6.2)
      triggerTelegramHaptic('success');
      safeTelegramShowAlert('🔔 Тест уведомлений: Звуковой сигнал воспроизведен, оповещения активны!');

      // 4. Server Webhook Ping
      let serverMsg = '';
      try {
        const srvRes = await fetch('/api/test-notification', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId, message: 'Тестовый сигнал из настроек' })
        });
        if (srvRes.ok) {
          const srvData = await srvRes.json();
          if (srvData.webhookSent) {
            serverMsg = ' (N8N вебхук ответил успешно)';
          }
        }
      } catch (_) {}

      setTestFeedback({
        type: 'success',
        message: pushDelivered 
          ? `✅ Звуковой сигнал и системное push-уведомление успешно сработали!${serverMsg}`
          : `✅ Звуковой сигнал и виброотклик успешно воспроизведены!${serverMsg}`
      });

      setTimeout(() => setTestFeedback(null), 5000);
    } catch (err: any) {
      console.error('Test notification failed:', err);
      setTestFeedback({
        type: 'warning',
        message: 'Звук воспроизведен. Проверьте громкость устройства.'
      });
      setTimeout(() => setTestFeedback(null), 5000);
    } finally {
      setTesting(false);
    }
  };

  const toggles = [
    {
      id: 'notify-tasks-toggle',
      key: 'notify_tasks' as const,
      label: 'Уведомления о задачах',
      description: 'Новые поручения, изменения статусов и дедлайны',
      icon: CheckSquare,
      iconColor: 'text-emerald-400',
      activeBg: 'bg-emerald-500/10 border-emerald-500/30'
    },
    {
      id: 'notify-meetings-toggle',
      key: 'notify_meetings' as const,
      label: 'Приглашения на встречи / Календарь',
      description: 'Запланированные события, слоты и напоминания',
      icon: Calendar,
      iconColor: 'text-blue-400',
      activeBg: 'bg-blue-500/10 border-blue-500/30'
    },
    {
      id: 'notify-documents-toggle',
      key: 'notify_documents' as const,
      label: 'Новые файлы и документы',
      description: 'Загрузка смет, договоров, чертежей и актов',
      icon: FolderOpen,
      iconColor: 'text-purple-400',
      activeBg: 'bg-purple-500/10 border-purple-500/30'
    },
    {
      id: 'notify-finances-toggle',
      key: 'notify_finances' as const,
      label: 'Финансовые поступления',
      description: 'Доходы проектов, фиксация затрат и компенсации',
      icon: Receipt,
      iconColor: 'text-amber-400',
      activeBg: 'bg-amber-500/10 border-amber-500/30'
    }
  ];

  return (
    <div className="rounded-xl bg-zinc-900/60 border border-zinc-800/80 p-3.5 space-y-3 relative overflow-hidden">
      {/* Glow background */}
      <div className="absolute top-0 right-0 w-32 h-32 bg-blue-500/5 rounded-full blur-2xl pointer-events-none" />

      {/* Card Header */}
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800/60 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-sky-500/10 border border-sky-500/20 text-sky-400">
            <Send className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-zinc-100 flex items-center gap-1.5">
              Настройки уведомлений Telegram
              {justSaved && (
                <span className="inline-flex items-center gap-1 text-[9px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.2 rounded transition-all">
                  <Check className="w-2.5 h-2.5" /> сохранено
                </span>
              )}
            </h4>
            <p className="text-[10px] text-zinc-400 font-mono">
              Таблица <span className="text-sky-400 font-semibold">user_notification_settings</span>
            </p>
          </div>
        </div>

        {/* Live Status & Audio/Notification Test */}
        <div className="flex items-center gap-1.5">
          <button
            id="telegram-notify-test-btn"
            type="button"
            disabled={testing}
            onClick={handleTestNotification}
            title="Проверить звуковой сигнал, виброотклик и системные уведомления"
            className="px-2.5 py-1 bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 hover:text-sky-300 rounded-md text-[10px] font-mono font-bold flex items-center gap-1.5 border border-sky-500/30 transition-all cursor-pointer disabled:opacity-50"
          >
            {testing ? (
              <Loader2 className="w-3 h-3 animate-spin text-sky-400" />
            ) : (
              <Bell className="w-3 h-3 text-sky-400" />
            )}
            <span>{testing ? 'Проверка...' : 'Тест'}</span>
          </button>

          <div 
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-mono border bg-zinc-950/60 border-zinc-800 text-zinc-400"
            title={isOnline ? 'Статус: В сети (is_online: true)' : 'Статус: Оффлайн (is_online: false)'}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-400 animate-pulse shadow-[0_0_6px_rgba(52,211,153,0.8)]' : 'bg-zinc-500'}`} />
            <span>{isOnline ? 'В сети' : 'Оффлайн'}</span>
          </div>
        </div>
      </div>

      {/* Test feedback status banner */}
      {testFeedback && (
        <div className={`p-2.5 rounded-lg border text-xs font-mono flex items-center gap-2 transition-all ${
          testFeedback.type === 'success'
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
            : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
        }`}>
          {testFeedback.type === 'success' ? (
            <Check className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
          ) : (
            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
          )}
          <span>{testFeedback.message}</span>
        </div>
      )}

      {/* Toggles List */}
      <div className="space-y-2">
        {toggles.map((t) => {
          const Icon = t.icon;
          const isChecked = Boolean(settings[t.key]);
          const isSaving = savingKey === t.key;

          return (
            <div
              key={t.key}
              className={`p-2.5 rounded-lg border transition-all flex items-center justify-between gap-3 ${
                isChecked
                  ? 'bg-zinc-900/90 border-zinc-700/60 shadow-sm'
                  : 'bg-zinc-950/40 border-zinc-900/80 opacity-70'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={`p-1.5 rounded-md bg-zinc-800/70 shrink-0 ${isChecked ? t.iconColor : 'text-zinc-500'}`}>
                  <Icon className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-200 truncate">
                    {t.label}
                  </div>
                  <div className="text-[10px] text-zinc-400 truncate">
                    {t.description}
                  </div>
                </div>
              </div>

              {/* Toggle Switch */}
              <button
                id={t.id}
                type="button"
                role="switch"
                aria-checked={isChecked}
                disabled={loading}
                onClick={() => handleToggle(t.key)}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  isChecked ? 'bg-emerald-500' : 'bg-zinc-700'
                } ${loading ? 'opacity-50 cursor-not-allowed' : ''}`}
                title={`Переключить: ${t.label}`}
              >
                <span className="sr-only">{t.label}</span>
                <span
                  aria-hidden="true"
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-zinc-950 shadow-md ring-0 transition duration-200 ease-in-out flex items-center justify-center ${
                    isChecked ? 'translate-x-4 bg-white' : 'translate-x-0'
                  }`}
                >
                  {isSaving ? (
                    <Loader2 className="w-2.5 h-2.5 text-zinc-600 animate-spin" />
                  ) : null}
                </span>
              </button>
            </div>
          );
        })}
      </div>

      {/* Footer Info note */}
      <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400 pt-1">
        <span className="flex items-center gap-1">
          <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />
          Звуковой сигнал при Realtime-событиях в сети
        </span>
        <span className="text-zinc-400">
          ID: {userId ? userId.slice(0, 8) : '—'}...
        </span>
      </div>
    </div>
  );
};

export default TelegramNotificationSettingsCard;
