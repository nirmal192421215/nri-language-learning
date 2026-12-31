import { auth } from './firebase';

const DEFAULT_API_URL = 'https://nri-language-learning.onrender.com/api';

export const API_URL = (
  process.env.EXPO_PUBLIC_API_URL ||
  (typeof window !== 'undefined' && window.location?.hostname === 'localhost'
    ? 'http://localhost:5005/api'
    : DEFAULT_API_URL)
).replace(/\/+$/, '');

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  timeoutMs = 10_000
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let token: string | null = null;
    try {
      token = auth?.currentUser ? await auth.currentUser.getIdToken() : null;
    } catch {
      token = null;
    }

    const res = await fetch(`${API_URL}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ApiError(
        typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`,
        res.status
      );
    }
    return data as T;
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new ApiError('Server took too long to respond. Please try again.', 408);
    }
    if (err instanceof ApiError) throw err;
    throw new ApiError('Unable to reach the server right now. Check your connection.', 0);
  } finally {
    clearTimeout(timeoutId);
  }
}
