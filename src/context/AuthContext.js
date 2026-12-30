import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import apiClient, {
  TOKEN_REFRESHED_EVENT,
  TOKEN_STORAGE_KEY,
  UNAUTHORIZED_EVENT,
  USER_STORAGE_KEY,
} from '../api/apiClient';
import { clearChatCache } from '../utils/chatCache';

const AuthContext = createContext(null);

function normalizeUser(rawUser) {
  if (!rawUser || typeof rawUser !== 'object') return null;
  const id = rawUser._id || rawUser.id || rawUser.userId || '';
  return {
    ...rawUser,
    _id: id,
    id,
    username: rawUser.username || rawUser.name || rawUser.email || 'User',
    email: rawUser.email || '',
    bio: rawUser.bio || '',
    avatarColor: rawUser.avatarColor || '',
    isEmailVerified: Boolean(rawUser.isEmailVerified),
    isPrivateAccount: Boolean(rawUser.isPrivateAccount),
  };
}

function readStoredUser() {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    return normalizeUser(JSON.parse(raw));
  } catch {
    localStorage.removeItem(USER_STORAGE_KEY);
    return null;
  }
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_STORAGE_KEY));
  const [user, setUser] = useState(() => readStoredUser());
  const [authLoading, setAuthLoading] = useState(() =>
    Boolean(localStorage.getItem(TOKEN_STORAGE_KEY))
  );

  const persistSession = useCallback((nextToken, nextUser) => {
    const normalized = normalizeUser(nextUser);
    if (!nextToken || !normalized) {
      throw new Error('Server returned an incomplete authentication payload.');
    }
    localStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(normalized));
    setToken(nextToken);
    setUser(normalized);
    return normalized;
  }, []);

  const persistUser = useCallback((nextUser) => {
    const normalized = normalizeUser(nextUser);
    if (!normalized) return null;
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(normalized));
    setUser(normalized);
    return normalized;
  }, []);

  const clearLocalSession = useCallback(() => {
    clearChatCache();
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
    setToken(null);
    setUser(null);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiClient.post('/auth/logout', undefined, {
        skipAuth: true,
        skipRefresh: true,
      });
    } catch {
      // Clear local session regardless of network/server logout error.
    } finally {
      clearLocalSession();
    }
  }, [clearLocalSession]);

  // Validate stored JWT on boot (apiClient silently refreshes on 401).
  useEffect(() => {
    let isMounted = true;

    async function verifySession() {
      const storedToken = localStorage.getItem(TOKEN_STORAGE_KEY);
      if (!storedToken) {
        if (isMounted) setAuthLoading(false);
        return;
      }

      try {
        const data = await apiClient.get('/auth/me');
        const payload = data?.data || data;
        const verifiedUser = normalizeUser(payload?.user || payload);
        if (isMounted && verifiedUser && verifiedUser.id) {
          localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(verifiedUser));
          setUser(verifiedUser);
        }
      } catch (error) {
        if (error?.status === 401 || error?.status === 403) {
          if (isMounted) clearLocalSession();
        }
      } finally {
        if (isMounted) setAuthLoading(false);
      }
    }

    verifySession();
    return () => {
      isMounted = false;
    };
  }, [clearLocalSession]);

  // Stay synced when apiClient silently refreshes or invalidates the session.
  useEffect(() => {
    const handleUnauthorized = () => clearLocalSession();
    const handleRefreshed = (event) => {
      const { token: nextToken, user: nextUser } = event.detail || {};
      if (nextToken) {
        setToken(nextToken);
      }
      if (nextUser) {
        const normalized = normalizeUser(nextUser);
        if (normalized) setUser(normalized);
      }
    };

    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    window.addEventListener(TOKEN_REFRESHED_EVENT, handleRefreshed);
    return () => {
      window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
      window.removeEventListener(TOKEN_REFRESHED_EVENT, handleRefreshed);
    };
  }, [clearLocalSession]);

  const login = useCallback(
    async ({ identifier, password }) => {
      const data = await apiClient.post(
        '/auth/login',
        {
          identifier: identifier.trim(),
          password,
        },
        { skipAuth: true, skipRefresh: true }
      );
      const payload = data?.data || data;
      return persistSession(payload?.token, payload?.user);
    },
    [persistSession]
  );

  /**
   * Creates a new account. On 201 the backend sends a verification OTP email
   * and does NOT issue a JWT until /auth/verify-otp succeeds.
   */
  const signup = useCallback(async ({ email, username, password }) => {
    const body = {
      email: email.trim(),
      password,
    };
    const trimmedUsername = (username || '').trim();
    if (trimmedUsername) {
      body.username = trimmedUsername;
    }

    return apiClient.post('/auth/signup', body, {
      skipAuth: true,
      skipRefresh: true,
    });
  }, []);

  const verifyOtp = useCallback(
    async ({ email, otp }) => {
      const data = await apiClient.post(
        '/auth/verify-otp',
        {
          email: email.trim(),
          otp: otp.trim(),
        },
        { skipAuth: true, skipRefresh: true }
      );
      const payload = data?.data || data;
      return persistSession(payload?.token, payload?.user);
    },
    [persistSession]
  );

  const resendOtp = useCallback(async ({ email }) => {
    return apiClient.post(
      '/auth/resend-otp',
      { email: email.trim() },
      { skipAuth: true, skipRefresh: true }
    );
  }, []);

  const forgotPassword = useCallback(async ({ email }) => {
    return apiClient.post(
      '/auth/forgot-password',
      { email: email.trim() },
      { skipAuth: true, skipRefresh: true }
    );
  }, []);

  const verifyResetOtp = useCallback(async ({ email, otp }) => {
    return apiClient.post(
      '/auth/verify-reset-otp',
      {
        email: email.trim(),
        otp: otp.trim(),
      },
      { skipAuth: true, skipRefresh: true }
    );
  }, []);

  const resetPassword = useCallback(async ({ email, otp, newPassword }) => {
    return apiClient.post(
      '/auth/reset-password',
      {
        email: email.trim(),
        otp: otp.trim(),
        newPassword,
      },
      { skipAuth: true, skipRefresh: true }
    );
  }, []);

  const updatePassword = useCallback(
    async ({ currentPassword, newPassword }) => {
      const data = await apiClient.patch('/auth/update-password', {
        currentPassword,
        newPassword,
      });
      const payload = data?.data || data;
      if (payload?.token && payload?.user) {
        persistSession(payload.token, payload.user);
      } else if (payload?.token) {
        localStorage.setItem(TOKEN_STORAGE_KEY, payload.token);
        setToken(payload.token);
      }
      return data;
    },
    [persistSession]
  );

  const updateProfile = useCallback(
    async ({ username, bio }) => {
      const body = {};
      if (username !== undefined) body.username = username.trim();
      if (bio !== undefined) body.bio = bio.trim();
      const data = await apiClient.put('/auth/profile', body);
      const payload = data?.data || data;
      const updatedUser = payload?.user || payload;
      if (updatedUser) {
        persistUser(updatedUser);
      }
      return data;
    },
    [persistUser]
  );

  const updatePrivacy = useCallback(
    async (isPrivateAccount) => {
      const data = await apiClient.patch('/users/privacy', {
        isPrivateAccount: Boolean(isPrivateAccount),
      });
      const payload = data?.data || data;
      const updatedUser = payload?.user || payload;
      if (updatedUser) {
        persistUser(updatedUser);
      }
      return data;
    },
    [persistUser]
  );

  const value = useMemo(
    () => ({
      user,
      token,
      isAuthenticated: Boolean(token && user),
      authLoading,
      login,
      signup,
      register: signup,
      verifyOtp,
      resendOtp,
      forgotPassword,
      verifyResetOtp,
      resetPassword,
      updatePassword,
      updateProfile,
      updatePrivacy,
      logout,
    }),
    [
      user,
      token,
      authLoading,
      login,
      signup,
      verifyOtp,
      resendOtp,
      forgotPassword,
      verifyResetOtp,
      resetPassword,
      updatePassword,
      updateProfile,
      updatePrivacy,
      logout,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return ctx;
}
