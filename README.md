# 像素生存岛 · 60s 避难所式短局生存

> **在线试玩**：<https://ccc-ccc3.github.io/pixel-survival-island/>
> 纯静态版本，免安装免后端，注册后直接开一局（存档存在浏览器本地）。

七天，一场逼近的风暴，一个队长和两名被冲上孤岛的同伴。白天做一个选择，夜里付一次代价；第三天必须选定逃生路线，第七天兑现结果。

- 单局 5～9 分钟，强调快速重玩
- 1 个主角 + 6 名候选队员：开局随机抽 2 个，也可以自己挑；6 个被动互不重复
- 每次选择都亮一条**结论条**（成了 / 有得有失 / 没成 / 致命 + 一句话结果），不看资源条也知道这一下成了没有
- 2 条主线（求救信号 / 自制木筏），6 种主结局 + 2 种判定补充结局
- 同一套剧本与数值，两种呈现：**网页版**（Next.js + Spring Boot + MySQL，带账号与云存档）与 **桌面像素版**（Python + Pygame，纯本地、开箱即跑）
- 前端 Next.js 16（App Router + TS + Tailwind v4），后端 Spring Boot 2.7（Java 8 + JWT + JPA + MySQL 8，可退内嵌 H2）

## 快速开始

### 方式零：一键启动（推荐）

双击项目根目录的 **`start.bat`**，它会自动：检查 java / mvn / node → 确认 MySQL 在跑 → 首次运行装前端依赖 → 分别开窗口起后端（8080）和前端（3000）→ 等两边都能访问 → 打开浏览器。

| 操作 | 命令 | 说明 |
| --- | --- | --- |
| 启动网页版 | `start.bat` | 默认连 MySQL（`pixel_survival`） |
| 启动网页版（免 MySQL） | `start.bat h2` | 退回内嵌 H2 文件库 |
| 启动桌面像素版 | `start.bat desktop` | Pygame 窗口 1280×720，不需要 Java / Node / MySQL |
| 启动桌面像素版（全屏） | `start.bat desktop-full` | 同上，全屏启动 |
| 停止网页版 | `stop.bat` | 杀掉占用 8080 / 3000 的进程 |

`start.bat desktop` 只需要一个装了 Pygame 的 Python：脚本会先找 `py -3` 或 `python`，缺 `pygame` 时问你一句要不要装（`pygame-ce`，API 与原版 `pygame` 完全兼容），然后直接进游戏。整个桌面版不连数据库、不起服务。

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
| 食物 | 8 | 每晚 -1，归零即饥饿倒下 |
| 淡水 | 9 | 每晚 -1，归零即脱水而亡 |
| 体力 | 12 | 行动消耗，夜晚 +4（报晓 +6），不足时行动按失败结算 |
| 绷带 | 2 | 受伤优先消耗，没有绷带伤口会持续恶化 |
| 士气 | 58 | ≤10 时队友连夜离队（分道扬镳） |
| 生命 | 10 | 带伤或高烧且归零则重伤不治 |

流程：登录 → 主菜单 → **选人页（随机 / 自选 2 名队员）** → Day1～Day6 每天「白天三选一 + 夜晚结算」→ **Day3 锁定路线** → Day7 终局判定 → 结局。

### 队员与被动

主角**奶娃固定在场且没有特殊能力**，另外 2 个名额从 6 名候选人里随机或自选：

| 队员 | 身份 | 被动 | 效果 |
| --- | --- | --- | --- |
| 奶粉 | 木工 | 巧手 | 建造/加工需要的木材、藤蔓各减 1 |
| 奶察 | 救护 | 急救 | 包扎不耗绷带；无绷带受伤只掉 1 血；高烧被压住 |
| 奶狗 | 猎手 | 嗅探 | 所有获得食物 +1；夜里野兽有 60% 被提前赶走 |
| 奶鼠 | 拾荒 | 机敏 | 搜刮成功率 +15%；外出 25% 额外捡到一份物资 |
| 奶蛋 | 苦力 | 厚壳 | 士气损失 -40%；生命首次归零保留 1 点（一局一次） |
| 奶鸡 | 守望 | 报晓 | 过夜额外 +2 体力，还能预报明天的风 |

