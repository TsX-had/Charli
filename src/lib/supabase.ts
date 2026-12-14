import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { SupabaseConfig } from '../types';
import { safeSetTelegramCloudStorage } from './telegramHelpers';

const DEFAULT_SUPABASE_URL = 'https://eqxqputfjzahurjyfruu.supabase.co';
const DEFAULT_SUPABASE_KEY = 'sb_publishable_Y-SEXt2FzynKJmRLScaTTg_D5eo91Ei';

export function isKongUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  return url.includes('supabase-kong') || url.includes('8000');
}

// Helper to normalize Supabase URL
export function cleanSupabaseUrl(url: string): string {
  if (!url) return '';
  let cleaned = url.trim().replace(/["']/g, '').replace(/\/+$/, '');
  if (isKongUrl(cleaned)) {
    return '';
  }
  if (!cleaned.startsWith('http://') && !cleaned.startsWith('https://')) {
    cleaned = 'https://' + cleaned;
  }
  return cleaned;
}

// Helper to normalize Supabase Anon Key
export function cleanSupabaseKey(key: string): string {
  if (!key) return '';
  return key.trim().replace(/["']/g, '');
}

// Cache map to store singleton instances by configuration URL, key and token
const clientCache = new Map<string, SupabaseClient>();

// In-memory access token storage
let inMemoryAccessToken: string | null = null;

/**
 * Sets or updates the active Supabase user access token (JWT).
 * Clears the client cache so subsequent calls to getSupabaseClient
 * will return a client with the new Bearer token in global.headers.
 */
export function setSupabaseAccessToken(token: string | null): void {
  const clean = token && typeof token === 'string' ? token.trim() : null;
  inMemoryAccessToken = clean;
  if (typeof window !== 'undefined') {
    try {
      if (clean) {
        localStorage.setItem('supabase_access_token', clean);
      } else {
        localStorage.removeItem('supabase_access_token');
      }
    } catch (_) {}
  }
  // Clear cached client instances so the new authorization header takes effect immediately
  resetSupabaseClientCache();
}

/**
 * Retrieves the currently active Supabase user access token (JWT).
 */
export function getSupabaseAccessToken(): string | null {
  if (inMemoryAccessToken) {
    return inMemoryAccessToken;
  }
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem('supabase_access_token');
      if (stored && typeof stored === 'string' && stored.trim()) {
        inMemoryAccessToken = stored.trim();
        return inMemoryAccessToken;
      }
    } catch (_) {}
  }
  return null;
}

/**
 * Resets/clears all cached Supabase singleton instances (Hot-Reload).
 */
export function resetSupabaseClientCache() {
  clientCache.clear();
  if (typeof window !== 'undefined') {
    (window as any)._supabaseInstance = null;
  }
}

/**
 * Retrieves the singleton Supabase client for the given config or the saved config.
 * When userAccessToken is present, injects `Authorization: Bearer <token>` in global.headers.
 * Disables GoTrue automatic session refresh/persistence to prevent 403 /auth/v1/user errors with external JWTs.
 */
export function getSupabaseClient(config?: SupabaseConfig | null, userToken?: string | null): SupabaseClient | null {
  let activeConfig = config;
  
  if (activeConfig && isKongUrl(activeConfig.url)) {
    activeConfig = null;
  }

  if (!activeConfig || !activeConfig.url || !activeConfig.anonKey) {
    try {
      const lockedUrl = localStorage.getItem('LOCKED_SUPABASE_URL') || localStorage.getItem('custom_supabase_url');
      const lockedKey = localStorage.getItem('LOCKED_SUPABASE_KEY') || localStorage.getItem('custom_supabase_anon_key');
      if (lockedUrl && isKongUrl(lockedUrl)) {
        localStorage.removeItem('LOCKED_SUPABASE_URL');
        localStorage.removeItem('LOCKED_SUPABASE_KEY');
        localStorage.removeItem('custom_supabase_url');
        localStorage.removeItem('custom_supabase_anon_key');
        localStorage.removeItem('taskflow_supabase_config');
      } else if (lockedUrl && lockedKey) {
        activeConfig = { url: lockedUrl, anonKey: lockedKey };
      } else {
        const data = localStorage.getItem('taskflow_supabase_config');
        if (data) {
          const parsed = JSON.parse(data);
          if (parsed && isKongUrl(parsed.url)) {
            localStorage.removeItem('taskflow_supabase_config');
          } else {
            activeConfig = parsed;
          }
        }
      }
    } catch (e) {
      console.error('Failed to parse Supabase config in singleton', e);
    }
  }

  if (!activeConfig || !activeConfig.url || !activeConfig.anonKey || isKongUrl(activeConfig.url)) {
    const envUrl = (import.meta as any).env?.VITE_SUPABASE_URL;
    const envKey = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY;
    if (envUrl && envKey && !isKongUrl(envUrl)) {
      activeConfig = { url: envUrl, anonKey: envKey };
    } else {
      activeConfig = { url: DEFAULT_SUPABASE_URL, anonKey: DEFAULT_SUPABASE_KEY };
    }
  }

  if (!activeConfig || !activeConfig.url || !activeConfig.anonKey) {
    return null;
  }

  const cleanUrl = cleanSupabaseUrl(activeConfig.url);
  const cleanKey = cleanSupabaseKey(activeConfig.anonKey);

  if (!cleanUrl || !cleanKey) {
    return null;
  }

  const effectiveToken = userToken !== undefined
    ? (userToken && typeof userToken === 'string' ? userToken.trim() : null)
    : getSupabaseAccessToken();

  const cacheKey = `${cleanUrl}_${cleanKey}_${effectiveToken || 'anon'}`;
  
  if (clientCache.has(cacheKey)) {
    const client = clientCache.get(cacheKey)!;
    if (typeof window !== 'undefined') {
      (window as any)._supabaseInstance = client;
    }
    return client;
  }

  try {
    const headers: Record<string, string> = {
      'Prefer': 'return=representation'
    };
    if (effectiveToken) {
      headers['Authorization'] = `Bearer ${effectiveToken}`;
    }

    const client = createClient(cleanUrl, cleanKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
      },
      global: {
        headers
      }
    });

    if (effectiveToken && client.realtime && typeof (client.realtime as any).setAuth === 'function') {
      try {
        (client.realtime as any).setAuth(effectiveToken);
      } catch (_) {}
    }

    clientCache.set(cacheKey, client);
    if (typeof window !== 'undefined') {
      (window as any)._supabaseInstance = client;
    }
    return client;
  } catch (e) {
    console.warn('Failed to initialize Supabase client singleton', e);
    return null;
  }
}

