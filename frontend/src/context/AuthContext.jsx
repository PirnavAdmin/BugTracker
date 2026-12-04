import { createContext, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  AUTH_SESSION_CLEARED_EVENT,
  clearStoredSession,
  readStoredSession,
  writeStoredSession,
} from "@/lib/session";
import { fetchCurrentUser } from "@/lib/api";
import { getDashboardPathByRole } from "@/lib/roles";
import { disconnectChatSocket } from "@/lib/socket";
import { useChatStore } from "@/lib/chatStore";
import { clearAccountNavigation, clearAccountQueries } from "@/lib/auth-navigation";

export const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [session, setSession] = useState(() => readStoredSession());
  const sessionRef = useRef(session);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const resetAccountState = useCallback(() => {
    disconnectChatSocket();
    useChatStore.getState().setCurrentUserId("");
    clearAccountQueries(queryClient);
    clearAccountNavigation();
  }, [queryClient]);

  const setAuthSession = useCallback((value, options = {}) => {
    const previous = sessionRef.current;
    const isNewSession = options.freshLogin || previous?.token !== value?.token ||
      previous?.user?._id !== value?.user?._id || previous?.user?.workspaceId !== value?.user?.workspaceId;
    sessionRef.current = value;
    if (isNewSession) resetAccountState();
    try {
      localStorage.setItem("curecode-theme", "light");
      window.dispatchEvent(new Event("curecode_auth_login"));
    } catch {
      // ignore
    }
    setSession(value);
    writeStoredSession(value, options);
  }, [resetAccountState]);

  const logout = useCallback(() => {
    try {
      localStorage.setItem("curecode-theme", "light");
    } catch {
      // ignore
    }
    sessionRef.current = null;
    resetAccountState();
    setSession(null);
    clearStoredSession();
    navigate("/login", { replace: true, state: null });
  }, [navigate, resetAccountState]);

  useEffect(() => {
    const handleSessionCleared = () => {
      if (!sessionRef.current?.token) return;
      sessionRef.current = null;
      resetAccountState();
      setSession(null);
      navigate("/login", { replace: true, state: null });
    };

    window.addEventListener(AUTH_SESSION_CLEARED_EVENT, handleSessionCleared);

    return () => {
      window.removeEventListener(AUTH_SESSION_CLEARED_EVENT, handleSessionCleared);
    };
  }, [navigate, resetAccountState]);

  const sessionToken = session?.token;
  const { data: currentUser } = useQuery({
    queryKey: ["auth", "current-user", sessionToken],
    queryFn: fetchCurrentUser,
    enabled: Boolean(session?.token),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  useEffect(() => {
    if (!currentUser?._id || sessionRef.current?.token !== sessionToken) {
      return;
    }

    setSession((currentSession) => {
      if (!currentSession?.token || currentSession.token !== sessionToken ||
          (currentSession.user?._id && String(currentSession.user._id) !== String(currentUser._id))) {
        return currentSession;
      }

      const nextUser = {
        ...currentSession.user,
        ...currentUser,
      };
      const userChanged =
        JSON.stringify(currentSession.user || {}) !== JSON.stringify(nextUser);

      if (!userChanged) {
        return currentSession;
      }

      const nextSession = {
        ...currentSession,
        user: nextUser,
      };

      sessionRef.current = nextSession;
      writeStoredSession(nextSession, {
        rememberMe: nextSession.rememberMe,
      });

      return nextSession;
    });
  }, [currentUser, sessionToken]);

  const value = useMemo(
    () => ({
      token: session?.token || null,
      user: session?.user || null,
      role: session?.user?.role || null,
      dashboardPath: getDashboardPathByRole(session?.user?.role),
      isAuthenticated: Boolean(session?.token),
      rememberMe: Boolean(session?.rememberMe),
      setAuthSession,
      logout,
    }),
    [session, setAuthSession, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
