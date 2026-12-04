# 测试报告（test-report.md）

执行时间：2026-12-04（v2.0：7 天 / 6 名候选队员 / 6 个被动 / 结论条）　|　环境：Windows 11 / Node 22.22 / Next 16.5 / npm 10.9 / **JDK 1.8.0_131 + Maven 3.9.16** / **MySQL 8.0.42** / pygame-ce 2.5.8

## 0. 结论速览

| 层 | 用例数 | PASS | FAIL | BLOCKED | 备注 |
| --- | --- | --- | --- | --- | --- |
| 前端引擎单测（Vitest） | 40 | 40 | 0 | 0 | 含 1000 局随机模拟 + 目标导向对照 |
| 端到端（Playwright） | 15 | 15 | 0 | 0 | **真实后端**（Spring Boot 8080 + MySQL 8），控制台零报错 |
| 构建与类型检查 | 2 | 2 | 0 | 0 | `next build` + `tsc --noEmit` |
| 后端单测（JUnit + Mockito） | 8 | 8 | 0 | 0 | JDK 8 实跑 |
| 接口集成测试（MockMvc + H2） | 8 | 8 | 0 | 0 | 注册/鉴权/存档/校验全链路 |
| 真实进程联调 | 6 | 6 | 0 | 0 | `java -jar` 起 Tomcat，前端走 3000 → 8080 真实请求 |
| 像素视觉验收（Playwright） | 4 | 4 | 0 | 0 | 选人页 + 三态背景 + 弹窗结论条 + 移动端，12 张截图，控制台零报错 |
| 桌面像素版（Pygame） | 3 | 3 | 0 | 0 | 自检 + 8 局无头点击 + 600×2 局纯逻辑跑分 |

> 后端已从 Spring Boot 3（JDK 17+）降级到 **Spring Boot 2.7.18 + Java 8**，与本机 JDK 1.8.0_131 对齐，
> 数据库跑本机 **MySQL 8.0.42**（`pixel_survival` 库）；测试用 `test` profile 的 H2 内存库，与真实库隔离。

## 1. 前端引擎单测

命令：`cd game-frontend && npm test`

```
✓ src/game/__tests__/engine.test.ts (40 tests) 154ms
  Test Files  1 passed (1)
       Tests  40 passed (40)
```

覆盖点：

- 初始资源与剧本一致，`TOTAL_DAYS = 7`、`version = 2`（E-01）
- 队员从 6 名候选里抽两名、互不相同、自选可写入状态（E-02 ~ E-04）
- 6 个被动逐条验证：嗅探 +1 食物、厚壳士气 -40% 与一次性保命、巧手省料（E-05 ~ E-08）
- 结局判定优先级 11 条，含边界 `morale = 10 / 11`、无伤 `hp = 0`、木筏"三层全铺"与"两层 + 加固"两条好路径（E-09 ~ E-19）
- 夜晚结算推进天数、体力回升；同种子重复结算完全一致（E-20 / E-21）
- 每次选择都带 `verdict` + `headline`，结论条不会空（E-22）
- Day3 路线锁定后选项切换、二次锁定抛错、Day7 无白天行动（E-23 ~ E-25）
- 体力不足走失败分支、资源归零立即结束（E-26 / E-27）
- 8 个结局各一条可走通路径（E-28 ~ E-36），重点是 v2.0 新增的两条：
  - 救援：Day6 钉死装置（进度 2 → 加固）→ 过夜 → Day7 判定 → `rescue`
  - 木筏：Day6 加固（进度 2 + `raftReinforced`）→ 过夜 → Day7 判定 → `raft_escape`
- 1000 局随机模拟：天数 ≤7、资源不越界（食物/淡水 ≤24、士气 ≤100、生命 ≤10）、日志 ≤60 条、结局 id 合法（E-37）
- 400 局随机游玩出现 ≥3 种结局（E-38）
- 目标导向打法的好结局率显著高于乱点（E-39）

