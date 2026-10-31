import { get, post } from './request';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface UserProfile {
  id: string;
  phone: string;
  nickname: string;
  createdAt: string;
}

export interface LoginPayload {
  phone: string;
  password: string;
}

export interface RegisterPayload {
  phone: string;
  code: string;
  password: string;
  nickname: string;
}

export const authApi = {
  sendCode(phone: string): Promise<void> {
    return post<void>('/auth/sms-code', { phone });
  },
  register(payload: RegisterPayload): Promise<AuthTokens> {
    return post<AuthTokens>('/auth/register', payload);
  },
  login(payload: LoginPayload): Promise<AuthTokens> {
    return post<AuthTokens>('/auth/login', payload);
  },
  logout(): Promise<void> {
    return post<void>('/auth/logout');
  },
  profile(): Promise<UserProfile> {
    return get<UserProfile>('/auth/profile');
  },
};
