# 像素生存岛 · 60s 避难所式短局生存

> **在线试玩**：<https://ccc-ccc3.github.io/pixel-survival-island/>
> 纯静态版本，免安装免后端，注册后直接开一局（存档存在浏览器本地）。

十二天，一场逼近的风暴，三个被冲上孤岛的同伴。开局自己挑三个人、指定一名队长、选一个难度；此后**每天能做什么都是随机的**，每一天都要决定：干什么、派谁去、谁守夜、口粮怎么分。或者，试着找出那条不打算离开的路。

- 单局 8～14 分钟，强调快速重玩
- **7 名可选角色**，开局自选 **3 名**并指定 **1 名队长**；每人一个**正面能力** + 一个**负面能力**，士气、生命、伤病都是**个人级**
- **v4 每日随机行动**：70 张行动卡组成 50 条随机池，每天抽 5 张左右（1 张主线锚点 + 4 张随机 + 可能的隐藏线索），换一局 / 换一天全变，同一局同一天刷新不变
- **v4 大量随机事件**：58 个事件（39 个白天插曲 + 19 个夜晚），白天行动后可能插入一段意外，夜里必有一件事发生
- **v4 三档难度**：简单 / 适中 / 困难，影响开局物资、成功率、事件概率、坏事件权重与代价；适中档与旧版完全一致
- 每次行动前先**派遣**：派谁去、这个人本事够不够、还听不听指挥，直接决定成功率与结果
- 夜里可选**值夜 / 全员睡觉 / 听天由命**，再决定**口粮分配**；服从度太低会偷物资、会半夜走人
- 结局分**好 / 遗憾 / 坏 / 隐藏**四档：三人一起逃出去 / 有人没撑住但剩下的逃出去了 / 一个都没剩 / **三个人决定一辈子留在岛上**
- **v4 结局收录 + 角色介绍**：主菜单两个独立页面；打完一局自动解锁对应结局，进度存本地、下次打开还在
- 单一网页端：Next.js + Spring Boot + MySQL（带账号与云存档）；不连后端时自动降级为浏览器本地存档
- 前端 Next.js 16（App Router + TS + Tailwind v4），后端 Spring Boot 2.7（Java 8 + JWT + JPA + MySQL 8，可退内嵌 H2）

## 快速开始

### 方式零：一键启动（推荐）

双击项目根目录的 **`start.bat`**，它会自动：检查 java / mvn / node → 确认 MySQL 在跑 → 首次运行装前端依赖 → 分别开窗口起后端（8080）和前端（3000）→ 等两边都能访问 → 打开浏览器。

| 操作 | 命令 | 说明 |
| --- | --- | --- |
| 启动网页版 | `start.bat` | 默认连 MySQL（`pixel_survival`） |
| 启动网页版（免 MySQL） | `start.bat h2` | 退回内嵌 H2 文件库 |
| 停止网页版 | `stop.bat` | 杀掉占用 8080 / 3000 的进程 |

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

流程：登录 → 主菜单 → **选人页（7 选 3 + 点槽位定队长 + 选难度）** → Day1～Day12 每天「**从随机池抽出的行动卡里选 1 张** → 派遣 → 结算（可能插一段白天随机事件）→ 值夜 / 分口粮 → 夜晚」→ **Day3 锁定路线** → 第 12 夜之后终局判定 → 四档结局 → **自动记入结局收录**。

> 上表是**适中难度**的初始值。简单难度开局额外带 8 食物 / 8 淡水 / 4 体力 / 2 绷带，困难难度更少；难度还影响行动成功率与随机事件频率，详见下文「v4 新增玩法」。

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

### 四档结局（含隐藏）

| 档位 | 条件 |
| --- | --- |
| 好结局 | 三个人一起逃出去（`rescue` / `raft_escape` 且 3 人存活） |
| 遗憾结局 | 有人没撑住，但剩下的人逃出去了；或三个人都在、谁也没走成 |
| 坏结局 | 一个都没剩 |
| **隐藏结局** | 不点火、不推筏，三个人决定把这座岛过成一辈子（`island_forever`，需 `stayForever` 且 3 人全存活） |

