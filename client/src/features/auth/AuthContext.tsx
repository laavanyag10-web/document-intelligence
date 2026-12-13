import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import {
  clearTokens,
  getAccessToken,
  httpClient,
  registerAuthFailureHandler,
  storeTokens
} from "../../api/httpClient";
import { AuthTokensDto, PublicUserDto } from "../../types/api";

interface AuthContextValue {
  user: PublicUserDto | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUserDto | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(getAccessToken()));

  const logout = useCallback(() => {
    clearTokens();
    setUser(null);
  }, []);

  useEffect(() => {
    registerAuthFailureHandler(logout);
  }, [logout]);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    httpClient
      .get<{ user: PublicUserDto }>("/api/auth/me")
      .then((res) => {
        if (!cancelled) {
          setUser(res.data.user);
        }
      })
      .catch(() => {
        if (!cancelled) {
          clearTokens();
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await httpClient.post<AuthTokensDto>("/api/auth/login", { email, password });
    storeTokens(res.data.accessToken, res.data.refreshToken);
    setUser(res.data.user);
  }, []);

  return (
    <AuthContext.Provider value={{ user, isLoading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
