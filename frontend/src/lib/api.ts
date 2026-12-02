import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Where the FastAPI backend lives.
 * 1. EXPO_PUBLIC_API_URL (set it in frontend/.env.local) always wins.
 * 2. On a phone / emulator in development, use the dev machine's LAN IP that Expo already knows,
 *    because "localhost" on a phone means the phone itself.
 * 3. Otherwise (web in the browser) use localhost.
 */
function resolveApiBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/+$/, '');

  const devHost = Constants.expoConfig?.hostUri?.split(':')[0];
  if (Platform.OS !== 'web' && devHost) return `http://${devHost}:8000`;

  return 'http://localhost:8000';
}

export const API_BASE_URL = resolveApiBaseUrl();
export const API_V1 = `${API_BASE_URL}/api/v1`;

export class ApiError extends Error {
  constructor(
    message: string,
    public status?: number,
    /** `error.code` from the documented error body (docs/API_SPECIFICATION.md section 1.5). */
    public code?: string,
  ) {
    super(message);
  }
}

/**
 * AUTH PLACEHOLDER (owner: auth). Requests send `Authorization: Bearer <token>` once a provider is set.
 * In Firebase mode, call this from src/providers/auth-provider.tsx after sign-in, for example
 * `setAuthTokenProvider(() => firebaseUser.getIdToken())`, and `setAuthTokenProvider(null)` on sign-out.
 * The backend checks the token in backend/app/api/deps.py. Demo mode sends no token.
 */
let tokenProvider: (() => Promise<string | null>) | null = null;
export function setAuthTokenProvider(provider: (() => Promise<string | null>) | null) {
  tokenProvider = provider;
}

async function request<T>(method: 'GET' | 'POST', path: string, body: unknown, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const token = tokenProvider ? await tokenProvider() : null;
    const res = await fetch(path.startsWith('http') ? path : `${API_BASE_URL}${path}`, {
      method,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : null),
        ...(token ? { Authorization: `Bearer ${token}` } : null),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
      throw new ApiError(err?.error?.message ?? `Request failed with ${res.status}`, res.status, err?.error?.code);
    }
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(controller.signal.aborted ? 'Timed out' : 'Network error');
  } finally {
    clearTimeout(timer);
  }
}

export function apiGet<T>(path: string, timeoutMs = 5000): Promise<T> {
  return request<T>('GET', path, undefined, timeoutMs);
}

export function apiPost<T>(path: string, body: unknown, timeoutMs = 10000): Promise<T> {
  return request<T>('POST', path, body, timeoutMs);
}
