# 奶岛生存 · 需求规格说明（spec.md）

> 版本：v4.3　|　范围：登录 + 主菜单（结局收录 / 角色介绍入口）+ 选人（7 选 3 + 定队长 + 三档难度）+ 存档 + 10 天短局生存 + 每日随机行动 + 白天/夜晚随机事件 + 派遣 + 值夜/口粮 + 四档结局（含隐藏）+ 人物立绘 + BGM/SFX
> 本文件是唯一的需求基线。实现与验收以本文件为准，改动先改本文件再改代码。
> v3.0 相对 v2.0 的变化：天数 7 → 12；奶娃改名**奶蛙**并拥有能力；主角不再固定，**7 名角色全部可选，开局选 3 人并指定队长**；每人新增**负面能力**；SAN/生命/伤病**下沉到个人级**；新增**派遣**、**值夜**、**口粮分配**、**服从度（偷窃/离队）**；负面状态扩到 6 种；结局改为**好/遗憾/坏三档**；剧本收敛为**单一数据源**。
> v3.1：移除 Python / Pygame 桌面端，项目只保留**网页端**；剧本源迁至 `tools/scenario.py`，构建脚本与素材生成器一并移到 `tools/`，前端新增 Vitest 平衡性回归替代桌面压测。
> v3.2：结果弹窗加入**出场人物立绘**、队伍状态卡与派遣卡加入头像；新增程序化 **BGM 循环**与**点击 / 受伤 / 结局等音效**及右下角静音与音量控制。
> v4：行动卡从 32 张扩到 **70 张**，**每天的可选行动由随机池确定性抽出**；事件从 25 个扩到 **58 个**并新增**白天随机事件插曲**；开局新增**简单 / 适中 / 困难**三档难度；新增**隐藏结局「留下来的人」**（3 人一辈子留在岛上）；主菜单**大改样**，角色介绍移出菜单、新增**结局收录**与**角色介绍**两个独立页面；结局收录用 `localStorage` 持久化解锁进度。详细机制见第 11 节。
> v4.1：游戏正式定名**奶岛生存**。视觉从暖色像素控制台改为**冷灰、低饱和、克制的单强调色**：面板由两像素粗框改为一条细线，按钮去掉硬投影，全局扫描线移除；登录页重做为**全屏风暴封面**（左侧标题与规模数据、右侧窄登录卡、骨白主按钮），主菜单收成**单列布局**（标题 / 一句设定 / 一条存档摘要 / 纵向操作列表）；游戏页同步减负 —— 顶栏只留位置、难度与存档，「今日过渡」降为引用块，状态栏去掉小方框与长段说明，日志与行动卡改细线列表，窄屏把行动区排到队伍状态之前。
> v4.2：**结局收录接入后端**。新增 `ending_unlocks` 表（`user_id` + `ending_id` 唯一）与 `GET/POST /api/endings`；收录从「与账号无关的纯本地数据」变为**账号资产**，换设备登录同一账号也能看到进度。浏览器 `localStorage` 降级为缓存（按账号分键 `psi.endingCollection.v2.u<userId>`），进页面先按缓存渲染、再与服务端取并集；离线期间解锁的记录会在下次同步时补推，后端不可达不会丢进度。
> v4.5：**漫画式过场与数值回填**。开场从「四张等大图」改为**一页分镜**（6 格，行/格权重排版，逐格显影：空框→画面→旁白→气泡），**十个结局各配一页 3–4 格的结局漫画**（画面、旁白、拟声词按结局单独写，颜色按好/遗憾/坏/隐藏分档），都可跳过、只播一次。补齐 5 条「角色页写着、引擎里没有」的能力（两栖 / 巧手 / 机敏 / 体弱 / 神经质），中暑「恢复减半」、生病「恢复 -2」也真正结算；Day10 两张双人主线卡改为**可单人执行但成功率 -15%**；新增**末期加压**（第 7 天起夜间坏事件 ×1.6、白天 ×1.4、每晚额外 2 份食物）；新建 **`/rules` 玩法与数值说明页**并在菜单加入口，首局夜里给一次「夜里有事就值夜」提示；存档从单槽扩为 **3 个槽位**（`UNIQUE(user_id, slot_no)`），新增 **`run_history` 结局时间线**（每局一条，收录页展示）。
> v4.3：**上线与流畅度**。图片按展示尺寸分档出 WebP（`scripts/build-images.mjs`，45 个产物合计 1.9MB，原 PNG 98.7MB），首屏传输 35.4MB → 1.81MB；斜雨改合成层位移、弹窗遮罩去掉 `backdrop-filter`，桌面端由 30–40fps 回到 60fps；静态托管构建期注入 `NEXT_PUBLIC_STATIC_HOST`，跳过注定 405 的 `/api/*` 请求；新增 `e2e/perf.mjs` 量桌面 / 手机两套场景的帧率、长任务与交互延迟。手机端右下角音乐开关由 126×96 浮层收成 94×48 小按钮，登录页隐藏（原先会压住主按钮）。

---

## 1. 项目定位

| 项 | 内容 |
| --- | --- |
| 类型 | 像素风短局生存抉择游戏（60s 避难所式） |
| 单局时长 | 8～14 分钟，共 10 天（1 天 = 选行动 → 派遣 → 结算 → 值夜/口粮 → 夜晚） |
| 呈现方式 | 纯文字 + 图标 + 资源条 + 人物头像 + 像素插图弹窗，无地图渲染压力 |
| 核心系统 | 资源数值表、**个人级 SAN 与服从度**、正面/负面能力、**每日随机行动池**、**派遣成功率**、**白天/夜晚随机事件池**、**三档难度**、**值夜与口粮**、Day3 路线分叉、四档结局判定（含隐藏）、**结局收录** |
| 技术路线 | Next.js 16（App Router + TypeScript + Tailwind v4）；后端 Spring Boot 2.7 / Java 8 + MySQL 8（默认）/ H2（可选）；静态部署可退回浏览器本地存档 |

### 1.1 单剧本源

剧本只存在一处，`tools/` 是**离线构建工具**，不参与网页端运行时：

```
tools/scenario.py  ──tools/build_scenario.py──▶  src/game/data/scenario.json  ──▶  src/game/data/script.ts
                                                          │
                                                          ▼
                                                src/game/effects.ts（效果解释器）
```

`scenario.py` 只声明"发生了什么"（原子效果：`add / san / san_one / hurt / heal / status / cure / progress / flag / chance / note / ending / treat_all / treat_worst`），不写"怎么算"；`effects.ts` 负责把效果落到状态上。改剧情/数值/概率只改 `scenario.py`，再跑一次 `python tools/build_scenario.py`（只需 Python 标准库）。导出的 JSON 随仓库提交，`npm run build` 不依赖 Python。

剧本里的 `flag` 键沿用 Python 风格 snake_case（`signal_stable` 等），`effects.ts` 通过 `FLAG_FIELD` 映射到 TS 的 camelCase 字段；新增 flag 时必须同步更新该映射表，否则会被静默忽略（v4 的 `stay_forever → stayForever` 即按此规则加入）。

