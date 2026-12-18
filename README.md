# 簿主（Constratra）

面向抖音 / 小红书 / 视频号中小带货博主的商单台账 SaaS。

核心闭环：记收支流水 → 绑定笔记/直播 → 收支归因 → 利润复盘；差异化功能：样品置换台账。

当前进度：MVP 阶段1 —— 登录注册 → 笔记&直播管理 → 收支流水台账 → 工作台首页。

## 技术栈（save-exact 锁定版本）

| 层 | 选型 |
|---|---|
| 运行时 | Node v24.21.0（engines ≥24）、pnpm 12.15.0 |
| 语言 | TypeScript 6.0.3 |
| 前端 | Vue 3.5.44、Vue Router 5.4.0、Pinia 4.1.0、Element Plus 2.14.7、axios 1.21.0、dayjs 1.11.23；Vite 8.3.5、@vitejs/plugin-vue 6.0.10、vue-tsc 3.3.13 |
| 后端 | NestJS 12.3.2（common/core/platform-express/config/jwt/passport/swagger）、passport-jwt 4.0.1、bcrypt 6.0.0、ioredis 6.0.0、class-validator 0.15.1、class-transformer 0.5.1 |
| 数据库 | PostgreSQL 16（docker: postgres:16-alpine）、Prisma 7.10.1 + @prisma/adapter-pg 7.10.1 + pg 8.23.1 |
| 缓存 | Redis 7（docker: redis:7-alpine）—— 验证码存储 + 登录限流 |
| 测试 | Vitest 5.0.5（api / web 统一） |
| 代码质量 | ESLint 10.13.0、Prettier 3.9.10 |
| 容器 | Docker Desktop + Docker Compose |

## 快速开始

前置：Node ≥ 24、pnpm 12、Docker Desktop。

```bash
pnpm install
cp apps/api/.env.example apps/api/.env   # 首次
docker compose up -d --wait              # 起 Postgres + Redis
pnpm db:generate && pnpm db:migrate      # 首次 / schema 变更后
pnpm dev                                 # web :5173 + api :3000
```

## 本地服务地址

| 服务 | 地址 / 路径 | 说明 |
|---|---|---|
| 前端 Web | http://localhost:5173 | Vite dev server；`/api` 代理到 :3000 |
| 后端 API | http://localhost:3000/api | NestJS；全局前缀 `/api` |
| Swagger 文档 | http://localhost:3000/api/docs | |
| PostgreSQL | `localhost:5432` | 库名/用户/密码均为 `constratra`；容器 `constratra-postgres` |
| Redis | `localhost:6379` | 容器 `constratra-redis`，无密码 |
| Prisma Studio | http://localhost:51212 | 执行 `pnpm db:studio` 后打开（Prisma 7 默认端口，可用 `--port` 改） |
| 前端主要页面 | `/login` `/register` `/dashboard` `/contents` `/transactions` `/terms` `/privacy` | 登录/注册共用 AuthView |

- 环境变量：`apps/api/.env`（dotenv 按包目录加载，根目录 .env 不会生效）
- Prisma schema：`apps/api/prisma/schema.prisma`；迁移在 `apps/api/prisma/migrations/`
- Docker 数据卷：`postgres_data` / `redis_data`（清库重建用 `docker compose down -v`）

## 查看 Redis 缓存

```bash
docker exec -it constratra-redis redis-cli            # 进入交互式客户端
docker exec -it constratra-redis redis-cli KEYS '*'   # 一行列出所有 key
```

| 命令 | 说明 |
|---|---|
| `KEYS *` | 列出所有 key（仅本地开发用；数据多时用 `SCAN`） |
| `SCAN 0 MATCH sms:* COUNT 100` | 按前缀扫描，不阻塞 |
| `GET sms:code:13800138000` | 查看验证码 |
| `TTL sms:code:13800138000` | 剩余过期秒数 |
| `DEL sms:code:13800138000` | 删除指定 key |
| `INFO keyspace` | 各 db 的 key 数量 |
| `FLUSHDB` | 清空当前 db（谨慎） |

