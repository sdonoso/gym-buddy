import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { io } from 'socket.io-client';
import { api, getToken, setToken, type Presence, type User } from './api';

// ---------- Auth ----------
interface AuthCtx {
  user: User | null;
  loading: boolean;
  signIn: (token: string, user: User) => void;
  signOut: () => void;
}
const AuthContext = createContext<AuthCtx>(null!);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!getToken());

  useEffect(() => {
    if (!getToken()) return;
    api
      .me()
      .then((r) => setUser(r.user))
      .catch(() => setToken(null))
      .finally(() => setLoading(false));
  }, []);

  const value = useMemo<AuthCtx>(
    () => ({
      user,
      loading,
      signIn: (token, u) => {
        setToken(token);
        setUser(u);
      },
      signOut: () => {
        setToken(null);
        setUser(null);
      },
    }),
    [user, loading],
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
  const { user } = useAuth();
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
    if (!user) return;
    const socket = io({ auth: { token: getToken() } });
    socket.on('connect', () => {
      setConnected(true);
      refresh(); // resync after (re)connect
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('presence', ({ userId, presence: p }: { userId: number; presence: Presence | null }) => {
      if (userId === user.id) setSelfVersion((v) => v + 1);
      setPresence((prev) => {
        const next = { ...prev };
        if (p) next[userId] = p;
        else delete next[userId];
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
  }, [user, refresh]);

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