判定优先级（先命中即停）：全员阵亡 → **隐藏结局** → 主线完成度 → 分道扬镳 / 路线失败。共 10 个结局，详见 `spec.md` 第 6 节。

## v4 新增玩法

### 每天的选择都是随机的

`tools/scenario.py` 里 70 张行动卡组成 50 条随机池，`src/game/data/days.ts` 的 `routeActionIds()` 按 `(seed ^ day)` 派生的**独立随机序列**抽卡：

- 每天 = **1 张剧情主线锚点**（Day3+ 固定保留，保证好结局仍可达）+ **4 张随机通用卡**（Day12 为 3 张）+ **第 8 天起 40% 概率偶遇的隐藏线索卡**；
- **分层保证**每天至少 1 张取水 + 1 张食物卡，随机不会把物资链抽断；
- 抽卡**不消耗** `state.rngCalls`，所以刷新页面、读档继续后当天选项完全一致；换一局或换一天则完全不同；
- 行动卡带分类徽章（取水 / 食物 / 材料 / 休整 / 冒险 / 营地 / 主线），隐藏线索卡是紫色「？？？」，不点明内容。

### 更多随机事件

事件从 25 个扩到 **58 个**（39 个白天 + 19 个夜晚）。旧版白天事件从未触发，v4 在 `performAction()` 里按难度概率抽一次「白天插曲」，效果与文案并入结算弹窗，弹窗顶部多一条「✦ 随机事件」；夜晚仍每夜必抽一件。坏事件权重、伤害与负面士气按难度缩放。

### 三档难度

| 参数 | 简单 | 适中 | 困难 |
| --- | --- | --- | --- |
| 开局物资 | 食物/淡水 +8、体力 +4、绷带 +2 | 标准 | 更少 |
| 行动成功率 | +0.12 | +0（旧版基线） | 负加成 |
| 白天事件概率 | 0.30 | 0.55 | 更高 |
| 坏事件权重 | 0.65 | 1.0 | 更高 |
| 伤害 / 负面士气 | 0.65 / 0.8 | 1.0 / 1.0 | 1.0 / 1.0 |

在选人页选，一局之内不可改；难度写进存档，菜单摘要、游戏页徽章、结局页统计格都会显示。老存档没有这个字段时兜底为**适中**，行为与 v3.2 完全一致。

### 隐藏结局：三个人一辈子留在岛上

第 8 天起可能遇到一张「把退路拆了，就留在这」的紫色卡，选择后写下 `stayForever` 标记。终局判定时若**三个人一个都没少**，就进入 `island_forever`「留下来的人」——不点火、不推筏，把木筏拆成棚屋的柱子和一张长桌。少一个人就退回普通结局。结局页用紫色强调色与专属文案，收录页把它排在最末、未解锁时不给任何提示。

### 结局收录与角色介绍

主菜单大改样：去掉铺满一屏的 7 张角色卡，保留「当前存档 / 新游戏 / 继续游戏 / 退出」，新增两个入口：

- **结局收录 `/collection`**：网格 10 张卡片。已解锁显示结局名 + 小插图 + 一句话简介；未解锁灰化、锁图标 / 问号、文字隐藏。顶部进度条。打完一局在 `/ending` 自动 `unlockEnding(view.id)`，写入 `localStorage` 的 `psi.endingCollection.v1`，**只增不减**、与账号和存档无关，下次打开菜单仍在（e2e 会刷新页面复核）。
- **角色介绍 `/characters`**：7 名角色全量介绍，数据与选人页、队伍栏共用 `CAST`，不会两边对不上。

## 项目结构

