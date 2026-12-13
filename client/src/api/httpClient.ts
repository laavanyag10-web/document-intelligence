import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";
import { AuthTokensDto } from "../types/api";

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";

const ACCESS_TOKEN_KEY = "docintel.accessToken";
const REFRESH_TOKEN_KEY = "docintel.refreshToken";

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function storeTokens(accessToken: string, refreshToken: string): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
}

export function clearTokens(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
}

export const httpClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000
});

let refreshPromise: Promise<string | null> | null = null;
let onAuthFailureCallback: (() => void) | null = null;

export function registerAuthFailureHandler(handler: () => void): void {
  onAuthFailureCallback = handler;
}

async function performTokenRefresh(): Promise<string | null> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) {
    return null;
  }

  try {
    const res = await axios.post<AuthTokensDto>(
      `${API_BASE_URL}/api/auth/refresh`,
      { refreshToken },
      { timeout: 15000 }
    );
    storeTokens(res.data.accessToken, res.data.refreshToken);
    return res.data.accessToken;
  } catch {
    clearTokens();
    return null;
  }
}

httpClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

httpClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as RetryableRequestConfig | undefined;
    const isAuthRoute =
      original?.url?.includes("/api/auth/login") ||
      original?.url?.includes("/api/auth/refresh");

    if (error.response?.status === 401 && original && !original._retry && !isAuthRoute) {
      original._retry = true;
      if (!refreshPromise) {
        refreshPromise = performTokenRefresh().finally(() => {
          refreshPromise = null;
        });
      }

      const newAccessToken = await refreshPromise;
      if (newAccessToken) {
        original.headers.Authorization = `Bearer ${newAccessToken}`;
        return httpClient(original);
      }

      if (onAuthFailureCallback) {
        onAuthFailureCallback();
      }
    }

    return Promise.reject(error);
  }
);

export function extractErrorMessage(err: unknown, fallback = "Request failed"): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { error?: string; details?: Array<{ message?: string }> } | undefined;
    if (data?.details && data.details.length > 0 && data.details[0]?.message) {
      return `${data.error || fallback}: ${data.details[0].message}`;
    }
    if (data?.error) {
      return data.error;
    }
    if (err.message) {
      return err.message;
    }
  }
  if (err instanceof Error) {
    return err.message;
  }
  return fallback;
}