v4 起 `SCENARIO` 额外导出 `contentVersion: 4`、`endingOrder`、`difficulties`、`actionPool`（54 条）、`actionPoolConfig`、`dayEventIds` / `nightEventIds`。**`GameState.version` 仍固定为 `3`**：内容版本用 `contentVersion` 标识，存档版本不动，因此 v3.x 老存档可以直接继续，只是按 `difficulty ?? 'normal'` 兜底为适中难度。

## 2. 角色、队伍与队长

### 2.1 七个角色（每人一正一负）

| 角色 | 定位 | 正面能力 | 负面能力 | 技能（派遣加成） |
| --- | --- | --- | --- | --- |
| 奶蛙 `naiwa` | 泅水 | 两栖 `amphibian`：water / swim 类行动**不掷骰直接成**（成功率恒 100%），每夜额外补 1 份淡水 | 贪凉 `chill`：夜里额外喝 1 份淡水 | 取水 2 / 涉水 2 / 建造 1 |
| 奶粉 `naifen` | 木工 | 巧手 `craft`：建造类行动的**材料需求与消耗各少 1**（木材 / 藤蔓，至少 0） | 慢性子 `slow`：由他参与的行动体力 +1 | 建造 2 / 搬运 1 |
| 奶察 `nacha` | 救护 | 急救 `medic`：每夜自动处理一名伤病者（不耗绷带，中毒 / 高烧一并压住，25% 顾不过来） | 体弱 `frail`：在队时全队夜间恢复 -1 | 医护 2 / 采集 1 |
| 奶狗 `naigou` | 猎手 | 嗅探 `forager`：所有食物收益 +1 | 莽撞 `reckless`：涉险行动额外受伤概率 +15% | 狩猎 2 / 采集 1 / 攀爬 1 |
| 奶鼠 `naishu` | 拾荒 | 机敏 `scavenger`：搜刮 / 攀爬 **+15%**，成功后有 25% 多带 1 份木材或藤蔓 | 手快 `lightfinger`：SAN 低时偷窃概率翻倍 | 搜刮 2 / 攀爬 1 |
| 奶蛋 `naidan` | 苦力 | 厚壳 `tough`：SAN 损失 -40%，生命首次归零保留 1 点（一局一次） | 迟缓 `clumsy`：不能单独干细活，体力上限 -2 | 搬运 2 / 建造 1 |
| 奶鸡 `naiji` | 守望 | 报晓 `dawn`：值夜不掉体力、不会睡着；队里有人报晓时每晚恢复 +2 | 神经质 `jittery`：自己的 SAN < 40 时全队夜间恢复 -1 | 值守 2 / 辨向 1 |

### 2.2 队伍与队长规则

- 开局从 7 人里选 **3 人**，同一角色不重复；再从这 3 人里**指定 1 名队长**。
- 队长 SAN = 队员 SAN + **15**（`CAPTAIN_SAN_BONUS`），初始 62 / 77。
- 队长掌握两件事：**口粮分配**（fair / captain / weak）与**人员调动**（派遣）。
- `GameState.captain` 记录队长 id，`GameState.crew` 是按队伍顺序排列的 3 个 `CrewMember`。
- 能力只在数值出口生效（`gain_food / change_san / change_san_all / hurt / heal / add_status / cure_status / apply_tough_saves`），触发时往 `state.procs` 追加 `【能力名】…` 提示，引擎结算时并入 `scene.notes` 后清空。

## 3. 状态模型

### 3.1 团队资源

| 字段 | 含义 | 初始 | 上限 | 归零后果 |
| --- | --- | --- | --- | --- |
| `food` | 食物 | 18 | 40 | 分不到口粮 → 个人掉血掉 SAN |
| `water` | 淡水 | 18 | 40 | 同上 |
| `stamina` | 体力（团队共享的行动力） | 14 | 24（奶蛋在场 22） | 行动硬撑，成功率固定 12% |
| `bandage` | 绷带 | 2 | 12 | 伤口无法处理，持续掉血 |
| `inventory.wood` | 木材 | 0 | 40 | — |
| `inventory.vine` | 藤蔓 | 0 | 40 | — |
| `inventory.mirror` | 镜面 | 0 | 4 | — |

### 3.2 个人状态 `CrewMember`

| 字段 | 说明 |
| --- | --- |
| `id` | 角色 id |
| `san` | 个人 SAN，0–100，初始 62（队长 77） |
| `hp` | 个人生命，0–10，归零即阵亡 |
| `alive` / `fled` | 是否在场 / 是否自己走的（`fled` 不算阵亡，但同样离队） |
| `fatigue` | 疲劳 0–8，昨天被派出去 +1、其余 -1，直接影响服从度 |
| `saved` | 【厚壳】那次保命是否已用掉 |
| `mental` | 精神状态 `stable` / `confused` / `dementia`，见 5.3.3；老存档缺该字段时按 SAN 推导 |
| `statuses` | 状态位集合，见 3.3 |

### 3.3 负面状态（6 种）

| key | 名称 | 夜间代价 |
| --- | --- | --- |
| `injury` | 受伤 | 生命 -1（有人包扎才能解除） |
| `poisoned` | 中毒 | 生命 -2、SAN -3 |
| `heatstroke` | 中暑 | SAN -2，体力恢复减半 |
| `sick` | 生病 | SAN -2，15% 概率传染给另一名队员 |
| `disabled` | 伤残 | SAN -3，服从度额外 -8 |
| `fever` | 高烧 | 生命 -2 |

### 3.4 主线与标记

| 字段 | 说明 |
| --- | --- |
| `route` | `null` / `signal` / `raft`，Day3 锁定后不可回退 |
| `signalProgress` | 0–3，判定需要 ≥2 |
| `raftProgress` | 0–3，判定需要 3 或（≥2 且已加固） |
| `signalStable` / `raftReinforced` | 是否已加固 |
| `signalDamaged` / `raftDamaged` | 是否受损（影响部分行动） |
| `shelter` | 是否有棚屋 |
| `nightWatch` | 昨晚谁值夜（`null` 表示没人守） |
| `lastAssigned` | 昨天派了谁（决定疲劳累积） |
| `version` | 固定 `3`，用于存档兼容判断（v4 不改动，靠 `SCENARIO.contentVersion` 区分内容版本） |
| `difficulty` | v4 可选字段：`easy` / `normal` / `hard`，老存档缺省 → `difficultyOf()` 兜底 `normal` |
| `stayForever` | v4 可选字段：隐藏结局「三个人一辈子留在岛上」的标记，由 `g-stay` 行动的 `flag(stay_forever=True)` 写入 |
| `endingId` | 终局判定后写入的结局 id（`island_forever` 为 v4 新增） |

### 3.5 判定阈值 `SCORE`