/**
 * Directly returns or creates a cached SupabaseClient instance for URL and key.
 */
export function getSupabaseClientDirect(url: string, anonKey: string, userToken?: string | null): SupabaseClient | null {
  return getSupabaseClient({ url, anonKey }, userToken);
}

/**
 * Hard-Lock Database Connection Protocol:
 * Verifies custom credentials and locks them globally across localStorage & Telegram CloudStorage.
 */
export async function verifyAndLockSupabase(newUrl: string, newKey: string): Promise<{ success: boolean; message: string; client: SupabaseClient | null }> {
  const cleanUrl = cleanSupabaseUrl(newUrl);
  const cleanKey = cleanSupabaseKey(newKey);

  if (!cleanUrl || !cleanKey) {
    return { success: false, message: 'Укажите корректный URL и Anon Key Supabase.', client: null };
  }

  try {
    const testClient = getSupabaseClientDirect(cleanUrl, cleanKey);
    if (!testClient) {
      return { success: false, message: 'Не удалось инициализировать клиент Supabase.', client: null };
    }

    // Ping check table (using wildcard to support both profile_id and id schemas)
    const { error } = await testClient.from('profiles').select('*').limit(1);

    // Even if table does not exist yet (PGRST116 / 42P01 / 406 / 42703), connection to Supabase instance itself succeeded!
    if (error && error.code !== 'PGRST116' && error.code !== '42P01' && error.code !== '42703' && (error as any).status !== 406) {
      const errMsg = error.message || String(error);
      if (errMsg.includes('Forbidden use of secret API key') || errMsg.includes('secret API key') || errMsg.includes('service_role')) {
        return { success: false, message: '❌ Вы скопировали СЕКРЕТНЫЙ ключ (service_role)! Разрешен только публичный ключ anon (public).', client: null };
      }
      if (errMsg.includes('JWT') || errMsg.includes('apiKey') || error.code === 'PGRST301') {
        return { success: false, message: '❌ Ошибка авторизации: неверный Supabase Anon Key.', client: null };
      }
    }

    // HARD LOCK: Save to localStorage
    localStorage.setItem('LOCKED_SUPABASE_URL', cleanUrl);
    localStorage.setItem('LOCKED_SUPABASE_KEY', cleanKey);
    localStorage.setItem('custom_supabase_url', cleanUrl);
    localStorage.setItem('custom_supabase_anon_key', cleanKey);
    localStorage.setItem('taskflow_supabase_config', JSON.stringify({ url: cleanUrl, anonKey: cleanKey }));

    // Sync with Telegram WebApp CloudStorage (only if Bot API 6.9+ is supported)
    safeSetTelegramCloudStorage('LOCKED_SUPABASE_URL', cleanUrl);
    safeSetTelegramCloudStorage('LOCKED_SUPABASE_KEY', cleanKey);
    safeSetTelegramCloudStorage('custom_supabase_url', cleanUrl);
    safeSetTelegramCloudStorage('custom_supabase_anon_key', cleanKey);
    safeSetTelegramCloudStorage('taskflow_supabase_config', JSON.stringify({ url: cleanUrl, anonKey: cleanKey }));

    // Reset old singleton & instantiate new active locked client
    resetSupabaseClientCache();
    const activeClient = getSupabaseClient({ url: cleanUrl, anonKey: cleanKey });

    return {
      success: true,
      message: '✅ Соединение успешно проверено и ЖЁСТКО ЗАКРЕПЛЕНО! Приложение переключено на новую базу данных.',
      client: activeClient
    };
  } catch (err: any) {
    return { success: false, message: `Ошибка проверки базы данных: ${err?.message || err}`, client: null };
  }
}

