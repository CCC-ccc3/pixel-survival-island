# 测试报告（test-report.md）

执行时间：2026-12-04　|　环境：Windows 11 / Node 22.22 / Next 16.5 / npm 10.9 / **JDK 1.8.0_131 + Maven 3.9.16** / **MySQL 8.0.42**

## 0. 结论速览

| 层 | 用例数 | PASS | FAIL | BLOCKED | 备注 |
| --- | --- | --- | --- | --- | --- |
| 前端引擎单测（Vitest） | 26 | 26 | 0 | 0 | 含 3000 局随机模拟 |
| 端到端（Playwright） | 9 | 9 | 0 | 0 | **真实后端**（Spring Boot 8080 + MySQL 8），控制台零报错 |
| 构建与类型检查 | 2 | 2 | 0 | 0 | `next build` + `tsc --noEmit` |
| 后端单测（JUnit + Mockito） | 8 | 8 | 0 | 0 | JDK 8 实跑 |
| 接口集成测试（MockMvc + H2） | 8 | 8 | 0 | 0 | 注册/鉴权/存档/校验全链路 |
| 真实进程联调 | 6 | 6 | 0 | 0 | `java -jar` 起 Tomcat，前端走 3000 → 8080 真实请求 |
| 像素视觉验收（Playwright） | 3 | 3 | 0 | 0 | 三态背景 + 弹窗动画 + 移动端，11 张截图，控制台零报错 |
| 桌面像素版（Pygame） | 3 | 3 | 0 | 0 | 自检 + 20 局无头点击 + 2000 局纯逻辑跑分 |

> 后端已从 Spring Boot 3（JDK 17+）降级到 **Spring Boot 2.7.18 + Java 8**，与本机 JDK 1.8.0_131 对齐，
> 数据库跑本机 **MySQL 8.0.42**（`pixel_survival` 库）；测试用 `test` profile 的 H2 内存库，与真实库隔离。

## 1. 前端引擎单测

命令：`cd game-frontend && npm test`

```
✓ src/game/__tests__/engine.test.ts (26 tests) 184ms
  Test Files  1 passed (1)
       Tests  26 passed (26)
```

覆盖点：

- 初始资源与剧本一致（E-01）
- 结局判定优先级 9 条，含边界 morale=10 / 11、无伤 hp=0（E-02 ~ E-10）
- 夜晚结算推进天数、体力回升（E-11）
- 同种子重复结算完全一致，验证"存档恢复后可复现"（E-12）
- Day3 路线锁定后选项切换、二次锁定抛错（E-13 / E-14）
- 体力不足走失败分支（E-15）、资源归零立即结束（E-16）
- 六种主结局各一条可走通路径（E-17），其中：
  - 脱水：Day1 未取到水 → Day2 夜
  - 饥饿：持续不补食物 → 第 3 夜
  - 重伤：带伤 + 无绷带 + 生命 2 → 夜间恶化
  - 分道：士气 5 进入 Day5 判定
  - 救援：Day3 架装置 + Day4 加固 → 判定通过
  - 木筏：Day4-A 进度 2 直接出发
- 3000 局随机模拟：天数 ≤5、资源不越界、日志 ≤60 条、结局 id 合法（E-18）
- 800 局随机游玩出现 ≥3 种结局（E-19）

## 2. 端到端测试

命令：`cd game-frontend && node e2e/playthrough.mjs`（需先 `npm run dev`）

```
PASS 注册后进入主菜单
PASS 人物图片加载 7/7
PASS 进入游戏页
PASS 走完一整局 — 共 12 步
PASS 结局页展示结局标题 — 饥饿倒下
PASS 结局后可返回主菜单
PASS 主菜单显示存档摘要
PASS 继续游戏可恢复进度 — /game
PASS 375–390px 宽度无横向滚动 — overflow=0px
==== 汇总 ==== PASS 9 / 9
```

截图存于 `game-frontend/e2e/shots/`：

| 文件 | 内容 |
| --- | --- |
| 01-menu.png | 主菜单、角色卡、存档槽 |
| 02-game-day1.png | 游戏页 Day1：人物栏、状态栏、三个行动（C 因木材不足置灰） |
| 03-scene.png | 夜晚结算场景：资源变动 chips、日志 |
| 05-ending.png | 结局页：饥饿倒下 |
| 06-menu-with-save.png | 结局后回主菜单，存档摘要仍在 |
| 07-mobile.png | 390px 窄屏，状态栏两列、无横向滚动 |

### 2.1 过程中发现并修复的问题

| # | 现象 | 原因 | 处理 |
| --- | --- | --- | --- |
| 1 | 首次 E2E 卡在游戏页 | 脚本选中了被禁用的行动卡（含"体力 -1"文案） | 选择器加 `:not([disabled])` |
| 2 | 控制台连续 503 报错 | 后端未启动，每次存档都先请求真实接口 | 演示会话下存档/读档直接走本地，认证仍尝试真实后端 |
| 3 | 场景标题与顶部天数不一致 | 夜晚结算后天数已 +1，标题仍属前一天 | `Scene` 增加 `day` 字段，顶部标题以场景为准 |
| 4 | 桌面端状态栏 3 列挤成"体 力" | 侧栏宽 290px 却用了 `sm:grid-cols-3` | 改为固定 2 列 |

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
| 重启后端进程后重新登录读档 | 存档仍在（`day=4 / raft`），确认不是内存态 |

