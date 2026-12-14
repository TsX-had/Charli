// Web Audio API & Haptic Notification Sound Synthesizer
import { triggerTelegramHaptic } from './telegramHelpers';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!audioCtx || audioCtx.state === 'closed') {
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch (e) {
    console.debug('AudioContext initialization ignored:', e);
    return null;
  }
}

/**
 * Plays a pleasant, subtle 2-tone chime for real-time task and meeting notifications
 */
export function playNotificationSound(type: 'task' | 'meeting' | 'success' | 'alert' = 'task') {
  try {
    // 1. Telegram WebApp Haptic Feedback (guarded by Bot API version check)
    if (type === 'task' || type === 'meeting' || type === 'success') {
      triggerTelegramHaptic('success');
    } else {
      triggerTelegramHaptic('warning');
    }

    // 2. Web Audio Synthesized Chime
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gainNode = ctx.createGain();

    gainNode.connect(ctx.destination);
    osc1.connect(gainNode);
    osc2.connect(gainNode);

    if (type === 'task') {
      // Melodic high-clarity 2-tone bell chime (E5 -> B5)
      osc1.type = 'sine';
      osc2.type = 'triangle';

      osc1.frequency.setValueAtTime(659.25, now); // E5
      osc1.frequency.setValueAtTime(987.77, now + 0.12); // B5

      osc2.frequency.setValueAtTime(659.25 * 2, now);
      osc2.frequency.setValueAtTime(987.77 * 2, now + 0.12);

      gainNode.gain.setValueAtTime(0.001, now);
      gainNode.gain.exponentialRampToValueAtTime(0.18, now + 0.02);
      gainNode.gain.exponentialRampToValueAtTime(0.08, now + 0.12);
      gainNode.gain.exponentialRampToValueAtTime(0.15, now + 0.14);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.46);
      osc2.stop(now + 0.46);
    } else if (type === 'meeting') {
      // Warm 3-tone calendar bell (A4 -> C#5 -> E5)
      osc1.type = 'sine';
      osc2.type = 'sine';

      osc1.frequency.setValueAtTime(440.0, now); // A4
      osc1.frequency.setValueAtTime(554.37, now + 0.1); // C#5
      osc1.frequency.setValueAtTime(659.25, now + 0.2); // E5

      osc2.frequency.setValueAtTime(880.0, now + 0.2);

      gainNode.gain.setValueAtTime(0.001, now);
      gainNode.gain.exponentialRampToValueAtTime(0.15, now + 0.02);
      gainNode.gain.exponentialRampToValueAtTime(0.12, now + 0.22);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.56);
      osc2.stop(now + 0.56);
    } else if (type === 'success') {
      // Bright major triad chime
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(523.25, now); // C5
      osc1.frequency.setValueAtTime(659.25, now + 0.08); // E5
      osc1.frequency.setValueAtTime(783.99, now + 0.16); // G5

      gainNode.gain.setValueAtTime(0.001, now);
      gainNode.gain.exponentialRampToValueAtTime(0.15, now + 0.02);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);

      osc1.start(now);
      osc1.stop(now + 0.41);
    } else {
      // Alert chime
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(880, now);
      osc1.frequency.setValueAtTime(440, now + 0.15);

      gainNode.gain.setValueAtTime(0.001, now);
      gainNode.gain.exponentialRampToValueAtTime(0.2, now + 0.02);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

      osc1.start(now);
      osc1.stop(now + 0.36);
    }
  } catch (e) {
    console.debug('playNotificationSound error:', e);
  }
}

/**
 * Plays a short, high-fidelity system audio beep (useful for realtime events when user is online)
 */
export function playAudioBeep(frequency = 784, duration = 0.12) {
  try {
    triggerTelegramHaptic('light');

    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(frequency, now);
    osc.frequency.exponentialRampToValueAtTime(frequency * 1.25, now + duration);

    gainNode.gain.setValueAtTime(0.001, now);
    gainNode.gain.exponentialRampToValueAtTime(0.18, now + 0.015);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.01);
  } catch (e) {
    console.debug('playAudioBeep error:', e);
  }
}
