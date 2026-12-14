import { SupabaseConfig } from '../types';
import { fetchBotSettings, isRolePrivileged, getSupabaseClient } from './db';
import { playTtsVoice } from './tts';

export interface VoiceRecordingState {
  isRecording: boolean;
  duration: number; // in seconds
  isProcessing: boolean;
  statusText: string;
  error: string | null;
}

export interface SendVoiceTaskOptions {
  config: SupabaseConfig | null;
  profileId: string;
  organizationId?: string | null;
  role?: string | null;
  onSuccess?: (info: { message?: string; taskTitle?: string; audioPlayed: boolean }) => void;
  onError?: (err: Error) => void;
}

let activeMediaRecorder: MediaRecorder | null = null;
let activeMediaStream: MediaStream | null = null;
let recordedChunks: Blob[] = [];

/**
 * Вспомогательная функция конвертации Blob в Base64 Data URL
 */
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Не удалось преобразовать аудио в Base64'));
      }
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/**
 * Обработка ответа вебхука и воспроизведение озвучки (бинарный аудиопоток, base64, audio_url или TTS)
 */
async function processAndPlayVoiceResponse(
  responseOrData: {
    blob?: Blob | null;
    text?: string;
    json?: any;
    contentType?: string;
  },
  shouldPlayVoice?: boolean
): Promise<{ message: string; taskTitle?: string; audioPlayed: boolean }> {
  let audioPlayed = false;
  let responseMessage = 'Задача успешно обработана N8N агентом';
  let taskTitle: string | undefined;

  const isVoiceEnabled = shouldPlayVoice !== undefined
    ? shouldPlayVoice
    : (typeof localStorage !== 'undefined' ? localStorage.getItem('charli_voice_enabled') !== 'false' : true);

  const { blob, text, json, contentType = '' } = responseOrData;

  // Вариант A: Бинарный аудио-файл напрямую из ответа
  if (blob && (contentType.includes('audio/') || contentType.includes('application/octet-stream')) && blob.size > 0) {
    if (isVoiceEnabled) {
      try {
        const audioUrl = URL.createObjectURL(blob);
        const audio = new Audio(audioUrl);
        await audio.play();
        audioPlayed = true;
      } catch (e) {
        console.warn('[voiceTaskRecorder] Автовоспроизведение заблокировано браузером:', e);
      }
    }
    return { message: responseMessage, taskTitle, audioPlayed };
  }

  // Вариант B: JSON или текстовый ответ
  let data: any = json;
  if (!data && text) {
    try {
      data = JSON.parse(text);
      if (Array.isArray(data)) data = data[0];
    } catch (_) {
      responseMessage = text || responseMessage;
    }
  }

  if (data) {
    const audioUrl = data.audio_url || data.audioUrl || data.url;
    const audioBase64 = data.audio_base64 || data.audioBase64 || data.audio || data.tts_audio;
    taskTitle = data.task?.title || data.title || data.task_title;

    if (isVoiceEnabled) {
      if (audioUrl && typeof audioUrl === 'string' && audioUrl.startsWith('http')) {
        try {
          const audio = new Audio(audioUrl);
          await audio.play();
          audioPlayed = true;
        } catch (e) {
          console.warn('[voiceTaskRecorder] Ошибка воспроизведения audio_url:', e);
        }
      } else if (audioBase64 && typeof audioBase64 === 'string') {
        try {
          const src = audioBase64.startsWith('data:')
            ? audioBase64
            : `data:audio/mp3;base64,${audioBase64}`;
          const audio = new Audio(src);
          await audio.play();
          audioPlayed = true;
        } catch (e) {
          console.warn('[voiceTaskRecorder] Ошибка воспроизведения base64 audio:', e);
        }
      }
    }

    if (data.message || data.output || data.text || taskTitle) {
      responseMessage = data.message || data.output || data.text || `Создана задача: ${taskTitle}`;
    }
  }

  // Если аудио не получено, озвучиваем текст сообщения через TTS (если озвучка включена)
  if (isVoiceEnabled && !audioPlayed && responseMessage) {
    try {
      await playTtsVoice(responseMessage);
      audioPlayed = true;
    } catch (_) {}
  }

  return { message: responseMessage, taskTitle, audioPlayed };
}

/**
 * Отправка голоса через защищенный серверный прокси /api/voice-task (для сотрудников и надежного роутинга)
 */
