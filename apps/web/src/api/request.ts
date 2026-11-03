import axios from 'axios';
import type { AxiosError, AxiosRequestConfig, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { clearTokens, getAccessToken, getRefreshToken, setTokens } from '@/utils/token';

/** 后端统一响应格式：code 0 成功，失败 code 为 HTTP 状态码 */
export interface ApiResponse<T> {
  code: number;
  message: string;
  data: T;
}

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

interface RetryConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

const request = axios.create({
  baseURL: '/api',
  timeout: 15_000,
});

request.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: Promise<string> | null = null;

/** 并发 401 只触发一次刷新，其余请求复用同一个 Promise */
function refreshAccessToken(): Promise<string> {
  if (!refreshPromise) {
    const refreshToken = getRefreshToken();
    if (!refreshToken) {
      return Promise.reject(new Error('未登录'));
    }
    // 裸 axios：绕开本实例的拦截器，避免刷新失败时递归
    refreshPromise = axios
      .post<ApiResponse<AuthTokens>>('/api/auth/refresh', { refreshToken })
      .then(({ data }) => {
        setTokens(data.data.accessToken, data.data.refreshToken);
        return data.data.accessToken;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

request.interceptors.response.use(
  // 成功：直接解包 data 字段。
  // 拦截器契约要求返回 AxiosResponse，此处返回解包后的数据是设计使然，
  // 下游 get/post 等包装函数的泛型才是真实出参类型，用断言绕开 axios 的类型约束。
  (response) => (response.data as ApiResponse<unknown>).data as unknown as AxiosResponse,
  async (error: AxiosError<ApiResponse<unknown>>) => {
    const config = error.config as RetryConfig | undefined;
    const url = config?.url ?? '';
    const shouldRefresh =
      error.response?.status === 401 &&
      config !== undefined &&
      !config._retry &&
      !url.includes('/auth/login') &&
      !url.includes('/auth/refresh');

    if (shouldRefresh) {
      config._retry = true;
      try {
        const token = await refreshAccessToken();
        config.headers.Authorization = `Bearer ${token}`;
        return request(config);
      } catch {
        clearTokens();
        if (window.location.pathname !== '/login') {
          window.location.assign(`/login?redirect=${encodeURIComponent(window.location.pathname)}`);
        }
        return Promise.reject(new Error('登录已过期，请重新登录'));
      }
    }

    const message = error.response?.data?.message ?? error.message ?? '网络异常，请稍后重试';
    return Promise.reject(new Error(message));
  },
);

// 响应拦截器已解包 data，这里用泛型函数修正返回类型
export function get<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  return request.get(url, config) as unknown as Promise<T>;
}

export function post<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
  return request.post(url, data, config) as unknown as Promise<T>;
}

export function put<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
  return request.put(url, data, config) as unknown as Promise<T>;
}

export function patch<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
  return request.patch(url, data, config) as unknown as Promise<T>;
}

export function del<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  return request.delete(url, config) as unknown as Promise<T>;
}
