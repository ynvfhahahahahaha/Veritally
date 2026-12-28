/**
 * @constratra/shared
 * 前后端共享的类型与枚举统一放这里。
 * 约定：枚举一律 DB 存 String（值即枚举值本身），代码层用这里的 TS 枚举校验。
 */
export const SHARED_PACKAGE_NAME = '@constratra/shared';
export const SHARED_PACKAGE_VERSION = '0.1.0';

export * from './enums/order.enum.js';
export * from './enums/sample.enum.js';
export * from './enums/contents.enum.js';
