# 像素生存岛 · 60s 避难所式短局生存

> **在线试玩**：<https://ccc-ccc3.github.io/pixel-survival-island/>
> 纯静态版本，免安装免后端，注册后直接开一局（存档存在浏览器本地）。

十二天，一场逼近的风暴，三个被冲上孤岛的同伴。开局自己挑三个人、指定一名队长；此后每一天都要决定：干什么、派谁去、谁守夜、口粮怎么分。

- 单局 8～14 分钟，强调快速重玩
- **7 名可选角色**，开局自选 **3 名**并指定 **1 名队长**；每人一个**正面能力** + 一个**负面能力**，士气、生命、伤病都是**个人级**
- 每次行动前先**派遣**：派谁去、这个人本事够不够、还听不听指挥，直接决定成功率与结果
- 夜里可选**值夜 / 全员睡觉 / 听天由命**，再决定**口粮分配**；服从度太低会偷物资、会半夜走人
- 结局分**好 / 遗憾 / 坏**三档：三人一起逃出去 / 有人没撑住但剩下的逃出去了 / 一个都没剩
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
| 食物 | 18 | 每夜按人头吃（每人 1 份），不够就有人挨饿 |
| 淡水 | 18 | 同上；奶蛙【贪凉】每晚额外喝 1 份 |
| 体力 | 14（上限 24，奶蛋在场时 22） | 行动消耗，夜晚 +5，体力不足硬撑时成功率只有 12% |
| 绷带 | 2 | 处理伤口、清毒、退烧都要用；奶察【急救】不耗绷带 |
| 士气 | 62（队长 77） | **个人级**，决定服从度；服从 < 30 偷东西，< 15 半夜走人 |
| 生命 | 10（每人） | 归零即阵亡；奶蛋【厚壳】能替自己挡一次 |

流程：登录 → 主菜单 → **选人页（7 选 3 + 点槽位定队长）** → Day1～Day12 每天「选行动 → 派遣 → 结算 → 值夜 / 分口粮 → 夜晚」→ **Day3 锁定路线** → 第 12 夜之后终局判定 → 三档结局。

### 七个角色：一正一负

三个位置、七个人选，每人都是一份能力 + 一份代价，没有纯赚的选择：

| 角色 | 定位 | 正面能力 | 负面能力 | 擅长（派遣加成） |
| --- | --- | --- | --- | --- |
| 奶蛙 | 泅水 | 两栖：water / swim 类行动更容易成，夜里能舔到露水 | 贪凉：每晚多喝 1 份水，暴晒下更容易中暑 | 取水 2 / 涉水 2 / 建造 1 |
| 奶粉 | 木工 | 巧手：建造与加工类行动加成高 | 慢性子：由他参与的行动体力 +1 | 建造 2 / 搬运 1 |
| 奶察 | 救护 | 急救：处理伤口不耗绷带，还会顺手压住中毒 | 体弱：自己恢复得慢，也容易病倒 | 医护 2 / 采集 1 |
| 奶狗 | 猎手 | 嗅探：所有食物收益 +1 | 莽撞：涉险行动额外受伤概率 +15% | 狩猎 2 / 采集 1 / 攀爬 1 |
| 奶鼠 | 拾荒 | 机敏：搜刮 / 攀爬类行动加成高，常有意外收获 | 手快：士气一低，偷物资的概率翻倍 | 搜刮 2 / 攀爬 1 |
| 奶蛋 | 苦力 | 厚壳：士气损失 -40%，生命第一次归零保留 1 点（一局一次） | 迟缓：不能单独干细活，个人体力上限 -2 | 搬运 2 / 建造 1 |
| 奶鸡 | 守望 | 报晓：值夜不困、也不会睡着，全队多恢复体力 | 神经质：士气低时整夜睡不着 | 值守 2 / 辨向 1 |

能力只在统一的数值出口生效（`gain_food / change_morale / hurt / add_status / apply_tough_saves`），触发时必打一条 `【能力名】…` 提示，所以"为什么多了一个食物""为什么这刀没掉血"都看得见。

**队长**士气比队员高 15 点，掌握两件事：

- **分配口粮**：平均分 / 队长先吃 / 伤病优先，偏心会让没吃到的人记很久；
- **调动人员**：士气低于 40 时只能派一个人干活，低于 22 时只有他自己还愿意动。

### 派遣：结果由「派谁去」决定

每张行动卡都声明了自己需要哪种本事（取水 / 建造 / 搜刮 / 医护 / 值守 / 辨向 …）和能派几个人。成功率大致是：

