import React, { createContext, useState, useContext, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  signOutFirebase,
  signInWithEmailFirebase,
  signUpWithEmailFirebase,
  waitForAuthReady,
} from '../utils/firebase';
import { apiFetch } from '../utils/api';
import {
  LEARNING_MODULES,
  TIER_ORDER,
  getTierFromLevel,
  getModuleCompletionPercent,
} from '../constants/learning';

export type UserData = {
  id: string;
  name: string;
  email: string;
  avatar: string;
  xp: number;
  streak: number;
  level: string;
  levelProgress: number;
  learningLanguage: string;
  completedModules: string[];
};

type ProgressResponse = UserData & {
  leveledUp?: boolean;
  newTier?: string;
};

type AuthContextType = {
  user: UserData | null;
  isLoading: boolean;
  login: (email: string, password?: string) => Promise<UserData | null>;
  register: (email: string, password?: string, name?: string) => Promise<UserData | null>;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  updateProgress: (xpGained: number) => Promise<void>;
  claimDailyBonus: () => Promise<boolean>;
  setAssessmentLevel: (level: string, score: number) => Promise<void>;
  updateProfile: (name: string, avatar: string) => Promise<void>;
  setLearningLanguage: (langId: string) => Promise<void>;
  loginWithGoogle: (email: string, name?: string) => Promise<UserData | null>;
  completeModule: (moduleId: string) => Promise<{ leveledUp: boolean; newTier: string } | null>;
};

const STORAGE_KEYS = {
  email: 'userEmail',
  name: 'userName',
  avatar: 'userAvatar',
  lang: 'learningLanguage',
  xp: 'localXp',
  streak: 'localStreak',
  lastLoginDate: 'localLastLoginDate',
  level: 'localLevel',
  completed: 'localCompletedModules',
  lastBonusDate: 'localLastBonusDate',
  pendingProfileSync: 'localPendingProfileSync',
  pendingLangSync: 'localPendingLangSync',
};

function utcDayNumber(date: Date): number {
  return Math.floor(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / 86_400_000);
}

function computeLocalStreak(savedStreak: number, savedLastLogin: string | null, now = new Date()): number {
  const safeStreak = Math.max(0, savedStreak || 0);
  if (!savedLastLogin) return Math.max(1, safeStreak || 1);
  const last = new Date(savedLastLogin);
  if (Number.isNaN(last.getTime())) return Math.max(1, safeStreak || 1);
  const diffDays = utcDayNumber(now) - utcDayNumber(last);
  if (diffDays <= 0) return Math.max(1, safeStreak);
  if (diffDays === 1) return safeStreak + 1;
  return 1;
}

const AuthContext = createContext<AuthContextType | null>(null);

async function buildOfflineUser(email: string, fallbackName?: string): Promise<UserData> {
  const [lang, savedName, savedAvatar, xpStr, streakStr, lastLoginStr, level, completedStr] = await Promise.all([
    AsyncStorage.getItem(STORAGE_KEYS.lang),
    AsyncStorage.getItem(STORAGE_KEYS.name),
    AsyncStorage.getItem(STORAGE_KEYS.avatar),
    AsyncStorage.getItem(STORAGE_KEYS.xp),
    AsyncStorage.getItem(STORAGE_KEYS.streak),
    AsyncStorage.getItem(STORAGE_KEYS.lastLoginDate),
    AsyncStorage.getItem(STORAGE_KEYS.level),
    AsyncStorage.getItem(STORAGE_KEYS.completed),
  ]);

  let completedModules: string[] = [];
  try {
    const parsed = completedStr ? JSON.parse(completedStr) : [];
    completedModules = Array.isArray(parsed) ? parsed : [];
  } catch {
    completedModules = [];
  }

  const now = new Date();
  const nextStreak = computeLocalStreak(parseInt(streakStr || '0', 10) || 0, lastLoginStr, now);
  await Promise.all([
    AsyncStorage.setItem(STORAGE_KEYS.streak, String(nextStreak)),
    AsyncStorage.setItem(STORAGE_KEYS.lastLoginDate, now.toISOString()),
  ]);

  return {
    id: `local:${email.toLowerCase()}`,
    email: email.toLowerCase(),
    name: fallbackName || savedName || email.split('@')[0] || 'Champion',
    avatar: savedAvatar || 'tiger',
    xp: xpStr ? Math.max(0, parseInt(xpStr, 10) || 0) : 0,
    streak: nextStreak,
    level: level || 'Beginner - Level 1',
    levelProgress: getModuleCompletionPercent(completedModules),
    learningLanguage: lang || 'tamil',
    completedModules,
  };
}