| 键 | 值 | 含义 |
| --- | --- | --- |
| `signalReady` | 2 | 装置完整，能打到远海 |
| `raftReady` / `raftFull` | 2 / 3 | 加固后可下水 / 三层全铺 |
| `nightFood` / `nightWater` | 1 / 1 | 每人每夜的口粮 |
| `nightRest` | 5 | 每夜基础体力恢复 |
| `obedienceWarn` | 35 | 服从度警戒线（界面提示） |
| `obedienceSteal` | 30 | 低于此值有概率偷物资 |
| `obedienceFlee` | 15 | 低于此值有概率半夜离队 |
| `captainWeak` | 40 | 队长 SAN 低于此值：只能派 1 人 |
| `captainBroken` | 22 | 低于此值：只有队长自己还愿意动 |

## 4. 固定流程

```
未登录 → 注册/登录 → 主菜单（当前存档 / 新游戏 / 继续游戏 / 退出 / 结局收录 / 角色介绍）

新游戏 → 选人页（7 选 3，点槽位指定队长，选简单/适中/困难）→ 生成种子与初始状态（写入存档）
      → Day1：从当天随机行动池里选 1 张 → 派遣 → 结算弹窗（可能插入白天随机事件）
              → 值夜/口粮 → 夜晚弹窗
      → Day2 同上 → Day3（先锁路线）→ Day4 … → Day10（决战日少 1 张随机卡）
      → 第 10 夜之后终局判定 → 结局页（自动写入结局收录）→ 主菜单
继续游戏：读取存档 → 恢复 day / phase / captain / crew / 资源 / route / difficulty / 随机种子 → 继续
结局收录：独立页 /collection，网格卡片；已解锁显示名字 + 插图 + 简介，未解锁灰化 + 锁 + 问号
角色介绍：独立页 /characters，7 名角色全量介绍
```

### 4.1 白天：随机行动 → 派遣 → 结算（含白天插曲）

1. **每天的行动选项是随机的**：从 70 张行动卡里按 `seed ^ day` 派生的独立随机序列抽卡，玩家看到 5 张左右（Day10 为 4 张）。构成 = **1 张当天剧情主线锚点**（Day3+ 固定保留 `sN-a` / `rN-a`，保证主线进度可推进）+ **4 张随机通用卡**（Day10 为 3 张）+ **可能的隐藏线索卡 `g-stay`**（第 8 天起、满足前置条件时每天 16% 概率偶遇）。分层保证每天至少各有 1 张 `water` 与 `food` 卡，物资链不会因随机而断。材料不足的卡显示「需要 木材 1/2」并禁用。
2. 抽卡用 `dayRng(seed ^ day * GOLDEN, 固定盐)`，**与 `state.rngCalls` 主随机序列完全隔离**：同一局、同一天无论刷新多少次 / 存档恢复，抽到的卡永远一致；换一局或换一天则完全不同。主线锚点卡带「主线」徽章，随机卡带「取水 / 食物 / 材料 / 休整 / 冒险 / 营地」徽章，隐藏卡带「？？？」。
3. 打开派遣面板：显示这张卡需要的本事、可派人数区间、预计成功率，以及每个活人的能力分与服从度。
4. 确认后按以下顺序结算：
   体力消耗（含【慢性子】+1）→ 成功率判定（体力不足固定 12%）→ 效果解释器结算 `ok`/`bad` 分支
   → **白天随机事件插曲**（按难度概率抽 1 个，见 4.2）→ 【莽撞】额外受伤 → 【急救】顺手处理
   → 【厚壳】保命 → 阵亡清算 → 夹取上限 → 进入夜晚。
   （【厚壳】必须早于阵亡清算：`reap()` 一旦把人标成 `alive=false`，保命逻辑就再也救不回来。）
5. 任何时刻只要**一个活人都不剩**，立即收场进入结局；否则物资见底靠伤病慢慢磨。

成功率（v4 加入难度加成 `successBonus`）：

```
成功率 = (卡面基础成功率 + 0.09 × Σ被派人的该项技能分) × (0.55 + 平均服从度 / 220)
         + 0.05 + 难度加成
```

夹到 0.05–0.96。简单 `+0.12`、适中 `+0`（与旧版完全一致）、困难为负加成。

**白天随机事件**：原引擎只在夜晚抽事件，白天那 39 个事件从未触发；v4 在 `performAction()` 里按 `dayEventChance`（简单 0.30 / 适中 0.55 / 困难更高）抽 1 个，效果与 `notes` 并入本幕，弹窗顶部显示一条「✦ 随机事件」条（`data-day-event`）。坏事件权重按难度 `badEventWeight` 缩放。

派遣限制（`canDispatch`）：

- 至少 1 人；不超过 `maxWorkers`；`minWorkers = 2` 的活必须两个人；
- 【迟缓】不能单独执行 scavenge / climb 类行动；
- 队长 SAN < 22：只允许派队长自己；
- 队长 SAN < 40：不允许一次派 2 人及以上。

### 4.2 夜晚：口粮 → 伤病 → 值夜 → 事件 → 服从度 → 恢复

1. **分口粮**：按人头吃，`份数 = min(人数, floor(库存 / 每人份)`；不够时按优先级有人挨饿（食物 -6 SAN/-1 血、淡水 -5 SAN/-1 血）。
2. **伤病代价**：按 3.3 逐人结算。
3. **值夜**：

| 选项 | 效果 |
| --- | --- |
| `watch` 安排人值夜 | 指定（默认挑值守技能最高者）；野兽/偷窃/物资损失/风暴四类事件 60% 被提前发现（【报晓】85%）；守的人体力 -2 |
| `none` 全员睡觉 | 全员多恢复 1 体力，无拦截 |
| `random` 听天由命 | 随机指 1 人，30% 概率睡着：等于没人守，且他 SAN -3 |

4. **夜间事件**：按 `minDay ≤ 天数 ≤ maxDay` 过滤后的池子加权抽 1 个（v4 共 19 个夜间事件）；`bad` / `grim` 事件的权重按难度 `badEventWeight` 重新加权（简单 0.65 / 适中 1.0 / 困难更高）。被值夜拦下时改为「SAN +1」并显示"守夜拦下了"。
5. **服从度结算**（见 5.3）。
6. **恢复**：每夜 +5 体力（无值夜 +1、报晓 +2、值夜者非报晓 -1 且额外 -2），随后疲劳累积。
7. 阵亡清算 → 夹取上限 → 全灭则收场 → `day += 1` → 超过 10 天则终局判定。

### 4.3 结论条与队伍快照

每个 `Scene` 都带：

- `verdict`：`success` 成了 / `mixed` 有得有失 / `fail` 没成 / `fatal` 致命 / `neutral` 局势；
- `headline`：一句话结果；
- `status`：状态位变化（`+ 奶察·中毒`、`− 奶蛋 阵亡`）；
- `assigned`：这次派了谁；
- `crewStatus`：结算后三人的 SAN/生命/伤病快照，弹窗右侧直接展示。