```
成功率 = (基础成功率 + 0.09 × 被派人的本事分之和) × (0.55 + 平均服从度 / 220) + 0.05
```

所以同样的行动，派对口的人成功率能高一截（截图里 75% 的取水，派奶蛙能到 91%）；派一个不服管的、或者派体力已经见底的人去，就会走失败分支。负面能力也在这一步生效：慢性子多花体力、莽撞额外受伤、迟缓不能单独干细活。

### 服从度与背叛

```
服从度 = (士气 - 5) × 1.15 - 疲劳 × 3 - (伤残 8) - (生病或中毒 5)     夹到 0–100
```

- 服从 < 30：夜里可能**偷物资**（食物 / 淡水 / 绷带），有值夜的人在看守时有概率被当场抓住；
- 服从 < 15：45% 概率**半夜自己走人**，还会带走 1 份食物，全队士气 -6；
- 队长士气崩了，队伍就带不动了 —— 这是「别只顾着推主线」的主要惩罚。

### 夜里的两个决定

| 值夜 | 效果 |
| --- | --- |
| 安排人值夜 | 野兽 / 偷窃 / 物资损失 / 风暴四类事件有 60% 概率被提前发现（值守专精 85%）；守的人第二天体力 -2 |
| 全员睡觉 | 全员多恢复 1 点体力，但夜里出事没人拦 |
| 听天由命 | 随机指一个人值夜，30% 概率他先睡着：等于没人守，而且他士气 -3 |

口粮三选一：**平均分**（够吃时全员士气 +1）、**队长先吃**（队长 +3，队员 -1，不够时队员额外 -4）、**伤病优先**（伤最重的先吃，生命 +1、士气 +3）。

### 两条路线

- **求救线**：攒镜面 → 上高地架装置 → 校准角度 → 撑过风暴。判定要求**进度 2 + 装置已加固**。
- **木筏线**：砍树收集木材藤蔓 → 一层层扎 → 加固 → 下水。判定要求**进度 3**，或**进度 ≥2 且已加固**。

### 三档结局

| 档位 | 条件 |
| --- | --- |
| 好结局 | 三个人一起逃出去（`rescue` / `raft_escape` 且 3 人存活） |
| 遗憾结局 | 有人没撑住，但剩下的人逃出去了；或三个人都在、谁也没走成 |
| 坏结局 | 一个都没剩 |

判定优先级（先命中即停）：全员阵亡 → 主线完成度 → 分道扬镳 / 路线失败。详见 `spec.md` 第 6 节。

## 项目结构

```
pixel-survival-island/
├── spec.md                     # 需求规格（资源表、派遣、服从度、判定优先级、验收标准）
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
│   ├── src/app/                # 登录页 / 主菜单 / 选人页 / 游戏页 / 结局页 / api 转发
│   ├── src/components/         # CharacterAvatar StatusBar ActionCard EventLog SaveButton
│   │                           # PixelIcon PixelBackdrop（背景三态）StoryDialog（剧情弹窗）
│   ├── src/game/               # state.ts engine.ts effects.ts rng.ts
│   │   └── data/               # roster.ts script.ts(加载 scenario.json) days.ts endings.ts illusts.ts
│   ├── src/lib/                # api.ts auth.ts runStore.ts localBackend.ts
│   ├── e2e/playthrough.mjs     # Playwright 端到端验收（25 项）
│   ├── e2e/pixel-shots.mjs     # 像素视觉截图（逐天背景 + 派遣 + 值夜 + 弹窗 + 移动端）
│   ├── scripts/prepare-characters.mjs   # 立绘抠图 / 裁特写
│   └── public/images/          # characters/ 头像，bg/ 三态背景，illust/ 14 张剧情插图
│
├── main.py                     # 【桌面像素版】入口：窗口、主循环、转场、全屏、--selftest
├── requirements.txt            # 只有一个依赖：pygame-ce
├── game/                       # 桌面版纯逻辑层
│   ├── scenario.py             # ★ 唯一剧本源：12 天 / 32 张行动卡 / 25 个事件 / 9 个结局
│   ├── data.py                 # 把 scenario 包成引擎能用的对象
│   ├── effects.py              # 效果解释器（把声明式效果落到状态上）
│   ├── engine.py               # 派遣、行动结算、路线锁定、值夜/口粮、结局判定
│   ├── roster.py               # 7 个角色：正负面能力 + 技能表 + 队长加成
│   ├── state.py                # GameState、个人级士气/生命/伤病、服从度
│   ├── rng.py                  # 确定性随机（与 rng.ts 同一哈希，同种子同结果）
│   └── save.py                 # JSON 存档（项目根 save.json）
├── ui/                         # 桌面版表现层
│   ├── theme.py                # 尺寸、配色、字体、中文避头尾断行、圆角面板、矢量图标
│   ├── background.py           # 背景三态交叉淡入 + 粒子层 + 插图缓存
│   ├── dialog.py               # 淡入淡出图文弹窗（打字机 + 分页 + 队伍状态区）
│   ├── widgets.py              # 按钮、行动卡、角色卡、ChoiceTile、两行 HUD
│   └── scenes.py               # 标题页 / 选人页 / 游戏页（选卡·派遣·值夜）/ 结局页
├── assets/                     # 桌面版素材，全部由脚本程序化生成
│   ├── bg/                     # day.png night.png storm.png（640×360）
│   ├── illust/                 # 14 张剧情插图（320×200）
│   └── chars/                  # 7 个角色立绘 + 头部特写（与网页版同一套 PNG）
├── tools/                      # 桌面版工具：build_scenario / make_assets / simulate / smoke / capture
└── shots/                      # 桌面版 15 张流程截图
```

