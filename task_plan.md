# 任务计划：销绩通 SalesPulse — 销售团队排班与绩效统计后台

将此文件作为项目的持久化路线图。在开始复杂工作前创建，并在阶段变化时及时更新。

## 目标

为销售团队打造一套企业级「员工排班与单笔分档提成绩效管理后台」，先完成本地可交互完整 V1 版，再平滑升级接入 Supabase 云端数据库与权限隔离并部署上线。

## 下一步

用户创建免费 Supabase 项目，在 SQL Editor 执行 `sales-admin/supabase/schema.sql`，并配置 `sales-admin/.env.local` 后，即可将 `store.tsx` 切换为真实 Supabase 读写与登录。

## 当前阶段

阶段 3

## 各阶段

### 阶段 1：需求对齐、项目规划与 PRD 落盘
- [x] 对齐销售团队业务场景、单笔分档提成算法、按周点选+复制上周排班方式及双角色权限边界
- [x] 初始化持久化规划文件 `task_plan.md`、`findings.md`、`progress.md`
- [x] 编写完整可落地产品需求文档 `docs/PRD.md`
- **状态：** complete

### 阶段 2：搭建 Next.js V1 完整可交互后台（本地演示版）
- [x] 在 `sales-admin/` 初始化 Next.js (TypeScript + Tailwind CSS) 工程
- [x] 实现核心领域模型、周日期计算、单笔分档提成计算与规则校验及单元测试
- [x] 实现 5 个企业后台页面（登录、周绩效看板、员工周排班、开单与绩效结算、员工与提成规则设置）
- [x] 完成 `tsc`、`lint`、`build` 及运行冒烟验证并提交首个 Git 存档
- **状态：** complete

### 阶段 3：接入 Supabase 真实数据库与账号认证
- [x] 编写含 5 张表、索引、注册触发器与严格 RLS 策略的建表 SQL（`sales-admin/supabase/schema.sql`）
- [x] 安装 `@supabase/supabase-js`、`@supabase/ssr` 并准备好环境变量模板与浏览器/服务端客户端工具
- [ ] 用户创建 Supabase 项目、执行建表 SQL 并配置 `sales-admin/.env.local`
- [ ] 将 `localStorage` 演示数据源替换为 Supabase SSR + 客户端真实读写
- [ ] 接入 Supabase Auth 真实账号密码登录与会话保持
- **状态：** in_progress

### 阶段 4：补齐企业级安全策略（RLS 隔离、数据校验、备份）
- [ ] 在 PostgreSQL 启用行级安全（RLS）策略，确保数据库层面强制隔离管理员与普通销售权限
- [ ] 补充服务端输入校验、提成重算防篡改及操作审计日志持久化
- [ ] 配置环境变量分离与数据库备份方案
- **状态：** pending

### 阶段 5：浏览器自动化验收与公网部署上线
- [ ] 使用 `agent-browser` 自动遍历登录、排班、复制上周、录单计提、改规则、权限隔离全流程
- [ ] 修复回归问题并打通生产构建
- [ ] 部署到公网平台（Vercel）并完成线上联调验收
- **状态：** pending

## 关键问题

1. 阶段 3 接入真实数据库时，管理员如何为新销售分配初始密码或发送邀请邮件？（待阶段 3 决定）
2. 后续是否需要支持按团队/门店分组管理？（当前 V1 单团队，预留 `team` 字段）

## 已做决策

| 决策 | 理由 |
|------|------|
| 技术栈选用 Next.js (App Router + TypeScript) + Tailwind CSS + Supabase | AI 生态最成熟、可同时覆盖前端后台与后端数据库权限隔离 |
| 项目代码放在子目录 `sales-admin/` | 根目录名含中文与大写字符，避免 npm/Next.js 包名与构建工具兼容问题 |
| 绩效算法采用「单笔订单成交价分档提成」且历史订单保留快照 | 用户确认最直观；订单成交时保存档位与比例快照，避免修改规则篡改历史账目 |
| 排班方式采用「员工×周一到周日二维网格点选 + 一键复制上周」 | 最贴合中小销售团队日常排班习惯，1 分钟可完成一周排班 |
| 分阶段交付：先 V1 本地持久化完整 UI，再接 Supabase | 零基础学习更直观，先看到并玩转完整业务闭环，再学数据库与安全隔离 |

## 遇到的错误

| 错误 | 尝试次数 | 解决方案 |
|------|---------|---------|
| React 19 ESLint `react-hooks/set-state-in-effect` 报错 | 1 | 将 `store.tsx` 重构为 `useSyncExternalStore` 读写 `localStorage` |
| Next.js 16.5 `cacheComponents` 预渲染报错（客户端组件直接调用 `new Date()`） | 1 | 使用纯静态 `SERVER_SNAPSHOT` 锚点、`loadClientSnapshot` 客户端水合真实日期并在 `layout.tsx` 包裹 `<Suspense>` |
| `AppStoreProvider` 在 `RootLayout` 先于 Next.js `<LoadingBoundary>` 水合导致 `AdminShell` 出现 Hydration Mismatch | 1 | 在 `AdminShell` 与 `LoginPage` 内部分别增加本地 `useSyncExternalStore` 挂载门禁，确保各自边界内首帧水合一致 |

## 备注
- 随着工作推进，将阶段状态从 `pending` 更新为 `in_progress`，再更新为 `complete`。
- 做重大决策前，重新读取目标和下一步。
- 及时记录错误，避免重复失败的方法。