### 4.3.1 天数口径（v4.6）

第 10 夜结算时 `state.day` 会先自增到 11 再判定结局，因此**内部**存在 day=11 这一拍。显示层必须统一压回 10 天：

| 位置 | 处理 |
| --- | --- |
| `pushLog()` | `day = Math.min(state.day, 10)`，事件日志不出现「D11·夜」 |
| `endingScene()` / `describeEnding()` | scene.day 同样 clamp |
| 主菜单槽位摘要、收录页时间线 | `Math.min(day, TOTAL_DAYS)` |
| 存档校验（前端 `isUsableState` / 后端 `SaveRequest`） | 允许 1–11，否则第 10 夜那一拍存不进去 |

同一原则也适用于「谁在带队」：游玩页、状态栏、结局页、`Scene.crewStatus` 一律用 `captainOf(state)`，
原队长阵亡后显示「代队长」，不要在任何一处回退到 `state.captain`。

### 4.4 状态插画（v4.6）

`src/game/incidents.ts` 的 `deriveIncidents(before, after, mentalOf)` 在每次结算后对比前后两份 `crew` 快照，推导出本幕要播的状态事件，随 `Scene.incidents` 交给 `IncidentReel` 播放。

| 事件 | 判定 | 插图 |
| --- | --- | --- |
| `injury` / `poisoned` / `sick` / `fever` / `heatstroke` / `disabled` | 该状态位从无到有 | `cond-injury` / `cond-poisoned` / `cond-sick` / `cond-fever` / `cond-heatstroke` / `cond-injury` |
| `confused` / `dementia` | 精神状态**恶化**（清醒→错乱、任意→痴呆） | `cond-confused` / `cond-dementia` |
| `death` / `fled` | `alive` 从真变假，按 `fled` 区分 | `cond-death` / `cond-dementia` |
| `saved` | `saved` 从假变真（【厚壳】保命） | `cond-injury` |

三条约束：

1. **只读**——这一层不写任何数值、不参与结算，推导出错也不会改变游戏结果；
2. **只认新增 / 恶化**——一直带着的旧伤不重播；痴呆退回错乱是恢复，不播；精神状态好转不播；
3. **播放可打断**——按空格 / 点「跳过」立即结束；`prefers-reduced-motion` 下直接略过；播放期间推进键只关插画，不误翻页。

### 4.5 新手教程与情境提示（v4.7）

**基础教程** `src/components/Tutorial.tsx`：固定定位的聚光引导层（`z-index: 80`），不改变游戏状态，只解释界面。

- **触发**：游戏页挂载时，若 `localStorage.psi.tutorial.v1 !== '1'`、`day === 1`、`phase === 'day'` 且没有待读剧情，就在开场漫画关闭后打开；看过 / 跳过 / 点完最后一步都会写入 `'1'`。
- **重看**：顶栏「教程」按钮（`data-tut-replay`）随时打开，不依赖上面的标记。
- **8 步**：① `[data-tut-team]` 队伍与状态 ② `[data-tut-actions]` 今日行动卡 ③ 派遣（文字步骤）④ 夜晚（文字步骤）⑤ 结算（文字步骤）⑥ `[data-tut-log]` 事件日志 ⑦ `[data-tut-rules]` 玩法入口 ⑧ 居中卡片讲完整流程。
- **定位**：每步 `querySelector(target).getBoundingClientRect()` 取高亮框（外扩 6px），其余区域由高亮框的 `box-shadow: 0 0 0 9999px` 压暗；卡片放在高亮框下方，放不下就翻到上方；`resize` / `scroll` 时重算。
- **交互**：上一步 / 下一步 / 跳过；键盘 `ArrowRight`/`Enter` 下一步、`ArrowLeft` 上一步、`Escape` 跳过；`prefers-reduced-motion` 时去掉过渡与脉冲。

**情境提示**：派遣 / 夜晚 / 结算三处界面只在特定状态下存在，无法放进第一天的导览，因此各做一段一次性提示（同一个 `Tutorial` 组件，只传 `contextKey` 与单步/双步 `steps`）。

| 标识 | 触发 | 高亮 | 步数 |
| --- | --- | --- | --- |
| `dispatch` | 首次打开派遣面板（`pending` 非空、无剧情弹窗） | `[data-tut-dispatch]` 人物选择区 | 1 |
| `night` | 首次进入夜晚安排（`phase === 'night'` 且两个面板都关着） | `[data-tut-watch]` 值夜三档、`[data-tut-ration]` 口粮三档 | 2 |
| `result` | 首次看到结算弹窗（`scene` 非空） | `[data-tut-verdict]` 结论条、`[data-tut-deltas]` 资源变动 | 2 |

- 三个标记分别存在 `localStorage.psi.tip.dispatch.v1` / `psi.tip.night.v1` / `psi.tip.result.v1`，看过即写 `'1'`，只弹一次。
- **基础教程优先**：`psi.tutorial.v1` 还没写 `'1'` 时，情境提示一律不弹，避免两条引导叠在一起。
- 文案集中在 `TIP_TEXT`，情境提示配高亮区域、重看版当纯文字步骤，两处共用同一份，不会说岔。
- **不抢剧情弹窗的操作**：结算提示盖在 `StoryDialog`（`z-index: 50`）之上，此时父级传 `locked`，弹窗的点击 / 空格 / Esc 推进全部短路——否则一次回车既翻过提示又跳过整幕剧情。

### 4.6 动效层（v4.9）

纯 CSS 实现，集中在 `globals.css` 的 `v4.9 动效层` 段落；组件只负责挂类名与传 `--i`，不放计时器、不引入依赖。

| 类名 | 用在哪 | 行为 |
| --- | --- | --- |
| `fx-rise` | 行动卡、派遣人选、值夜 / 口粮、路线卡、每日开场卡、日志新条目、三人状态 | 上浮 8px + 淡入 300ms，`animation-delay: var(--i) * 55ms` 错峰 |
| `fx-sweep` | 行动卡 | 悬停时一条 7% 透明度的高光扫过（`::after`，`overflow: hidden`） |
| `fx-press` | 所有可点条目 | 悬停抬 1px + 阶梯阴影，按下回 1px |
| `fx-stamp` / `fx-stamp-lg` | 结算结论条 / 结局页标题 | 1.06 倍微转落下，380ms / 560ms |
| `fx-pop` | 资源变动小标签、三人状态 | 逐条弹出，45ms 错峰 |
| `fx-num` | 状态栏数字（`key={value}` 触发重挂载） | 数字变化时上移 3px + 提亮 340ms |
| `fx-warn` | 见底条形、痴呆的 SAN 条 | 1.9s 缓慢呼吸，提示但不刺眼 |
| `fx-log` | 事件日志条目 | 滑入 + 短暂亮底 560ms |
| `fx-wash` / `fx-wash-day` / `fx-wash-night` | 白天 ↔ 夜晚换场 | 全屏薄色 620ms，`pointer-events: none`，`onAnimationEnd` 自行卸载 |
| `fx-hit-bad` / `fx-shake` | 致命 / 没成的结算 | 红雾 640ms + 弹窗横向抖 320ms |
| `fx-tick` | 页头 DAY 数字 | 换天时翻转 280ms |

