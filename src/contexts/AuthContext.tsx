"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

const INACTIVITY_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutos

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  signOutAndRedirect: (reason?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  signOutAndRedirect: async () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isSigningOutRef = useRef<boolean>(false);

  const clearClientSessionStorage = () => {
    if (typeof window === "undefined") return;
    sessionStorage.removeItem("escuela_user_role");
    sessionStorage.removeItem("escuela_user_name");
    sessionStorage.removeItem("escuela_user_email");
    localStorage.removeItem("escuela_user_role");
    localStorage.removeItem("escuela_user_name");
    localStorage.removeItem("escuela_user_email");
  };

  const signOutAndRedirect = useCallback(
    async (reason?: string) => {
      if (isSigningOutRef.current) return;
      isSigningOutRef.current = true;
      try {
        await supabase.auth.signOut();
      } catch {
        // ignore
      } finally {
        clearClientSessionStorage();
        setUser(null);
        const target = reason
          ? `/login?reason=${encodeURIComponent(reason)}`
          : "/login";
        router.replace(target);
        setTimeout(() => {
          isSigningOutRef.current = false;
        }, 1000);
      }
    },
    [router]
  );

  // Sincronizar sesión activa de Supabase
  useEffect(() => {
    let mounted = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        setUser(data?.session?.user || null);
        setLoading(false);
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });

    const { data: subscription } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (!mounted) return;
        setUser(session?.user || null);
        setLoading(false);
      }
    );

    return () => {
      mounted = false;
      subscription?.subscription?.unsubscribe();
    };
  }, []);

  // Temporizador de inactividad de 10 minutos cuando hay sesión activa
  useEffect(() => {
    if (!user) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    const resetTimer = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        signOutAndRedirect("inactivity");
      }, INACTIVITY_TIMEOUT_MS);
    };

    resetTimer();

    const events: (keyof WindowEventMap)[] = [
      "mousemove",
      "keydown",
      "touchstart",
      "click",
    ];
    events.forEach((ev) => {
      window.addEventListener(
        ev,
        resetTimer,
        ev === "touchstart" ? { passive: true } : undefined
      );
    });

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [user, signOutAndRedirect]);

  return (
    <AuthContext.Provider value={{ user, loading, signOutAndRedirect }}>
      {children}
    </AuthContext.Provider>
  );
}