```
pixel-survival-island/
├── spec.md                     # 需求规格（资源表、派遣、服从度、判定优先级、验收标准）
├── api.md                      # 接口契约（认证 + 存档）
├── test-plan.md / test-report.md
├── .trae/rules/project_rules.md
├── start.bat / stop.bat        # 一键启动 / 停止（双击即可，转调 start.ps1）
├── start.ps1                   # 启动逻辑：检查环境 → 起后端 8080 → 起前端 3000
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
│   ├── src/app/                # 登录页 / 主菜单 / 选人页 / 游戏页 / 结局页
│   │                           # /collection 结局收录 · /characters 角色介绍 · api 转发
│   ├── src/components/         # CharacterAvatar StatusBar ActionCard EventLog SaveButton
│   │                           # PixelIcon PixelBackdrop（背景三态）StoryDialog（剧情弹窗 + 随机事件条）
│   ├── src/game/               # state.ts engine.ts effects.ts rng.ts
│   │   └── data/               # roster.ts script.ts(加载 scenario.json) days.ts endings.ts illusts.ts
│   ├── src/lib/                # api.ts auth.ts runStore.ts localBackend.ts
│   │                           # endingCollection.ts（结局收录 localStorage 持久化）
│   ├── src/game/__tests__/     # engine.test.ts(23) balance.test.ts(5) v4.test.ts(22)
│   ├── e2e/playthrough.mjs     # Playwright 端到端验收（64 项）
│   ├── e2e/pixel-shots.mjs     # 像素视觉截图（含 v4 新页面 / 难度 / 随机事件 / 收录解锁态）
│   ├── scripts/prepare-characters.mjs   # 立绘抠图 / 裁特写
│   └── public/images/          # characters/ 头像，bg/ 三态背景，illust/ 14 张剧情插图
│
├── tools/                      # 离线构建工具（Python 标准库即可，不参与运行时）
│   ├── scenario.py             # ★ 唯一剧本源：12 天 / 70 张行动卡 / 58 个事件 / 10 个结局 / 3 档难度
│   ├── build_scenario.py       # 导出 game-frontend/src/game/data/scenario.json
│   └── make_assets.py          # 重绘 public/images 下的像素背景与插图（需 Pillow，可选）
└── .github/workflows/deploy-pages.yml  # GitHub Pages 静态部署
```

### 剧本源与效果解释器

剧本只写一处，`tools/` 是离线构建工具、不是运行时：

```
tools/scenario.py  ──tools/build_scenario.py──▶  src/game/data/scenario.json  ──▶  src/game/data/script.ts
                                                          │
                                                          ▼
                                                src/game/effects.ts（效果解释器）
```

`scenario.py` 只声明"发生了什么"（`add / morale / hurt / status / progress / flag / chance / ending` 这些原子效果），不写"怎么算"；`effects.ts` 负责把效果落到状态上。改剧情、改数值、改概率只改 `scenario.py`，然后：

```bash
python tools/build_scenario.py     # 导出 scenario.json（12 天 / 70 行动 / 58 事件 / 10 结局 / 50 条随机池 / 3 档难度）
```

导出的 JSON 随仓库提交，所以 `npm run build` 不需要先跑这个脚本，也不需要 Python / Pillow / pygame。v4 的 `contentVersion = 4` 记在 JSON 里，而 `GameState.version` 仍是 `3`，老存档可直接继续。

### 引擎设计

- `engine.ts` 全是纯函数：`createRun / performAction / lockRoute / resolveNight / judgeFinal` 都返回 `{ state, scene }`，React 只负责保存与渲染。
- 派遣决策独立成三个查询：`dispatchOptions`（谁能去、本事多少、服从多少）、`canDispatch`（这次能不能派，不能就返回一句原因）、`successChance`（预计成功率）。界面只负责展示，不参与判定。
- 每个 `Scene` 都带 `verdict`（成了/有得有失/没成/致命）、`headline`（一句话结果）、`assigned`（派了谁）和 `crewStatus`（结算后三人的士气/生命/伤病快照）。
- 随机数不用 `Math.random()`，而是 `rng.ts` 里 `(seed, 抽取次数)` 的确定性哈希，因此**存档恢复后继续抽取不会漂移**，同一局可复现。
- 资源增减不手写，由 `diffDeltas(before, after)` 自动对比生成；状态变化（受伤 / 中毒 / 阵亡）由 `statusChanges` 生成，避免"文案说 +3、实际 +2"。
- v4 的**每日抽卡**另用一条 `dayRng(seed ^ day)` 派生序列，与 `state.rngCalls` 主序列完全隔离：抽卡不改变存档随机进度，主序列的消耗也不改变当天卡池。
- v4 的**难度缩放**不散落在各效果里：`EffectCtx` 接收 `EffectTuning { hurt, morale }`，只缩放 `hurt` 与负面 `morale`；适中档系数为 1，与旧版数值逐条一致。
- v4 的 `flag` snake_case → camelCase 映射仍在 `effects.ts` 的 `FLAG_FIELD`，新增 `stay_forever → stayForever`；这条映射漏了会**静默丢弃**，历史上踩过一次。

