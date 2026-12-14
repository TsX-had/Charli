/**
 * Safe Telegram WebApp SDK utility wrappers
 * Guards against API version mismatch (e.g. Bot API 6.0 vs 6.9+ for CloudStorage)
 */

export function getTelegramWebApp(): any {
  if (typeof window === 'undefined') return null;
  return (window as any).Telegram?.WebApp || null;
}

export function isTelegramVersionAtLeast(version: string): boolean {
  try {
    const tg = getTelegramWebApp();
    if (!tg) return false;
    if (typeof tg.isVersionAtLeast === 'function') {
      return Boolean(tg.isVersionAtLeast(version));
    }
    if (tg.version && typeof tg.version === 'string') {
      const currentParts = tg.version.split('.').map((n: string) => parseInt(n, 10) || 0);
      const reqParts = version.split('.').map(n => parseInt(n, 10) || 0);
      const maxLen = Math.max(currentParts.length, reqParts.length);
      for (let i = 0; i < maxLen; i++) {
        const cur = currentParts[i] || 0;
        const req = reqParts[i] || 0;
        if (cur > req) return true;
        if (cur < req) return false;
      }
      return true;
    }
    return false;
  } catch (_) {
    return false;
  }
}

/**
 * Popup methods (showPopup, showAlert, showConfirm) were introduced in Bot API 6.2.
 * Must NOT be invoked on versions < 6.2, or Telegram SDK logs:
 * "[Telegram.WebApp] Method showPopup is not supported in version 6.0"
 */
export function isTelegramPopupSupported(): boolean {
  try {
    const tg = getTelegramWebApp();
    if (!tg) return false;
    return isTelegramVersionAtLeast('6.2') && typeof tg.showPopup === 'function';
  } catch (_) {
    return false;
  }
}

/**
 * Safe showAlert wrapper (guarded against Telegram version < 6.2)
 */
export function safeTelegramShowAlert(message: string, callback?: () => void): void {
  try {
    const tg = getTelegramWebApp();
    if (!tg) return;
    if (isTelegramPopupSupported() && typeof tg.showAlert === 'function') {
      tg.showAlert(message, callback);
    } else {
      if (typeof callback === 'function') callback();
    }
  } catch (_) {
    if (typeof callback === 'function') callback();
  }
}

/**
 * Safe showConfirm wrapper (guarded against Telegram version < 6.2)
 */
export function safeTelegramShowConfirm(message: string, callback?: (confirmed: boolean) => void): void {
  try {
    const tg = getTelegramWebApp();
    if (!tg) return;
    if (isTelegramPopupSupported() && typeof tg.showConfirm === 'function') {
      tg.showConfirm(message, callback);
    } else {
      if (typeof callback === 'function') callback(true);
    }
  } catch (_) {
    if (typeof callback === 'function') callback(true);
  }
}

/**
 * Safe showPopup wrapper (guarded against Telegram version < 6.2)
 */
export function safeTelegramShowPopup(params: any, callback?: (buttonId: string | null) => void): void {
  try {
    const tg = getTelegramWebApp();
    if (!tg) return;
    if (isTelegramPopupSupported() && typeof tg.showPopup === 'function') {
      tg.showPopup(params, callback);
    } else {
      if (typeof callback === 'function') callback(null);
    }
  } catch (_) {
    if (typeof callback === 'function') callback(null);
  }
}

/**
 * CloudStorage was introduced in Bot API 6.9.
 * Must NOT be invoked on versions < 6.9, or Telegram SDK logs:
 * "[Telegram.WebApp] CloudStorage is not supported in version 6.0"
 */
export function isTelegramCloudStorageSupported(): boolean {
  try {
    const tg = getTelegramWebApp();
    if (!tg) return false;
    return isTelegramVersionAtLeast('6.9') && Boolean(tg.CloudStorage);
  } catch (_) {
    return false;
  }
}

/**
 * Safe CloudStorage setter
 */
export function safeSetTelegramCloudStorage(key: string, value: string): void {
  try {
    if (!isTelegramCloudStorageSupported()) return;
    const tg = getTelegramWebApp();
    if (tg?.CloudStorage && typeof tg.CloudStorage.setItem === 'function') {
      tg.CloudStorage.setItem(key, value, (err: any) => {
        if (err) console.debug('CloudStorage setItem error:', err);
      });
    }
  } catch (e) {
    // Graceful fallback to localStorage
  }
}

/**
 * Safe CloudStorage remover
 */
export function safeRemoveTelegramCloudStorage(key: string): void {
  try {
    if (!isTelegramCloudStorageSupported()) return;
    const tg = getTelegramWebApp();
    if (tg?.CloudStorage && typeof tg.CloudStorage.removeItem === 'function') {
      tg.CloudStorage.removeItem(key, (err: any) => {
        if (err) console.debug('CloudStorage removeItem error:', err);
      });
    }
  } catch (e) {
    // Graceful fallback
  }
}

/**
 * Safe HapticFeedback (introduced in Bot API 6.1)
 */
export function isTelegramHapticSupported(): boolean {
  try {
    const tg = getTelegramWebApp();
    if (!tg) return false;
    return isTelegramVersionAtLeast('6.1') && Boolean(tg.HapticFeedback);
  } catch (_) {
    return false;
  }
}

export function triggerTelegramHaptic(
  type: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft' | 'success' | 'warning' | 'error' = 'light'
): void {
  try {
    if (!isTelegramHapticSupported()) return;
    const tg = getTelegramWebApp();
    if (!tg?.HapticFeedback) return;

    if (type === 'success' || type === 'warning' || type === 'error') {
      if (typeof tg.HapticFeedback.notificationOccurred === 'function') {
        tg.HapticFeedback.notificationOccurred(type);
      }
    } else {
      if (typeof tg.HapticFeedback.impactOccurred === 'function') {
        tg.HapticFeedback.impactOccurred(type);
      }
    }
  } catch (_) {}
}

export const triggerHaptic = triggerTelegramHaptic;

/**
 * Safe closing confirmation (introduced in Bot API 6.2)
 */
export function safeEnableClosingConfirmation(): void {
  try {
    const tg = getTelegramWebApp();
    if (!tg) return;
    if (isTelegramVersionAtLeast('6.2') && typeof tg.enableClosingConfirmation === 'function') {
      tg.enableClosingConfirmation();
    }
  } catch (_) {}
}