三条约束：

1. **只动视觉**：不参与结算、不改 DOM 文本、不加延迟，端到端断言与截图不受影响。
2. **可关**：`prefers-reduced-motion: reduce` 下所有动画与位移归零。
3. **不撑破布局**：行动卡缩略图（56×32）只减不加容器的 `min-width`；游戏页两列加了 `min-w-0`，窄屏 375px 横向溢出为 0（e2e 有断言）。

缩略图由 `sharp` 从既有插图批量生成：`*-mini.webp` 168×94、质量 70，22 张合计 58.8KB（平均 2.7KB），按需加载、同日重复的卡共用同一张。

## 5. 核心机制细则

### 5.1 技能与派遣

11 种技能：取水 `water`、涉水 `swim`、建造 `build`、搬运 `haul`、狩猎 `hunt`、采集 `forage`、搜刮 `scavenge`、攀爬 `climb`、医护 `treat`、值守 `watch`、辨向 `navigate`。角色技能表见 2.1，`skillScore(id, skill)` 取对应分（缺省 0）。

### 5.2 负面能力生效点

| 能力 | 生效点 |
| --- | --- |
| 【慢性子】`slow` | 派遣确认时：该行动体力 +1，并写一条提示 |
| 【莽撞】`reckless` | hunt / climb / swim 行动中每人 15% 额外受伤 + 受伤状态 |
| 【迟缓】`clumsy` | `canDispatch` 禁止单独干 scavenge / climb；`capsFor` 让体力上限 -2 |
| 【手快】`lightfinger` | 服从度结算时偷窃概率 ×2，且只在自身 SAN < 40 时生效 |
| 【贪凉】`chill` | 分口粮前先多扣 1 份淡水；带概率的「中暑」判定概率 ×2 |
| 【体弱】`frail` | 在队时夜间恢复 -1；带概率的「生病」判定概率 ×2 |
| 【神经质】`jittery` | 自身 SAN < 40 时夜间恢复 -1 |

### 5.2.1 正面能力生效点

| 能力 | 生效点 |
| --- | --- |
| 【两栖】`amphibian` | `successChance` 对 water / swim 直接返回 1；`distributeRations` 结尾每夜 +1 淡水 |
| 【巧手】`craft` | `lockReason` 需求侧 -1、`applyEffects` 消耗侧 -1（仅建造类行动、仅木材/藤蔓）；两侧同一口径（奶粉在队即生效），不会出现「需求够了、真扣料时又不够」 |
| 【机敏】`scavenger` | `successChance` 对 scavenge / climb +0.15；成功后 25% 概率材料 +1 |
| 【急救】`medic` | `autoMedic`：每日行动后自动处置一名伤病者（伤口 / 中毒 / 高烧），不耗绷带，25% 顾不过来 |
| 【嗅探】`forager` | `gainFood`：任何正的食物收益 +1；野兽夜袭（`night_beast`）时 50% 概率自行提前发现，等于拦下这次损失 |
| 【厚壳】`tough` | `changeSan`：**只有自己的**负面缩减 40%；`applyToughSaves`：**只有自己**生命归零时保留 1 点（一局一次） |
| 【报晓】`dawn` | 值夜免体力惩罚、不怕精神状态；拦下夜间事件 85%（其他人 60%）；在队则全队次日恢复 +2 |

### 5.3 服从度与背叛

```
服从度 = (SAN - 5) × 1.15 - 疲劳 × 3 - (伤残 ? 8 : 0) - (生病或中毒 ? 5 : 0)     夹 0–100
```

每夜逐人结算：

- `服从度 < 15`：45% 概率**离队**（`alive=false, fled=true`），带走 1 份食物，全队 SAN -6；
- `服从度 < 30`：概率 `(30 - 服从度)/100` 偷 1 份物资（食物/淡水/绷带）；有别人在值夜时 100% 被抓住（该人 -8 SAN）。

### 5.3.1 夜间恢复

```
恢复 = 5 + 无值夜(1) + 有棚屋(1) + 报晓(2) − 守夜(1，且该人再掉 2 体力) − 体弱(1) − 神经质(1) − 生病(2)
中暑：以上结果再减半（向下取整）；最终不低于 0
```

### 5.3.2 末期加压（第 7 天起）

- 夜间坏事件权重 ×**1.6**、白天坏插曲权重 ×**1.4**（只放大权重，不改事件数值）
- 每晚额外烧掉 **2 份食物**（队伍还有余粮时）
- 实测好打法好结局率约 **46%**，随机打法 **1.5%** —— 第 7 天起不再能平推

### 5.3.3 精神状态（v4.6）

SAN 不只是影响服从度的数字，跌破阈值会改变这个人能不能听懂指令。三档之间用**滞回阈值**切换，避免在临界点每晚来回跳：

| 档位 | 进入条件 | 生效惩罚 | 退出条件 |
| --- | --- | --- | --- |
| `stable` 清醒 | SAN ≥ 32 | — | — |
| `confused` 精神错乱 | SAN < 32 | 服从度 −18、派遣成功率 −12%（每人累加，全队最多 −40%）、守夜 50% 发呆失效、全队体力恢复 −1、夜里 25% 说胡话（自身 SAN −2） | SAN ≥ 42 |
| `dementia` 痴呆 | SAN < 14 | 服从度 −35、派遣 −25%、对口技能按 0 算、不能单独出门（必须搭一个清醒的人）、7 天体力恢复额外 −2、夜里 30% 走失（带走 1 份水、其余人 SAN −6） | SAN ≥ 26 退回 `confused` |

实现：`mentalOf(member)` 以 `member.mental` 为上次状态做滞回判断，`clamp()` 时通过 `refreshMental()` 写回并记一条 `procs` 日志。

防死局：若活人**全部**痴呆，`canDispatch` 放行单人 —— 宁可让玩家硬着头皮推进，也不能卡在白天一步都走不动。

### 5.4 厚壳保命

`applyToughSaves`：生命归零且 `saved=false` 的角色，**只有他自己带【厚壳】**时才保留 1 点生命并记 `saved=true`（一局一次）。
队友生命归零不会被【厚壳】救回 —— 角色页、规则页、复盘文案三处写的都是「替自己挡一次」，实现与文案必须同一口径。

## 6. 结局判定

### 6.1 判定优先级（先命中即停）

1. **全员不在场** →
   - 三人全是自己走的 → `split` 各自散去
   - `water ≤ 0` → `dehydration` 最后一口水
   - `food ≤ 0` → `starvation` 火堆灭了
   - 否则 → `all_dead` 一个都没剩