/**
 * Resolves a storage file URL into a secure, accessible URL.
 * If the file is stored in a private/restricted Supabase Storage bucket,
 * generates a 1-hour signed URL (`createSignedUrl`) bypassing public RLS restrictions.
 * If already a Base64 string or blob URL, returns directly.
 */
export async function getAccessibleDocumentUrl(fileUrl: string, config?: SupabaseConfig | null): Promise<string> {
  if (!fileUrl) return '';

  // If already a Base64 string or Blob URL, return directly
  if (fileUrl.startsWith('data:') || fileUrl.startsWith('blob:')) return fileUrl;

  // Extract bucket and path from Supabase URL
  try {
    if (fileUrl.includes('/storage/v1/object/')) {
      const client = getSupabaseClient(config);
      if (client && client.storage) {
        // If already a signed URL with active token, return as is
        if (fileUrl.includes('/storage/v1/object/sign/') && fileUrl.includes('token=')) {
          return fileUrl;
        }

        const urlParts = fileUrl.split('/storage/v1/object/');
        let subPath = urlParts[1];
        if (subPath.startsWith('public/')) {
          subPath = subPath.slice(7);
        } else if (subPath.startsWith('authenticated/')) {
          subPath = subPath.slice(14);
        } else if (subPath.startsWith('sign/')) {
          subPath = subPath.slice(5);
        }
        const pathParts = subPath.split('/');
        const bucket = pathParts[0];
        const rawFilePath = pathParts.slice(1).join('/');
        const filePath = decodeURIComponent(rawFilePath.split('?')[0]);

        if (bucket && filePath) {
          // Generate a 1-hour signed URL bypassing public RLS restrictions
          const { data, error } = await client.storage
            .from(bucket)
            .createSignedUrl(filePath, 3600);

          if (data?.signedUrl) {
            let fullSignedUrl = data.signedUrl;
            // Handle relative signedUrl from supabase-js
            if (fullSignedUrl.startsWith('/')) {
              const baseUrl = (client as any).supabaseUrl || cleanSupabaseUrl(config?.url || '') || DEFAULT_SUPABASE_URL;
              if (baseUrl) {
                fullSignedUrl = `${baseUrl.replace(/\/+$/, '')}${fullSignedUrl}`;
              }
            }
            return fullSignedUrl;
          }
          if (error) {
            console.warn('[getAccessibleDocumentUrl] createSignedUrl warning:', error.message || error);
          }
        }
      }
    }
  } catch (e) {
    console.error('Error creating signed URL:', e);
  }

  return fileUrl;
}