### 单剧本源 + 双解释器

v3 起剧本只写一处：

```
game/scenario.py  ──tools/build_scenario.py──▶  game-frontend/src/game/data/scenario.json
      │                                                    │
      ▼                                                    ▼
game/effects.py（Python 解释器）                  src/game/effects.ts（TS 解释器）
```

`scenario.py` 只声明"发生了什么"（`add / morale / hurt / status / progress / chance / ending` 这些原子效果），不写"怎么算"；两边各有一份语义相同的解释器把效果落到状态上。改剧情、改数值、改概率只改 `scenario.py`，然后：

```bash
python tools/build_scenario.py     # 导出 scenario.json（12 天 / 32 行动 / 25 事件 / 9 结局）
```

这样桌面版和网页版不可能漂移 —— 它们读的是同一份数据。

### 引擎设计

- `engine.ts` 全是纯函数：`createRun / performAction / lockRoute / resolveNight / judgeFinal` 都返回 `{ state, scene }`，React 只负责保存与渲染。
- 派遣决策独立成三个查询：`dispatchOptions`（谁能去、本事多少、服从多少）、`canDispatch`（这次能不能派，不能就返回一句原因）、`successChance`（预计成功率）。界面只负责展示，不参与判定。
- 每个 `Scene` 都带 `verdict`（成了/有得有失/没成/致命）、`headline`（一句话结果）、`assigned`（派了谁）和 `crewStatus`（结算后三人的士气/生命/伤病快照）。
- 随机数不用 `Math.random()`，而是 `rng.ts` 里 `(seed, 抽取次数)` 的确定性哈希，因此**存档恢复后继续抽取不会漂移**，同一局可复现。
- 资源增减不手写，由 `diffDeltas(before, after)` 自动对比生成；状态变化（受伤 / 中毒 / 阵亡）由 `statusChanges` 生成，避免"文案说 +3、实际 +2"。
- 桌面版 `game/engine.py` 是同一套逻辑的 Python 实现，`rng.py` 复用同一个哈希算法，所以两个版本在同一 seed 下会走出同一条路。

## 画面与动效（网页版）

网页版不是"一堆深色卡片堆文字"，背景、插图、弹窗都做了动效：

**背景三态，交叉淡入**（`components/PixelBackdrop.tsx`）。白天 / 夜晚 / 风暴三张像素图（640×360，与桌面版同一套）同时挂载，切换时靠 900ms 的 opacity 过渡叠化——新图淡入的同时旧图淡出，中间不会黑屏或闪白。触发规则：Day 1–3 白天，Day 4 起风暴，夜晚结算切夜晚，好结局回到白天、坏结局停在风暴。图用 `<img>` + `image-rendering: pixelated` 渲染，放大后是硬边色块而不是被浏览器糊成一团。

配套粒子层按天气换：白天是缓慢上浮的浮尘，夜晚是篝火暖光加向上飘的余烬，风暴是两层速度不同的斜雨（形成景深）。粒子位置用确定性哈希生成（`sin(i*127.1 + salt*311.7)` 取小数），服务端与客户端算出来一致，不会 hydration 报错。

**剧情弹窗，淡入淡出**（`components/StoryDialog.tsx`）。四态交替：打开时 300ms 内透明度 0→1、整块从下方浮起 18px（`cubic-bezier(0.16,1,0.3,1)`），背后遮罩同步变浓；关闭时 220ms 反向收缩，播完才通知页面切换下一幕——这样上一幕不会闪一下就被下一幕盖掉。