2. **v4 隐藏结局**：`stayForever === true` 且 **3 人全部存活** → `island_forever`「留下来的人」。只要少一个人就不触发，继续走下面的普通判定（隐藏结局档位也会降级为 `regret`）。
3. **主线达成**：`route='signal'` 且进度 ≥2 且已加固 → `rescue`；`route='raft'` 且（进度 3 或 进度 ≥2 且已加固）→ `raft_escape`。
4. **其余情况**：有人逃离且活人 ≤1 → `split`；队伍平均 SAN ≤20 且活人 <3 → `split`；`route='raft'` → `raft_lost`；否则 `signal_lost`。

### 6.2 四档结局

| 档位 | 条件（`endingTier`） |
| --- | --- |
| 好结局 `good` | **真的离开岛**（`rescue` / `raft_escape`）且 3 人全部存活 |
| 遗憾结局 `regret` | **真的离开岛**，但只剩 1–2 人（0 < 存活 < 3） |
| 坏结局 `bad` | 没走成的一律算：`signal_lost`、`raft_lost`、`split`、`dehydration`、`starvation`、`injury_death`、`all_dead`；隐藏结局少一人也退回这里 |
| 隐藏结局 `secret` | 仅 `island_forever` 且 3 人全部存活；结局页用紫色 `#c58bf2` 与专属文案，BGM 走 `ending_good` |

> 规则在 v4.7 收紧：以前「计划失败但人还活着」算遗憾结局，现在**只要没离开岛就是坏结局**——不论还剩几个人、主线差多少。遗憾只留给「走了，但有人没能一起走」。

好结局降级为遗憾时，副标题改为「只回来了 N 个人」。结局文案中的 `{survivors} / {dead} / {captain} / {count} / {day}` 占位符在渲染时替换成这一局的实际人名。

十个结局的基准档：`rescue`、`raft_escape`（good）；`dehydration`、`starvation`、`injury_death`、`all_dead`、`signal_lost`、`raft_lost`、`split`（bad）；`island_forever`（secret，隐藏）。`ENDING_ORDER` 把隐藏结局排在最后。

## 7. 天数与内容规模（v4）

| 项 | 数量 |
| --- | --- |
| 天数 | **10**（Day1–2 通用，Day3 锁路线，Day4–10 按路线） |
| 行动卡 | **70 张**（全部可达：64 张按天/按池出现，抢修与最后调试 4 张走 `poolable` 随机池） |
| 每日随机行动池 | **54 条**（`water` 9 / `food` 9 / `material` 12 / `build` 7 / `care` 10 / `risk` 6 / `stay` 1），主线 `sN-a` / `rN-a` 不进池；抢修与最后调试两张剧情卡标了 `poolable`，作为通用卡偶遇 |
| 每天实际可选 | 5 张（1 主线锚点 + 4 随机），Day10 为 4 张；第 8 天起在满足条件时可能多 1 张隐藏线索卡 |
| 双人卡 | Day9 的 `s10-a` / `r10-a` 允许 1 人执行（`minWorkers=1`），单人时成功率 −15%，避免只剩一人时主线当天走不动 |
| 事件 | **58 个**（39 个白天插曲 + 19 个夜间） |
| 结局 | **10 个**（9 个普通 + 1 个隐藏） |
| 难度 | **3 档**：简单 / 适中 / 困难 |
| 值夜 / 口粮选项 | 3 / 3 |

事件池按 `minDay`–`maxDay` 过滤，保证早期不会抽到"风暴登陆"这类后期事件；白天事件按难度概率触发，夜间事件每夜必抽 1 个。全天事件明细见 `tools/scenario.py`。

## 8. 菜单与存档规则

| 功能 | 规则 |
| --- | --- |
| 新游戏 | 先进入选人页 `/crew`：默认随机 3 人并指定第一人为队长，可点卡替换、点槽位换队长、**选简单/适中/困难（默认适中）**；确认后才 `day=1`、`phase='day'`、`route=null`、`difficulty=选中档` 并**立即写入一次存档**。难度一局之内不可更改 |
| 槽位 | **3 个存档槽**（`saves.slot_no`，`UNIQUE(user_id, slot_no)`）；主菜单按槽展示 Day / 路线 / 难度 / 时间，每个槽可「继续 / 重开 / 删除」，当前槽位记在 `localStorage.psi.slot` |
| 继续游戏 | 按槽位拉取存档恢复；该槽无存档按钮置灰；`state.version !== 3` 的旧存档按不兼容处理（提示旧剧本已重置）。老存档缺 `difficulty` 时按适中兜底 |
| 手动存档 | 游戏内任意白天/夜晚界面可点击，序列化后提交后端，覆盖**当前槽位**的存档 |
| 自动存档 | 每天夜晚结算完成后、新游戏创建后自动存档一次 |
| 退出 | 清除本地 JWT → 返回登录页；不清空存档，**也不清空结局收录** |
| 存档隔离 | 接口只信任 JWT 中的 `user_id`，禁止读写他人存档 |
| 结局后 | 存档保留（可回看），返回主菜单后"继续游戏"恢复到结算前状态；"再来一局"回到选人页。**`/ending` 挂载时按结局 id 调用 `unlockEnding()`：先写本地缓存，再 `POST /api/endings` 存到账号** |
| 结局时间线 | 每打完一局追加一条 `run_history`（结局 id / 天数 / 存活数 / 难度 / 路线 / 槽位 / 时间），`/collection` 底部按时间倒序展示最近 30 局；同一颗种子只记一次 |
| 结局收录 | 独立页 `/collection`，网格卡片；已解锁显示名字 + 小插图 + 一句话简介，未解锁灰化 + 锁图标 / 问号、文字隐藏；隐藏结局未解锁时只显示「？？？」且不给任何提示。记录存后端 `ending_unlocks`（`user_id` + `ending_id` 唯一），**只增不减**、按账号隔离；本地 `localStorage`（键 `psi.endingCollection.v2.u<userId>`）只是缓存，进页面先渲染缓存再与服务端取并集 |
| 角色介绍 | 独立页 `/characters`，展示全部 7 名角色的定位、正负能力、技能与台词；数据复用 `CAST`，与选人页同一份定义 |

主菜单 v5 是**单页入口**：顶部 hero（10 天 / 70 行动卡 / 58 事件 / 3 难度 / 10 结局）+ **三个存档槽**（每槽自带「继续 / 重开 / 删除」，不再单独放「新游戏 / 继续游戏」两个大按钮）+ **四个入口**（结局收录 / 成就收集 / 角色介绍 / 玩法说明）+ 退出。

后端 `SaveRequest` 的 `day` 校验范围：`1 ≤ day ≤ 13`（第 10 夜结算后 `day` 会变成 13 再判定）。

## 9. 页面与组件

