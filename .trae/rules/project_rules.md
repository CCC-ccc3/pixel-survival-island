# 项目规则（.trae/rules/project_rules.md）

## 技术选型（不得随意替换）
- 前端：Next.js App Router + TypeScript + Tailwind CSS v4 + `next/image`；包管理用 npm。
- 后端：Java 21 + Spring Boot 3 + Spring Web + Spring Data JPA + Spring Security + JWT + BCrypt + MySQL 8 + springdoc-openapi。
- 前端不得直连数据库，不得在 Route Handler 里写业务规则；业务规则只在 `src/game/` 与 `pixel-survival-backend`。
- 人物图片作为前端静态资源放 `public/images/characters/`，每角色两张：`<id>.png` 全身立绘（透明背景、竖版、900 高）+ `<id>-bust.png` 头部特写（256 方图，供小头像用）。素材必须真透明，JPG 抠图统一走 `scripts/prepare-characters.mjs`。

## 改动范围
- 数值、概率、阈值只允许在 `src/game/data/*.ts` 与 `spec.md` 中修改，二者必须同步。
- 接口字段只允许按 `api.md` 修改；先改 `api.md`，再改后端 DTO，再改 `src/lib/api.ts`。
- 不改动与本任务无关的脚手架文件（`next.config.ts` 的默认优化项、`eslint.config.mjs` 规则集）除非必要。

## 编码约定
- 游戏状态一律不可变更新（`{...state}`），引擎函数为纯函数：`(state, input) => {state, logs}`，不读写全局变量。
- 随机数只通过 `rng.ts` 获取，禁止直接调用 `Math.random()`（存档复现要求）。
- TypeScript 严格模式，禁止 `any`；跨层数据结构用 `type` 定义并集中放在 `src/game/state.ts`。
- React 组件默认 Server Component，只有需要交互/状态的组件加 `'use client'`。
- 中文文案直接写在 data 层，不在 JSX 里硬编码长文本。

## 验证方式（每阶段必做）
1. `npm run build` 必须零错误、零 ESLint 报错。
2. 每次改完在浏览器真实点一遍改动路径，不只靠类型检查。
3. 引擎改动必须补 `src/game/__tests__` 下的 Vitest 用例（数值结算、结局判定）。
4. 后端改动必须能被 Swagger 或 MockMvc 覆盖到（注册查重、JWT 校验、存档隔离）。

## 提交
- 每完成一个阶段提交一次，信息格式：`阶段N: 做了什么`。
- 不提交 `node_modules`、`.next`、`.env`、`target`。
