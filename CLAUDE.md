# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 硬性工作规则

1. 本文件 CLAUDE.md 同时作为项目工作日志；
2. 每完成一个阶段、做出重要技术决策、踩坑、变更方案，**立刻追加记录到本文件末尾**；
3. 记录格式：【时间】+ 事项 + 结论/方案 + 待办；
4. 不要覆盖原有内容，只追加；
5. 每次输出之前先检查：本次有没有需要写入日志的内容，有就先写文件，再给我回复；
6. 不要把细碎无意义对话写进来，只记：架构决策、选型、报错解决方案、重要变更、遗留风险、待做任务。
7.【成本控制规则】不要自动循环curl、反复调用接口自测；修复代码后停止，交给我手动测试，减少shell调用和日志读取。
【最重要：成本控制｜AI行为约束，用来省token】

## 下面这条是重中之重，防止自动循环炸token
1. 默认关闭全自动循环测试。**除非我单独说【自动测试】，否则：写完代码就停止，不要自动执行curl、不要反复调用接口、不要循环重启服务验证**
2. Shell 执行限制：
   - 不主动、不连续跑 curl 接口自动化闭环测试
   - 不主动反复查看redis、kill端口、循环等待服务启动
   - 只有我明确指令，才执行shell命令
3. 读文件策略：
   - 优先只读取报错栈指向的文件，不要一次性批量读取整个项目一堆无关文件
   - 长日志、长报错：只提取关键报错行，不要把整段几百行日志全部放进上下文
4. 思考策略：
   - 先定位根因，再改代码；禁止盲目试错式修改（改一处、碰运气式调试）
   - 在定位问题的时候，不要去找其他文件，就找对应链路上的问题。
   - 同一个bug，如果连续2次修复尝试还失败，**主动停下来，向我输出根因猜想，等待我下一步指令，不要继续重试**
5. 输出规范：
   - 修改代码优先给出最小改动，不要大范围重构无关代码
   - 不要输出冗余解释，只写：根因 + 修改点 + 修改后代码
   - 不需要额外美化注释，业务注释够用即可
## 项目概述

- **产品**：Constratra（簿主）——面向抖音/小红书/视频号中小带货博主的台账 SaaS。核心闭环：记收支流水 → 绑定笔记/直播 → 收支归因 → 利润复盘；差异化功能：样品置换台账。目标商业化赚钱
- **产品意图（用户定）**：第一期只做 MVP，先跑通业务闭环。所有功能开发以 MVP 范围为界，禁止超出范围自作主张加功能

### MVP 范围（第一期，按顺序实施）

- **阶段1（基础闭环，最高优先）**：登录注册 → 笔记&直播管理 → 收支流水台账（核心）→ 工作台首页（纯数字统计卡片，无图表）
- **阶段2（闭环跑通后）**：作品复盘页（按作品汇总收入/成本/毛利/ROI）→ 样品置换台账 → 个人设置（改密码/昵称）
- **阶段3（体验优化）**：流水 Excel 导出、列表高级筛选、收支趋势折线图、空状态/loading/表单校验完善

### MVP 不开发清单（禁止额外实现）

- AI 对账/分析/复盘（AI 是第二阶段：pgvector + Vercel AI SDK + SSE）
- 对接抖音/小红书开放平台、自动同步订单佣金
- 会员、付费套餐、订单支付
- 子账号、助理、多人协作权限
- 税务、发票、复杂财务总账报表
- 复杂粉丝/流量数据分析
- **多租户约定**：所有业务数据按 `userId` 隔离，所有查询强制按 userId 过滤（红线）
- **枚举约定**：DB 层存 String + 代码层 TS enum 校验（新增枚举零迁移，不改表结构不迁历史数据）
- **金额约定**：`amount` 记实际到手/实付金额，`feePoint` 仅记录不参与统计；金额一律 Prisma `Decimal(10,2)`，禁止 float
- **时区**：存 UTC，展示东八区

## 参考资料

技术栈、常用命令、本地服务地址、目录结构、架构要点、已知坑统一维护在根目录 `README.md`——需要时再读，这里不重复（省 token）。

## 工作日志

【2026-10-28】技术栈定稿：Vue3 + NestJS + PostgreSQL + Prisma + Redis + Docker（前端路线保留 Vue3，不转 Next.js）；AI 功能第二阶段（pgvector + Vercel AI SDK + SSE）；MVP 先搭骨架。待办：按里程碑推进。

【2026-10-28】需求评审拍板：金额记实际到手（feePoint 仅记录）；Redis 第一版做验证码 + 登录限流（看板统计缓存判定为过度设计，直接 SQL 聚合）；双 token（access 7d / refresh 30d）；枚举 DB 存 String + 代码层 enum；"平台扣点 + 手续费"合并为 `feePoint`，补 `settlementPeriod` 字段。待办：阶段2 复盘页先于样品表、阶段3 导出/高级筛选/折线图。

【2026-10-28】项目初始化完成：pnpm 12.15.0 全局安装；全部依赖精确版本（.npmrc save-exact）。踩坑：pnpm 12 默认拦截依赖构建脚本 → 在 pnpm-workspace.yaml 用 `allowBuilds` 白名单放行 bcrypt/prisma/esbuild 等原生依赖。待办：无。

【2026-10-28】踩坑：NestJS 12 生态 peer 要求 TS ≥6 → 全仓 TS 6.0.3；TS 6 弃用 `moduleResolution=node10` 与 `baseUrl` → api/shared 改 nodenext（对齐 NestJS 12 官方模板），web 移除 baseUrl。结论：新项目直接按 NestJS 12 官方模板配置，避免按 Nest 10/11 旧习惯写 tsconfig。待办：无。

