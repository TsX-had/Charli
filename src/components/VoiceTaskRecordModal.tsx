import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Mic, MicOff, Square, Play, RefreshCw, CheckCircle2, AlertTriangle, X, Volume2, Sparkles, Send } from 'lucide-react';
import { SupabaseConfig } from '../types';
import { 
  startAudioRecording, 
  stopAudioRecording, 
  cancelAudioRecording, 
  sendVoiceTaskToN8n, 
  getSupportedAudioMimeType 
} from '../lib/voiceTaskRecorder';
import { fetchBotSettings, isRolePrivileged } from '../lib/db';
import { triggerHaptic } from '../lib/telegramHelpers';

interface VoiceTaskRecordModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: SupabaseConfig | null;
  profileId: string;
  organizationId?: string | null;
  userRole?: string | null;
  onTaskCreated?: () => void;
  onNotify?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

type RecordState = 'idle' | 'recording' | 'processing' | 'success' | 'error';

export default function VoiceTaskRecordModal({
  isOpen,
  onClose,
  config,
  profileId,
  organizationId,
  userRole,
  onTaskCreated,
  onNotify
}: VoiceTaskRecordModalProps) {
  const [state, setState] = useState<RecordState>('idle');
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorDetails, setErrorDetails] = useState<string | null>(null);
  const [audioPlayed, setAudioPlayed] = useState(false);
  const [lastCreatedTitle, setLastCreatedTitle] = useState<string | null>(null);

  const timerRef = useRef<any>(null);

  // Доступ только для владельцев и администраторов
  const isPrivileged = isRolePrivileged(userRole);

  useEffect(() => {
    if (!isOpen) {
      handleCancel();
    } else {
      // Сброс состояния при открытии
      setState('idle');
      setRecordSeconds(0);
      setStatusMessage('');
      setErrorDetails(null);
      setAudioPlayed(false);
      setLastCreatedTitle(null);

      // Проверка настроек N8N (только для привилегированных пользователей)
      if (isPrivileged) {
        fetchBotSettings(config, userRole, profileId).then((botSettings) => {
          const url = botSettings?.n8n_webhook_url || localStorage.getItem('n8n_webhook_url') || config?.n8n_webhook_url;
          if (!url) {
            setErrorDetails('URL вебхука N8N не настроен в таблице bot_settings. Укажите его в настройках N8N.');
          }
        });
      }
    }
  }, [isOpen]);

  // Таймер длительности записи
  useEffect(() => {
    if (state === 'recording') {
      timerRef.current = setInterval(() => {
        setRecordSeconds((prev) => {
          if (prev >= 60) {
            // Лимит записи 60 секунд - автоматическая отправка
            handleStopAndSend();
            return 60;
          }
          return prev + 1;
        });
      }, 1000);
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [state]);

  // Запуск записи (доступен всем авторизованным пользователям)
  const handleStartRecord = async () => {
    try {
      triggerHaptic('medium');
      setErrorDetails(null);
      setStatusMessage('Инициализация микрофона...');
      await startAudioRecording();
      setState('recording');
      setRecordSeconds(0);
      setStatusMessage('Идет запись задачи... Говорите четко.');
      triggerHaptic('success');
    } catch (err: any) {
      console.error('[VoiceRecord] Ошибка старта:', err);
      setState('error');
      setErrorDetails(err?.message || 'Не удалось получить доступ к микрофону.');
      triggerHaptic('error');
    }
  };

  // Остановка записи и отправка на N8N Webhook
  const handleStopAndSend = async () => {
    if (state !== 'recording') return;

    try {
      triggerHaptic('medium');
      setState('processing');
      setStatusMessage('Завершение записи и упаковка аудиофайла...');

      const audioBlob = await stopAudioRecording();

      if (!audioBlob || audioBlob.size === 0) {
        throw new Error('Аудиозапись пуста. Попробуйте еще раз.');
      }

      setStatusMessage('Отправка в N8N ИИ-Агент... Создание задачи и синтез озвучки...');

      const result = await sendVoiceTaskToN8n(audioBlob, {
        config,
        profileId,
        organizationId,
        role: userRole,
        onSuccess: (info) => {
          setAudioPlayed(info.audioPlayed);
          if (info.taskTitle) {
            setLastCreatedTitle(info.taskTitle);
          }
        }
      });

      setState('success');
      setStatusMessage(result.message || 'Задача успешно создана N8N агентом!');
      triggerHaptic('success');

      if (onTaskCreated) {
        onTaskCreated();
      }

      if (onNotify) {
        onNotify(result.message || 'Задача создана голосом через N8N!', 'success');
      }
    } catch (err: any) {
      console.error('[VoiceRecord] Ошибка обработки:', err);
      setState('error');
      setErrorDetails(err?.message || 'Ошибка отправки аудио в N8N вебхук.');
      triggerHaptic('error');
    }
  };

  // Отмена записи
  const handleCancel = () => {
    cancelAudioRecording();
    setState('idle');
    setRecordSeconds(0);
    setStatusMessage('');
  };

  if (!isOpen) return null;

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="w-full max-w-md bg-zinc-950 border border-orange-500/30 rounded-3xl shadow-[0_0_50px_rgba(249,115,22,0.15)] overflow-hidden flex flex-col p-6 relative"
        >
          {/* Close button */}
          <button
            onClick={() => {
              handleCancel();
              onClose();
            }}
            className="absolute top-4 right-4 p-2 text-zinc-400 hover:text-zinc-100 rounded-full hover:bg-zinc-900 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Header */}
          <div className="flex items-center gap-3 mb-5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-orange-500/20 to-amber-500/10 border border-orange-500/30 flex items-center justify-center text-orange-400 shadow-[0_0_15px_rgba(249,115,22,0.2)]">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-mono font-bold text-white uppercase tracking-wider flex items-center gap-2">
                Голосовая задача N8N
                <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-orange-500/10 border border-orange-500/20 text-orange-400">
                  {userRole === 'owner' ? 'Owner' : (userRole === 'admin' ? 'Admin' : 'Сотрудник')}
                </span>
              </h3>
              <p className="text-[11px] text-zinc-400">
                Создание задачи через ИИ-агента с голосовым ответом (TTS)
              </p>
            </div>
          </div>

          {/* Body content based on state */}
          <div className="flex flex-col items-center justify-center py-6 text-center space-y-4">
            {/* Visualizer / Center Circle */}
            <div className="relative flex items-center justify-center">
              {state === 'recording' && (
                <>
                  <motion.div
                    animate={{ scale: [1, 1.4, 1], opacity: [0.3, 0.7, 0.3] }}
                    transition={{ repeat: Infinity, duration: 1.5 }}
                    className="absolute w-28 h-28 rounded-full bg-rose-500/20 border border-rose-500/40"
                  />
                  <motion.div
                    animate={{ scale: [1, 1.2, 1], opacity: [0.4, 0.9, 0.4] }}
                    transition={{ repeat: Infinity, duration: 1.2 }}
                    className="absolute w-24 h-24 rounded-full bg-rose-500/30"
                  />
                </>
              )}

              {state === 'processing' && (
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ repeat: Infinity, duration: 2, ease: 'linear' }}
                  className="absolute w-24 h-24 rounded-full border-2 border-orange-500 border-t-transparent"
                />
              )}

              <button
                type="button"
                onClick={state === 'recording' ? handleStopAndSend : (state === 'idle' || state === 'error' ? handleStartRecord : undefined)}
                disabled={state === 'processing'}
                className={`relative z-10 w-20 h-20 rounded-full flex items-center justify-center transition-all cursor-pointer shadow-lg ${
                  state === 'recording'
                    ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-rose-600/50 scale-105'
                    : state === 'processing'
                    ? 'bg-orange-600/30 text-orange-400 cursor-wait'
                    : state === 'success'
                    ? 'bg-emerald-600 text-black shadow-emerald-500/30'
                    : 'bg-gradient-to-tr from-orange-600 to-amber-500 hover:from-orange-500 hover:to-amber-400 text-black shadow-orange-500/30'
                }`}
              >
                {state === 'recording' ? (
                  <Square className="w-8 h-8 fill-current" />
                ) : state === 'processing' ? (
                  <RefreshCw className="w-8 h-8 animate-spin" />
                ) : state === 'success' ? (
                  <CheckCircle2 className="w-9 h-9 stroke-[2.5]" />
                ) : (
                  <Mic className="w-9 h-9 stroke-[2.5]" />
                )}
              </button>
            </div>

            {/* Timer / Status Text */}
            <div className="space-y-1 max-w-xs">
              {state === 'recording' && (
                <div className="text-2xl font-mono font-bold text-rose-400 tracking-wider">
                  {formatTime(recordSeconds)} <span className="text-xs text-zinc-500 font-normal">/ 1:00</span>
                </div>
              )}

              <div className="text-xs font-mono font-semibold text-zinc-200">
                {state === 'idle' && 'Нажмите на микрофон для начала записи'}
                {state === 'recording' && 'Слушаю... Нажмите квадрат, чтобы отправить в N8N'}
                {state === 'processing' && 'ИИ создает задачу в базе и генерирует голос...'}
                {state === 'success' && 'Задача успешно создана!'}
                {state === 'error' && 'Произошла ошибка'}
              </div>

              {statusMessage && (
                <p className="text-[11px] text-zinc-400 leading-relaxed font-sans">
                  {statusMessage}
                </p>
              )}

              {lastCreatedTitle && (
                <div className="p-2 rounded-xl bg-emerald-950/20 border border-emerald-500/20 text-emerald-400 text-[11px] font-mono">
                  Заголовок: &quot;{lastCreatedTitle}&quot;
                </div>
              )}

              {audioPlayed && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-[10px] font-mono mt-1">
                  <Volume2 className="w-3.5 h-3.5 animate-pulse" />
                  <span>Озвучка воспроизводится</span>
                </div>
              )}

              {errorDetails && (
                <div className="p-3 rounded-xl bg-rose-950/20 border border-rose-500/30 text-rose-300 text-xs font-sans text-left flex items-start gap-2 mt-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span className="leading-tight">{errorDetails}</span>
                </div>
              )}
            </div>

            {/* Prompt hints */}
            {state === 'idle' && (
              <div className="p-3 bg-zinc-900/60 border border-zinc-800 rounded-2xl text-[11px] text-zinc-400 text-left w-full space-y-1.5">
                <div className="text-[10px] font-mono font-bold uppercase text-zinc-500 tracking-wider">Примеры голосовых команд:</div>
                <div className="text-zinc-300 italic">&bull; &quot;Закупить 10 мешков цемента на объект Северный до пятницы&quot;</div>
                <div className="text-zinc-300 italic">&bull; &quot;Согласовать проект перепланировки с заказчиком завтра в 14:00&quot;</div>
              </div>
            )}
          </div>

          {/* Action Buttons Footer */}
          <div className="pt-4 border-t border-zinc-900 flex items-center justify-between gap-3">
            {state === 'recording' ? (
              <>
                <button
                  type="button"
                  onClick={handleCancel}
                  className="px-4 py-2 bg-zinc-900 hover:bg-zinc-850 text-zinc-400 rounded-xl text-xs font-mono font-semibold transition-colors cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  onClick={handleStopAndSend}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-mono font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-lg shadow-rose-600/30"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Отправить в N8N</span>
                </button>
              </>
            ) : state === 'success' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setState('idle');
                    setLastCreatedTitle(null);
                    setAudioPlayed(false);
                  }}
                  className="px-4 py-2 bg-zinc-900 hover:bg-zinc-850 text-zinc-300 rounded-xl text-xs font-mono font-semibold transition-colors cursor-pointer"
                >
                  Записать еще
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-black rounded-xl text-xs font-mono font-bold transition-all cursor-pointer"
                >
                  Готово
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 bg-zinc-900 hover:bg-zinc-850 text-zinc-400 rounded-xl text-xs font-mono font-semibold transition-colors cursor-pointer"
                >
                  Закрыть
                </button>
                <button
                  type="button"
                  onClick={handleStartRecord}
                  disabled={state === 'processing'}
                  className="px-5 py-2 bg-orange-600 hover:bg-orange-500 text-black rounded-xl text-xs font-mono font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-lg shadow-orange-500/20 disabled:opacity-50"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>Начать запись</span>
                </button>
              </>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