被动只在统一的资源出口生效（`gain_food / lose_morale / inflict_injury / treat_injury / apply_tough_save`），触发时会打印一条 `【能力名】…` 提示，所以"为什么多了一个食物""为什么这刀没掉血"都看得见。

### 两条路线

- **求救线**：Day3 立第一块反光面（需镜面），Day4 接第二块拼成完整装置，Day5/6 抢修或加固。判定要求**进度 2 + 已加固**。
- **木筏线**：Day3 铺第一层（2 木 + 1 藤）→ Day4 第二层 → Day5 第三层试航，Day6 可以直接下水（进度 3），也可以加固再赌一夜（进度 ≥2 + 已加固）。

判定优先级（先命中即停）：淡水 → 食物 → 重伤/高烧 → 士气 → 主线进度。详见 `spec.md` 第 6 节。

## 项目结构

```
pixel-survival-island/
├── spec.md                     # 需求规格（资源表、分支、判定优先级、验收标准）
├── api.md                      # 接口契约（认证 + 存档）
├── test-plan.md / test-report.md
├── .trae/rules/project_rules.md
├── start.bat / stop.bat        # 一键启动 / 停止（双击即可，转调 start.ps1）
├── start.ps1                   # 启动逻辑：网页版（MySQL/H2）与桌面像素版共用一个入口
│
├── pixel-survival-backend/     # 【网页版·后端】Spring Boot 2.7（Java 8）+ JWT + JPA + MySQL 8（默认）/ H2
│   ├── pom.xml  .env.example  .env(本地，不提交)
│   ├── db/schema-mysql.sql     # MySQL 8 建库建表脚本
│   ├── scripts/smoke-backend.mjs # 接口冒烟脚本
│   └── src/main/java/com/example/survival/
│       ├── config/    SecurityConfig, OpenApiConfig
│       ├── controller/AuthController, SaveController
│       ├── service/   AuthService, SaveService
│       ├── repository/ entity/ dto/ exception/ security/
│
├── game-frontend/              # 【网页版·前端】Next.js 16
│   ├── src/app/                # 登录页 / 主菜单 / 游戏页 / 结局页 / api 转发
│   ├── src/components/         # CharacterAvatar StatusBar ActionCard EventLog SaveButton
│   │                           # PixelIcon PixelBackdrop（背景三态）StoryDialog（剧情弹窗）
│   ├── src/game/               # state.ts engine.ts rng.ts + data/*.ts（资源、天数、事件、结局、插图映射）
│   ├── src/lib/                # api.ts auth.ts runStore.ts localBackend.ts
│   ├── e2e/playthrough.mjs     # Playwright 端到端验收
│   ├── e2e/pixel-shots.mjs     # 像素视觉截图（逐天背景 + 弹窗 + 移动端）
│   ├── scripts/prepare-characters.mjs   # 立绘抠图 / 裁特写
│   └── public/images/          # characters/ 头像，bg/ 三态背景，illust/ 14 张剧情插图
│
├── main.py                     # 【桌面像素版】入口：窗口、主循环、转场、全屏、--selftest
├── requirements.txt            # 只有一个依赖：pygame-ce
├── game/                       # 桌面版纯逻辑层
│   ├── data.py                 # 全部剧本：日常事件、夜间事件、24 个行动、8 个结局
│   ├── engine.py               # 行动结算、路线锁定、夜晚结算、结局判定
│   ├── state.py                # GameState、资源上限、受伤机制、日志
│   ├── rng.py                  # 确定性随机（与 rng.ts 同一哈希，同种子同结果）
│   └── save.py                 # JSON 存档（项目根 save.json）
├── ui/                         # 桌面版表现层
│   ├── theme.py                # 尺寸、配色、字体、中文避头尾断行、圆角面板、矢量图标
│   ├── background.py           # 背景三态交叉淡入 + 粒子层 + 插图缓存
│   ├── dialog.py               # 淡入淡出图文弹窗（打字机 + 分页）
│   ├── widgets.py              # 按钮、行动卡、路线卡、HUD 资源条
│   └── scenes.py               # 标题页 / 游戏页 / 结局页
├── assets/                     # 桌面版素材，全部由脚本程序化生成
│   ├── bg/                     # day.png night.png storm.png（640×360）
│   ├── illust/                 # 14 张剧情插图（320×200）
│   └── chars/                  # 7 个角色立绘 + 头部特写（与网页版同一套 PNG）
├── tools/                      # 桌面版工具：make_assets / simulate / smoke / capture
└── shots/                      # 桌面版 12 张流程截图
```