【2026-10-28】踩坑：Prisma 7 破坏性变更——schema datasource 不再支持 `url`（报错 P1012）；Migrate 连接移到 prisma.config.ts，运行时需 driver adapter（@prisma/adapter-pg + pg），generator 改为 `prisma-client` 并生成 TS 源码到 src/generated/prisma。结论：Prisma 6 及以前的教程/代码对 7 不适用，写 DB 代码先看生成目录的实际导出。待办：无。

【2026-10-28】环境就绪：Docker Desktop 29.9.2 已装（用户级路径 AppData\Local\Programs\DockerDesktop，旧终端会话 PATH 不生效，新开终端即可用 docker 命令）；Docker Hub 直连超时 → 用户已配置镜像加速（daocloud / 1panel / dockerproxy 三源）；compose 起 postgres:16-alpine + redis:7-alpine 均 Healthy；init 迁移已应用（User/Content/Transaction/Sample 四表）；.env 已创建（本地开发默认值）。待办：无。

【2026-10-28】Auth 模块（仅后端）规划完成待批准：接口 6 个（sms-code/register/login/refresh/logout/profile）；JwtService 单实例、签名时显式传 secret（access/refresh 两套密钥）；Redis 验证码 TTL 5 分钟 + 60 秒重发冷却、登录 5 次失败锁 15 分钟；SMS provider 接口抽象（Mock 固定 123456 打控制台）；@CurrentUser() 立租户隔离模式。待办：批准后实施，完成后接前端认证（第3步）。

【2026-10-28】重大决策：api 转 ESM + Jest 换 Vitest。NestJS 12 发布的是纯 ESM 包，jest 30 的 CJS 模式无法 require（报 Must use import to load ES Module），官方 ts-esm 模板用 Vitest（与 web 端测试栈统一）。改动：api package.json 加 `"type": "module"`、所有相对 import 加 .js 后缀、vitest 5.0.5 替换 jest/ts-jest、tsconfig types 改 vitest/globals。结论：Nest 12 项目不要用 jest + ts-jest 旧组合。待办：无。

【2026-10-28】踩坑（重大）：TS 6 的 emitDecoratorMetadata 编译产物调用 `Reflect.metadata(k, v)`（Decorator Metadata 提案 API），reflect-metadata 0.2.x 不提供该方法 → `design:paramtypes`/`design:type` 元数据静默丢失 → Nest ValidationPipe 拿不到 DTO 类型，@Body() 参数被转换为 undefined（表现为：接口收到 dto=undefined、校验全部失效、Redis 产生 sms:code:undefined 脏 key）。定位过程：req.body 有值而 @Body() 为 undefined → 关闭全局 ValidationPipe 后正常 → 手动跑 ValidationPipe（显式 metatype）正常 → 锁定元数据缺失。修复：main.ts 在 reflect-metadata 之后加桥接 polyfill（Reflect.metadata → defineMetadata，兼容 (target, key) 装饰器调用形式）。结论：TS 6 + NestJS 12 + reflect-metadata 0.2.x 组合必须带此 polyfill；TS 6 编译产物是排查装饰器问题的第一现场。待办：关注 reflect-metadata 官方支持 Reflect.metadata 的新版本，发布后移除 polyfill。

【2026-10-28】踩坑：.env 位置。dotenv 按 cwd 加载，pnpm 脚本在包目录（apps/api）运行，根目录 .env 读不到 → JWT secret 为空（JwtStrategy requires a secret or key）。修复：.env 移到 apps/api/ 下（.env.example 同）。结论：monorepo 中每包的运行时 .env 放包目录。待办：根目录旧 .env 待确认后删除。

【2026-10-28】Auth 模块（仅后端）完成并全链路验证通过：非法手机号 400"格式不正确"、空 body 400"不能为空"、注册/登录/发码/profile 正常、重复注册 400、登出后 refresh 401、错密码 5 次后 403 限流、8 个单测全绿。防御设计：service 入口空值校验（不传 Redis/Prisma）+ DTO @IsDefined 兜底。待办：删除 debug/minimal-app.ts 临时脚本（待确认）；接第3步前端认证。

【2026-10-28】踩坑（重大，与 import type 相关）：isolatedModules 开启时 TS 强制 controller 里 DTO 用 `import type` → emitDecoratorMetadata 把 DTO 类型擦除为 `Function` 写入 design:paramtypes → ValidationPipe 的 metatype 变成 Function → plainToInstance(Function, body) 产出匿名函数 → 接口收到 dto 为 `[Function: anonymous]`，解构字段全 undefined（现象：console.log 显示 [Function: anonymous]、所有字段校验报"不能为空"）。修复：tsconfig 关闭 isolatedModules，controller 的 DTO 改回值导入 → 编译产物 paramtypes 为 [RegisterDto] 等真实类。结论：NestJS 项目里 @Body() 等装饰器参数上的 DTO 类型必须值导入（isolatedModules 与 emitDecoratorMetadata 冲突）；TS1272 报错时先想"关 isolatedModules"，不要顺手全改 import type。待办：无。

【2026-10-28】新增：请求日志中间件（common/middleware/request-logger.middleware.ts），经 AppModule implements NestModule + MiddlewareConsumer 全局注册（forRoutes('*')），每个请求打印 `方法 路径 状态码 耗时`，4xx/5xx 用 warn。注意：类中间件不能 app.use(new Xxx()) 直接注册（app.use 要求函数），必须走 MiddlewareConsumer。待办：无。

【2026-10-28】用户意图固化：第一期只做 MVP（阶段1 基础闭环 → 阶段2 复盘/样品/设置 → 阶段3 体验优化），MVP 不开发清单已写入"项目概述"章节。AI 功能属第二阶段。待办：继续阶段1 剩余模块（Content → Transaction → Dashboard）。