/**
 * Force file download using binary octet-stream byte-stream
 * Works reliably across Telegram Webview and all standard mobile/desktop browsers.
 */
export const forceDownloadAnyFile = async (fileUrl: string, fileName: string, config?: SupabaseConfig | null) => {
  if (!fileUrl) return;
  const name = fileName || 'document.pdf';

  try {
    const accessibleUrl = await getAccessibleDocumentUrl(fileUrl, config);

    // Fetch file as ArrayBuffer / Blob to force binary byte stream
    let blobData: Blob;
    if (accessibleUrl.startsWith('data:')) {
      const parts = accessibleUrl.split(';base64,');
      const contentType = (parts[0] || '').replace('data:', '') || 'application/octet-stream';
      const rawBase64 = parts[1] || '';
      const byteCharacters = atob(rawBase64);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const byteArray = new Uint8Array(byteNumbers);
      blobData = new Blob([byteArray], { type: contentType });
    } else {
      const response = await fetch(accessibleUrl);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      blobData = await response.blob();
    }
    
    // Create an explicit octet-stream blob to force raw download dialog
    const downloadBlob = new Blob([blobData], { type: 'application/octet-stream' });
    const blobUrl = URL.createObjectURL(downloadBlob);

    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = name;
    a.target = '_blank';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    
    setTimeout(() => URL.revokeObjectURL(blobUrl), 3000);
  } catch (error) {
    console.error('Download error, fallback to direct open:', error);
    const tg = (window as any).Telegram?.WebApp;
    if (tg && tg.openLink) {
      tg.openLink(fileUrl);
    } else {
      window.open(fileUrl, '_blank');
    }
  }
};

/**
 * Backward-compatible alias for forceDownloadAnyFile
 */
export const downloadDocumentReliably = forceDownloadAnyFile;

/**
 * Renders an image rotated by given degrees (90, 180, 270) onto an HTML5 Canvas
 * and returns the rotated Blob for reliable saving or downloading.
 */
export async function createRotatedImageBlob(imageUrl: string, rotationDegrees: number): Promise<Blob | null> {
  if (!imageUrl) return null;
  let sourceUrl = imageUrl;
  let objectUrlToRevoke: string | null = null;

  if (imageUrl.startsWith('http://') || imageUrl.startsWith('https://')) {
    try {
      const resp = await fetch(imageUrl);
      if (resp.ok) {
        const fetchedBlob = await resp.blob();
        sourceUrl = URL.createObjectURL(fetchedBlob);
        objectUrlToRevoke = sourceUrl;
      }
    } catch (e) {
      console.warn('Fetch blob for rotation failed, fallback to direct url:', e);
    }
  }

  return new Promise((resolve) => {
    const cleanup = () => {
      if (objectUrlToRevoke) {
        URL.revokeObjectURL(objectUrlToRevoke);
      }
    };

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          cleanup();
          resolve(null);
          return;
        }

        const normalizedDegrees = ((rotationDegrees % 360) + 360) % 360;
        const rads = (normalizedDegrees * Math.PI) / 180;
        const isOrthogonal = normalizedDegrees === 90 || normalizedDegrees === 270;

        canvas.width = isOrthogonal ? (img.naturalHeight || img.height) : (img.naturalWidth || img.width);
        canvas.height = isOrthogonal ? (img.naturalWidth || img.width) : (img.naturalHeight || img.height);

        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(rads);
        ctx.drawImage(img, -img.width / 2, -img.height / 2);

        canvas.toBlob((blob) => {
          cleanup();
          resolve(blob);
        }, 'image/png');
      } catch (err) {
        console.error('Failed to rotate image on canvas:', err);
        cleanup();
        resolve(null);
      }
    };
    img.onerror = (err) => {
      console.error('Failed to load image for rotation:', err);
      cleanup();
      resolve(null);
    };
    img.src = sourceUrl;
  });
}

/**
 * Renders an image rotated by given degrees onto Canvas and returns a persistent Data URL
 */
export async function createRotatedImageDataUrl(imageUrl: string, rotationDegrees: number): Promise<string | null> {
  const blob = await createRotatedImageBlob(imageUrl, rotationDegrees);
  if (!blob) return null;
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