## 画面与动效（网页版）

网页版不是"一堆深色卡片堆文字"，背景、插图、弹窗都做了动效：

**背景三态，交叉淡入**（`components/PixelBackdrop.tsx`）。白天 / 夜晚 / 风暴三张像素图（640×360）同时挂载，切换时靠 900ms 的 opacity 过渡叠化——新图淡入的同时旧图淡出，中间不会黑屏或闪白。触发规则：Day 1–3 白天，Day 4 起风暴，夜晚结算切夜晚，好结局回到白天、坏结局停在风暴。图用 `<img>` + `image-rendering: pixelated` 渲染，放大后是硬边色块而不是被浏览器糊成一团。

配套粒子层按天气换：白天是缓慢上浮的浮尘，夜晚是篝火暖光加向上飘的余烬，风暴是两层速度不同的斜雨（形成景深）。粒子位置用确定性哈希生成（`sin(i*127.1 + salt*311.7)` 取小数），服务端与客户端算出来一致，不会 hydration 报错。

**剧情弹窗，淡入淡出**（`components/StoryDialog.tsx`）。四态交替：打开时 300ms 内透明度 0→1、整块从下方浮起 18px（`cubic-bezier(0.16,1,0.3,1)`），背后遮罩同步变浓；关闭时 220ms 反向收缩，播完才通知页面切换下一幕——这样上一幕不会闪一下就被下一幕盖掉。

正文用打字机逐字显示（46 字/秒），打完才能翻页；打字过程中点一下直接出全文。一页约 170 字，优先在段落边界断开，超长段才硬切。底部提示「点击 / 空格 继续」，`空格`/`回车` 推进、`Esc` 关闭。

**结论条**。弹窗右侧最上方是一条高亮横条：左边是等级词（成了 / 有得有失 / 没成 / 致命，各配一套颜色），右边是这一下的一句话结果；最右侧还会挂上状态位变化（`+ 受伤`、`+ 中毒`、`− 奶蛋 阵亡`）。玩家不需要自己对照资源条算账。

**队伍状态区**。结论条下面紧跟三张小卡，每张写名字、队长标、士气、生命、当前伤病 —— 结算完立刻能看到"这一下谁付出了什么"。

**人物立绘**。结果弹窗左侧插图下方有一条「出场人物」立绘带：白天行动显示被派出去的人（名字后标「· 执行」），夜晚 / 路线 / 结局显示还活着的人，最多 3 个；用 `characters/{id}.png` 全身图从底边探出，身后垫一圈很淡的暖光。右侧三张队伍状态卡各带一个 `{id}-bust.png` 小头像，派遣面板的三张选项卡也带头像 —— 所以"谁做的这件事"在**选的时候**和**看结果的时候**都看得见。

左侧是剧情插图：每个行动、夜间事件、结局都映射到固定的图，映射表集中在 `game/data/illusts.ts`，数据层不关心表现层。右侧依次是结论条、正文、队伍状态、资源变动。窄屏单列时插图在上，结论条紧跟其后，读起来是"结论 → 过程 → 代价"。

> 改图只需重跑 `python tools/make_assets.py --force`，图片直接写进 `game-frontend/public/images/{bg,illust}/`（需要 Pillow；角色立绘是手绘素材，不由脚本生成）。

### 音频：BGM 与音效

音频不依赖任何外部文件，`src/lib/audio.ts` 用 Web Audio API 现场合成，仓库里不会出现 mp3 / wav，部署到子路径也不用担心静态资源 404：

