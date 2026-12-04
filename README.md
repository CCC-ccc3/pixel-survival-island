# 像素生存岛 · 60s 避难所式短局生存

五天，一场逼近的风暴，三个被冲上孤岛的人。白天做一个选择，夜里付一次代价；第三天必须选定逃生路线，第五天兑现结果。

- 单局 3～6 分钟，强调快速重玩
- 2 条主线（求救信号 / 自制木筏），6 种主结局 + 2 种判定补充结局
- 前端 Next.js 16（App Router + TS + Tailwind v4），后端 Spring Boot 2.7（Java 8 + JWT + JPA + MySQL 8，可退内嵌 H2）

## 快速开始

### 方式零：一键启动（推荐）

双击项目根目录的 **`start.bat`**，它会自动：检查 java / mvn / node → 确认 MySQL 在跑 → 首次运行装前端依赖 → 分别开窗口起后端（8080）和前端（3000）→ 等两边都能访问 → 打开浏览器。

| 操作 | 命令 | 说明 |
| --- | --- | --- |
| 启动 | `start.bat` | 默认连 MySQL（`pixel_survival`） |
| 启动（免 MySQL） | `start.bat h2` | 退回内嵌 H2 文件库 |
| 停止 | `stop.bat` | 杀掉占用 8080 / 3000 的进程 |

已经在跑的服务会被识别并跳过，重复双击不会起两份；关掉启动器窗口不影响服务，停服务用 `stop.bat` 或直接关那两个黑窗口。

> `start.bat` / `stop.bat` 只做转调，真正的逻辑在 `start.ps1`（UTF-8 带 BOM）。批处理文件保持纯 ASCII，是因为中文版 Windows 的 cmd 会按本地代码页按字节解析 `.bat`，直接写 UTF-8 中文会把行拆坏（实测会报 `'rorlevel' 不是内部或外部命令`）。要改脚本请改 `start.ps1`。

### 方式一：只跑前端（最快，无需 Java / MySQL）

```bash
cd game-frontend
npm install
npm run dev          # http://localhost:3000
```

后端没启动时，前端会自动切到**本地演示模式**（右上角有角标）：注册、登录、存档、读档全部可用，用户与存档存在浏览器 localStorage。适合演示玩法与 UI。

### 方式二：完整前后端（MySQL 8）

后端技术栈按本机环境定为 **Java 8 + Spring Boot 2.7.18**（Boot 3 要求 JDK 17+，本机 JDK 1.8.0_131 跑不了）。
数据库用本机 MySQL 8（`127.0.0.1:3306`），库名 `pixel_survival`，连接参数走 `.env`（已在 `.gitignore`，不提交）。

**1. 建库建表**（脚本自带 `CREATE DATABASE`，可重复执行）：

```bash
cd pixel-survival-backend
mysql -uroot -p < db/schema-mysql.sql
```

**2. 填连接信息**：把 `.env.example` 复制成 `.env`，改掉 `DB_PASSWORD`（其余默认就是 `127.0.0.1:3306 / pixel_survival / root`）。

**3. 启动后端**（默认 profile 就是 `mysql`，不用额外加参数）：

```bash
mvn spring-boot:run       # http://localhost:8080，Swagger: /swagger-ui.html
# 或：java -jar target/pixel-survival-backend-1.0.0.jar
```

启动日志里能看到 `The following 1 profile is active: "mysql"` 和 `survival-pool - Start completed.`
即表示连库成功；`ddl-auto=validate` 会校验实体与表结构，不一致会直接启动失败（避免表和代码悄悄错位）。

前端另开终端：

```bash
cd game-frontend
npm run dev               # http://localhost:3000
```

`.env.local` 里的 `BACKEND_URL` 指向上面的后端地址（默认 `http://localhost:8080`）。浏览器的所有请求都打到 `localhost:3000/api/*`，由 Next 的 Route Handler 转发，浏览器不直接访问 8080，因此没有跨域问题。

#### 不想装 MySQL：退回内嵌 H2

```bash
java -jar target/pixel-survival-backend-1.0.0.jar --spring.profiles.active=h2
```

数据落在 `pixel-survival-backend/data/pixel-survival.mv.db`，H2 控制台 <http://localhost:8080/h2-console>（JDBC URL `jdbc:h2:file:./data/pixel-survival`，用户名 `sa`、密码空）。删掉 `data` 目录即复位。

## 玩法

| 资源 | 初始 | 说明 |
| --- | --- | --- |
| 食物 | 3 | 每晚 -1，归零即饥饿倒下 |
| 淡水 | 2 | 每晚 -1，归零即脱水而亡 |
| 体力 | 10 | 行动消耗，夜晚 +3，不足时行动按失败结算 |
| 绷带 | 2 | 受伤优先消耗，没有绷带伤口会持续恶化 |
| 士气 | 60 | ≤10 时队友连夜离队（分道扬镳） |
| 生命 | 10 | 带伤且归零则重伤不治 |

流程：登录 → 主菜单 → Day1～Day4 每天「白天三选一 + 夜晚结算」→ **Day3 锁定路线** → Day5 终局判定 → 结局。

两条路线：