### 引擎设计

- `engine.ts` 全是纯函数：`createRun / performAction / resolveNight / lockRoute / judgeFinal` 都返回 `{ state, scene }`，React 只负责保存与渲染。
- 队伍与被动集中在 `data/roster.ts`（Python：`game/roster.py`）：6 名队员各带一个唯一被动，剧本里只调 `gainFood / loseMorale / inflictInjury / treatInjury / applyToughSave`，不直接改数值，所以不会出现"某条分支漏算加成"。
- 每个 `Scene` 都带 `verdict`（成了/有得有失/没成/致命）与 `headline`（一句话结果），由剧本显式给出，不靠前端猜。
- 随机数不用 `Math.random()`，而是 `rng.ts` 里 `(seed, 抽取次数)` 的确定性哈希，因此**存档恢复后继续抽取不会漂移**，同一局可复现。
- 资源增减不手写，由 `diffDeltas(before, after)` 自动对比生成，避免"文案说 +3、实际 +2"。
- 桌面版 `game/engine.py` 是同一套逻辑的 Python 实现，`rng.py` 复用同一个哈希算法，所以两个版本在同一 seed 下会走出同一条路。

## 画面与动效（网页版）

网页版不是"一堆深色卡片堆文字"，背景、插图、弹窗都做了动效：

**背景三态，交叉淡入**（`components/PixelBackdrop.tsx`）。白天 / 夜晚 / 风暴三张像素图（640×360，与桌面版同一套）同时挂载，切换时靠 900ms 的 opacity 过渡叠化——新图淡入的同时旧图淡出，中间不会黑屏或闪白。触发规则：Day 1–3 白天，Day 4 起风暴，夜晚结算切夜晚，好结局回到白天、坏结局停在风暴。图用 `<img>` + `image-rendering: pixelated` 渲染，放大后是硬边色块而不是被浏览器糊成一团。

配套粒子层按天气换：白天是缓慢上浮的浮尘，夜晚是篝火暖光加向上飘的余烬，风暴是两层速度不同的斜雨（形成景深）。粒子位置用确定性哈希生成（`sin(i*127.1 + salt*311.7)` 取小数），服务端与客户端算出来一致，不会 hydration 报错。

**剧情弹窗，淡入淡出**（`components/StoryDialog.tsx`）。四态交替：打开时 300ms 内透明度 0→1、整块从下方浮起 18px（`cubic-bezier(0.16,1,0.3,1)`），背后遮罩同步变浓；关闭时 220ms 反向收缩，播完才通知页面切换下一幕——这样上一幕不会闪一下就被下一幕盖掉。

正文用打字机逐字显示（46 字/秒，等于桌面版的节奏），打完才能翻页；打字过程中点一下直接出全文。一页约 170 字，优先在段落边界断开，超长段才硬切。底部提示「点击 / 空格 继续」，`空格`/`回车` 推进、`Esc` 关闭，和桌面版键位一致。

**结论条**（v2.0 新增）。弹窗右侧最上方是一条高亮横条：左边是等级词（成了 / 有得有失 / 没成 / 致命，各配一套颜色），右边是这一下的一句话结果，例如「没成 · 水没取够，今晚要省着喝」；最右侧还会挂上状态位变化（`+ 受伤`、`+ 装置已加固`）。玩家不需要自己对照资源条算账。