【2026-10-29】前端认证模块代码完成（LoginView/RegisterView/MainLayout/router 守卫/auth store/axios 双 token 自动刷新）：路由 meta.public + hasToken 守卫、401 并发单次刷新重放、刷新失败整页跳登录、注册页发码 60s 冷却、MainLayout 挂载时补拉 profile。注意点：Pinia store 的 accessToken 仅为 localStorage 镜像，守卫以 localStorage 为准。待办：浏览器实跑联调（尚未验证）+ typecheck/lint；找回密码不在 MVP 范围（阶段2 个人设置）。阶段1 剩余：Content → Transaction → Dashboard。

【2026-10-29】中文品牌名变更：恒记 → 簿主（用户定）。改动 8 处：index.html title、router afterEach 标题、MainLayout 品牌 logo/名称/头像兜底字、LoginView + RegisterView 的 brand-mark、api main.ts Swagger 描述、根 package.json description、CLAUDE.md 产品描述。**英文名 Constratra 保持不变**（包名 @constratra/*、容器名、DB 名、localStorage key 前缀均未改）。待办：无。

【2026-10-29】登录页视觉改版（按参考图）：左侧 = 品牌头（logo 46px + 簿主 + 博主商单台账）+ 标语「商单不混乱，收钱不忘记」+ 三个能力 chip（排期管理/报价对账/回款提醒，内联 SVG 无新依赖）+ 左下角说明；右侧卡片 500px / 24px 圆角 / 半透明模糊底；右侧背景加一层倾斜「账本内页」横线肌理（repeating-linear-gradient + mask 渐隐）。三项动效约定：①页面薄荷光晕 26s 极慢位移（@keyframes mint-drift），②输入框聚焦用 inset 1px + 外扩 5px 淡光晕（.is-focus），不用硬边框高亮，③登录按钮 hover = 渐变位移提亮 + 1px 抬升 + 1.2s 纸页扫光（::after），显式避免工业感高光。全部样式在 styles/index.css 认证页段落，登录/注册共用；新增 prefers-reduced-motion 降级。**产品决策：登录方式保持手机号+密码**（用户拍板，未按参考图改验证码登录，后端零改动）。待办：浏览器验收视觉。

【2026-10-29】登录页视觉二轮：左侧信息整体放大（品牌名 26px、标题 clamp(36,3.3vw,54)、副标题 clamp(16,1.3vw,20)、chip 15px 且圆角 999px→10px 更方正）；左下角改为素描相机（内联 SVG：取景器凸起/三重镜圈+高光弧/闪光灯/快门/握把纹）+ 两行文案 + 右侧 -10° 倾斜草稿本图标；主按钮渐变换浅（#74e9c3→#2ac794）并加强动效（0.6s 渐变换位、hover 抬升 2px + scale 1.015 + 6px 柔光圈、active 回弹、纸页扫光提至 32% 白）。**遗留风险：浅渐变 + 白字对比度约 2:1，低于 WCAG AA 4.5:1**，用户要求优先，若后续在意可改深色字或压低渐变亮度。待办：浏览器验收。

【2026-10-29】合规补齐（注册同意 + 两份协议页）：①新增 `components/LegalLayout.vue`（品牌头 + 返回 + 内容容器）、`views/TermsView.vue`（用户协议 11 章）、`views/PrivacyView.vue`（隐私政策 10 章），按国内 SaaS 通行结构撰写——协议含服务内容/账号安全/行为规范/数据与知识产权/费用/中断终止/免责/未成年人/法律适用；隐私含收集范围（手机号、bcrypt 哈希密码、业务数据、验证码 5 分钟 TTL、IP 日志）/使用目的/本地存储/共享（短信服务商）/境内存储/用户权利（查询更正删除注销，15 个工作日答复）/未成年人/安全措施。②路由新增 `/terms`、`/privacy`，用 `meta.standalone` 让已登录用户也能打开（**坑**：只加 `meta.public` 会被守卫顶回工作台）。③注册页新增协议勾选（默认 false，PIPL 要求不得默认勾选）+ 表单校验拦截；登录页加「登录即代表你同意《用户协议》《隐私政策》」告知链接。**待办（上线前必须处理）**：协议正文联系邮箱是占位符`【上线前请填写联系邮箱】`需替换；运营主体名称未写；协议需法务复核；ICP 备案号需在页脚展示；账号注销/数据导出入口属阶段2个人设置（PIPL 删除权落地）。

【2026-10-29】注册页对齐登录页 + 抽公共组件：新增 `apps/web/src/components/AuthBrand.vue`（左侧品牌区：品牌头 / 标语 / 三个功能 chip / 素描相机 + 倾斜草稿本），LoginView 与 RegisterView 共用，避免两处 SVG 与文案各自漂移；注册页文案统一为「创建账号 / 开通你的商单台账，从第一笔开始记 / 已有账号？登录台账 / 你的商单数据仅自己可见，严格保密」；验证码按钮改 `size="large"` + 薄荷描边浅底（.code-btn，SFC scoped），与输入框等高；MainLayout 侧边栏 brand-logo 渐变改为与登录页一致的浅薄荷（原 `--app-gradient` 是青→紫）；删除已无引用的 `.brand-eyebrow` / `.brand-badge` 样式。工作台/笔记/流水属应用内页（el-card 应用壳风格），不套认证页视觉。待办：浏览器验收注册全流程。

【2026-10-29】认证页布局收敛 + 响应式补齐：`.auth-page` 新增 `--auth-gutter: clamp(24px,4vw,72px)` 与 `padding-inline: max(0px, calc((100% - 1600px)/2))`，超宽屏收进 **1600** 内容带（先试过 1280 太窄，用户反馈"太往中心"，回调到 1600）——1920 下两栏间距 ~343px → ~212px，只做轻微收拢。左侧内距与 `.brand-foot`/`.brand-badge` 统一改用 `--auth-gutter`（原写死 7vw 会与内容带错位，注意）；标题上限 52px（按 1600 内容带反推，保证标语单行）。断点：≤1280 收卡片内距；≤1024 转单列、左栏不再整块隐藏而是压缩成顶部品牌条（chip + 左下角图标隐藏）；≤560 手机档；`max-height:780px && min-width:1025px` 压缩纵向留白防 1366×768 注册页溢出。待办：浏览器多尺寸验收。

【2026-10-29】认证页重构：登录/注册合并为**单页状态切换**——新增 `views/AuthView.vue`，`/login` 与 `/register` 指向同一组件，靠 `mode` ref + `router.replace({ name: mode, query: route.query })` 同步地址栏（replace 不产生历史，后退不会来回跳）。注意点：①`redirectTarget` 在 setup 时用普通常量固定，不能用 computed，否则切换模式后 `?redirect=` 被丢掉导致登录后回不到原页面；②防重挂载重播：用**模块级 `hasPlayedEntrance`** 标记，即使路由切换导致组件重建也不会重播入场动画。动效按新规范重写（全部在 AuthView 的 scoped CSS，参数集中在 `--motion-*` 变量 + 顶部 MOTION 常量）：Transition `mode="out-in"` 320ms `cubic-bezier(.22,1,.36,1)`，`card-forward`（旧卡左移 40px 淡出 / 新卡右侧滑入）与 `card-back`（反向）两组 name；首次入场左侧 staggered 0/90/160/220/300ms（`AuthBrand` 子组件靠 `:deep()` 穿透加动画）、右侧卡片延迟 100ms + translateY(12px)；表单微交互：输入框 hover/focus 200ms + `rgba(86,212,174,.12)` 光晕、自定义勾选框用 `stroke-dashoffset` 让对勾"描边生长"、未勾选时注册按钮 `disabled` 置灰锁定（`.is-locked`）勾选后 `scale(1.01)` 弹一下（`.is-unlocked`）、主按钮 hover 用 `filter: brightness(.94)`（CSS 渐变不可插值，直接换 gradient 会硬切）、active `scale(.98)`、验证码按钮三条件（手机号合法 + 无倒计时 + 非发送中）才可点 + 小圆点 loading、链接下划线 `scaleX` 从中间向两边展开。**按新规范删除**：`mint-drift` 26s 背景漂移（改静态光晕）、按钮 `page-turn` 纸页扫光及其 keyframes（用户明确"禁止扫光、禁止持续流动背景、动画不超 400ms"）——这推翻了上一轮"纸页翻页隐喻"的动效约定。**无 sass**：项目只有 styles/index.css（纯 CSS），本轮用 scoped CSS 实现，未新增依赖；`packages` 与全局 `.auth-submit` 基础样式保留，页面级状态样式写在 scoped。待办：①`LoginView.vue` / `RegisterView.vue` 已无任何引用，确认后删除（删文件属红线，等确认）；②浏览器验收切换动效、勾选解锁、倒计时圆点、移动端。

【2026-10-29】Logo 液态玻璃（Apple Liquid Glass 风）：改在 `components/AuthBrand.vue`（新增 `<script setup>` + `<style scoped>`），只作用于认证页左侧品牌 logo（`.brand-mark`「簿」），未动全局。做法：①底=半透明薄荷渐变（alpha .93-.96）+ `backdrop-filter: blur(10px) saturate(170%)`；②边=四条 inset 高光/内阴影模拟玻璃厚度与折射，底部加一道 `inset 0 -10px 16px` 提亮；③面=`::before` 径向高光跟随指针——`pointermove` 把指针坐标写进 `--bmark-x/--bmark-y`，用 `@property` 注册成 `<percentage>` 后才能 transition（140ms 滞后=液体感，不支持的浏览器退化为即时跟随），`pointerleave` 回落到 50%/30%；④`::before` 垫在「簿」字下面（::before 先于文本绘制）+ `mix-blend-mode: soft-light`，避免白光盖住白字；⑤按压 `:active` = `scale(.95)` + `brightness(1.08)` + 内发光，松手走 320ms `cubic-bezier(.22,1,.36,1)` 回弹。注意：`.brand-mark` 是 flex 容器，伪元素必须 `position:absolute` 否则会变成 flex item 参与布局；`isolation:isolate` 是 soft-light 只混合自身背景的前提。**未同步**到 MainLayout 侧边栏 `.brand-logo` 与 LegalLayout `.legal-mark`（用户只说 Logo，如需统一再复制）。待办：浏览器验收指针跟随与按压手感。

【2026-10-29】死代码清理（用户批准）：删除 `apps/web/src/views/LoginView.vue`、`RegisterView.vue`（登录/注册合并为 AuthView 后已无任何引用，grep 确认 0 命中）；同步删除 `styles/index.css` 中仅被旧注册页使用的 `.auth-agree` 三条规则。注意：`.auth-switch a` / `.auth-terms a` 保留——AuthView 的协议链接仍是 `<a>`，`.auth-link` 只是覆盖其上。待办：无。

【2026-10-29】修正（推翻上上条 Logo 液态玻璃）：用户本意不是「logo 跟随指针的高光」，而是**悬停 logo + 右侧文字整块时，落下一块圆角玻璃镜片（放大镜）**。已删除 AuthBrand 的 `<script setup>`（指针跟随 JS）、`@property --bmark-x/--bmark-y`、`.brand-mark` 的全部玻璃覆盖样式，改为纯 CSS 方案：`.brand-head` 加 `position:relative`，内部叠一个 `.brand-lens`（`inset:-14px`、`border-radius:22px`、`backdrop-filter: blur(10px) saturate(180%) brightness(1.06)`、白色渐变底 + 四条 inset 高光/内光、外扩投影），悬停时 `opacity 0→1` + `scale(.94)→1`（220/320ms）。**真放大靠复制内容**：`.brand-lens-inner` 内含 logo + 文字的同构副本，`inset:14px` 抵消镜片外扩使副本与原件完全重合，悬停时 `transform: scale(1.02)→1.14`——放大后副本仍在镜片 14px 内边距内，不会被 `overflow:hidden` 切掉边。要点：①镜片 `pointer-events:none`，否则会挡住 `.brand-head:hover`；②`aria-hidden="true"` 防止读屏重复念品牌名；③读屏与复制文本拿到的仍是原件。待办：浏览器验收悬停落下与放大手感（若嫌放大不明显，只调 `.brand-lens-inner` 的 1.14）。

【2026-10-29】放大镜方案再修正（最终形态，取代上条整块镜片）：用户要的是**跟随指针的圆形镜片**——指针进入品牌头区域后出现一个小圆盘，圆盘内只放大指针底下那一小块内容。实现：`AuthBrand.vue` 加回 `<script setup>`，`LOUPE = { size: 88, scale: 1.5 }` 两个参数；`pointermove` 时用 `getBoundingClientRect` 取相对坐标 (x,y)，①圆盘 `.brand-loupe` 的 inline `transform: translate(x-r, y-r)` 让圆心贴住指针，②圆内副本 `.brand-loupe-copy` 的 `transform: translate(r-x*k, r-y*k) scale(k)`（`transform-origin: 0 0`）+ 宽高设为品牌头尺寸，数学上保证「指针处的内容」正好落在圆心。分层：`.brand-loupe` 只做平移（inline transform），`.brand-loupe-body` 负责圆形裁切 + 玻璃质感 + `scale(.72)→1` 淡入，避免两条 transform 互相覆盖——**这是本条实现的关键点**。玻璃：`backdrop-filter: blur(8px) saturate(165%) brightness(1.05)` + 34% 白底 + 四条 inset 高光 + 外扩投影。上一版的 `.brand-lens`（整块圆角镜片 + 1.14 缩放）已全部删除。待办：浏览器验收跟手度；圆盘直径和倍数只改 `LOUPE.size` / `LOUPE.scale`。

【2026-10-29】放大镜作用域收窄（用户要求）：只作用于 **logo**，右侧文字不再有特效。改动：①`ref="markRef"` 与 `@pointermove/@pointerleave` 从 `.brand-head` 移到 `.brand-mark`，坐标基准改成 logo 盒子；②`.brand-loupe` 挪进 `.brand-mark` 内部，scoped 里给 `.brand-mark` 加 `position: relative`（原 `.brand-head` 上的那行删掉）；③镜片副本只剩一个 `.brand-mark`（不再复制 `.brand-name/.brand-name-sub`），`.brand-loupe-copy` 去掉 flex/gap；④参数改为 `size:76 / scale:1.6`，直径通过 CSS 变量 `--loupe-size` 从 JS 下发（`loupeStyle` 初值就带上），CSS 只留 76px 兜底，避免两处各写一份。待办：浏览器验收。

【2026-10-29】最终定稿：放大镜方案整体废弃，改为**只给 logo 覆一层液态玻璃材质**（用户明确"不是放大镜，拒绝镜框与中心聚焦镜片"）。`AuthBrand.vue` 回到纯 template + scoped CSS，`<script setup>`、`LOUPE`、圆盘、放大副本全部删除。材质四层：①底=薄透薄荷渐变（alpha .84-.88，比原实色透 12%-16%）+ `backdrop-filter: blur(12px) saturate(150%)`；②反光=`::before` 三块大半径低透明度光斑 + `filter: blur(6px)` + `mix-blend-mode: soft-light`，不规则分布避免硬反光条；③边缘=**全部用带模糊的 inset 阴影**（顶 2px/6px 最强、底 -3px/9px 回光、左右极淡），不用 1px 硬线，模拟光穿过曲面；④外发光压到 `0 5px 16px /.16`（原 12px/26px/.26，去掉凸鼓厚重感）。hover 只做 `brightness(1.04)`，无位移无扫光。**尺寸/圆角/白色「簿」字与全局 `.brand-mark` 完全一致，形状未改**。注意：`overflow:hidden` + `isolation:isolate` 是 `::before` 流光不溢出、soft-light 只混合自身背景的前提。待办：浏览器验收材质层次（若觉得太淡，调背景渐变 alpha 到 .92；若反光太弱，加 `::before` 里第一块光斑的 alpha）。

【2026-10-29】第三次定稿（已被下条推翻）：**logo 本体完全不动**，改为 hover 时在 logo 上方浮起一个独立的液态玻璃气泡 div。做法：`AuthBrand.vue` 里给 logo 外包一层 `.brand-mark-wrap`（`position:relative; display:flex`，尺寸恰好等于 logo，不影响 `.brand-head` 的 flex 排布），内含 `.brand-mark`（原样，无任何 scoped 覆盖）+ `.brand-bubble`（42px 圆形、`pointer-events:none`、`aria-hidden`）。气泡材质：薄荷渐变 alpha .5-.55 + `backdrop-filter: blur(10px) saturate(160%)` + `::before` 模糊弥散高光（`filter: blur(5px)`）+ 四条带模糊的 inset 边缘折射光 + 轻外发光。状态：默认 `opacity:0; transform: translate(-50%, 10px) scale(.94)`，`.brand-mark-wrap:hover` 时 `opacity:1; transform: translate(-50%, 0) scale(1)`（`bottom: calc(100% + 4px)` 停在上方 4px）。过渡 `opacity 200ms` + `transform 300ms cubic-bezier(.22,1,.36,1)`，无回弹。**上一版的 logo 玻璃材质全部删除**（用户要求 logo 原样、不加外圈、hover 不变形）。注意：hover 判定挂在 `.brand-mark-wrap` 而不是 `.brand-head`，否则划过文字也会触发气泡。待办：浏览器验收气泡位置与透明度。

【2026-10-29】logo 特效全部回退（用户定，现行实现）：`AuthBrand.vue` 恢复为**纯 template SFC**——删除 `.brand-mark-wrap` 外层、`.brand-bubble` 元素以及整个 `<style scoped>` 块（`.brand-bubble` / `::before` / hover / reduced-motion 全删）。logo 只用 `styles/index.css` 里的全局 `.brand-mark`（54px 圆角 15px、薄荷渐变、白「簿」、原投影），无 hover 变化、无伪元素、无 JS。grep 确认 `brand-mark-wrap|brand-bubble|brand-loupe|brand-lens` 全仓 0 命中。**教训：五轮方案（指针高光 → 整块镜片 → 圆形跟随放大镜 → logo 玻璃材质 → 上方浮起气泡）全部作废，最终结论是不要特效。以后 UI 特效类需求先做最小实现给用户看，不要一次做到满。** 认证页的入场/卡片切换动画不受影响（在 `AuthView.vue` 的 scoped CSS 里，只依赖 `.brand-head`/`.brand-title` 等类名，未引用任何已删元素）。待办：无。

【2026-10-29】Logo 抽成静态图片（全站统一换图入口）：新建 `apps/web/public/logo.svg`（Vite 的 public 目录原不存在，本次新建），54×54 viewBox，内含圆角矩形（rx 15）+ 140deg 薄荷渐变（#6ce5c0 / 55% #35d3a2 / #1fbd8d，用 `gradientUnits="userSpaceOnUse"` 的 linearGradient 复刻 CSS 角度）+ 顶部内高光（白 .45 → 透明，替代原 `inset 0 1px 0`）+ 白色「簿」字（`<text>`，font-weight 700 / font-size 26，字体栈 PingFang SC → Microsoft YaHei → Noto Sans CJK SC）。**外投影没有烘进图里**（30px 侧边栏和 54px 登录页缩放比例不同，烘进去会失真），仍由各处 CSS 的 `box-shadow` 负责。**三处 logo 全部改为 `<img src="/logo.svg" alt="" width=.. height=..>`**：`AuthBrand.vue`（`.brand-mark` 54px）、`MainLayout.vue`（`.brand-logo` 30px，scoped CSS）、`LegalLayout.vue`（`.legal-mark` 34px，全局 CSS）；对应 CSS 删掉 flex 居中 / font-size / font-weight / color / background 渐变 / inset 高光，只留 `display:block` + 宽高 + `border-radius: 28%`（百分比圆角跟着尺寸缩放，仅用于让 `box-shadow` 贴住图形轮廓）+ 原外投影。移动端 `.brand-mark` 的 44px 覆盖保留，删掉其中的 border-radius/font-size。**注意：SVG 里的「簿」是 `<text>`，最终字形取决于系统字体（Windows→微软雅黑，Mac/iOS→苹方），与改造前 CSS 文字渲染一致；**真正做品牌 logo 时应把字符转曲（path）**，或用位图替换——只换 `public/logo.svg` 这一个文件即可，卡片/侧边栏/协议页三处自动同步。`alt=""` 是有意为之（旁边已有「簿主」文字，避免读屏重复念）。待办：浏览器验收三处尺寸与圆角是否与改造前一致。

【2026-10-29】Logo 悬停气泡（第六轮，用户重新明确需求：**气泡跟随指针移动**）：`AuthBrand.vue` 新增 `<script setup lang="ts">` + `<style scoped>`。结构：logo 外包 `.brand-mark-wrap`（`position:relative; display:inline-flex; flex-shrink:0`，尺寸由 img 决定，不改变 `.brand-head` 的 flex 排布）→ 内含原样 `.brand-mark`（img，零覆盖样式）+ `.brand-bubble`（44px 圆、absolute、`pointer-events:none`、`aria-hidden`）。跟随实现：`pointerenter/pointermove` 只更新目标坐标（指针相对 wrap 的 clientX/Y + `BUBBLE_OFFSET {x:20,y:-20}`），`requestAnimationFrame` + lerp（`EASE = 0.18`）逐帧逼近并写 `transform: translate3d(calc(x-50%), calc(y-50%), 0)` —— **-50% 让气泡尺寸只在 CSS 写一次，JS 不需要知道直径**。首次进入把 current 直接设为 target，避免从旧位置飘入；`pointerleave` 停止 rAF（气泡停在原地淡出，由 CSS `.brand-mark-wrap:hover .brand-bubble{opacity:1}` + `opacity 240ms ease-out` 控制）。玻璃材质：薄荷渐变底（alpha .5/.28/.26）+ `backdrop-filter: blur(10px) saturate(165%) brightness(1.05)` + 四边带模糊的 inset 高光折射 + 暗侧 `inset -3px -5px` 折射 + 外发光 `0 6px 18px /.2`；`::before` 两块径向光斑 `blur(3px)` + `mix-blend-mode: soft-light`（柔和不规则反光），`::after` 6px 锐利高光点。降级：`@media (hover:none)` 与 `prefers-reduced-motion` 直接 `display:none`。**注意：`<script setup>` 必须带 `lang="ts"`（vue/block-lang），ref 泛型写 `HTMLSpanElement | null`，事件参数显式 `PointerEvent`。**待办：浏览器验收跟手缓动手感（跟太紧调大 EASE→0.24，太飘调小→0.12；气泡偏移改 `BUBBLE_OFFSET`，大小改 CSS `width/height`）。

【2026-10-29】气泡跟随位置修正（用户要求）：气泡**以指针为圆心**，不走偏移——参照放大镜的操作逻辑但不放大内容，圆内就是液态玻璃质感。改动：删除 `BUBBLE_OFFSET` 常量，`track()` 里 targetX/Y 直接取指针相对 wrap 的坐标（原 `+ BUBBLE_OFFSET.x/y` 已去掉）；`transform: translate3d(calc(x-50%), calc(y-50%), 0)` 本身就让指针落在圆心，无需其他改动。气泡仍是 `pointer-events:none`，不会挡住 logo 的 hover。待办：无。

【2026-10-29】气泡改毛玻璃：用户要求圆内呈现"毛玻璃"而非薄荷玻璃片。改动：①背景渐变 alpha 从 .5/.28/.26 压到 .26/.12/.14（薄色，不遮背景）；②`backdrop-filter` 由 `blur(10px) saturate(165%) brightness(1.05)` 改为 `blur(16px) saturate(150%)`（去掉 brightness，靠高模糊出雾面）；③`::before` 柔光斑 opacity .9 → .45，避免反光糊掉毛玻璃质感。边缘 inset 高光与外发光保留（玻璃边缘感仍需）。待办：浏览器验收雾面程度（更糊调大 blur，更透调低背景 alpha）。

【2026-10-29】气泡加真实放大（用户要求"圆内内容做放大镜效果"）：`.brand-bubble` 内新增放大副本 `<img ref="copyRef" class="brand-bubble-copy" src="/logo.svg">`，`overflow: hidden` + `border-radius: 50%` 裁切成圆。**数学关系（关键）**：副本 `transform-origin: 0 0`，每帧写 `translate(radius - x*K, radius - y*K) scale(K)`，其中 x/y 是平滑后的指针相对 wrap 坐标、radius 是镜片半径、K=`LOUPE_SCALE`（1.6）——推导：副本坐标 (x,y) 经 `translate(d) scale(K)` 后落在 `d + K*x`，令其等于 radius 即把指针处内容映射到圆心。**尺寸自适应**：副本宽高与 `radius` 不写死，在 `pointerenter` 时从 DOM 读 `wrapRef.offsetWidth` / `bubbleRef.offsetWidth`（移动端 logo 44px 自动跟随），`offsetWidth` 为 0（display:none 降级）时 radius 退化为 22。**叠层顺序**：副本 z-index 1 → `::before` 反光光斑 z-index 2（盖在放大内容上）→ `::after` 锐利高光 z-index 3，模拟镜面。气泡背景保持毛玻璃（blur 16px，alpha .26/.12/.14），logo 圆角外的透明区会透出模糊背景，自然。待办：浏览器验收放大倍数与边缘（倍数改 `LOUPE_SCALE`；只放大不形变，未做边缘畸变）。

【2026-10-29】删除镜片内白点：`.brand-bubble::after`（6px 锐利高光点）整块移除，用户反馈放大内容上不该有白点。现镜面观感只靠 `::before` 的柔光斑（soft-light，opacity .45）+ 边缘 inset 高光。待办：无。

【2026-10-29】Logo 组件化（`components/BrandLogo.vue`）：全站唯一 logo 入口，内含 img + 可选放大镜（`loupe` prop，默认 false），气泡逻辑/样式从 AuthBrand 整体迁入。**尺寸与投影不写死，走 CSS 变量**：组件根 `width/height: var(--logo-size, 54px)`、img `box-shadow: var(--logo-shadow, 0 8px 18px rgba(52,211,153,.24))`、`border-radius: 28%`。三处用法：`AuthBrand.vue` → `<BrandLogo loupe />`（尺寸/投影由全局 CSS `.brand-head .brand-logo` 覆盖为 54px + `0 12px 26px/.26`，移动端 44px）；`MainLayout.vue` → `<BrandLogo />` + scoped `.brand-logo { --logo-size:30px; --logo-shadow:none }`；`LegalLayout.vue` → `<BrandLogo />` + 全局 `.legal-brand .brand-logo { --logo-size:34px }`。**关键机制：Vue 3 scoped 样式的 scope id 会落在子组件根元素上，父组件可以正常覆盖子组件根的 CSS 变量；CSS 变量本身也继承，所以尺寸/投影不需要 props**。清理：`styles/index.css` 删除 `.brand-mark`（含 margin-bottom 44px）、`.legal-mark` 整块，移动端 `.brand-mark` 改为 `.brand-head .brand-logo { --logo-size:44px }`；AuthBrand 恢复纯 template（只留 import）。注意：TS 代码统一带分号（`.prettierrc` semi:true）。待办：浏览器验收三处 logo 尺寸/投影与改造前一致、登录页放大镜正常。

【2026-10-29】文档整理：CLAUDE.md 新增「本地服务地址」章节（放在「架构要点」前）——前端 5173 / 后端 3000（/api、/api/docs）/ Postgres 5432（库用户密码均 constratra）/ Redis 6379 / Prisma Studio 5555 + 主要前端路由 + `.env`、schema、迁移、Docker 卷的路径。以后启动相关地址统一查这里。待办：无。

【2026-10-29】文档拆分（省 token）：新建根目录 `README.md` 承载所有"给人看"的内容——项目简介、技术栈精确版本、快速开始、本地服务地址、常用命令、目录结构、架构要点、开发约定、已知坑；`CLAUDE.md` 删除「技术栈」「常用命令」「本地服务地址」「架构要点」四节（上一轮刚加的地址表一并移走），只保留：硬性工作规则 + 项目概述/MVP 范围/禁做清单（AI 防越界必须）+ 参考资料一行指向 README + 工作日志。**约定：今后人看的文档写 README，CLAUDE.md 只记 AI 行为约束和日志。**待办：无。

【2026-10-29】登录/注册主按钮 hover 微调：改为「背景柔和加深 + 顶部薄玻璃反光」，**去掉原来的发光式增强**——hover 的 `box-shadow: 0 12px 26px /.26` 删除，`filter` 从 `brightness(.94) saturate(1.06)` 简化为 `brightness(.94)`（不再加饱和提亮）。新增 `.auth-submit.el-button::before`：`top:0; left/right:12%; height:1px` 白色横向渐变线（两端透明、中间 .7），`opacity 0 → 1`（0.2s），只在 `:hover` / `:focus-visible` 出现，且用 `:not(.is-locked)` 排除未勾选协议的锁定态。`.auth-submit` 补 `position:relative; overflow:hidden` 让高光被圆角裁切。规则仍写在 `styles/index.css`（登录/注册共用），未加位移动画、无扫光。待办：浏览器验收高光强度（太亮调中间 alpha .7 → .5）。

【2026-10-29】按钮 hover 二次改版（**推翻上条顶部细线**，用户新要求：缓慢流动的斜向柔光）：删除 `::before` 顶部 1px 高光及 `:hover::before` 规则，改为 `::after` 实时扫光——`width:60%; height:200%; top:-50%`，`linear-gradient(90deg, 透明 → rgba(255,255,255,.18) → 透明)`，`skewX(-18deg)`，默认 `translateX(-120%)` 且 `opacity:0`；`:not(.is-locked):hover / :focus-visible` 时 `opacity:1` + `animation: auth-sheen 3.2s linear infinite`（`-120% → 280%` 位移，循环），离开 hover 动画停止、opacity 淡出。**注意：这条与 2026-10-29「AuthView 重构」里"禁止扫光"的记录相反，用户现已改口，以本条为准**。`prefers-reduced-motion` 下 `animation:none`。扫光只叠在按钮表面，`overflow:hidden` 裁圆角，`pointer-events:none` 不挡点击。待办：浏览器验收流动速度与亮度（速度改 `3.2s`，亮度改中心 alpha `.18`）。

【2026-10-29】扫光加强（用户反馈 hover 看不出变化）：①光带中心 alpha `.18 → .42`（原值在浅薄荷底上几乎不可见）；②hover 背景加深 `brightness(.94) → .90`；③`prefers-reduced-motion` 下不再完全禁用，改为 `animation:none` + `transform: translateX(60%)` 的**静止柔光带**——这样即使用户系统开了"减少动态效果"也能看到 hover 反馈（排查"看不到效果"时先确认这一点）。待办：若仍看不到，先 Ctrl+F5 硬刷新确认 CSS 已更新。

【2026-10-29】扫光参数三调（用户：快一点、不要太白、要玻璃通透）：周期 `3.2s → 2.4s`；光带 `width 60% → 70%`，渐变改为五段宽过渡（0% → .08@30% → .2@50% → .08@70% → 0%），中心 alpha `.42 → .20` —— 从"一条白带"改成"一层薄光流过"，更接近玻璃反光而非白色覆盖。待办：无。

【2026-10-29】扫光参数四调（用户：再快、再亮、玻璃通透）：周期 `2.4s → 1.6s`；渐变改为**窄亮峰**结构——0% 透明 → 22% `.07` → 46% `.16` → **50% `.34`（窄峰）** → 54% `.16` → 78% `.07` → 100% 透明，颜色从纯白 `#fff` 微调到冷调 `rgb(240,255,252)`。窄峰 + 宽拖尾模拟玻璃边缘反光，中心亮线扫过、两侧仍是透的。待办：无。

【2026-10-29】纠正：Prisma Studio 默认端口是 **51212**，不是 5555（用户指出）。查 `node_modules/prisma/build/cli.js` 确认 `{value:"51212",description:"Default Studio port"}`，代码里 `var Dit=51212`；5555 只是历史常见自定义端口。README 本地服务地址表已改成 http://localhost:51212。**教训：Prisma 7 的 Studio 端口与 5.x/6.x 教程里的 5555 不同，写端口前先在包内源码确认。**待办：无。

【2026-10-29】README 新增「查看 Redis 缓存」章节：`docker exec -it constratra-redis redis-cli` 进客户端，附 KEYS/SCAN/GET/TTL/DEL/INFO/FLUSHDB 常用命令 + 当前业务 key 表（`sms:code:<phone>` 5min / `sms:cooldown:<phone>` 60s / `login:fail:<phone>` 15min，来源 `apps/api/src/auth/auth.constants.ts`）。待办：无。

【2026-10-29】修复：注册页「确认密码」不显示必填星号。根因：Element Plus 的星号只认 rules 里带 `required: true` 的条目，`confirmPasswordRule` 是纯自定义 validator，没有 required 字段。修复：给该规则补 `required: true`（提示文案仍由 validator 控制）。以后自定义校验规则要显示星号都要加这个字段。待办：无。

【2026-10-29】修复：注册后回到登录页，浏览器自动填充把验证码填进了手机号栏。根因：全部输入框都没写 `autocomplete`，浏览器（Chrome/Edge）靠启发式猜字段角色——验证码框只是 6 位数字文本框，猜不出类型就被当普通字段随表单保存；登录页第一个文本框（手机号）被当成 username/账号位，回填时用了最近保存的候选值（验证码）。修复：7 个输入框全部显式声明 `autocomplete`——登录手机号 `tel` / 登录密码 `current-password`；注册昵称 `nickname` / 注册手机号 `tel` / **验证码 `one-time-code`（关键：声明后浏览器既不保存也不回填）** / 密码与确认密码 `new-password`。结论：认证表单的每个字段都要带 autocomplete，别依赖浏览器猜测。待办：浏览器复测注册→登录回填是否只剩手机号+密码。

【2026-10-29】样品管理模块启动（用户指示提前开始此模块，不按阶段顺序）：新增空白页 `apps/web/src/views/SamplesView.vue`（沿用 el-card + el-empty 占位模式）、路由 `/samples`（name: samples，title: 样品管理，MainLayout 子路由）、侧边栏菜单项「样品管理」。用户明确"先空白页，之后听指挥"，后端接口与字段设计未定。待办：等用户下发样品管理具体需求。