正文用打字机逐字显示（46 字/秒，等于桌面版的节奏），打完才能翻页；打字过程中点一下直接出全文。一页约 170 字，优先在段落边界断开，超长段才硬切。底部提示「点击 / 空格 继续」，`空格`/`回车` 推进、`Esc` 关闭，和桌面版键位一致。

**结论条**。弹窗右侧最上方是一条高亮横条：左边是等级词（成了 / 有得有失 / 没成 / 致命，各配一套颜色），右边是这一下的一句话结果；最右侧还会挂上状态位变化（`+ 受伤`、`+ 中毒`、`− 奶蛋 阵亡`）。玩家不需要自己对照资源条算账。

**队伍状态区**。结论条下面紧跟三张小卡，每张写名字、队长标、士气、生命、当前伤病 —— 结算完立刻能看到"这一下谁付出了什么"。

左侧是剧情插图：每个行动、夜间事件、结局都映射到固定的图，映射表集中在 `game/data/illusts.ts`，数据层不关心表现层。右侧依次是结论条、正文、队伍状态、资源变动。窄屏单列时插图在上，结论条紧跟其后，读起来是"结论 → 过程 → 代价"。

> 改图只需重跑 `python tools/make_assets.py --force`，再把 `assets/bg` 与 `assets/illust` 同步到 `game-frontend/public/images/` 下同名目录。

## 桌面像素版

网页版之外，仓库里还有一个 **Python + Pygame** 的实现。它不连数据库、不起服务，双击 `start.bat desktop` 就能玩，适合课堂演示、离线跑，或者单纯想看看像素画面。

### 操作

| 按键 / 操作 | 作用 |
| --- | --- |
| 鼠标左键 / `空格` / `回车` | 推进弹窗文字（打字中先出全文，再翻下一页，最后关闭） |
| `1` `2` `3` 或点击卡片 | 选择今天的行动 |
| 鼠标点击 | 选人页：点卡片选人（可选 7 人，队伍 3 人），点底部槽位指定队长 |
| 鼠标点击 | 派遣面板：点人物卡加人/减人，点确认条出发 |
| 鼠标点击 | 夜晚面板：选值夜方式、点人指定值守、选口粮分配 |
| 鼠标点击 | 选择逃生路线（Day 3 的路线卡） |
| `F11` | 窗口 / 全屏切换 |
| `Esc` | 回到标题页（进度已自动存档，可从「继续游戏」进入） |

每进入一天、每次行动结算后都会自动存档到根目录的 `save.json`；走到结局或点「重新开始」时清空。想手动重置就删掉这个文件。

### 两个重点效果

**背景三态切换**（`ui/background.py`）：`day` / `night` / `storm` 三张像素背景不是硬切，而是 0.9 秒**交叉淡入**——新图以缓动叠在旧图之上，完全铺满才卸下旧图，中间不会有黑屏或闪白。粒子层跟着状态换类型：白天浮尘、夜晚余烬、风暴斜雨，再统一叠一层暗角压暗四角，保证 UI 卡片上的文字始终可读。

**带淡入淡出的图文弹窗**（`ui/dialog.py`）：四态状态机 `hidden → in → active → out`。

- 淡入 0.30 秒：透明度 0 → 255，整块从下往上浮 18px（`ease_out_cubic`），背后遮罩的浓度同步联动；淡出 0.22 秒反向收缩，播完才真正隐藏，避免上一幕闪一下就被下一幕盖掉。
- 左侧剧情插图（320×200 最近邻放大，保持像素颗粒），右侧正文 + 数值变化 + 状态备注，下方还有三张队伍状态小卡。
- 打字机 46 字/秒逐字显示，一页装满自动分页，"点击 / 空格 继续"提示闪烁；打字过程中按一下直接出全文。
- 中文按字断行、英文按词断行，并做了**避头尾**处理（逗号、句号、右括号不出现在行首）。

### 素材与自检

全部图片由 `tools/make_assets.py` 用 Pillow 逐像素画出来（渐变天空、云团、椰树、礁石、木筏、无线电、急救包、野兽剪影），**不依赖外部素材，也不会有版权问题**。想改配色或重画：

```bash
python tools/make_assets.py --force     # 重绘 assets/ 下全部图片
```

调试与回归：