左侧是剧情插图：每个行动、夜间事件、结局都映射到固定的图，映射表集中在 `game/data/illusts.ts`，数据层不关心表现层。右侧依次是结论条、正文、资源变动（`+3 淡水` 这种）。窄屏单列时插图在上，结论条紧跟其后，结果说明排在数值之后，读起来是"结论 → 过程 → 代价"。

结局页同样接入：顶部一张结局插图（按结局 id 选图），背景好结局转白天、坏结局停在风暴。

> 改图只需重跑 `python tools/make_assets.py --force`，再把 `assets/bg` 与 `assets/illust` 同步到 `game-frontend/public/images/` 下同名目录。

## 桌面像素版

网页版之外，仓库里还有一个 **Python + Pygame** 的实现。它不连数据库、不起服务，双击 `start.bat desktop` 就能玩，适合课堂演示、离线跑，或者单纯想看看像素画面。

### 操作

| 按键 / 操作 | 作用 |
| --- | --- |
| 鼠标左键 / `空格` / `回车` | 推进弹窗文字（打字中先出全文，再翻下一页，最后关闭） |
| `1` `2` `3` 或点击卡片 | 选择今天的行动 |
| 鼠标点击 / `1` `2` | 标题页后先进选人页：点两张卡选队员，或点「随机组队」 |
| 鼠标点击 | 选择逃生路线（Day 3 的路线卡） |
| `F11` | 窗口 / 全屏切换 |
| `Esc` | 回到标题页（进度已自动存档，可从「继续游戏」进入） |

每进入一天、每次行动结算后都会自动存档到根目录的 `save.json`；走到结局或点「重新开始」时清空。想手动重置就删掉这个文件。

### 两个重点效果

**背景三态切换**（`ui/background.py`）：`day` / `night` / `storm` 三张像素背景不是硬切，而是 0.9 秒**交叉淡入**——新图以缓动叠在旧图之上，完全铺满才卸下旧图，中间不会有黑屏或闪白。粒子层跟着状态换类型：白天浮尘、夜晚余烬、风暴斜雨，再统一叠一层暗角压暗四角，保证 UI 卡片上的文字始终可读。触发规则：Day 1–3 白天，Day 4 起风暴，夜晚事件切夜晚，坏结局停在风暴。

**带淡入淡出的图文弹窗**（`ui/dialog.py`）：四态状态机 `hidden → in → active → out`。

- 淡入 0.30 秒：透明度 0 → 255，整块从下往上浮 18px（`ease_out_cubic`），背后遮罩的浓度同步联动，形成"剧情浮上来"的层次；淡出 0.22 秒反向收缩，播完才真正隐藏，避免上一幕闪一下就被下一幕盖掉。
- 左侧剧情插图（320×200 最近邻放大，保持像素颗粒），右侧正文 + 数值变化（`+2 食物`）+ 状态备注。
- 打字机 46 字/秒逐字显示，一页装满自动分页，"点击 / 空格 继续"提示闪烁；打字过程中按一下直接出全文。
- 中文按字断行、英文按词断行，并做了**避头尾**处理（逗号、句号、右括号不出现在行首）。

### 素材与自检

全部图片由 `tools/make_assets.py` 用 Pillow 逐像素画出来（渐变天空、云团、椰树、礁石、木筏、无线电、急救包、野兽剪影），**不依赖外部素材，也不会有版权问题**。想改配色或重画：

```bash
python tools/make_assets.py --force     # 重绘 assets/ 下全部图片
```

调试与回归：

```bash
python main.py --selftest     # 无头跑 40 帧自退，验证环境是否正常
python tools/smoke.py 20      # 20 局无头点击跑通全流程
python tools/simulate.py 2000 # 2000 局纯逻辑跑分，看结局分布
python tools/capture.py       # 无头截取 11 个关键画面到 shots/
```

`smoke.py` 会断言"三张行动卡全锁死"这种情况必须报错，避免出现玩家无路可走的死局。

### 难度