async function sendViaServerProxy(
  audioBlob: Blob,
  fileName: string,
  profileId: string,
  organizationId?: string | null,
  role?: string | null
): Promise<{ message: string; taskTitle?: string; audioPlayed: boolean }> {
  const base64Audio = await blobToBase64(audioBlob);

  const res = await fetch('/api/voice-task', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      audio_base64: base64Audio,
      audio_mime: audioBlob.type || 'audio/webm',
      filename: fileName,
      profile_id: profileId,
      organization_id: organizationId || null,
      user_role: role || 'employee'
    })
  });

  if (!res.ok) {
    let errText = '';
    try {
      const errJson = await res.json();
      errText = errJson.error || errJson.message;
    } catch (_) {
      errText = await res.text();
    }
    throw new Error(errText || `Ошибка сервера (HTTP ${res.status}) при обработке голоса.`);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('audio/') || contentType.includes('application/octet-stream')) {
    const b = await res.blob();
    return processAndPlayVoiceResponse({ blob: b, contentType });
  }

  const text = await res.text();
  return processAndPlayVoiceResponse({ text });
}

/**
 * Определение поддерживаемого MIME-типа записи аудио
 */
export function getSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/ogg',
    'audio/mp4'
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

/**
 * Запуск записи аудио через микрофон
 */
export async function startAudioRecording(): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Ваш браузер не поддерживает запись звука через микрофон.');
  }

  // Очистка предыдущего потока если был активен
  stopAudioStreamTracks();

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true
    }
  });

  activeMediaStream = stream;
  recordedChunks = [];

  const mimeType = getSupportedAudioMimeType();
  const options = mimeType ? { mimeType } : undefined;

  const recorder = new MediaRecorder(stream, options);
  activeMediaRecorder = recorder;

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      recordedChunks.push(event.data);
    }
  };

  recorder.start(250); // Собирать фрагменты каждые 250 мс
}

/**
 * Остановка захвата аудио и получение результирующего Blob
 */
export function stopAudioRecording(): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (!activeMediaRecorder) {
      stopAudioStreamTracks();
      reject(new Error('Запись не была запущена.'));
      return;
    }

    const recorder = activeMediaRecorder;

    recorder.onstop = () => {
      try {
        const mimeType = recorder.mimeType || getSupportedAudioMimeType() || 'audio/webm';
        const finalBlob = new Blob(recordedChunks, { type: mimeType });
        recordedChunks = [];
        stopAudioStreamTracks();
        activeMediaRecorder = null;
        resolve(finalBlob);
      } catch (err) {
        stopAudioStreamTracks();
        activeMediaRecorder = null;
        reject(err);
      }
    };

    recorder.onerror = (err) => {
      stopAudioStreamTracks();
      activeMediaRecorder = null;
      reject(err);
    };

    recorder.stop();
  });
}

/**
 * Принудительная отмена записи без сохранения
 */
export function cancelAudioRecording(): void {
  try {
    if (activeMediaRecorder && activeMediaRecorder.state !== 'inactive') {
      activeMediaRecorder.stop();
    }
  } catch (_) {}
  stopAudioStreamTracks();
  recordedChunks = [];
  activeMediaRecorder = null;
}

function stopAudioStreamTracks(): void {
  if (activeMediaStream) {
    try {
      activeMediaStream.getTracks().forEach((track) => track.stop());
    } catch (_) {}
    activeMediaStream = null;
  }
}

/**
 * Отправка записанного аудио на вебхук N8N для создания задачи
 * и воспроизведение ответного сгенерированного аудиофайла (TTS).
 * 
 * Поддерживает ВСЕ роли:
 * - 'owner' и 'admin': прямая отправка на n8n_webhook_url из настроек
 * - 'employee': безопасный вызов через Supabase RPC (send_voice_to_n8n / get_voice_webhook_url) или серверный прокси /api/voice-task
 */