async function persistUserLocally(user: UserData) {
  await Promise.all([
    AsyncStorage.setItem(STORAGE_KEYS.email, user.email),
    AsyncStorage.setItem(STORAGE_KEYS.name, user.name),
    AsyncStorage.setItem(STORAGE_KEYS.avatar, user.avatar),
    AsyncStorage.setItem(STORAGE_KEYS.lang, user.learningLanguage),
    AsyncStorage.setItem(STORAGE_KEYS.xp, String(user.xp)),
    AsyncStorage.setItem(STORAGE_KEYS.streak, String(user.streak)),
    AsyncStorage.setItem(STORAGE_KEYS.lastLoginDate, new Date().toISOString()),
    AsyncStorage.setItem(STORAGE_KEYS.level, user.level),
    AsyncStorage.setItem(STORAGE_KEYS.completed, JSON.stringify(user.completedModules)),
  ]);
}

async function flushPendingSync(serverUser: UserData): Promise<UserData> {
  let latest = serverUser;
  try {
    const pendingProfileRaw = await AsyncStorage.getItem(STORAGE_KEYS.pendingProfileSync);
    if (pendingProfileRaw) {
      const pending = JSON.parse(pendingProfileRaw) as { name?: string; avatar?: string };
      if (pending?.name && pending?.avatar) {
        latest = await apiFetch<UserData>('/update-profile', {
          method: 'POST',
          body: JSON.stringify({ name: pending.name, avatar: pending.avatar }),
        });
        await AsyncStorage.removeItem(STORAGE_KEYS.pendingProfileSync);
      }
    }
  } catch {
    // Keep pending flag so next online reload retries
  }

  try {
    const pendingLang = await AsyncStorage.getItem(STORAGE_KEYS.pendingLangSync);
    if (pendingLang) {
      latest = await apiFetch<UserData>('/update-language', {
        method: 'POST',
        body: JSON.stringify({ learningLanguage: pendingLang }),
      });
      await AsyncStorage.removeItem(STORAGE_KEYS.pendingLangSync);
    }
  } catch {
    // Keep pending flag so next online reload retries
  }

  return latest;
}

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<UserData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    const failsafe = setTimeout(() => {
      if (isMounted) setIsLoading(false);
    }, 6000);

    const loadUser = async () => {
      try {
        const email = await AsyncStorage.getItem(STORAGE_KEYS.email);
        if (!email) return;

        // Wait for Firebase Auth to restore the persisted session so the Bearer JWT is attached
        await waitForAuthReady(3000);

        try {
          const serverUser = await apiFetch<UserData>('/login', { method: 'POST', body: JSON.stringify({}) }, 8000);
          const merged = await flushPendingSync(serverUser);
          await persistUserLocally(merged);
          if (isMounted) setUser(merged);
        } catch {
          const offline = await buildOfflineUser(email);
          if (isMounted) setUser(offline);
        }
      } catch (err) {
        console.warn('Failed to restore user session:', err);
      } finally {
        if (isMounted) {
          clearTimeout(failsafe);
          setIsLoading(false);
        }
      }
    };

    loadUser();
    return () => {
      isMounted = false;
      clearTimeout(failsafe);
    };
  }, []);

  const syncWithServerOrOffline = async (
    endpoint: '/login' | '/register',
    email: string,
    preferredName?: string
  ): Promise<UserData> => {
    try {
      const data = await apiFetch<UserData>(
        endpoint,
        {
          method: 'POST',
          body: JSON.stringify(preferredName ? { name: preferredName } : {}),
        },
        6000
      );
      await persistUserLocally(data);
      setUser(data);
      return data;
    } catch {
      const fallback = await buildOfflineUser(email, preferredName);
      await persistUserLocally(fallback);
      setUser(fallback);
      return fallback;
    }
  };

  const login = async (email: string, password?: string) => {
    setIsLoading(true);
    try {
      if (password) {
        await signInWithEmailFirebase(email, password);
      }
      return await syncWithServerOrOffline('/login', email.trim().toLowerCase());
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (email: string, password?: string, name?: string) => {
    setIsLoading(true);
    try {
      if (password) {
        await signUpWithEmailFirebase(email, password);
      }
      return await syncWithServerOrOffline('/register', email.trim().toLowerCase(), name?.trim());
    } finally {
      setIsLoading(false);
    }
  };

  const loginWithGoogle = async (email: string, name?: string) => {
    setIsLoading(true);
    try {
      const userData = await syncWithServerOrOffline('/login', email.trim().toLowerCase(), name?.trim());
      if (name && userData.name !== name.trim()) {
        try {
          const updated = await apiFetch<UserData>('/update-profile', {
            method: 'POST',
            body: JSON.stringify({ name: name.trim(), avatar: userData.avatar || 'tiger' }),
          });
          await persistUserLocally(updated);
          setUser(updated);
          return updated;
        } catch {
          // Offline mode keeps local name
        }
      }
      return userData;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    await signOutFirebase();
    await Promise.all(Object.values(STORAGE_KEYS).map((key) => AsyncStorage.removeItem(key)));
    setUser(null);
  };

  const deleteAccount = async () => {
    try {
      await apiFetch<{ deleted: boolean }>('/account', { method: 'DELETE' });
    } catch {
      // Clear local data even if server is offline
    }
    await logout();
  };

  const setAssessmentLevel = async (levelTier: string, _score: number) => {
    if (!user) return;
    const nextLocal: UserData = {
      ...user,
      level: `${levelTier} - Level 1`,
      levelProgress: 0,
      completedModules: [],
    };
    setUser(nextLocal);
    await persistUserLocally(nextLocal);

    try {
      const updated = await apiFetch<UserData>('/update-level', {
        method: 'POST',
        body: JSON.stringify({ levelTier }),
      });
      setUser(updated);
      await persistUserLocally(updated);
    } catch {
      // Local state already updated
    }
  };

  const updateProgress = async (xpGained: number) => {
    if (!user) return;
    const safeGain = Math.max(0, Math.min(500, Math.round(xpGained)));
    if (safeGain === 0) return;

    const optimistic: UserData = { ...user, xp: user.xp + safeGain };
    setUser(optimistic);
    await AsyncStorage.setItem(STORAGE_KEYS.xp, String(optimistic.xp));

    try {
      const updated = await apiFetch<ProgressResponse>('/update-progress', {
        method: 'POST',
        body: JSON.stringify({ xpGained: safeGain }),
      });
      setUser(updated);
      await persistUserLocally(updated);
    } catch {
      // Optimistic local state kept for offline continuity
    }
  };

  const claimDailyBonus = async (): Promise<boolean> => {
    if (!user) return false;
    const now = new Date();
    const todayKey = `${now.getUTCFullYear()}-${now.getUTCMonth()}-${now.getUTCDate()}`;
    const lastLocalKey = await AsyncStorage.getItem(STORAGE_KEYS.lastBonusDate);
    if (lastLocalKey === todayKey) return false;

    try {
      const res = await apiFetch<{ awarded: boolean; user: UserData }>('/daily-bonus', {
        method: 'POST',
      });
      await AsyncStorage.setItem(STORAGE_KEYS.lastBonusDate, todayKey);
      if (res.user) {
        setUser(res.user);
        await persistUserLocally(res.user);
      }
      return res.awarded;
    } catch {
      await AsyncStorage.setItem(STORAGE_KEYS.lastBonusDate, todayKey);
      const next = { ...user, xp: user.xp + 10 };
      setUser(next);
      await AsyncStorage.setItem(STORAGE_KEYS.xp, String(next.xp));
      return true;
    }
  };

  const completeModule = async (
    moduleId: string
  ): Promise<{ leveledUp: boolean; newTier: string } | null> => {
    if (!user) return null;

    const normalizedId = moduleId.toLowerCase();
    const currentCompleted = Array.isArray(user.completedModules) ? user.completedModules : [];
    const currentTier = getTierFromLevel(user.level);

    if (currentCompleted.includes(normalizedId)) {
      return { leveledUp: false, newTier: currentTier };
    }

    const nextCompleted = Array.from(new Set([...currentCompleted, normalizedId]));
    const allDone = LEARNING_MODULES.every((m) => nextCompleted.includes(m));
    let nextLevel = user.level;
    let leveledUp = false;
    let resetCompleted = nextCompleted;
    let newTier: string = currentTier;

    if (allDone) {
      const idx = TIER_ORDER.indexOf(currentTier);
      if (idx < TIER_ORDER.length - 1) {
        newTier = TIER_ORDER[idx + 1];
        nextLevel = `${newTier} - Level 1`;
        resetCompleted = [];
        leveledUp = true;
      }
    }

    const xpMap: Record<string, number> = {
      foundations: 20,
      vocabulary: 25,
      communication: 30,
      reading: 40,
      pronunciation: 50,
      assessment: 100,
    };
    const xpGained = xpMap[normalizedId] || 20;

    const optimistic: UserData = {
      ...user,
      xp: user.xp + xpGained,
      level: nextLevel,
      levelProgress: getModuleCompletionPercent(resetCompleted),
      completedModules: resetCompleted,
    };
    setUser(optimistic);
    await persistUserLocally(optimistic);

    try {
      const res = await apiFetch<ProgressResponse>('/update-progress', {
        method: 'POST',
        body: JSON.stringify({ xpGained, completedModule: normalizedId }),
      });
      setUser(res);
      await persistUserLocally(res);
      return {
        leveledUp: Boolean(res.leveledUp),
        newTier: res.newTier || getTierFromLevel(res.level),
      };
    } catch {
      return { leveledUp, newTier };
    }
  };

  const updateProfile = async (name: string, avatar: string) => {
    if (!user) return;
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Display name cannot be empty.');

    const previousUser = user;
    const updatedLocal = { ...user, name: trimmed, avatar };
    setUser(updatedLocal);
    await persistUserLocally(updatedLocal);

    try {
      const updated = await apiFetch<UserData>('/update-profile', {
        method: 'POST',
        body: JSON.stringify({ name: trimmed, avatar }),
      });
      await AsyncStorage.removeItem(STORAGE_KEYS.pendingProfileSync);
      setUser(updated);
      await persistUserLocally(updated);
    } catch (err: any) {
      if (err?.status >= 400 && err?.status < 500) {
        // Revert local state on validation/auth rejection so reload matches reality
        setUser(previousUser);
        await persistUserLocally(previousUser);
        await AsyncStorage.removeItem(STORAGE_KEYS.pendingProfileSync);
        throw err;
      }
      // Network/server waking up: queue pending sync so next reload preserves edits
      await AsyncStorage.setItem(
        STORAGE_KEYS.pendingProfileSync,
        JSON.stringify({ name: trimmed, avatar })
      );
      throw err;
    }
  };

  const setLearningLanguage = async (langId: string) => {
    await AsyncStorage.setItem(STORAGE_KEYS.lang, langId);
    if (!user) return;

    const updatedLocal = { ...user, learningLanguage: langId };
    setUser(updatedLocal);
    await persistUserLocally(updatedLocal);

    try {
      const updated = await apiFetch<UserData>('/update-language', {
        method: 'POST',
        body: JSON.stringify({ learningLanguage: langId }),
      });
      await AsyncStorage.removeItem(STORAGE_KEYS.pendingLangSync);
      setUser(updated);
      await persistUserLocally(updated);
    } catch {
      await AsyncStorage.setItem(STORAGE_KEYS.pendingLangSync, langId);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        login,
        register,
        logout,
        deleteAccount,
        updateProgress,
        claimDailyBonus,
        setAssessmentLevel,
        updateProfile,
        setLearningLanguage,
        loginWithGoogle,
        completeModule,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
