let inMemoryToken: string | null = null;
let tokenProvider: (() => Promise<string | null>) | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function setTokenProvider(provider: (() => Promise<string | null>) | null): void {
  tokenProvider = provider;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  let token = inMemoryToken;
  if (!token && tokenProvider) {
    token = await tokenProvider();
  }

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  if (response.status === 401 && tokenProvider) {
    const refreshed = await tokenProvider();
    if (refreshed && refreshed !== token) {
      inMemoryToken = refreshed;
      headers.set('Authorization', `Bearer ${refreshed}`);
      const retryRes = await fetch(path, { ...options, headers });
      if (!retryRes.ok) {
        const errBody = await retryRes.json().catch(() => ({}));
        throw new Error(errBody.error || `Request failed (${retryRes.status})`);
      }
      return retryRes.json() as Promise<T>;
    }
  }

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    const err = new Error(errBody.error || `Request failed (${response.status})`) as Error & { status?: number };
    err.status = response.status;
    throw err;
  }

  return response.json() as Promise<T>;
}