- **求救线**：需要镜面碎片架反光装置（Day3），Day4 必须守装置加固，否则第五天被风暴吹毁。
- **木筏线**：需要木材 + 藤蔓推进度，Day4 可选择立刻出海（进度 ≥2）或加固后拖到 Day5（高风险）。

判定优先级（先命中即停）：淡水 → 食物 → 重伤 → 士气 → 主线进度。详见 `spec.md` 第 6 节。

## 项目结构

```
pixel-survival-island/
├── spec.md                     # 需求规格（资源表、分支、判定优先级、验收标准）
├── api.md                      # 接口契约（认证 + 存档）
├── test-plan.md / test-report.md
├── .trae/rules/project_rules.md
├── start.bat / stop.bat        # 一键启动 / 停止（双击即可，转调 start.ps1）
├── start.ps1                   # 启动逻辑：环境检查、起后端与前端、等端口、开浏览器
├── pixel-survival-backend/     # Spring Boot 2.7（Java 8）+ JWT + JPA + MySQL 8（默认）/ H2
│   ├── pom.xml  .env.example  .env(本地，不提交)
│   ├── db/schema-mysql.sql     # MySQL 8 建库建表脚本
│   ├── scripts/smoke-backend.mjs # 接口冒烟脚本
│   └── src/main/java/com/example/survival/
│       ├── config/    SecurityConfig, OpenApiConfig
│       ├── controller/AuthController, SaveController
│       ├── service/   AuthService, SaveService
│       ├── repository/ entity/ dto/ exception/ security/
├── game-frontend/
│   ├── src/app/                # 登录页 / 主菜单 / 游戏页 / 结局页 / api 转发
│   ├── src/components/         # CharacterAvatar StatusBar ActionCard EventLog SaveButton PixelIcon
│   ├── src/game/               # state.ts engine.ts rng.ts + data/*.ts（资源、天数、事件、结局）
│   ├── src/lib/                # api.ts auth.ts runStore.ts localBackend.ts
│   ├── e2e/playthrough.mjs     # Playwright 端到端验收
│   ├── scripts/prepare-characters.mjs   # 立绘抠图 / 裁特写
│   └── public/images/characters/  naiva|naifen|nacha{.png,-bust.png}
```

### 引擎设计

- `engine.ts` 全是纯函数：`performAction / resolveNight / lockRoute / judgeFinal` 都返回 `{ state, scene }`，React 只负责保存与渲染。
- 随机数不用 `Math.random()`，而是 `rng.ts` 里 `(seed, 抽取次数)` 的确定性哈希，因此**存档恢复后继续抽取不会漂移**，同一局可复现。
- 资源增减不手写，由 `diffDeltas(before, after)` 自动对比生成，避免"文案说 +3、实际 +2"。

## 替换人物图片

每个角色两张图，都放 `game-frontend/public/images/characters/`：

| 角色 | 全身立绘 | 头部特写 | 展示位置 |
| --- | --- | --- | --- |
| 奶娃（队长） | `naiva.png` | `naiva-bust.png` | 登录页三人全身（full）、主菜单/游戏页/结局页小头像（bust） |
| 奶粉（队员一） | `naifen.png` | `naifen-bust.png` | 同上 |
| 奶察（队员二） | `nacha.png` | `nacha-bust.png` | 同上 |

- `CharacterAvatar` 的 `variant="full"` 用全身图（`object-contain`，竖版 1:1.42 画框），默认 `bust` 用头部特写（正方形，`object-cover`）。
- 三张图必须**真透明背景**：拿 JPG 直接改名不行，深色面板上会露出白底。原始素材是带棋盘格的 JPG 时，用项目脚本一步处理：

```bash
cd game-frontend
node scripts/prepare-characters.mjs 原图.jpg naiva   # 抠背景 + 裁空白 + 缩到 900 高
                                                     # 同时输出 naiva-bust.png（256 方图特写）
```

- 换图后如果浏览器还显示旧图，是 Next 的图片优化缓存（`.next/dev/cache/images`）没更新，重启 `npm run dev` 即可。

## 测试

```bash
cd game-frontend
npm test                      # 引擎单测 26 条（含 3000 局随机模拟）
npm run build                 # 构建 + 类型检查

npm run dev                   # 另开一个终端
node e2e/playthrough.mjs      # 端到端 9 项，截图输出到 e2e/shots/
```

后端：

```bash
cd pixel-survival-backend
mvn test                      # 需要 JDK 8+；16 条（8 服务单测 + 8 接口集成，测试用 H2 内存库，不依赖本机 MySQL）
```

## 与剧本的两处差异

剧本数值整体按原文实现，只有两处做了平衡调整（`spec.md` 5.9 有记录）：

1. Day1 取水失败（20%）原本"无收益"，会导致 Day2 夜必死且无法挽回，改为保底**淡水 +1**。
2. Day3 木筏线「外出收集材料」按剧本"有可能顺带找到食物、水源"实现为 50% 淡水 +1 / 50% 食物 +1。

## 已知限制

- 每个账号一条存档（多槽位、结局图鉴属扩展项）。
- 本地演示模式的口令仅做简单散列，不适用于生产。
- 按剧本数值难度偏高：Day1 不解决水源基本活不过 Day2，这是设计上的"第一课"。
