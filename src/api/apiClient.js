export const TOKEN_STORAGE_KEY = 'roomtalk_token';
export const USER_STORAGE_KEY = 'roomtalk_user';
export const UNAUTHORIZED_EVENT = 'roomtalk:unauthorized';
export const TOKEN_REFRESHED_EVENT = 'roomtalk:token-refreshed';

const DEFAULT_API_URL = 'http://localhost:5000/api/v1';
const DEFAULT_TIMEOUT_MS = 15000;

/**
 * Auth endpoints that must never trigger an automatic silent token refresh on 401.
 */
const NO_REFRESH_PATHS = [
  '/auth/login',
  '/auth/signup',
  '/auth/register',
  '/auth/verify-otp',
  '/auth/verify-email',
  '/auth/resend-otp',
  '/auth/resend-verification-otp',
  '/auth/forgot-password',
  '/auth/verify-reset-otp',
  '/auth/reset-password',
  '/auth/refresh',
  '/auth/logout',
];

function normalizeApiBaseUrl(rawUrl) {
  return (rawUrl || DEFAULT_API_URL).trim().replace(/\/+$/, '');
}

export const API_BASE_URL = normalizeApiBaseUrl(process.env.REACT_APP_API_URL);

export class ApiError extends Error {
  constructor(message, status = 0, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

function buildUrl(path) {
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
}

function getPathnameWithoutQuery(path) {
  const withoutOrigin = path.replace(/^https?:\/\/[^/]+/i, '');
  const [pathname] = withoutOrigin.split('?');
  return pathname.startsWith('/') ? pathname : `/${pathname}`;
}

function shouldSkipRefresh(path) {
  const pathname = getPathnameWithoutQuery(path).replace(/\/+$/, '');
  return NO_REFRESH_PATHS.some((excluded) => pathname === excluded || pathname.endsWith(excluded));
}

async function parseResponseBody(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

function extractMessageFromData(data, status) {
  if (typeof data === 'string' && data.trim()) return data;
  if (data?.message) return data.message;
  if (data?.error) return data.error;
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    return data.errors[0]?.msg || data.errors[0]?.message || `Request failed (${status})`;
  }
  return status ? `Request failed with status ${status}` : 'Request failed.';
}

async function fetchWithTimeout(url, options, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...options,
      signal: options.signal || controller.signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new ApiError(
        'Request timed out. Please check your connection and try again.',
        0,
        { code: 'TIMEOUT' }
      );
    }
    throw new ApiError(
      'Unable to reach the server. Verify the backend is running and REACT_APP_API_URL is correct.',
      0,
      { code: 'NETWORK_ERROR' }
    );
  } finally {
    clearTimeout(timerId);
  }
}

// Single shared refresh promise prevents concurrent 401 responses from
// triggering refresh token reuse revocation on the backend.
let activeRefreshPromise = null;

export async function refreshAccessToken() {
  if (!activeRefreshPromise) {
    activeRefreshPromise = (async () => {
      const response = await fetchWithTimeout(buildUrl('/auth/refresh'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
        },
      });

      const data = await parseResponseBody(response);

      if (!response.ok) {
        const message = extractMessageFromData(data, response.status);
        throw new ApiError(message, response.status, data);
      }

      const payload = data?.data || data;
      const nextToken = payload?.token;
      const nextUser = payload?.user || null;

      if (!nextToken) {
        throw new ApiError('Refresh response did not include an access token.', 401, data);
      }

      localStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
      if (nextUser) {
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(nextUser));
      }

      window.dispatchEvent(
        new CustomEvent(TOKEN_REFRESHED_EVENT, {
          detail: { token: nextToken, user: nextUser },
        })
      );

      return nextToken;
    })().finally(() => {
      activeRefreshPromise = null;
    });
  }

  return activeRefreshPromise;
}

function clearSessionAndNotify() {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
  window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
}

async function request(path, options = {}, hasRetried = false) {
  const {
    method = 'GET',
    body,
    headers = {},
    skipAuth = false,
    skipRefresh = false,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal,
  } = options;

  const finalHeaders = {
    Accept: 'application/json',
    ...headers,
  };

  let finalBody = body;
  if (body !== undefined && body !== null && typeof body === 'object' && !(body instanceof FormData)) {
    if (!finalHeaders['Content-Type']) {
      finalHeaders['Content-Type'] = 'application/json';
    }
    finalBody = JSON.stringify(body);
  }

  if (!skipAuth) {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (token && !finalHeaders.Authorization) {
      finalHeaders.Authorization = `Bearer ${token}`;
    }
  }

  const response = await fetchWithTimeout(
    buildUrl(path),
    {
      method,
      headers: finalHeaders,
      body: finalBody,
      credentials: 'include',
      signal,
    },
    timeoutMs
  );

  if (
    response.status === 401 &&
    !hasRetried &&
    !skipRefresh &&
    !shouldSkipRefresh(path)
  ) {
    try {
      await refreshAccessToken();
      return await request(path, options, true);
    } catch {
      clearSessionAndNotify();
      throw new ApiError('Your session has expired. Please sign in again.', 401, null);
    }
  }

  const data = await parseResponseBody(response);

  if (!response.ok) {
    const message = extractMessageFromData(data, response.status);
    throw new ApiError(message, response.status, data);
  }

  return data;
}

const apiClient = {
  get: (path, options = {}) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options = {}) => request(path, { ...options, method: 'POST', body }),
  put: (path, body, options = {}) => request(path, { ...options, method: 'PUT', body }),
  patch: (path, body, options = {}) => request(path, { ...options, method: 'PATCH', body }),
  delete: (path, options = {}) => request(path, { ...options, method: 'DELETE' }),
  refreshAccessToken,
};

export function getApiErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) return fallback;
  const data = error.data;
  if (typeof data === 'string' && data.trim()) return data;
  if (data?.message) return data.message;
  if (data?.error) return data.error;
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    return data.errors[0]?.msg || data.errors[0]?.message || fallback;
  }
  if (typeof error.message === 'string' && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

export default apiClient;
