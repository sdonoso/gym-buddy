import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { io } from 'socket.io-client';
import { api, getToken, setToken, type Presence, type User } from './api';
import { useT } from './i18n';

// ---------- Auth ----------
interface AuthCtx {
  user: User | null;
  loading: boolean;
  signIn: (token: string, user: User) => void;
  signOut: () => void;
  /** Replace the signed-in user (after a profile change), optionally with a fresh token. */
  updateUser: (user: User, token?: string) => void;
}
const AuthContext = createContext<AuthCtx>(null!);
export const useAuth = () => useContext(AuthContext);

const USER_KEY = 'gymbuddy.user';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!getToken());
  const { setChoice } = useT();

  // The language saved on the account wins over this device's setting.
  const apply = useCallback(
    (u: User) => {
      setUser(u);
      if (u.language) setChoice(u.language);
    },
    [setChoice],
  );

  // Only a rejected token signs you out (handled in api.ts on 401). If the server can't be
  // reached (bad signal at the gym, server restarting), keep the last known user and retry.
  useEffect(() => {
    if (!getToken()) return;
    let timer: ReturnType<typeof setTimeout>;
    let cancelled = false;
    const load = (wait: number) =>
      api.me().then(
        (r) => {
          if (cancelled) return;
          localStorage.setItem(USER_KEY, JSON.stringify(r.user));
          apply(r.user);
          setLoading(false);
        },
        () => {
          if (cancelled) return;
          const cached = localStorage.getItem(USER_KEY);
          if (cached) apply(JSON.parse(cached) as User);
          setLoading(false);
          timer = setTimeout(() => load(Math.min(wait * 2, 30_000)), wait);
        },
      );
    load(2000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [apply]);

  const value = useMemo<AuthCtx>(
    () => ({
      user,
      loading,
      signIn: (token, u) => {
        setToken(token);
        localStorage.setItem(USER_KEY, JSON.stringify(u));
        apply(u);
      },
      signOut: () => {
        setToken(null);
        localStorage.removeItem(USER_KEY);
        setUser(null);
      },
      updateUser: (u, token) => {
        if (token) setToken(token);
        localStorage.setItem(USER_KEY, JSON.stringify(u));
        apply(u);
      },
    }),
    [user, loading, apply],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// ---------- Live presence of crew-mates (Socket.IO) ----------
interface LiveCtx {
  /** Everyone currently training in my crews (keyed by userId). Includes me. */
  presence: Record<number, Presence>;
  connected: boolean;
  /** Bumped when crew membership changes so screens can refetch. */
  crewVersion: number;
  /** Bumped when MY workout changes (e.g. from another of my devices). */
  selfVersion: number;
  refresh: () => void;
}
const LiveContext = createContext<LiveCtx>({
  presence: {},
  connected: false,
  crewVersion: 0,
  selfVersion: 0,
  refresh: () => {},
});
export const useLive = () => useContext(LiveContext);

export function LiveProvider({ children }: { children: ReactNode }) {
  const userId = useAuth().user?.id;
  const [presence, setPresence] = useState<Record<number, Presence>>({});
  const [connected, setConnected] = useState(false);
  const [crewVersion, setCrewVersion] = useState(0);
  const [selfVersion, setSelfVersion] = useState(0);

  const refresh = useCallback(() => {
    api
      .presence()
      .then((list) => setPresence(Object.fromEntries(list.map((p) => [p.userId, p]))))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!userId) return;
    const socket = io({ auth: { token: getToken() } });
    socket.on('connect', () => {
      setConnected(true);
      refresh(); // resync after (re)connect
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('presence', ({ userId: who, presence: p }: { userId: number; presence: Presence | null }) => {
      if (who === userId) setSelfVersion((v) => v + 1);
      setPresence((prev) => {
        const next = { ...prev };
        if (p) next[who] = p;
        else delete next[who];
        return next;
      });
    });
    socket.on('crew:changed', () => {
      setCrewVersion((v) => v + 1);
      refresh();
    });
    return () => {
      socket.disconnect();
    };
  }, [userId, refresh]);

  return (
    <LiveContext.Provider value={{ presence, connected, crewVersion, selfVersion, refresh }}>
      {children}
    </LiveContext.Provider>
  );
}

// ---------- Small hooks ----------
/** Re-renders every `ms` — used by timers (they compute from timestamps, so they stay accurate after sleep). */
export function useTick(ms = 1000, enabled = true) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [ms, enabled]);
}

/** False while the phone has no network connection. */
export function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}