## 2. 端到端测试

命令：`cd game-frontend && node e2e/playthrough.mjs`（需先 `npm run dev`，后端可选）

```
PASS 注册后进入主菜单
PASS 人物图片加载 15/15
PASS 选人页列出 6 名候选队员 — 实际 6 张卡
PASS 开局默认已随机选中 2 人 — 选中 2
PASS 选满两人后可以出发
PASS 进入游戏页
PASS 游戏页显示队伍与能力
PASS 每次选择后都显示结论条
PASS 走过 Day3 路线选择
PASS 走完一整局 — 共 34 步
PASS 结局页展示结局标题 — 功亏一篑
PASS 结局后可返回主菜单
PASS 主菜单显示存档摘要
PASS 继续游戏可恢复进度 — /game
PASS 375–390px 宽度无横向滚动 — overflow=0px
==== 汇总 ==== PASS 15 / 15
```

截图存于 `game-frontend/e2e/shots/`：

| 文件 | 内容 |
| --- | --- |
| 01-menu.png | 主菜单、队长 + 6 名候选卡、存档槽 |
| 02-crew-select.png | 选人页：队长固定条、6 张候选卡、随机组队 / 就这样出发 |
| 03-game-day1.png | 游戏页 Day1：队伍栏（含被动）、状态栏、三个行动 |
| 04-scene.png | 行动结果弹窗：结论条 + 资源变动 + 结果说明 |
| 05-route.png | Day3 路线选择（文案已拼入当前两名队员名字） |
| 06-ending.png | 结局页：功亏一篑 |
| 07-menu-with-save.png | 结局后回主菜单，存档摘要仍在 |
| 08-mobile.png | 390px 窄屏，无横向滚动 |

### 2.1 过程中发现并修复的问题（v2.0 新增）

| # | 现象 | 原因 | 处理 |
| --- | --- | --- | --- |
| 1 | E2E 到 Day6 后卡死，一直"点不到按钮" | Next.js 开发浮层自带 `role="dialog"`，被脚本当成剧情弹窗反复点击 | 选择器改用 `.story-layer` 精确定位 |
| 2 | 控制台 `ApiError: day 范围为 1–5`，Day6/7 存档 400 | 后端 `SaveRequest` 的 `@Max(5)` 还是 5 天剧本的旧值 | 改为 `1 ≤ day ≤ 7`，重打 jar 并重启进程 |
| 3 | 结局页"第 5 天结束 / 存活 5 天" | 页面里硬编码 `Math.min(state.day, 5)` | 改用 `TOTAL_DAYS` |
| 4 | 结局页底部并排 7 个角色，看不出谁参战 | 旧逻辑固定渲染 `CHARACTERS` | 改为 `crewOf(state.members)`，带名字与身份 |
| 5 | 窄屏弹窗里"结果说明"排在结论条之前 | 单列时左列（插图 + notes）先于右列渲染 | 窄屏把 notes 移到数值之后，顺序变成"结论 → 过程 → 代价" |
| 6 | 选人页上下割裂，中间一大块空白 | 候选区单独 `my-auto`，队长条被顶到页面顶部 | 队长条与候选区合并成一组垂直居中 |
| 7 | 正文短时弹窗左下/右侧大片空白 | 左侧插图固定 16:10，右侧内容撑高后留白 | 桌面端插图改为撑满整列高度（`flex-1`） |

## 3. 后端测试（JDK 1.8.0_131 实跑）

命令：`cd pixel-survival-backend && mvn test`

```
Tests run: 8, Failures: 0, Errors: 0, Skipped: 0 - ApiIntegrationTest
Tests run: 4, Failures: 0, Errors: 0, Skipped: 0 - AuthServiceTest
Tests run: 4, Failures: 0, Errors: 0, Skipped: 0 - SaveServiceTest
```

