/** Auth 相关阈值与 Redis key 约定，集中管理 */
export const AUTH_CONSTANTS = {
  /** 开发环境固定验证码（Mock SMS 阶段使用） */
  MOCK_CODE: '123456',
  /** 验证码有效期（秒） */
  SMS_CODE_TTL_SECONDS: 300,
  /** 验证码重发冷却（秒） */
  SMS_COOLDOWN_SECONDS: 60,
  /** 登录连续失败次数上限 */
  LOGIN_FAIL_LIMIT: 5,
  /** 触发限流后的锁定时长（秒） */
  LOGIN_FAIL_TTL_SECONDS: 900,
  ACCESS_TOKEN_EXPIRES_IN: '7d',
  REFRESH_TOKEN_EXPIRES_IN: '30d',
  REDIS_KEYS: {
    smsCode: (phone: string): string => `sms:code:${phone}`,
    smsCooldown: (phone: string): string => `sms:cooldown:${phone}`,
    loginFail: (phone: string): string => `login:fail:${phone}`,
  },
} as const;
