# 接口手动测试指南

## 前置条件

1. 项目根目录跑 `pnpm dev`（api :3000 + web :5173）
2. Postgres / Redis 容器运行中：`docker compose up -d --wait`
3. 测试入口：http://localhost:3000/api/docs （Swagger UI）

## 通用约定

- 注册验证码固定为 **`123456`**，发送后打印在后端终端（`[MOCK SMS]` 日志行）
- 同一手机号发码有 **60 秒冷却**，连续发会报"发送过于频繁"（预期行为）
- 注册成功后返回 `accessToken`（7 天）与 `refreshToken`（30 天）
- 测受保护接口（profile / logout）：Swagger 右上角 **Authorize** 粘贴 accessToken
- 登录连续错 **5 次密码锁 15 分钟**；锁了可清 Redis：`docker exec constratra-redis redis-cli del login:fail:<手机号>`
- 统一响应格式 `{ code, message, data }`：code 0 成功，失败 code 为 HTTP 状态码

## 测试账号（数据库已有）

| 手机号 | 密码 | 备注 |
|---|---|---|
| 13800138000 | abc12345 | 开发验证用账号 |
| 13900139000 | test123456 | 手动测试账号（若已注册） |

> 已有账号可直接登录（login），不需要发验证码；新账号注册需先对其发码。

## 接口测试数据

### ① 发验证码 — POST /api/auth/sms-code

```json
{ "phone": "13700137000" }
```

预期：`code: 0`；后端终端打印 `[MOCK SMS] ... 123456`。

### ② 注册 — POST /api/auth/register

```json
{
  "phone": "13700137000",
  "code": "123456",
  "password": "test123456",
  "nickname": "测试博主"
}
```

预期：`code: 0`，data 含 accessToken / refreshToken。

### ③ 登录 — POST /api/auth/login

```json
{
  "phone": "13700137000",
  "password": "test123456"
}
```

预期：`code: 0`，data 含双 token。

### ④ 刷新 token — POST /api/auth/refresh

```json
{ "refreshToken": "<粘贴注册/登录响应里的 refreshToken>" }
```

预期：`code: 0`，返回新的双 token。

### ⑤ 当前用户 — GET /api/auth/profile

无 body。先 Authorize 粘贴 accessToken。

预期：`code: 0`，data 为 `{ id, phone, nickname, createdAt }`。

### ⑥ 退出登录 — POST /api/auth/logout

无 body。先 Authorize。执行后该账号的 refreshToken 失效（再调 refresh 应 401）。

预期：`code: 0`。

## 校验反例（预期全部 400）

| 数据 | 预期 message |
|---|---|
| `{ "phone": "123" }`（发码） | 手机号格式不正确 |
| `{ }`（发码） | 手机号不能为空 |
| `{ "phone": "13700137001", "code": "000000", "password": "test123456", "nickname": "x" }`（注册） | 验证码错误或已过期 |
| `{ "phone": "13700137000", "password": "short" }`（登录） | 密码长度需为 6-32 位 |
| `{ "refreshToken": "not-a-jwt" }`（刷新） | refreshToken 格式不正确 |