- `AuthServiceTest`（4）：用户名重复 409、密码存 BCrypt 摘要而非明文、错误口令统一提示、邮箱登录可用。
- `SaveServiceTest`（4）：首次保存插入并绑定 JWT 用户、已有存档覆盖不新增、无存档返回空、空字符串路线归一为 null。
- `ApiIntegrationTest`（8）：用 MockMvc + H2 内存库把整条链路跑通——注册 201 并返回 JWT、重复用户名 409、参数校验 400、
  未登录 401、带 token 读当前用户（且响应不含 passwordHash）、无存档 204、保存后读回并可覆盖、请求体塞 `userId` 也不影响归属。

真实进程联调（`java -jar target/pixel-survival-backend-1.0.0.jar`）：

| 检查 | 结果 |
| --- | --- |
| Tomcat 8080 启动 / Swagger `/v3/api-docs` | 200 |
| 未带 token 访问 `/api/saves/current` | 401（JSON 错误体） |
| 前端 3000 经 Route Handler 转发到 8080 | 注册 201、`/auth/me` 200、存档 204/200 |
| 前端"本地演示模式"角标 | 消失，确认走真实后端 |
| MySQL 8 表 `users` / `saves` | 注册与存档真实落库，`state_json` 原文完整 |
| Day7 存档（7 天剧本） | 200，`@Max(7)` 生效；旧 jar 上同请求返回 400 |
| 重启后端进程后重新登录读档 | 存档仍在，确认不是内存态 |

## 4. 人工验收

| 项 | 结果 | 说明 |
| --- | --- | --- |
| 结局文案与剧本逐字一致 | PASS | 8 个结局（6 主 + 2 补充）文案直接取自剧本原文；救援/出逃两句会拼当前队伍名字 |
| 每次选择后告知结果 | PASS | 行动 / 夜晚 / 路线 / 结局四类弹窗全部带结论条（等级 + 一句话 + 状态位变化） |
| 6 个被动都能被玩家看见 | PASS | 触发时打印 `【巧手】…`/`【嗅探】…` 等提示，与技术说明一致 |
| Day3 后文本与选项切换 | PASS | 截图与手点核对：求救 / 木筏两套 Day3~Day6 文本 |
| 资源 chips 与状态栏一致 | PASS | 每个场景自动对比前后状态生成 |
| 人物图片替换 | PASS | 7 个角色同名 PNG 放入 `public/images/characters/` 即可，或跑 `scripts/prepare-characters.mjs` 自动抠图 |
| 刷新后进度不丢 | PASS | `psi.run` 快照 + 每晚自动存档；旧版（`version=1`）快照自动丢弃 |
| 存档跨登录恢复 | PASS | 注册→存档→重新登录换新 token→读回，成员与队伍一致 |

## 5. 已知问题与限制

1. **MySQL 已实机验证**：MySQL 8.0.42 @ `127.0.0.1:3306`，库 `pixel_survival`，`db/schema-mysql.sql` 建表后 Hibernate `ddl-auto=validate` 校验通过。
   - 测试用 `test` profile 的 H2 内存库（`application-test.yml`），跑 `mvn test` 不会碰真实库。
   - 免安装场景可 `--spring.profiles.active=h2` 退回内嵌 H2，已实测可启动。
2. **难度曲线**：目标导向打法好结局 57.8%，乱点 13.0%（`simulate.py 600 both`）。中间 35.8% 集中在"功亏一篑"，是有意设计的差一步失败。
3. **本地演示模式**：没有 JDK + MySQL 时自动启用，用户与存档存在 localStorage，口令只做简单散列，**不可用于生产**。
4. **单存档**：每用户一条记录，多槽位属扩展项。
5. **旧存档不兼容**：`state.version !== 2` 的快照与存档会被判为不兼容（成员、`fever`、`toughUsed` 等字段在旧结构里不存在）。

## 6. 像素视觉与桌面版验收

### 6.1 网页版像素视觉