export async function sendVoiceTaskToN8n(
  audioBlob: Blob,
  options: SendVoiceTaskOptions
): Promise<{ success: boolean; message?: string; taskTitle?: string; audioPlayed: boolean }> {
  const { config, profileId, organizationId, role } = options;

  const isPrivileged = isRolePrivileged(role);
  const fileExt = (audioBlob.type.includes('ogg') || audioBlob.type.includes('opus')) ? 'ogg' : 'webm';
  const fileName = `voice_task_${Date.now()}.${fileExt}`;

  let processed: { message: string; taskTitle?: string; audioPlayed: boolean };

  if (isPrivileged) {
    // 1. Для владельцев и администраторов: получение настроек из bot_settings
    const botSettings = await fetchBotSettings(config, role, profileId);
    const webhookUrl = botSettings?.n8n_webhook_url || localStorage.getItem('n8n_webhook_url') || config?.n8n_webhook_url;
    const apiKey = botSettings?.n8n_api_key || localStorage.getItem('n8n_api_key') || config?.n8n_api_key;

    if (webhookUrl && webhookUrl.trim()) {
      const formData = new FormData();
      formData.append('file', audioBlob, fileName);
      formData.append('audio', audioBlob, fileName);
      formData.append('profile_id', profileId);
      if (organizationId) {
        formData.append('organization_id', organizationId);
      }
      if (role) {
        formData.append('user_role', role);
      }
      formData.append('timestamp', new Date().toISOString());

      const headers: Record<string, string> = {};
      if (apiKey && apiKey.trim()) {
        headers['Authorization'] = `Bearer ${apiKey.trim()}`;
      }

      const response = await fetch(webhookUrl.trim(), {
        method: 'POST',
        headers,
        body: formData
      });

      if (!response.ok) {
        let errorText = '';
        try {
          errorText = await response.text();
        } catch (_) {}
        throw new Error(`Ошибка N8N Webhook (HTTP ${response.status}): ${errorText || response.statusText}`);
      }

      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('audio/') || contentType.includes('application/octet-stream')) {
        const b = await response.blob();
        processed = await processAndPlayVoiceResponse({ blob: b, contentType });
      } else {
        const text = await response.text();
        processed = await processAndPlayVoiceResponse({ text });
      }
    } else {
      // Резервный защищенный канал через серверный прокси
      processed = await sendViaServerProxy(audioBlob, fileName, profileId, organizationId, role);
    }
  } else {
    // 2. Для обычных сотрудников ('employee'):
    // Пробуем Supabase RPC вызовы, если они настроены в базе
    let handled = false;
    let rpcErrorOccurred = false;
    const client = getSupabaseClient(config);

    if (client) {
      // Попытка 1: RPC send_voice_to_n8n
      try {
        const base64Audio = await blobToBase64(audioBlob);
        const { data: rpcData, error: rpcErr } = await client.rpc('send_voice_to_n8n', {
          audio_base64: base64Audio,
          filename: fileName,
          profile_id: profileId,
          organization_id: organizationId || null,
          user_role: role || 'employee'
        });

        if (!rpcErr && rpcData) {
          processed = await processAndPlayVoiceResponse({ json: rpcData });
          handled = true;
        }
      } catch (e) {
        rpcErrorOccurred = true;
        console.debug('[voiceTaskRecorder] RPC send_voice_to_n8n не настроен или недоступен:', e);
      }

      // Попытка 2: RPC get_voice_webhook_url
      if (!handled) {
        try {
          const { data: urlData, error: urlErr } = await client.rpc('get_voice_webhook_url');
          if (!urlErr && urlData && typeof urlData === 'string' && urlData.startsWith('http')) {
            const formData = new FormData();
            formData.append('file', audioBlob, fileName);
            formData.append('audio', audioBlob, fileName);
            formData.append('profile_id', profileId);
            if (organizationId) formData.append('organization_id', organizationId);
            if (role) formData.append('user_role', role);
            formData.append('timestamp', new Date().toISOString());

            const response = await fetch(urlData.trim(), {
              method: 'POST',
              body: formData
            });

            if (response.ok) {
              const contentType = response.headers.get('content-type') || '';
              if (contentType.includes('audio/') || contentType.includes('application/octet-stream')) {
                const b = await response.blob();
                processed = await processAndPlayVoiceResponse({ blob: b, contentType });
              } else {
                const text = await response.text();
                processed = await processAndPlayVoiceResponse({ text });
              }
              handled = true;
            }
          }
        } catch (e) {
          console.debug('[voiceTaskRecorder] RPC get_voice_webhook_url не настроен:', e);
        }
      }
    }

    // Попытка 3: Безопасный серверный прокси /api/voice-task (без прямого доступа к bot_settings)
    if (!handled) {
      processed = await sendViaServerProxy(audioBlob, fileName, profileId, organizationId, role);
    }
  }

  const result = {
    success: true,
    message: processed!.message,
    taskTitle: processed!.taskTitle,
    audioPlayed: processed!.audioPlayed
  };

  if (options.onSuccess) {
    options.onSuccess(result);
  }

  return result;
}