```bash
python main.py --selftest        # 无头跑 40 帧自退，验证环境是否正常
python tools/smoke.py 12         # 12 局无头点击跑通全流程（含派遣与值夜）
python tools/simulate.py 300 both # 300 局 × 2 策略跑分，看结局分布
python tools/capture.py          # 无头截取 15 个关键画面到 shots/
```

`smoke.py` 会断言"三张行动卡全锁死"这种情况必须报错，避免出现玩家无路可走的死局；派遣卡住了也会直接报"派遣无法成立"。

### 难度

`python tools/simulate.py 300 both` 的两条对照曲线（v3.0，12 天 / 7 角色 / 三档结局）：

| 打法 | 好结局 | 遗憾结局 | 坏结局 | 平均存活 |
| --- | --- | --- | --- | --- |
| 目标导向（先定路线，按剧本节奏推主线，派人挑对的） | **70.0%** | 29.7% | 0.3% | 12.0 天 |
| 乱点（每天随便选一张、随便派人） | 18.0% | **79.7%** | 2.3% | 12.0 天 |

活下来的人数分布（目标导向）：3 人 250 局 / 2 人 42 局 / 1 人 7 局 / 0 人 1 局。也就是说：人和事都派对了，三个人一起上船是常态；但只要有一环掉链子，结局就滑到"遗憾"那一档 —— 那 29.7% 才是这一版真正想讲的东西。

## 替换人物图片

每个角色两张图，都放 `game-frontend/public/images/characters/`：

| 角色 | 全身立绘 | 头部特写 |
| --- | --- | --- |
| 奶蛙（泅水 · 两栖 / 贪凉） | `naiwa.png` | `naiwa-bust.png` |
| 奶粉（木工 · 巧手 / 慢性子） | `naifen.png` | `naifen-bust.png` |
| 奶察（救护 · 急救 / 体弱） | `nacha.png` | `nacha-bust.png` |
| 奶狗（猎手 · 嗅探 / 莽撞） | `naigou.png` | `naigou-bust.png` |
| 奶鼠（拾荒 · 机敏 / 手快） | `naishu.png` | `naishu-bust.png` |
| 奶蛋（苦力 · 厚壳 / 迟缓） | `naidan.png` | `naidan-bust.png` |
| 奶鸡（守望 · 报晓 / 神经质） | `naiji.png` | `naiji-bust.png` |

登录页用奶蛙全身图，主菜单/选人页/游戏页/结局页用小头像（bust）。

- `CharacterAvatar` 的 `variant="full"` 用全身图（`object-contain`，竖版 1:1.42 画框），默认 `bust` 用头部特写（正方形，`object-cover`）。
- 七张图都必须**真透明背景**：拿 JPG 直接改名不行，深色面板上会露出白底。原始素材是带棋盘格的 JPG 时，用项目脚本一步处理：

```bash
cd game-frontend
node scripts/prepare-characters.mjs 原图.jpg naiwa    # 抠背景 + 裁空白 + 缩到 900 高
                                                     # 同时输出 naiwa-bust.png（256 方图特写）
```

- 换图后如果浏览器还显示旧图，是 Next 的图片优化缓存（`.next/dev/cache/images`）没更新，重启 `npm run dev` 即可。

## 测试

```bash
cd game-frontend
npm test                      # 引擎单测 23 条（初始状态 / 派遣规则 / 结算 / 服从度 / 三档结局 / 整局跑通）
npm run build                 # 构建 + 类型检查

npm run dev                   # 另开一个终端
node e2e/playthrough.mjs      # 端到端 25 项（7 选 3、派遣、值夜、三档结局），截图输出到 e2e/shots/
node e2e/pixel-shots.mjs      # 像素视觉验收：逐天背景 + 派遣 + 值夜 + 弹窗 + 移动端，输出 e2e/shots/pixel/
```

后端：

```bash
cd pixel-survival-backend
mvn test                      # 需要 JDK 8+；16 条（8 服务单测 + 8 接口集成，测试用 H2 内存库，不依赖本机 MySQL）
```

桌面像素版：

```bash
python main.py --selftest     # 无头跑 40 帧自退
python tools/smoke.py 12      # 12 局无头点击跑通全流程
python tools/simulate.py 300 both # 双策略跑分（不渲染，很快）
```

## 已知限制

- 每个账号一条存档（多槽位、结局图鉴属扩展项）。
- 本地演示模式的口令仅做简单散列，不适用于生产。
- 亮度与可读性按 1440×960 调过，再小的屏幕需要横屏。
- 12 天是这一版的设计上限；再拉长会让"每天三选一"的密度显得重复，需要重新设计事件池。