| 页面 | 路径 | 内容 |
| --- | --- | --- |
| 登录/注册 | `/` | 表单切换、人物头像展示、错误提示、v4 内容规模统计 |
| 主菜单 | `/menu` | v4 hero 横幅 + 当前用户、**三个存档槽**（Day / 路线 / 难度 / 继续·重开·删除）、新游戏 / 继续游戏 / 退出、**结局收录 / 角色介绍 / 玩法说明**入口与收录进度；不再平铺角色卡 |
| 结局漫画 | `/ending` 内的覆盖层 | 到达结局页时先播这一局的结局分镜（3–4 格），跳过或看完后回到结局卡片；同一颗种子只播一次 |
| 成就收集 | `/achievements` | 12 枚奖章：从「对局历史 + 结局收录」推导，未解锁显示暗色剪影与达成条件，已解锁显示名字、说明与时间；顶部总进度 |
| 玩法说明 | `/rules` | 一局流程、成功率公式、SAN 与服从度、角色能力、伤病、值夜与口粮、主线与结局判定、三档难度与末期加压；数字与 `engine.ts` 一致 |
| 选人页 | `/crew` | 7 张角色卡（立绘/名字/正面/负面/技能）+ 三个队伍槽位（点槽位指队长）+ **三档难度选择** + 随机组队 + 出发 |
| 游戏页 | `/game` | 左：队伍栏（正负能力）+ 状态栏（团队物资 + 每人 SAN/服从/伤病）；右：今日过渡 + **每日随机行动卡（分类徽章 / 隐藏卡紫色样式）** / 派遣面板 / 值夜面板 + 事件日志；头部显示**难度徽章** |
| 结局页 | `/ending` | 档位标签（好 / 遗憾 / 坏 / **隐藏**）、活下来 N/3、结局插图与文案、路线 / 队长 / 天数 / **难度**、三人的下场、返回主菜单 / **结局收录** / 再来一局；挂载时自动写入收录 |
| **结局收录** | `/collection` | 独立页：进度条 + 网格卡片；已解锁显示名字 + 插图 + 简介，未解锁灰化 + 锁 / 问号，隐藏结局不给提示；监听 `psi:ending-unlock` 与 `storage`，并与账号记录对齐 |
| **角色介绍** | `/characters` | 独立页：7 名角色全量介绍（立绘 / 定位 / tagline / 技能 / 正面 / 负面 / 台词） |

通用组件：`CharacterAvatar`、`StatusBar`、`ActionCard`（v4 加分类徽章与 secret 样式）、`EventLog`、`SaveButton`、`StoryDialog`（结论条 + **随机事件条** + 人物立绘带 + 队伍状态区）、`PixelBackdrop`、`PixelIcon`（v4 加 `lock` / `star` / `book`）、`AudioProvider`（全站音频外壳 + 右下角开关）。结局收录的账号同步封装在 `src/lib/endingCollection.ts`。

### 9.1 人物图像与音频（v3.2）

- **人物图像**：结果弹窗左列插图下方增加「出场人物」立绘带。`Scene.assigned` 有值时显示被派遣者（最多 3 人，标注「· 执行」）；否则显示 `Scene.crewStatus` 中仍存活的成员。用全身立绘 `{id}.png` 从底边探出。右侧队伍状态卡与派遣面板选项卡各带一个 `{id}-bust.png` 头像。为此 `CrewSnapshot` 增加 `id: MemberId` 字段，避免靠名字反查图片。
- **BGM**：`src/lib/audio.ts` 用 Web Audio API 合成 12 秒循环（Am → F → C → G；和弦垫 / 琶音 / 低音 / hi-hat / 海浪底噪），`AudioBufferSourceNode(loop=true)` 播放，首尾 20ms 淡化。全站一条，挂在 `RootLayout`。
- **SFX**：`click`（选项点击，全局捕获阶段）、`select`（派遣确认）、`hurt`（新增伤病或掉血）、`success`、`night`、`ending_good` / `ending_regret` / `ending_bad`。`app/game/page.tsx` 的 `apply()` 按 `Scene` 分派；`playSfx` 同名 35ms 节流。
- **自动播放与降级**：首次 `pointerdown` / `keydown` 才 `AudioContext.resume()` 并起播；所有 Promise 均 catch，静音时直接返回，无音频设备时静默降级，不产生控制台错误。
- **控制**：右下角常驻一枚折叠开关（♫ 音乐，约 90×32，窄屏只剩 ♫），音量条悬停 / 聚焦时才向上展开，默认不占页面；`localStorage` 键 `psi-audio-v1` 保存 `muted` / `volume`；`useSyncExternalStore` 订阅单例状态，SSR 首帧用固定快照避免 hydration 警告。

## 10. 验收标准

1. 7 名角色都能被选中，每人都有正面与负面两条能力，且负面能力在对应结算点实际生效并给出提示。
2. 开局必须选满 3 人；`captain` SAN 比队员高 15 点；点槽位可换队长。
3. 每次行动都必须先派遣；派遣不成立时给出明确原因（人数不足 / 迟缓不能单独干细活 / 队长喊不动人）。
4. 同一张行动卡，派技能对口的人成功率显著高于派不对口的人；体力不足时成功率固定为 12%。
5. 6 种负面状态都能出现，并在夜间按 3.3 产生代价。
6. 三种值夜方式都可用；`random` 会出现"睡着"；指定值夜对可发现事件有拦截。
7. 服从度随 SAN/疲劳/伤病下降；<30 会偷物资、<15 会离队；队长 SAN <40 / <22 分别限制派人数。
8. 结局三档都能触发：三人齐活逃出 = 好；有人死了但剩下逃出（或全员活着没走成）= 遗憾；全灭 = 坏。
9. 第 10 夜之后必须给出结局，不允许停在白天。
10. 每次行动、每次夜晚结算的弹窗顶部都显示结论条与三人状态快照。
11. 存档恢复后 `day`、`phase`、`captain`、`crew`、全部资源、`route`、`rng` 种子与 `lastAssigned` 与存档前完全一致。
12. 重复保存覆盖同一用户唯一记录，不同用户互不可见（跨用户请求返回 403/404）。
13. 登录页、主菜单、选人页、游戏页四处人物图片均成功加载（无 404）。
14. 注册重名、密码错误、未带 token 访问受保护接口均返回规范错误码。
15. 窄屏（375px）下不出现横向滚动。
16. 结果弹窗显示出场人物立绘（图片确实加载成功），派遣卡片显示人物头像；白天行动只显示被派遣者。
17. 全站常驻音乐开关与音量条；首次交互后 BGM 循环播放，受伤 / 夜晚 / 各档结局各有提示音，静音后不再出声；全流程 0 控制台错误。
18. 每天的可选行动由随机池抽出：换一局（换种子）或换一天，卡片组合不同；同一局同一天刷新页面后完全一致。
19. 每天至少各有 1 张取水与 1 张食物卡；Day3 起始终保留 1 张剧情主线锚点，好结局仍然可达；第 10 天前不会出现隐藏线索卡；条件不满足（少人 / SAN 低 / 物资紧 / 主线未开工）也不会出现。
20. 白天随机事件会按难度概率触发，弹窗显示「✦ 随机事件」条，困难档触发频率明显高于简单档。
21. 三档难度都能选择并写进存档：开局物资、行动成功率、白天事件概率、坏事件权重、伤害与负面 SAN 倍率按档位生效；适中档与旧版行为完全一致。
22. 隐藏结局「留下来的人」可达：`stayForever` 且 3 人全存活时判定为 `island_forever`、档位 `secret`；少 1 人则不触发。
23. 主菜单不再平铺 7 张角色卡；`/collection` 与 `/characters` 是独立页面，前者网格 10 张卡、后者 7 名角色全量介绍。
24. 结局收录：未解锁灰化 + 锁 / 问号且文字隐藏（隐藏结局连名字都不给）；打完一局自动解锁对应结局，显示名字 + 插图 + 简介；刷新页面 / 重开浏览器后进度保留；换账号各自独立、不继承；清空浏览器缓存后重新登录同一账号仍能看到（记录在后端）。
25. 新增路由 `/collection`、`/characters` 在生产构建中被识别，窄屏（390px）下两页均无横向滚动。