命令：`cd game-frontend && node e2e/pixel-shots.mjs`（需先 `npm run dev`）

```
· 00-crew-select.png       选人页：队长条 + 6 张候选卡（被动、台词、序号角标）
· 01-day-backdrop.png      白天背景 + 浮尘粒子
· 02-dialog-fade-in.png    弹窗淡入中途（260ms）
· 03-dialog-typing.png     打字机进行中
· 04-dialog-full-text.png  结论条 + 全文 + 资源变动
· 06-night-dialog.png      夜晚弹窗（夜景 + 篝火暖光 + 结论条"成了·一夜无事"）
· day2~day6-backdrop      逐天背景（Day4 已转风暴）
· 09-ending.png            结局页（插图 + 本局三人 + 风暴背景）
· 10-mobile.png            390×844 手机布局
· 11-mobile-dialog.png     手机端弹窗（单列：插图→结论条→正文→数值→结果与代价）

横向溢出 0px
控制台错误 0 条
```

| 项 | 结果 | 说明 |
| --- | --- | --- |
| 背景三态切换 | PASS | 900ms 交叉叠化，Day4 起转风暴，夜晚结算切夜晚，坏结局停在风暴 |
| 粒子层 | PASS | 浮尘 / 余烬 / 双层斜雨，按天气切换；位置用确定性哈希，无 hydration 警告 |
| 弹窗淡入淡出 | PASS | 300ms 淡入 + 上浮 18px，220ms 淡出后才切下一幕 |
| 结论条 | PASS | 4 档等级各一套配色，与 headline 并排，右侧挂状态位变化 |
| 打字机与分页 | PASS | 46 字/秒；点击直接出全文；170 字/页，优先段落边界断开 |
| 剧情插图 | PASS | 30 个行动 / 25 个事件 / 8 个结局 / 2 条路线全部有图，映射集中在 `game/data/illusts.ts` |
| 键盘操作 | PASS | 空格 / 回车推进，Esc 关闭，与桌面版一致 |
| 移动端 | PASS | 390px 无横向滚动；弹窗 `max-h-[92vh]` 内部滚动，按钮可点 |
| 无障碍降级 | PASS | `prefers-reduced-motion` 下动画降为 1ms、粒子与闪烁全关 |

### 6.2 桌面像素版（Pygame）

命令：`python main.py --selftest` / `python tools/smoke.py 8` / `python tools/simulate.py 600 both`

```
selftest ok: window 1280x720          （pygame-ce 2.5.8, SDL 2.32.10）
通过 8/8 局，分布：{'injury_death': 1, 'rescue': 4, 'signal_lost': 3}
600 局 目标导向：好结局 57.8%（救援 27.3% + 木筏 30.5%），功亏一篑 35.8%
600 局 乱点：    好结局 13.0%，功亏一篑 70.5%
```

| 项 | 结果 | 说明 |
| --- | --- | --- |
| 启动链路 | PASS | `start.bat desktop` 自动找 `py -3` / `python`，缺 pygame 时提示安装 |
| 选人页 | PASS | `CrewScene` 6 张画像卡，点选两个，支持「随机组队」 |
| 背景三态 | PASS | `ui/background.py` 0.9s 交叉淡入 + 粒子 + 暗角 |
| 弹窗动画 | PASS | `ui/dialog.py` 四态状态机，淡入 0.30s / 淡出 0.22s，结论条 + 四区块布局 |
| 无头回归 | PASS | `smoke.py` 从标题页走到结局；三张卡全锁死会断言报错，避免死局 |
| 存档 | PASS | 进天 / 行动 / 锁线各存一次到根目录 `save.json`，走结局或重开局清空 |
| 视觉验收 | PASS | `tools/capture.py` 12 张截图逐张目视校验（标题 / 选人 / 淡入 / 打字 / 选卡 / 结果 / 夜晚 / Day2 / 路线 / Day5 风暴 / 好结局 / 坏结局） |