`python tools/simulate.py 600 both` 的两条对照曲线（v2.0，7 天 / 6 角色）：

| 打法 | 好结局 | 功亏一篑 | 饥饿倒下 | 分道扬镳 |
| --- | --- | --- | --- | --- |
| 目标导向（先定路线，按剧本节奏推主线） | **57.8%** | 35.8% | 2.5% | 2.3% |
| 乱点（每天随便选一张） | 13.0% | 70.5% | 其余 | 其余 |

也就是说：想清楚再动手能过一半以上，瞎点基本只能看风暴把装置吹走。中间那段 35.8% 的"功亏一篑"是设计意图——差一步的失败比直接饿死更有记忆点。

## 替换人物图片

每个角色两张图，都放 `game-frontend/public/images/characters/`：

| 角色 | 全身立绘 | 头部特写 |
| --- | --- | --- |
| 奶娃（队长，固定在场） | `naiva.png` | `naiva-bust.png` |
| 奶粉（木工 · 巧手） | `naifen.png` | `naifen-bust.png` |
| 奶察（救护 · 急救） | `nacha.png` | `nacha-bust.png` |
| 奶狗（猎手 · 嗅探） | `naigou.png` | `naigou-bust.png` |
| 奶鼠（拾荒 · 机敏） | `naishu.png` | `naishu-bust.png` |
| 奶蛋（苦力 · 厚壳） | `naidan.png` | `naidan-bust.png` |
| 奶鸡（守望 · 报晓） | `naiji.png` | `naiji-bust.png` |

登录页用队长全身图，主菜单/选人页/游戏页/结局页用小头像（bust）。

- `CharacterAvatar` 的 `variant="full"` 用全身图（`object-contain`，竖版 1:1.42 画框），默认 `bust` 用头部特写（正方形，`object-cover`）。
- 七张图都必须**真透明背景**：拿 JPG 直接改名不行，深色面板上会露出白底。原始素材是带棋盘格的 JPG 时，用项目脚本一步处理：

```bash
cd game-frontend
node scripts/prepare-characters.mjs 原图.jpg naiva   # 抠背景 + 裁空白 + 缩到 900 高
                                                     # 同时输出 naiva-bust.png（256 方图特写）
```

- 换图后如果浏览器还显示旧图，是 Next 的图片优化缓存（`.next/dev/cache/images`）没更新，重启 `npm run dev` 即可。

## 测试

```bash
cd game-frontend
npm test                      # 引擎单测 40 条（含 1000 局随机模拟 + 目标导向对照）
npm run build                 # 构建 + 类型检查

npm run dev                   # 另开一个终端
node e2e/playthrough.mjs      # 端到端 15 项（含选人页与结论条），截图输出到 e2e/shots/
node e2e/pixel-shots.mjs      # 像素视觉验收：逐天背景 + 弹窗 + 移动端，输出 e2e/shots/pixel/
```

后端：

```bash
cd pixel-survival-backend
mvn test                      # 需要 JDK 8+；16 条（8 服务单测 + 8 接口集成，测试用 H2 内存库，不依赖本机 MySQL）
```

桌面像素版：

```bash
python main.py --selftest     # 无头跑 40 帧自退
python tools/smoke.py 20      # 20 局无头点击跑通全流程
python tools/simulate.py 2000 # 2000 局纯逻辑跑分（不渲染，很快）
```

## 与剧本的两处差异

剧本数值整体按原文实现，只有两处做了平衡调整（`spec.md` 5.9 有记录）：

1. Day1 取水失败（20%）原本"无收益"，会导致 Day2 夜必死且无法挽回，改为保底**淡水 +1**。
2. Day3 木筏线「外出收集材料」按剧本"有可能顺带找到食物、水源"实现为 50% 淡水 +1 / 50% 食物 +1。

## 已知限制

- 每个账号一条存档（多槽位、结局图鉴属扩展项）。
- 本地演示模式的口令仅做简单散列，不适用于生产。
- 按剧本数值难度偏高：Day1 不解决水源基本活不过 Day2，这是设计上的"第一课"。