当前业务 key：

| Key | 内容 | TTL |
|---|---|---|
| `sms:code:<phone>` | 注册/登录验证码 | 5 分钟 |
| `sms:cooldown:<phone>` | 重发冷却标记 | 60 秒 |
| `login:fail:<phone>` | 登录失败次数（5 次锁定） | 15 分钟 |

也可用 GUI：RedisInsight 桌面版或 VS Code 的 Redis 扩展，连 `localhost:6379` 即可。

## 常用命令（根目录执行）

| 命令 | 说明 |
|---|---|
| `pnpm dev` | 双端开发：api :3000（nest watch）+ web :5173（vite） |
| `pnpm build` / `pnpm lint` / `pnpm typecheck` / `pnpm test` | 全仓构建 / 检查 / 测试 / 单测 |
| `pnpm --filter @constratra/api <script>` | 单包执行（web/shared 同理） |
| `docker compose up -d --wait` | 起 Postgres + Redis 并等待健康 |
| `pnpm db:generate` / `pnpm db:migrate` / `pnpm db:studio` | Prisma 客户端生成 / 迁移 / 可视化 |
| `pnpm db:seed` | 跑种子（`prisma/seed.ts` 尚未创建） |
| `pnpm format` | Prettier 全仓格式化 |

## 目录结构

```
apps/web            Vue 3 前端（Vite）
apps/api            NestJS 后端
packages/shared     共享 TS 枚举/类型（编译到 dist，前后端经 @constratra/shared 引用）
docs                项目文档
```

## 架构要点

- **Monorepo**：pnpm workspace —— `apps/web`、`apps/api`、`packages/shared`
- **Prisma 7 特殊架构**（与 6.x 完全不同）：schema 的 datasource **不写 url**；Migrate 连接在 `apps/api/prisma.config.ts`；运行时 `PrismaService` 用 `new PrismaClient({ adapter: new PrismaPg({ connectionString }) })`；client 生成到 `src/generated/prisma`（勿手改，勿提交）
- **API 约定**：全局前缀 `/api`；统一响应 `{ code, message, data }`（code 0 成功，失败 code 用 HTTP 状态码）；Swagger 在 `/api/docs`
- **认证**：双 JWT（access 7 天 + refresh 30 天），refresh 哈希存 User 表可撤销；passport-jwt
- **TS 配置**：api/shared 用 `module/moduleResolution: nodenext`；web 用 bundler 且无 baseUrl（TS 6 弃用）
- **开发期**：容器只跑基础设施，web/api 跑宿主机；Windows 下不在容器内跑 dev server（bind mount 慢）

## 开发约定

- **多租户**：所有业务数据按 `userId` 隔离，所有查询强制按 userId 过滤（红线）
- **枚举**：DB 层存 String + 代码层 TS enum 校验（新增枚举零迁移）
- **金额**：`amount` 记实际到手/实付金额，`feePoint` 仅记录不参与统计；一律 Prisma `Decimal(10,2)`，禁止 float
- **时区**：存 UTC，展示东八区
- **MVP 边界**：第一期只做 MVP 闭环，功能范围与禁做清单见 `CLAUDE.md`

## 已知坑（新同学注意）

- TS 6 + NestJS 12 + reflect-metadata 0.2.x：需要 `main.ts` 里的 `Reflect.metadata` 桥接 polyfill，否则 DTO 校验失效
- NestJS 装饰器参数上的 DTO 必须**值导入**（不能 `import type`），且 tsconfig 不能开 `isolatedModules`，否则 `design:paramtypes` 元数据丢失
- NestJS 12 为纯 ESM，api 包需 `"type": "module"` + 相对 import 带 `.js` 后缀；测试用 Vitest 而非 jest
- 详细踩坑记录见 `CLAUDE.md` 工作日志

## 接口流程图
-- 发送验证码接口 ：POST /api/auth/send-code，输入手机号，返回成功失败
-- 注册接口 ：POST /api/auth/register，输入手机号、验证码、密码、昵称，返回 access token 和 refresh token
