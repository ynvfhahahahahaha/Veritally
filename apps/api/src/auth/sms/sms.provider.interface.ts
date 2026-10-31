/** SMS 服务注入 token */
export const SMS_PROVIDER = 'SMS_PROVIDER';

/**
 * 短信服务抽象：开发用 MockSMSProvider（打控制台），
 * 以后接阿里云/腾讯云短信只需新增实现类替换 DI 注册，业务代码零改动。
 */
export interface SMSProvider {
  sendCode(phone: string, code: string): Promise<void>;
}
