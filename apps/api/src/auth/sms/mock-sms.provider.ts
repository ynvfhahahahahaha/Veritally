import { Injectable, Logger } from '@nestjs/common';
import { SMSProvider } from './sms.provider.interface.js';

/** 开发环境 Mock：验证码打印到后端控制台，不真正发送短信 */
@Injectable()
export class MockSMSProvider implements SMSProvider {
  private readonly logger = new Logger(MockSMSProvider.name);

  sendCode(phone: string, code: string): Promise<void> {
    this.logger.log(`[MOCK SMS] 向 ${phone} 发送验证码: ${code}`);
    return Promise.resolve();
  }
}