## 4. 人工验收

| 项 | 结果 | 说明 |
| --- | --- | --- |
| 结局文案与剧本逐字一致 | PASS | 8 个结局（6 主 + 2 补充）文案直接取自剧本原文 |
| Day3 后文本与选项切换 | PASS | 截图与手点核对：求救/木筏两套 Day3、Day4 文本 |
| 资源 chips 与状态栏一致 | PASS | 每个场景自动对比前后状态生成 |
| 人物图片替换 | PASS | 换 `public/images/characters/*.png` 与 `*-bust.png` 同名文件即可，或跑 `scripts/prepare-characters.mjs` 自动抠图 |
| 刷新后进度不丢 | PASS | `psi.run` 快照 + 每晚自动存档 |
| 存档跨登录恢复 | PASS | 注册→存档→重新登录换新 token→读回，数据一致；重启后端进程后依旧可读 |

## 5. 已知问题与限制

1. **MySQL 已实机验证**：MySQL 8.0.42 @ `127.0.0.1:3306`，库 `pixel_survival`，`db/schema-mysql.sql` 建表后 Hibernate `ddl-auto=validate` 校验通过；接口冒烟、端到端 9 项、重启后读档均在真实 MySQL 上跑通。
   - 补充说明：测试用 `test` profile 的 H2 内存库（`application-test.yml`），跑 `mvn test` 不会碰真实库。
   - 免安装场景可 `--spring.profiles.active=h2` 退回内嵌 H2，已实测可启动。
2. **难度偏高**：按剧本数值，Day1 若完全不取水，Day2 夜必定脱水；Day1～Day4 共 4 晚固定消耗食物 4、淡水 4，而初始只有 3 食物 2 淡水，必须靠行动补给。这是剧本设定，已在 `spec.md` 5.9 记录两处必要的平衡调整。
3. **本地演示模式**：没有 JDK + MySQL 时自动启用，用户与存档存在 localStorage，口令只做简单散列，**不可用于生产**。
4. **单存档**：每用户一条记录，多槽位属扩展项。

## 6. 像素视觉与桌面版验收

### 6.1 网页版像素视觉

命令：`cd game-frontend && node e2e/pixel-shots.mjs`（需先 `npm run dev`）

```
· 01-day-backdrop.png      白天背景 + 浮尘粒子
· 02-dialog-fade-in.png    弹窗淡入中途（260ms）
· 03-dialog-typing.png     打字机进行中
· 04-dialog-full-text.png  点击后直接出全文
· 06-night-dialog.png      夜晚弹窗（夜景 + 篝火暖光）
· day2/day3/day4-backdrop  逐天背景（Day4 已转风暴）
· 09-ending.png            结局页（插图 + 风暴背景）
· 10-mobile.png            390×844 手机布局
· 11-mobile-dialog.png     手机端弹窗（单列，插图在上）

横向溢出 0px
控制台错误 0 条
```

| 项 | 结果 | 说明 |
| --- | --- | --- |
| 背景三态切换 | PASS | 900ms 交叉叠化，Day4 起转风暴，夜晚结算切夜晚，坏结局停在风暴 |
| 粒子层 | PASS | 浮尘 / 余烬 / 双层斜雨，按天气切换；位置用确定性哈希，无 hydration 警告 |
| 弹窗淡入淡出 | PASS | 300ms 淡入 + 上浮 18px，220ms 淡出后才切下一幕 |
| 打字机与分页 | PASS | 46 字/秒；点击直接出全文；170 字/页，优先段落边界断开 |
| 剧情插图 | PASS | 18 个行动 / 16 个事件 / 8 个结局 / 2 条路线全部有图，映射集中在 `game/data/illusts.ts` |
| 键盘操作 | PASS | 空格 / 回车推进，Esc 关闭，与桌面版一致 |
| 移动端 | PASS | 390px 无横向滚动；弹窗 `max-h-[92vh]` 内部滚动，按钮可点 |
| 无障碍降级 | PASS | `prefers-reduced-motion` 下动画降为 1ms、粒子与闪烁全关 |

### 6.2 桌面像素版（Pygame）

命令：`python main.py --selftest` / `python tools/smoke.py 20` / `python tools/simulate.py 2000`

```
selftest ok: window 1280x720          （pygame-ce 2.5.8, SDL 2.32.10）
通过 20/20 局，分布：{'dehydration': 15, 'signal_lost': 3, 'starvation': 2}
2000 局随机：好结局约 0.4%，8 种结局全部出现
```

| 项 | 结果 | 说明 |
| --- | --- | --- |
| 启动链路 | PASS | `start.bat desktop` 自动找 `py -3` / `python`，缺 pygame 时提示安装 |
| 背景三态 | PASS | `ui/background.py` 0.9s 交叉淡入 + 粒子 + 暗角 |
| 弹窗动画 | PASS | `ui/dialog.py` 四态状态机，淡入 0.30s / 淡出 0.22s，打字机 + 分页 + 避头尾断行 |
| 无头回归 | PASS | `smoke.py` 20 局点击跑通；三张卡全锁死会断言报错，避免死局 |
| 存档 | PASS | 进天 / 行动 / 锁线各存一次到根目录 `save.json`，走结局或重开局清空 |
| 视觉验收 | PASS | `tools/capture.py` 11 张截图逐张目视校验 |