- **BGM**：12 秒无缝循环（Am → F → C → G），三角波和弦垫 + 柔化方波琶音 + 正弦低音 + hi-hat + 缓慢起伏的海浪底噪；`AudioBufferSourceNode(loop=true)` 播放，首尾 20ms 淡化避免循环爆音。
- **SFX**：选项点击（轻滴声）、派遣确认（上行二音）、受伤（下行锯齿 + 噪声）、成功（三音上行）、夜晚（低和弦）、结局三档（好 = 大三和弦琶音 / 遗憾 = 下行小三度 / 坏 = 低频下行 + 噪声）。
- **自动播放策略**：浏览器不允许无交互出声，第一次 `pointerdown` / `keydown` 才 `resume()` 并起播；所有 Promise 都 catch，不会往控制台抛 `NotAllowedError`。
- **控制**：右下角常驻 `♫ 音乐开 / 关` 与音量条，静音与音量写进 `localStorage`（`psi-audio-v1`），刷新后保持。剧情弹窗层级更高，弹窗期间控件不抢焦点。

`components/AudioProvider.tsx` 挂在 `RootLayout`，全站只有一条 BGM 在循环；`app/game/page.tsx` 的 `apply()` 按 `Scene` 判定受伤 / 夜晚 / 结局 / 成功提示音。

## 难度与平衡

前端 `src/game/__tests__/balance.test.ts` 用两种打法各跑 200 局（固定种子，结果可复现）。v4 起**单独统计隐藏结局档位**：

| 打法 | 好结局 | 遗憾结局 | 坏结局 | 隐藏结局 | 平均存活 |
| --- | --- | --- | --- | --- | --- |
| 目标导向（先定路线，挑主线卡，派人挑对的） | **47.0%**（94） | 45.5%（91） | 7.5%（15） | 0.0% | 12.9 天 |
| 乱点（每天随便选一张、随便派人） | 0.0% | **77.5%**（155） | 10.0%（20） | **12.5%**（25） | 12.7 天 |

把「每天做什么」改成随机后，连认真推主线也不能保证关键卡每天都出现，好结局率从 v3.2 的 72.0% 降到 47.0%；但策略差距反而更清楚（**47.0% vs 0.0%**）：会挑卡、会补材料、会派人的人仍能把三个人带出去，乱点则几乎必然滑向遗憾。隐藏结局在乱点打法里以 **12.5%** 自然出现 —— 它不要求推主线，只要求三个人都活着且选过「留下」，正好是给不按常规打法的人留的出口。

活下来人数分布（目标导向）：3 人 100 局 / 2 人 56 局 / 1 人 28 局 / 0 人 16 局。

> 平均存活 12.9 / 12.7 天 = 12 天流程 + 第 12 夜结算后 `day` 进位到 13 再判定，少数局因全灭提前收场，所以低于 13.0。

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
npm test                      # 单测 51 条（引擎 23 + v4 专项 22 + 平衡性 6：随机池 / 难度 / 隐藏结局 / 两种打法各 200 局）
npx tsc --noEmit              # 类型检查
npm run build                 # 生产构建（10 个路由，含 /collection 与 /characters）

npm run dev                   # 另开一个终端
node e2e/playthrough.mjs      # 端到端 64 项（新菜单 / 结局收录 / 角色介绍 / 三档难度 / 随机行动不漂移 /
                              #  随机事件 / 自动解锁与持久化 / 派遣 / 值夜 / 结局 / 立绘 / BGM / 0 控制台错误）
node e2e/pixel-shots.mjs      # 像素视觉验收 31 张（含 v4 新页面 / 难度 / 随机事件 / 收录解锁态 / 移动端）
```

后端：

```bash
cd pixel-survival-backend
mvn test                      # 需要 JDK 8+；16 条（8 服务单测 + 8 接口集成，测试用 H2 内存库，不依赖本机 MySQL）
```

改剧本后重新导出（项目根目录，只需 Python 标准库）：

```bash
python tools/build_scenario.py
```

## 已知限制

- 每个账号一条存档（多槽位、结局收录**跨设备同步**属扩展项；收录本身已实现，但只存本机 `localStorage`）。
- 本地演示模式的口令仅做简单散列，不适用于生产。
- 亮度与可读性按 1440×960 调过；390px 窄屏已验证无横向滚动，再小需要横屏。
- 12 天是这一版的设计上限；再拉长会让"每天随机选 1"的密度显得重复，需要重新设计事件池。
- 只提供网页端；`tools/` 下的 Python 脚本仅用于离线生成剧本与素材，不是第二个客户端。
- BGM 与音效是代码合成的 chiptune，不是录音素材；要换成真人配乐需替换 `src/lib/audio.ts` 的实现。