## 11. v4 新增机制细则

### 11.1 每日随机行动池

`src/game/data/days.ts` 的 `routeActionIds(state)` 决定当天有哪些卡：

```
dayRng(state) = createRng((seed ^ day * 0x9e3779b9) >>> 0, 0x51ed270b)
```

- **确定性**：只依赖 `seed` 与 `day`，不读 `state.rngCalls`、也不写回，因此刷新 / 读档不漂移，且与夜晚、成败用的主随机序列互不干扰。
- **分层保证**：先按 `ACTION_POOL_CONFIG.guaranteeTags = ['water', 'food']` 各抽 1 张，再按 `weight` 加权补足到 `generalPerDay = 4`（Day10 为 `generalPerFinalDay = 3`），最后洗牌。
- **主线锚点**：Day1/2 从开场 3 张里随机抽 1 张；Day3+ 固定保留 1 张 `sN-a` / `rN-a`，保证 `signalProgress` / `raftProgress` 仍可推进。
- **隐藏线索**：第 10 天起、且三人俱在 / 团队 SAN ≥ `stayMinSan` / 食物与淡水 ≥ `stayMinFood`·`stayMinWater` / 主线进度 ≥ `stayMinProgress` 时，每天以 `stayChance`（0.12）概率插入 `g-stay`（不进常规池）；`availableActions()` 把它标成 `secret`，界面用紫色边框与「？？？」徽章，不点明内容。
- 卡池元数据（tag / weight / minDay / maxDay / secret）由 `tools/scenario.py` 的 `ACTION_POOL` 统一声明，老卡用 `_LEGACY_META` 补齐，主线卡不入池。

### 11.2 白天随机事件

`engine.ts` 的 `pickDayEvent()` 在 `performAction()` 结算完行动分支后，按 `difficulty.dayEventChance` 抽 1 个 `DAY_EVENTS`（39 个）中的事件：效果经 `EffectCtx(tuning)` 应用（伤害 / 负面 SAN 按难度缩放），`notes` 与 `paragraphs` 各追加一条，`Scene.event = { title, headline, tone }` 供 `StoryDialog` 渲染条带。夜晚事件仍由 `resolveNight()` 每夜必抽，但 `bad` / `grim` 权重乘 `badEventWeight`。

### 11.3 三档难度

`DIFFICULTIES` 声明在剧本源，`state.ts` 的 `difficultyOf()` 兜底。数值（`normal` 为基线 1 / 0）：

| 参数 | 简单 | 适中 | 困难 | 生效点 |
| --- | --- | --- | --- | --- |
| `initialBonus` | 食物/淡水 +8、体力 +4、绷带 +2 | 无 | 更少 | `createInitialState()` |
| `successBonus` | +0.12 | 0 | 负 | `successChance()` |
| `dayEventChance` | 0.30 | 0.55 | 更高 | `pickDayEvent()` |
| `badEventWeight` | 0.65 | 1.0 | 更高 | 白天 / 夜晚事件池重加权 |
| `hurtScale` | 0.65 | 1.0 | 更高 | `EffectCtx` 的 `hurt` |
| `sanScale` | 0.8 | 1.0 | 1.0 | `EffectCtx` 的负面 `san` |

难度写入 `GameState.difficulty`，随 `stateJson` 存档；菜单存档摘要、游戏页头部徽章、结局页统计格都显示当前档位。

### 11.4 隐藏结局

- 线索卡 `g-stay` 的 `ok` / `bad` 分支都带 `flag(stay_forever=True)`；`effects.ts` 的 `FLAG_FIELD` 把它映射到 `state.stayForever`。
- `decideEnding()` 在「全员不在场」之后、「主线达成」之前判断 `stayForever && 存活 3 人 → island_forever`。
- `EndingTier` 扩展为 `good / regret / bad / secret`；`endingTier()` 中 `secret` 基准档只在 3 人全存活时保持 `secret`，否则降级 `regret`。
- 结局页紫色强调色、`tierText()` 专属文案、`PixelBackdrop` 用白天、BGM 用 `ending_good`；收录页把它排在 `ENDING_ORDER` 最后且未解锁时不给任何提示。

### 11.5 结局收录：账号存后端 + 本地缓存（v4.2）

后端表 `ending_unlocks`：`(user_id, ending_id)` 唯一，`unlocked_at` 记录首次解锁时间；接口见 `api.md` 第 3 节。`ending_id` 由前端剧本定义，后端只校验格式（小写字母 / 数字 / 下划线，≤32 字符），不维护枚举。

`src/lib/endingCollection.ts`：

```
unlockedEndings() / isEndingUnlocked(id) / collectionProgress(total)
syncEndingCollection() / unlockEnding(id) / resetCollection()
```

- **本地缓存按账号分键**：`psi.endingCollection.v2.u<userId>`，未登录用 `...v2.local`；换账号不会继承别人的进度。旧版全局键 `psi.endingCollection.v1` 在首次登录后一次性并入当前账号。
- `unlockEnding(id)` 先写本地并派发 `psi:ending-unlock`（界面立刻可见），再 `POST /api/endings`；重复进入同一结局不会重复记录。
- `syncEndingCollection()` 先 `GET /api/endings`，与服务端取并集（同一结局保留更早时间），**从不因为服务端返回空而清空本地**；本地有、服务端没有的记录逐条补推，用于离线期间攒下的解锁。
- 后端不可达 / 演示模式：只写本地，不报错；`/collection` 的进度区带 `data-collection-source="server" | "local"` 便于验收区分。
- `/collection` 先按缓存渲染再对齐服务端；`/menu` 的「已解锁 x / 10」同样先本地后服务端。`/ending` 挂载时调用 `unlockEnding(view.id)`。
- SSR 安全：所有读写都在 `typeof window !== 'undefined'` 保护下；隐私模式 / 配额满时静默降级，不影响游戏本身。
