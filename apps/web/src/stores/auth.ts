import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { authApi } from '@/api/auth';
import type { AuthTokens, LoginPayload, RegisterPayload, UserProfile } from '@/api/auth';
import { clearTokens, getAccessToken, setTokens } from '@/utils/token';

export const useAuthStore = defineStore('auth', () => {
  // token 真实存储在 localStorage（utils/token.ts），这里只做响应式镜像
  const accessToken = ref<string | null>(getAccessToken());
  const user = ref<UserProfile | null>(null);

  const isLoggedIn = computed(() => Boolean(accessToken.value));
  const nickname = computed(() => user.value?.nickname ?? '');
  const phone = computed(() => user.value?.phone ?? '');

  function applyTokens(tokens: AuthTokens): void {
    setTokens(tokens.accessToken, tokens.refreshToken);
    accessToken.value = tokens.accessToken;
  }

  async function login(payload: LoginPayload): Promise<void> {
    applyTokens(await authApi.login(payload));
    await fetchProfile();
  }

  async function register(payload: RegisterPayload): Promise<void> {
    applyTokens(await authApi.register(payload));
    await fetchProfile();
  }

  async function fetchProfile(): Promise<void> {
    if (!accessToken.value) return;
    user.value = await authApi.profile();
  }

  async function logout(): Promise<void> {
    try {
      await authApi.logout();
    } finally {
      clearTokens();
      accessToken.value = null;
      user.value = null;
    }
  }

  return {
    accessToken,
    user,
    isLoggedIn,
    nickname,
    phone,
    login,
    register,
    fetchProfile,
    logout,
  };
});
