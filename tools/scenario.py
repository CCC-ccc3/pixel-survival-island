"""唯一一份剧本数据（v3.0，12 天）。

这里只写「发生了什么事、代价是什么」，不写怎么算——
加减统一由 `game-frontend/src/game/effects.ts` 解释执行。
本文件不参与运行时，只是「剧本的源码」——
`tools/build_scenario.py` 把它导出成 `game-frontend/src/game/data/scenario.json`，
网页端在构建时直接加载这份 JSON。

结构：
  DAYS      每天的标题、开场白、可选行动 id
  ACTIONS   行动卡：需要什么本事、掷骰基准、成了/没成两套结果
  EVENTS    通用与夜间事件
  ENDINGS   结局文案（好 / 遗憾 / 坏三档由 engine.ts 根据活下来的人数决定）

效果原子（effects.ts 逐个解释）：
  add        团队资源 {food/water/stamina/bandage/wood/vine/mirror}
  morale     全队士气
  morale_one 单人 morale_one(who, value)
  hurt       单人扣血 hurt(who, amount)
  heal       单人回血
  status     给某人加状态
  cure       去掉某人状态
  progress   主线进度
  flag       队伍状态位
  chance     按概率触发一组效果
  ending     立即进入结局
  note       追加一条提示
"""

from __future__ import annotations


# ---------------------------------------------------------------- 效果简写
def add(**kw) -> dict:
    return {"add": kw}


def mor(value: int) -> dict:
    return {"morale": value}


def mor1(value: int, who: str = "assigned0", why: str = "") -> dict:
    return {"morale_one": {"who": who, "value": value, "why": why}}


def hurt(amount: int, who: str = "assigned0", reason: str = "") -> dict:
    return {"hurt": {"who": who, "amount": amount, "reason": reason}}


def heal(amount: int, who: str = "assigned0") -> dict:
    return {"heal": {"who": who, "amount": amount}}


def status(key: str, who: str = "assigned0") -> dict:
    return {"status": {"who": who, "add": key}}


def cure(key: str, who: str = "assigned0") -> dict:
    return {"cure": {"who": who, "remove": key}}


def progress(route: str, value: int = 1) -> dict:
    return {"progress": {"route": route, "value": value}}


def flag(**kw) -> dict:
    return {"flag": kw}


def note(text: str) -> dict:
    return {"note": text}


def chance(p: float, effects: list) -> dict:
    return {"chance": {"p": p, "effects": effects}}


# ---------------------------------------------------------------- 每天
DAYS = [
    {
        "day": 1,
        "title": "Day 1 · 碎船与咸水",
        "subtitle": "先活过今晚",
        "intro": (
            "船在离岸三十米的地方断了。浪把你们三个连同半条船一起推上沙滩，"
            "行李全没了，只剩你腰上那只防水袋——两卷绷带、一壶还能喝的水。\n\n"
            "海平面那头的云层低得反常，颜色像淤青。没人说出口，但三个人都在心里数着同样的东西："
            "这样的天，撑不了几天。\n\n"
            "你是被推举出来的队长。第一天就得决定：先找水、先找吃的，还是先把还能用的东西拖上岸。"
        ),
        "actions": ["d1-a", "d1-b", "d1-c"],
    },
    {
        "day": 2,
        "title": "Day 2 · 第一道伤口",
        "subtitle": "把能用的都翻出来",
        "intro": (
            "天亮得很勉强。夜里没睡好的人眼下都是青的，有人脚底被礁石划开，走路一瘸一拐。\n\n"
            "雨林边缘堆着被浪推上来的杂物：塑料桶、烂绳、半截船板。正常人眼里这是垃圾，"
            "在这座岛上就是全部家当。更远处的崖壁上有一道白色的反光——那可能是别的船留下的东西。"
        ),
        "actions": ["d2-a", "d2-b", "d2-c"],
    },
    {
        "day": 3,
        "title": "Day 3 · 风起",
        "subtitle": "选一条路，别回头",
        "intro": (
            "风向变了。风里开始带砂，打在脸上有细小的痛。\n\n"
            "从今天起，每一天做的事都得指向同一个方向：要么爬到高地，用反光的东西向海面喊话，"
            "赌有船经过；要么砍树扎筏，自己划进那片黑水，赌能撑到航线。\n\n"
            "两条路都走不完的时候，人就会开始怀疑你。"
        ),
        "routeIntro": {
            "signal": "你们把镜面残片搬上了高地。风很大，得先用石头压住架子，否则第一天就白干。",
            "raft": "你们开始砍树。刀不快，树很湿，一天下来只放倒了两棵。",
        },
        "routeActions": {
            "signal": ["s3-a", "p-water", "p-scavenge"],
            "raft": ["r3-a", "p-water", "p-scavenge"],
        },
    },
    {
        "day": 4,
        "title": "Day 4 · 撑",
        "subtitle": "进度比想象的慢",
        "intro": "雷声从很远的东南方滚过来，一声比一声近。手上磨出的水泡破了又起，没人喊停。",
        "routeIntro": {
            "signal": "反光面只立起一角。光斑打不到远处，风一起镜面就在架子上颤。",
            "raft": "木筏铺完第一层。木头是湿的，藤一勒就出水，谁都知道这东西下水撑不了多久。",
        },
        "routeActions": {
            "signal": ["s4-a", "p-food", "p-rest"],
            "raft": ["r4-a", "p-water", "p-scavenge"],
        },
    },
    {
        "day": 5,
        "title": "Day 5 · 第一个空位",
        "subtitle": "有人开始掉队",
        "intro": (
            "连续四天没吃饱，话越来越少，争执越来越多。有人半夜坐在沙滩上不说话，"
            "问他在想什么，他说在看海。\n\n"
            "风暴还没到，队伍先出现了裂缝。"
        ),
        "routeIntro": {
            "signal": "装置还差一整块镜面。你们把岛上能反光的东西都想了一遍。",
            "raft": "木筏要有第二层，可岛上合适的树越来越少，砍一棵要走更远。",
        },
        "routeActions": {
            "signal": ["s5-a", "p-treat", "p-water"],
            "raft": ["r5-a", "p-treat", "p-food"],
        },
    },
    {
        "day": 6,
        "title": "Day 6 · 风向变了",
        "subtitle": "东西和人，都在被吹歪",
        "intro": "凌晨的风把帐篷掀了。雨是斜着下的，火堆灭了两次，第三次才点着。",
        "routeIntro": {
            "signal": "一阵横风把架子吹歪了。镜面没碎，但角度全乱。",
            "raft": "凌晨涨潮，浪差点把木筏卷走。你们连拖带抬拽回高处，绳结全松了。",
        },
        "routeActions": {
            "signal": ["s6-a", "p-food", "p-build"],
            "raft": ["r6-a", "p-water", "p-rest"],
        },
    },
    {
        "day": 7,
        "title": "Day 7 · 半程",
        "subtitle": "还有五天",
        "intro": (
            "第七天。一半的路走完了，一半的人已经不太说话。\n\n"
            "有人开始算：如果现在放弃主线，光靠找吃的，能撑到第几天？他算出来的数字没告诉任何人。"
        ),
        "routeIntro": {
            "signal": "光斑终于打出去了，但太散。海面上有船的话，未必看得见。",
            "raft": "第三层铺到一半，木头不够了。你们开始拆棚屋。",
        },
        "routeActions": {
            "signal": ["s7-a", "p-scavenge", "p-treat"],
            "raft": ["r7-a", "p-scavenge", "p-treat"],
        },
    },
    {
        "day": 8,
        "title": "Day 8 · 撑",
        "subtitle": "身体先撑不住了",
        "intro": (
            "有人开始咳。白天咳，夜里也咳，咳到所有人都睡不成。\n\n"
            "海面上什么都没有。连鸟都少了。"
        ),
        "routeIntro": {
            "signal": "要打得更远，得把角度调准。这活得有人爬到架子上去。",
            "raft": "木筏得下水试一次。不试，永远不知道它会不会一入水就散。",
        },
        "routeActions": {
            "signal": ["s8-a", "p-water", "p-rest"],
            "raft": ["r8-a", "p-water", "p-rest"],
        },
    },
    {
        "day": 9,
        "title": "Day 9 · 第一场雨",
        "subtitle": "淡水变多，人变少",
        "intro": (
            "雨下了整整一天。水的问题暂时解决了，新的问题来了：湿透的人开始发烧，"
            "伤口泡在水里，一天比一天难看。\n\n"
            "下雨的时候没人愿意干活。这种时候，队长的命令还管不管用，一眼就能看出来。"
        ),
        "routeIntro": {
            "signal": "雨里镜面什么都反不出来。这一天只能修东西，不能指望它。",
            "raft": "木筏泡在雨里，藤条发胀。有人担心它一晒就松。",
        },
        "routeActions": {
            "signal": ["s9-a", "p-treat", "p-food"],
            "raft": ["r9-a", "p-treat", "p-food"],
        },
    },
    {
        "day": 10,
        "title": "Day 10 · 有人开始算日子",
        "subtitle": "信任比物资先耗尽",
        "intro": (
            "第十天。有人问了一个所有人都想问的问题：还有两天，来得及吗？\n\n"
            "没有人回答。答不上来的问题，最容易变成怨气。"
        ),
        "routeIntro": {
            "signal": "架子立着，但底下那块石头松了。得有人下去垫，得有人在上面扶。",
            "raft": "木筏要捆最后一遍绳。这活得两个人一起，一个人拉不紧。",
        },
        "routeActions": {
            "signal": ["s10-a", "p-water", "p-scavenge"],
            "raft": ["r10-a", "p-water", "p-scavenge"],
        },
    },
    {
        "day": 11,
        "title": "Day 11 · 最后一遍检查",
        "subtitle": "明天就是答案",
        "intro": (
            "云压到了头顶，白天暗得像黄昏。空气里全是水，吸进去都沉。\n\n"
            "这是风暴来之前最后一个完整的白天。没做完的事，今天必须做完；"
            "做错的决定，明天一起结算。"
        ),
        "routeIntro": {
            "signal": "只要明天那阵雨里能撕开一条缝，光就能出去。前提是：架子还在，镜面还在，人还在。",
            "raft": "木筏躺在沙滩上，像个赌注。今天推它下水，还是再赌一夜把它捆得更死。",
        },
        "routeActions": {
            "signal": ["s11-a", "p-treat", "p-rest"],
            "raft": ["r11-a", "p-treat", "p-rest"],
        },
    },
    {
        "day": 12,
        "title": "Day 12 · 风暴登陆",
        "subtitle": "结算",
        "intro": (
            "风暴在清晨登陆。雨是横着下的，浪打上沙滩又退回去，带走一层沙。\n\n"
            "所有撑过来的、算错的、赌赢的，都在这一刻兑现。"
        ),
        "routeIntro": {
            "signal": "天亮前那半小时是唯一的机会。云缝很窄，但只要光打出去，就有可能。",
            "raft": "浪已经推到木筏边上。要么现在推出去，要么看着它被砸碎在沙滩上。",
        },
        "routeActions": {
            "signal": ["s12-a"],
            "raft": ["r12-a"],
        },
    },
]


# ---------------------------------------------------------------- 行动卡
ACTIONS = [
    # ---------------- Day 1
    {
        "id": "d1-a",
        "title": "顺着岩缝找淡水",
        "subtitle": "雨水会往低处走，人也该往低处走",
        "stamina": 2,
        "skill": "water",
        "illust": "pool",
        "lockText": "",
        "chance": 0.75,
        "ok": {
            "verdict": "success",
            "headline": "找到一道还在渗水的岩缝",
            "text": [
                "岩壁底下有一道细缝，水是一滴一滴渗出来的，带着铁锈味。你们用叶子接，接了整整一壶。",
                "能喝的水，比任何东西都让人安心。有人当场喝了一口，然后蹲下来哭了。",
            ],
            "effects": [add(water=6), mor(2), note("岩缝的水够接好几天，只要它还渗")],
        },
        "bad": {
            "verdict": "fail",
            "headline": "只刮到半壶，还混着沙",
            "text": [
                "走了两个小时，只找到一处积在石窝里的雨水，里头漂着虫。",
                "滤了三遍才敢喝。有人喝完后一直捂着肚子。",
            ],
            "effects": [add(water=2), hurt(1, "assigned0", "喝生水"), chance(0.5, [status("sick", "assigned0")])],
        },
    },
    {
        "id": "d1-b",
        "title": "翻遍沙滩找吃的",
        "subtitle": "浪推上来的东西里，总有一两样能吃",
        "stamina": 2,
        "skill": "forage",
        "illust": "forest",
        "chance": 0.7,
        "ok": {
            "verdict": "success",
            "headline": "捡到贝、螃蟹和半箱被泡软的饼干",
            "text": [
                "潮水线往上三米，堆着一层碎贝壳、海草和一只翻不过身的螃蟹。",
                "最走运的是半箱饼干——包装泡烂了，里头还是干的。有人一口气吃了三块，被按住了。",
            ],
            "effects": [add(food=5), mor(2)],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "能吃的不多，倒是有东西咬了你一口",
            "text": [
                "翻了半天，只找到几只小螺和一串酸掉的浆果。够塞牙缝，不够过夜。",
                "有人把手伸进石缝掏东西，被里面的东西反咬了一口。",
            ],
            "effects": [add(food=2), hurt(1, "assigned0", "石缝里的东西"), status("injury", "assigned0")],
        },
    },
    {
        "id": "d1-c",
        "title": "把碎船拖上岸",
        "subtitle": "现在它是木头，明天它可能就是屋顶",
        "stamina": 3,
        "skill": "haul",
        "illust": "arrival",
        "chance": 0.8,
        "ok": {
            "verdict": "success",
            "headline": "拆出四块好板、两捆藤和一卷没泡坏的绷带",
            "text": [
                "半条船卡在礁石里。你们用撬的、用拽的、用肩膀顶的，把它一块一块拆下来。",
                "船板、藤绳、一小卷用油纸包着的绷带——这些东西在接下来的日子里会反复救命。",
            ],
            "effects": [add(wood=5, vine=3, bandage=1), mor(1)],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "板子拖上来了，人也快散架了",
            "text": [
                "浪一直在推那块船板，每推一次就往回滑半米。等拖上岸，天已经黑了。",
                "有人手掌被藤绳勒出一道血口，谁都没说话。",
            ],
            "effects": [add(wood=3, vine=2), hurt(2, "assigned0", "藤绳勒伤"), status("injury", "assigned0")],
        },
    },
    # ---------------- Day 2
    {
        "id": "d2-a",
        "title": "沿溪流往上走",
        "subtitle": "水往低处流，吃的往往在上游",
        "stamina": 3,
        "skill": "forage",
        "illust": "forest",
        "chance": 0.72,
        "ok": {
            "verdict": "success",
            "headline": "上游有活水，还有一树没被鸟吃光的果子",
            "text": [
                "溪流越往上越清，最后从一道石壁下涌出来。有人蹲下去直接喝，喝完说这是他这辈子喝过最甜的水。",
                "回程时在溪边发现一树果子，被鸟吃了一半，剩下的够你们吃两天。",
            ],
            "effects": [add(water=5, food=4), mor(2)],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "水是找到了，果子是酸的",
            "text": [
                "上游确实有水，但路太远，来回一趟就是一整天。",
                "果子摘了半袋，咬一口涩得舌头发麻。有人吃了两个，胃里开始翻。",
            ],
            "effects": [add(water=4, food=1), chance(0.45, [status("poisoned", "assigned0")])],
        },
    },
    {
        "id": "d2-b",
        "title": "攀上崖壁看那片反光",
        "subtitle": "崖上那点白光，可能是玻璃",
        "stamina": 3,
        "skill": "climb",
        "illust": "signal",
        "chance": 0.65,
        "ok": {
            "verdict": "success",
            "headline": "是一整块车窗玻璃，能裁出两片反光面",
            "text": [
                "爬上去才发现，那是一辆被冲上崖顶的车，只剩骨架和几块没碎的玻璃。",
                "最完整的那块车窗有半个桌面大。你们把它包在衣服里，一点点挪下来。",
            ],
            "effects": [add(mirror=2, bandage=1, wood=2), mor(3)],
        },
        "bad": {
            "verdict": "fail",
            "headline": "只抠下几片碎镜，手还被划了",
            "text": [
                "玻璃比看起来脆，一撬就裂。最后只收拢了几片巴掌大的碎镜。",
                "有人踩空了半步，抓住石棱才没掉下去，手掌被划开一道口子。",
            ],
            "effects": [add(mirror=1), hurt(2, "assigned0", "石棱划伤"), status("injury", "assigned0")],
        },
    },
    {
        "id": "d2-c",
        "title": "搭一个能挡风的棚",
        "subtitle": "两个人都能躺下的那种",
        "stamina": 3,
        "skill": "build",
        "illust": "campfire",
        "lockText": "需要 2 份木材",
        "lock": {"wood": 2},
        "chance": 0.85,
        "ok": {
            "verdict": "success",
            "headline": "棚屋立起来了，第一夜终于不用贴着沙子睡",
            "text": [
                "四根立柱，顶上压着船板和藤网，侧面留一个背风的开口。丑，但结实。",
                "躺进去的第一晚，风声一下子远了。有人说了句「像家」，然后没人接话。",
            ],
            "effects": [add(wood=-2), flag(shelter=True), mor(5)],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "棚子搭起来了，但经不起风",
            "text": [
                "架子立住了，顶却压不实。风一吹，船板就啪啪响一整夜。",
                "至少雨水不会直接落在脸上了。",
            ],
            "effects": [add(wood=-2), flag(shelter=True), mor(1)],
        },
    },
    # ---------------- Day 3 求救线
    {
        "id": "s3-a",
        "title": "把第一块反光面立上高地",
        "subtitle": "先让它站住，再让它亮",
        "stamina": 3,
        "skill": "build",
        "illust": "signal",
        "lockText": "需要 1 块镜面",
        "lock": {"mirror": 1},
        "chance": 0.8,
        "ok": {
            "verdict": "success",
            "headline": "第一块反光面立住了，光斑能打到近海",
            "text": [
                "三根木腿撑起一个斜面，镜面用藤条一圈圈绑死，底下压了两块大石头。",
                "太阳偏西的时候，一道白光穿过云缝打到海面上。三个人盯着那道光看了很久。",
            ],
            "effects": [add(mirror=-1), progress("signal", 1), mor(3)],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "架子立住了，镜面没绑死",
            "text": [
                "风一吹镜面就往下滑。你们又加固了一遍，天黑前才勉强稳住。",
                "进度比想象的慢，但至少有了个开头。",
            ],
            "effects": [add(mirror=-1), progress("signal", 1), mor(-2)],
        },
    },
    # ---------------- Day 3 木筏线
    {
        "id": "r3-a",
        "title": "砍下第一批树，铺第一层",
        "subtitle": "筏子的底，决定它会不会散",
        "stamina": 4,
        "skill": "haul",
        "illust": "raft",
        "chance": 0.75,
        "ok": {
            "verdict": "success",
            "headline": "第一层铺好了，横木绑得很紧",
            "text": [
                "六根树干并排，两道横木压住，藤绳每半米绑一遍。抬起来晃了晃，没响。",
                "这是你们上岛以来第一件真正意义上的「工程」。",
            ],
            "effects": [add(wood=2), progress("raft", 1), mor(3)],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "铺完了，但木是湿的，藤是松的",
            "text": [
                "树太湿，藤一勒就出水。铺完之后整个筏子软塌塌的。",
                "有人说这东西下水三分钟就得散，被队长瞪了一眼。",
            ],
            "effects": [add(wood=1), progress("raft", 1), mor(-3)],
        },
    },
    # ---------------- Day 4
    {
        "id": "s4-a",
        "title": "守住装置，压住底座",
        "subtitle": "风一大，架子就会自己走",
        "stamina": 3,
        "skill": "build",
        "illust": "signal",
        "chance": 0.78,
        "ok": {
            "verdict": "success",
            "headline": "底座压实了，装置熬过了一夜大风",
            "text": [
                "你们搬来十几块石头，一块一块塞进木腿底下，再用藤把石头和木腿捆在一起。",
                "夜里风大到能把人吹得站不稳，架子没动。",
            ],
            "effects": [add(wood=1), mor(2), flag(signal_damaged=False)],
        },
        "bad": {
            "verdict": "fail",
            "headline": "架子被吹歪，角度全乱",
            "text": [
                "石头不够。半夜一阵横风，架子歪了半尺，镜面擦到石头上，裂了一道细缝。",
                "天亮之后你们花了一上午才把它扶正。",
            ],
            "effects": [add(wood=1), mor(-4), flag(signal_damaged=True), hurt(1, "assigned0", "扶架子时砸到")],
        },
    },
    {
        "id": "r4-a",
        "title": "铺第二层，把筏子加宽",
        "subtitle": "一层浮不起来，两层才敢坐人",
        "stamina": 4,
        "skill": "build",
        "illust": "raft",
        "lockText": "需要 2 份木材 + 1 份藤蔓",
        "lock": {"wood": 2, "vine": 1},
        "chance": 0.76,
        "ok": {
            "verdict": "success",
            "headline": "第二层压上去了，筏子开始像筏子",
            "text": [
                "第二层横着铺，和底层交叉，藤绳穿过缝隙绑成一张网。",
                "两个人站上去跳了跳，只往下沉了两指。有人笑了，是这几天第一次。",
            ],
            "effects": [add(wood=-2, vine=-1), progress("raft", 1), mor(3)],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "铺上去了，但重心不对",
            "text": [
                "第二层铺得太靠前，整只筏子头重脚轻。推了一下，它自己就往前滑。",
                "得拆一半重铺。今天算是白干了大半。",
            ],
            "effects": [add(wood=-2, vine=-1), progress("raft", 1), mor(-4)],
        },
    },
    # ---------------- Day 5
    {
        "id": "s5-a",
        "title": "去崖顶废墟再翻一块镜面",
        "subtitle": "装置要两块，现在只有一块半",
        "stamina": 4,
        "skill": "scavenge",
        "illust": "arrival",
        "chance": 0.6,
        "ok": {
            "verdict": "success",
            "headline": "从车骨架里撬出第二块完整镜面",
            "text": [
                "这次带了撬棍和布。整块玻璃从框里退出来的时候，所有人都屏着气。",
                "抬下山的路走了三个小时，中间歇了七次。没有人抱怨。",
            ],
            "effects": [add(mirror=2), mor(3)],
        },
        "bad": {
            "verdict": "fail",
            "headline": "玻璃碎了，只带回一堆碎片",
            "text": [
                "撬到一半，框子先散了。玻璃摔在石头上，碎成一片一片。",
                "你们把大一点的碎片都捡了回来，也许还能拼。",
            ],
            "effects": [add(mirror=1), mor(-3)],
        },
    },
    {
        "id": "r5-a",
        "title": "往岛的深处走，找能用的树",
        "subtitle": "近处的树已经砍秃了",
        "stamina": 4,
        "skill": "haul",
        "illust": "forest",
        "chance": 0.7,
        "ok": {
            "verdict": "success",
            "headline": "找到一片没被风刮倒的硬木林",
            "text": [
                "穿过雨林走了两个小时，坡上有一片笔直的硬木，风还没把它们吹歪。",
                "砍了三棵，拖回来的时候天已经黑了。所有人的肩膀都是青的。",
            ],
            "effects": [add(wood=4, vine=2), mor(1)],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "树拖回来了，人也伤了一个",
            "text": [
                "坡太陡，木头滚下来的时候砸到了腿。当时还能走，晚上就肿了。",
                "木头是够用的，但今天少了一个能干活的。",
            ],
            "effects": [add(wood=3, vine=1), hurt(3, "assigned0", "滚木砸伤"), status("injury", "assigned0")],
        },
    },
    # ---------------- Day 6
    {
        "id": "s6-a",
        "title": "抢修被吹歪的装置",
        "subtitle": "今天修不好，明天就没有装置了",
        "stamina": 4,
        "skill": "build",
        "illust": "signal",
        "chance": 0.72,
        "ok": {
            "verdict": "success",
            "headline": "装置扶正了，角度重新对准了海面",
            "text": [
                "把镜面拆下来，重新架、重新绑、重新对角度。这件事你们已经做过一次，第二次快得多。",
                "太阳落下去之前，那道光又回到了海面上。",
            ],
            "effects": [add(wood=1, vine=1), mor(2), flag(signal_damaged=False)],
        },
        "bad": {
            "verdict": "fail",
            "headline": "镜面裂得更长了",
            "text": [
                "抬镜面的时候手一滑，裂缝从边缘一直延伸到中间。",
                "现在它还能反光，但反出去的光是散的。",
            ],
            "effects": [flag(signal_damaged=True), mor(-5), hurt(2, "assigned0", "镜面滑落")],
        },
    },
    {
        "id": "r6-a",
        "title": "把被浪卷走的筏子拖回来",
        "subtitle": "浪退之前，得把它拽回高处",
        "stamina": 4,
        "skill": "swim",
        "illust": "raft",
        "chance": 0.7,
        "ok": {
            "verdict": "success",
            "headline": "筏子拖回来了，绳结重新绑了一遍",
            "text": [
                "有人跳进水里，把绳子系在筏头，岸上的人一起拉。浪每推一次，你们就退一步，再往前两步。",
                "拖上来的时候，所有人都躺在沙上喘气，谁也没力气说话。",
            ],
            "effects": [add(wood=1), mor(2), progress("raft", 0)],
        },
        "bad": {
            "verdict": "fail",
            "headline": "筏子散了一角，木头被浪带走",
            "text": [
                "绳子断了。一角散开，两根木头顺着退潮漂走，捞不回来。",
                "剩下的人在沙滩上坐了很久，没人先站起来。",
            ],
            "effects": [add(wood=-2), mor(-6), flag(raft_damaged=True), hurt(2, "assigned0", "断绳回弹")],
        },
    },
    # ---------------- Day 7
    {
        "id": "s7-a",
        "title": "接上第二块镜面",
        "subtitle": "两块拼在一起，光才够远",
        "stamina": 3,
        "skill": "build",
        "illust": "signal",
        "lockText": "需要 1 块镜面",
        "lock": {"mirror": 1},
        "chance": 0.78,
        "ok": {
            "verdict": "success",
            "headline": "装置完整了，光斑打出了好几海里",
            "text": [
                "两块镜面并排绑在同一个斜面上，缝隙用树脂和碎布塞住。",
                "正午的时候，海面上那道光刺得人睁不开眼。这是十二天里最亮的一刻。",
            ],
            "effects": [add(mirror=-1), progress("signal", 1), mor(5)],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "接上了，但两块对不齐",
            "text": [
                "两块镜面的角度差了半度，反出去的光分成两道，哪一道都不够强。",
                "还能调，但今天调不动了。",
            ],
            "effects": [add(mirror=-1), progress("signal", 1), mor(-3)],
        },
    },
    {
        "id": "r7-a",
        "title": "铺第三层，把筏子做满",
        "subtitle": "三层铺满，才扛得住一道浪",
        "stamina": 4,
        "skill": "build",
        "illust": "raft",
        "lockText": "需要 2 份木材 + 2 份藤蔓",
        "lock": {"wood": 2, "vine": 2},
        "chance": 0.74,
        "ok": {
            "verdict": "success",
            "headline": "三层铺满，筏子厚得像一张床",
            "text": [
                "最后一层铺上去，整只筏子重得推不动，得四个人一起才挪得开。",
                "有人趴在上面听了很久，说：底下没有响声了。",
            ],
            "effects": [add(wood=-2, vine=-2), progress("raft", 1), mor(4)],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "铺是铺上了，藤不够，绑得稀",
            "text": [
                "藤绳只够绑一半。剩下的地方只能用布条凑，一沾水就松。",
                "进度算是一层，但心里都清楚这层不牢。",
            ],
            "effects": [add(wood=-2, vine=-1), progress("raft", 1), mor(-4)],
        },
    },
    # ---------------- Day 8
    {
        "id": "s8-a",
        "title": "爬上架子校准角度",
        "subtitle": "站得越高，光打得越远",
        "stamina": 3,
        "skill": "climb",
        "illust": "signal",
        "chance": 0.65,
        "ok": {
            "verdict": "success",
            "headline": "角度校准了，光斑稳稳落在航道上",
            "text": [
                "爬上架子的时候风很大，人贴在木腿上，一点一点把镜面转到该在的位置。",
                "从下面看，那道光终于不再晃了。",
            ],
            "effects": [mor(3), flag(signal_stable=True), note("装置进入了能长时间工作的状态")],
        },
        "bad": {
            "verdict": "fail",
            "headline": "从架子上滑了下来",
            "text": [
                "脚下一滑，人从两米高的地方摔在石头上。镜面被撞歪，人半天没起来。",
                "扶起来的时候，他说没事，但走路一直在瘸。",
            ],
            "effects": [hurt(4, "assigned0", "高处坠落"), status("injury", "assigned0"), mor(-5)],
        },
    },
    {
        "id": "r8-a",
        "title": "把筏子推下水试一次",
        "subtitle": "不试，永远不知道它会不会散",
        "stamina": 4,
        "skill": "swim",
        "illust": "raft",
        "chance": 0.6,
        "ok": {
            "verdict": "success",
            "headline": "筏子浮住了，两个人站上去只沉了两指",
            "text": [
                "推到齐腰深的地方，两个人爬上去。筏子往下沉，然后稳住了。",
                "有人在上面蹲着不敢动，另一个人笑了，笑着笑着声音就变了。",
            ],
            "effects": [mor(4), flag(raft_damaged=False), note("试航成功，心里有底了")],
        },
        "bad": {
            "verdict": "fail",
            "headline": "筏子一入水就歪，还灌了水",
            "text": [
                "刚推出去十米，一侧就沉下去，水从缝隙里往上冒。两个人赶紧跳下来，把它拖回岸上。",
                "藤绳松了三处，得重新绑。",
            ],
            "effects": [add(vine=-1), mor(-6), flag(raft_damaged=True), hurt(2, "assigned0", "落水磕碰")],
        },
    },
    # ---------------- Day 9
    {
        "id": "s9-a",
        "title": "在雨里护住镜面",
        "subtitle": "镜面碎了，前面九天就白干",
        "stamina": 3,
        "skill": "build",
        "illust": "storm",
        "chance": 0.75,
        "ok": {
            "verdict": "success",
            "headline": "用布和船板把镜面盖住了",
            "text": [
                "雨最大的时候，两个人抱着船板挡在装置前面，另一个人把布绑紧。",
                "镜面上一道新的划痕都没有。",
            ],
            "effects": [add(wood=-1), mor(2), flag(signal_damaged=False)],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "镜面保住了，人淋透了",
            "text": [
                "布被风撕开两次，第二次是有人用身体压住的。",
                "镜面只是边缘崩了一点。当天夜里，压布的人开始发烧。",
            ],
            "effects": [status("fever", "assigned0"), mor(-2)],
        },
    },
    {
        "id": "r9-a",
        "title": "趁雨补水，同时补筏",
        "subtitle": "下雨天干不了重活，但能补缝隙",
        "stamina": 3,
        "skill": "build",
        "illust": "storm",
        "chance": 0.72,
        "ok": {
            "verdict": "success",
            "headline": "接了满满一桶雨水，缝隙也塞住了",
            "text": [
                "在棚屋四角挂上布，雨水顺着布角流进桶里。一天下来，桶满了。",
                "剩下的时间把筏子上所有松掉的藤都重新勒了一遍。",
            ],
            "effects": [add(water=6, vine=1), mor(2), flag(raft_damaged=False)],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "水接了不少，但藤泡胀了",
            "text": [
                "藤条吸了水，勒紧的地方开始发软。有人担心天一晴就会整套松掉。",
                "雨还在下，能做的只有等。",
            ],
            "effects": [add(water=5), mor(-3), flag(raft_damaged=True)],
        },
    },
    # ---------------- Day 10
    {
        "id": "s10-a",
        "title": "下去垫石头，上面扶架子",
        "subtitle": "这活得两个人，一个人干不了",
        "stamina": 3,
        "skill": "haul",
        "illust": "signal",
        "workers": 2,
        "chance": 0.78,
        "ok": {
            "verdict": "success",
            "headline": "底座重新垫死了，装置稳了",
            "text": [
                "一个人在下面把石头一块块塞进去，另一个人在上面扶着架子，喊一声动一下。",
                "弄完之后推了推架子，纹丝不动。",
            ],
            "effects": [mor(3), flag(signal_stable=True)],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "石头垫上了，扶架子的人被砸了手",
            "text": [
                "石头滑了一下，砸在上面那个人的手上。血一下子涌出来，滴在镜面上。",
                "架子是稳了，但那只手今天不能再用。",
            ],
            "effects": [hurt(3, "assigned1", "石头砸手"), status("injury", "assigned1"), mor(-2)],
        },
    },
    {
        "id": "r10-a",
        "title": "两个人一起捆最后一道绳",
        "subtitle": "一个人拉不紧",
        "stamina": 3,
        "skill": "build",
        "illust": "raft",
        "workers": 2,
        "chance": 0.8,
        "ok": {
            "verdict": "success",
            "headline": "所有绳结都过了一遍，一个都没松",
            "text": [
                "一个人拉住藤头，另一个人用膝盖顶住横木，把结一道道勒进木头里。",
                "十二个结，每个都过了三遍。做完的时候手在抖。",
            ],
            "effects": [mor(3), flag(raft_reinforced=True)],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "绳捆紧了，人的手先松了",
            "text": [
                "拉藤的时候有人用力过猛，手掌裂开，血把藤条染红了一截。",
                "绳是紧了，但明天还能不能拉得动，谁也说不准。",
            ],
            "effects": [hurt(2, "assigned0", "掌心撕裂"), mor(-2), flag(raft_reinforced=True)],
        },
    },
    # ---------------- Day 11
    {
        "id": "s11-a",
        "title": "最后一遍调试，然后等天亮",
        "subtitle": "能做的都做完了",
        "stamina": 2,
        "skill": "build",
        "illust": "signal",
        "chance": 0.85,
        "ok": {
            "verdict": "success",
            "headline": "每一圈藤都过了一遍，缺的那块也补上了",
            "text": [
                "镜面、架子、底座、绳结，一样一样过。缺的那道缝，今晚也补上了。",
                "有人在架子下面坐了很久，像是在跟它告别。",
            ],
            "effects": [mor(4), flag(signal_stable=True), progress("signal", 1)],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "发现一处松了，连夜补上",
            "text": [
                "最后一圈藤松了半扣。你们摸黑把它勒紧，手指磨破了。",
                "总算是补上了。",
            ],
            "effects": [mor(-1), hurt(1, "assigned0", "摸黑作业")],
        },
    },
    {
        "id": "r11-a",
        "title": "把筏子推到水边等着",
        "subtitle": "明天只要浪一来，就能走",
        "stamina": 3,
        "skill": "haul",
        "illust": "raft",
        "chance": 0.8,
        "ok": {
            "verdict": "success",
            "headline": "筏子停在潮线以上，随时能推出去",
            "text": [
                "用圆木垫在下面，一点一点挪。挪到最后，它离水只有十步。",
                "所有人都在它旁边坐了一会儿，没人说话。",
            ],
            "effects": [mor(4), flag(raft_reinforced=True)],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "推是推过去了，垫木全陷进沙里",
            "text": [
                "沙子太软，垫木一根接一根沉下去。筏子歪着停在半路。",
                "明天推它下水，得多花一倍的力气。",
            ],
            "effects": [mor(-2), hurt(2, "assigned0", "推筏闪腰")],
        },
    },
    # ---------------- Day 12 决战
    {
        "id": "s12-a",
        "title": "在风暴里点亮装置",
        "subtitle": "云缝只有半小时",
        "stamina": 4,
        "skill": "watch",
        "illust": "storm",
        "chance": 0.7,
        "ok": {
            "verdict": "success",
            "headline": "光穿过了云缝",
            "text": [
                "雨最大的一刻，云层裂开一道缝。有人喊了一声，镜面被转向那个方向。",
                "光打出去的那几秒，什么都听不见，只有风声。",
            ],
            "effects": [progress("signal", 1), mor(3)],
        },
        "bad": {
            "verdict": "fail",
            "headline": "云又合上了",
            "text": [
                "镜面转到位的时候，那道缝已经合上。光打在自己的脚边。",
                "没有人说话。雨把所有人浇得睁不开眼。",
            ],
            "effects": [mor(-4), hurt(1, "assigned0", "风里站太久")],
        },
    },
    {
        "id": "r12-a",
        "title": "把筏子推进浪里",
        "subtitle": "现在不走，就永远走不了",
        "stamina": 4,
        "skill": "swim",
        "illust": "raft",
        "chance": 0.68,
        "ok": {
            "verdict": "success",
            "headline": "筏子冲过了第一道浪",
            "text": [
                "三个人一起推。浪把筏子抬起来，又砸下去，然后再抬起来。",
                "等回过神，沙滩已经在身后很远了。",
            ],
            "effects": [progress("raft", 1), mor(3)],
        },
        "bad": {
            "verdict": "fail",
            "headline": "第一道浪就把筏子拍回了岸",
            "text": [
                "筏子被浪横过来，三个人全掉进水里，抓着木头才爬回沙滩。",
                "筏子的一半已经不听使唤了。",
            ],
            "effects": [mor(-5), hurt(2, "assigned0", "落水"), flag(raft_damaged=True)],
        },
    },
    # ---------------- 通用池（每天可能出现的维持类行动）
    {
        "id": "p-water",
        "title": "去水潭取水",
        "subtitle": "每天的固定开销，不取就没有",
        "stamina": 2,
        "skill": "water",
        "illust": "pool",
        "chance": 0.85,
        "ok": {
            "verdict": "success",
            "headline": "装满了两壶，还顺手洗了把脸",
            "text": [
                "水潭离营地不远。来回一趟，刚好够一天的用量。",
                "有人蹲在水边洗了把脸，抬头的时候看到远处有鸟。",
            ],
            "effects": [add(water=5), mor(1)],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "水潭被人搅浑了",
            "text": [
                "不知道什么东西在潭边踩过，水浑得看不见底。等沉淀花了两个小时。",
                "只装到一壶半。",
            ],
            "effects": [add(water=3)],
        },
    },
    {
        "id": "p-food",
        "title": "下海摸贝，捡潮水线上的东西",
        "subtitle": "海边的吃的，比林子里的好找",
        "stamina": 3,
        "skill": "hunt",
        "illust": "beast",
        "chance": 0.72,
        "ok": {
            "verdict": "success",
            "headline": "摸到一兜贝，还叉到一条搁浅的鱼",
            "text": [
                "退潮之后礁石区全是能吃的东西。有人用削尖的木棍叉鱼，居然真叉到了。",
                "晚上的火堆上第一次有了鱼腥味。",
            ],
            "effects": [add(food=5), mor(2)],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "贝没摸到多少，手被礁石划了",
            "text": [
                "礁石上全是藤壶，一抓一手血。贝是有，但不够三个人吃。",
                "回来的路上有人一直按着手指。",
            ],
            "effects": [add(food=2), hurt(1, "assigned0", "藤壶划伤"), chance(0.4, [status("injury", "assigned0")])],
        },
    },
    {
        "id": "p-scavenge",
        "title": "翻礁石区和浅滩的残骸",
        "subtitle": "别人丢掉的东西，可能是你的救命东西",
        "stamina": 3,
        "skill": "scavenge",
        "illust": "crate",
        "chance": 0.68,
        "ok": {
            "verdict": "success",
            "headline": "翻出绳、布、半卷绷带",
            "text": [
                "浅滩的碎石之间卡着各种东西。你们一件件拽出来，能用的都留下。",
                "最多的收获是绳——绳在这座岛上比金子值钱。",
            ],
            "effects": [add(vine=2, bandage=1, wood=2), mor(1)],
        },
        "bad": {
            "verdict": "fail",
            "headline": "只有一堆没用的塑料",
            "text": [
                "翻了一个下午，除了几只塑料瓶，什么都没找到。",
                "有人把瓶子带了回去，说可以用来接雨。",
            ],
            "effects": [add(wood=1)],
        },
    },
    {
        "id": "p-rest",
        "title": "今天什么都不干，休息",
        "subtitle": "硬撑下去，人会先坏掉",
        "stamina": 0,
        "skill": "",
        "illust": "campfire",
        "chance": 1.0,
        "ok": {
            "verdict": "success",
            "headline": "睡了一整天，体力回来了",
            "text": [
                "三个人轮流睡。有人在火边坐着，一直没让火灭。",
                "这一天什么都没做，但第二天所有人的眼睛都是亮的。",
            ],
            "effects": [add(stamina=8), mor(3)],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "躺着反而想得更多",
            "text": [
                "谁也不说话。越躺越清楚自己有多想回家。",
                "有人一整天没吃东西，说没胃口。",
            ],
            "effects": [add(stamina=8), mor(-1)],
        },
    },
    {
        "id": "p-treat",
        "title": "把伤员集中处理一遍",
        "subtitle": "伤口拖一天，代价翻一倍",
        "stamina": 2,
        "skill": "treat",
        "illust": "wound",
        "chance": 0.8,
        "ok": {
            "verdict": "success",
            "headline": "该包扎的包扎了，该退烧的退烧了",
            "text": [
                "把所有伤口重新清一遍，脏布烧掉，能用的绷带用上。",
                "有人被清创疼得直抽气，但第二天确实轻了。",
            ],
            "effects": [
                {"treat_all": True},
                add(bandage=-1),
                mor(2),
            ],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "绷带不够，只能挑最重的先处理",
            "text": [
                "绷带只剩一卷。你们把它用在伤得最重的人身上，其余人只能忍着。",
                "有人小声说了句什么，被其他人看了一眼，就没再说。",
            ],
            "effects": [{"treat_worst": True}, mor(-2)],
        },
    },
    {
        "id": "p-build",
        "title": "修补棚屋和营地",
        "subtitle": "晚上睡得着，白天才有劲",
        "stamina": 3,
        "skill": "build",
        "illust": "campfire",
        "lockText": "需要 2 份木材",
        "lock": {"wood": 2},
        "chance": 0.85,
        "ok": {
            "verdict": "success",
            "headline": "棚顶重新压上船板，风进不来了",
            "text": [
                "把松掉的藤重新勒，把船板重新压。忙到中午就干完了。",
                "下午大家在棚下躲太阳，是这几天最像「生活」的一个下午。",
            ],
            "effects": [add(wood=-2), flag(shelter=True), mor(3), add(stamina=2)],
        },
        "bad": {
            "verdict": "mixed",
            "headline": "修好了顶，柱子又歪了",
            "text": [
                "风一直从同一个方向吹。刚修好这边，那边又松了。",
                "将就着住吧。",
            ],
            "effects": [add(wood=-2), mor(1)],
        },
    },
]


# ---------------------------------------------------------------- 事件
EVENTS = [
    {
        "id": "drift_box",
        "title": "漂来一只箱子",
        "weight": 26,
        "illust": "crate",
        "minDay": 1,
        "maxDay": 12,
        "text": "浪推上来一只塑料箱，扣得死死的。撬开之后，里面是一包用油纸裹着的东西。",
        "effects": [add(bandage=2, food=2, water=2), mor(2)],
        "tone": "good",
        "verdict": "success",
        "headline": "白捡了一箱补给",
    },
    {
        "id": "snake",
        "title": "草丛里的蛇",
        "weight": 20,
        "illust": "beast",
        "minDay": 1,
        "maxDay": 12,
        "text": "有人踩到草丛，里面窜出一条蛇。它咬了一口就跑了，伤口两个小孔，很快就肿起来。",
        "effects": [hurt(1, "random", "蛇咬"), status("poisoned", "random"), mor(-4)],
        "tone": "bad",
        "verdict": "fail",
        "headline": "有人被咬了",
    },
    {
        "id": "spring",
        "title": "山壁下的泉眼",
        "weight": 18,
        "illust": "pool",
        "minDay": 1,
        "maxDay": 12,
        "text": "石壁下有一处细小的泉眼，水是凉的，很干净。",
        "effects": [add(water=4), mor(1)],
        "tone": "good",
        "verdict": "success",
        "headline": "干净的淡水，管够一天",
    },
    {
        "id": "rotten_fruit",
        "title": "一树野果",
        "weight": 20,
        "illust": "forest",
        "minDay": 1,
        "maxDay": 12,
        "text": "树上挂着一串紫黑色的果子。看着像能吃，闻着有点发酵的味道。",
        "effects": [add(food=4), mor(1), chance(0.35, [status("poisoned", "assigned0")])],
        "tone": "good",
        "verdict": "mixed",
        "headline": "填了肚子，也赌了肚子",
    },
    {
        "id": "quarrel",
        "title": "为了半壶水吵起来",
        "weight": 16,
        "illust": "rift",
        "minDay": 2,
        "maxDay": 12,
        "text": "半壶水放在中间，两个人谁都不肯先喝。话越说越难听，最后有人把壶踢翻了。",
        "effects": [add(water=-1), mor(-5)],
        "tone": "bad",
        "verdict": "fail",
        "headline": "水洒了，人也伤了和气",
    },
    {
        "id": "birds",
        "title": "鸟群往西飞",
        "weight": 14,
        "illust": "arrival",
        "minDay": 1,
        "maxDay": 12,
        "text": "一大群鸟贴着海面往西飞。有人顺着它们的方向看了很久，说那边可能有岛。",
        "effects": [mor(2)],
        "tone": "good",
        "verdict": "success",
        "headline": "至少有别的活物",
    },
    {
        "id": "flood",
        "title": "潮水漫过营地",
        "weight": 16,
        "illust": "storm",
        "minDay": 2,
        "maxDay": 12,
        "text": "凌晨的潮水比平时高出一大截，营地进水了。堆在地上的木头被泡透，几个人半夜起来搬东西。",
        "effects": [add(wood=-2, food=-1), mor(-3)],
        "tone": "bad",
        "verdict": "fail",
        "headline": "营地进水了",
    },
    {
        "id": "beast",
        "title": "野猪闯进营地",
        "weight": 18,
        "illust": "beast",
        "minDay": 3,
        "maxDay": 12,
        "text": "一头野猪在营地边缘拱土，翻倒了水罐，还敢朝人冲。",
        "effects": [add(food=-2, water=-1), hurt(2, "random", "野猪冲撞"), mor(-5)],
        "tone": "bad",
        "verdict": "fatal",
        "headline": "被抢了东西，还伤了人",
    },
    {
        "id": "shark",
        "title": "搁浅的鲨鱼",
        "weight": 12,
        "illust": "beast",
        "minDay": 3,
        "maxDay": 12,
        "text": "一只小鲨鱼被浪推进了浅水，翻不过身。你们围着它，谁都不确定该不该动手。",
        "effects": [
            {"chance": {"p": 0.72, "effects": [add(food=6), mor(2), note("鲨鱼肉不好吃，但能吃饱")]}},
            {"chance": {"p": 0.28, "effects": [hurt(4, "random", "鲨鱼挣扎"), mor(-2)]}},
        ],
        "tone": "mixed",
        "verdict": "mixed",
        "headline": "赌了一口吃的",
    },
    {
        "id": "tide",
        "title": "提前涨潮",
        "weight": 14,
        "illust": "storm",
        "minDay": 2,
        "maxDay": 12,
        "text": "潮水比往年来得早，你们放在滩上的东西来不及收。",
        "effects": [
            {"chance": {"p": 0.5, "effects": [add(wood=-2, water=-1)]}},
            {"chance": {"p": 0.5, "effects": [note("东西抢着收了回来，只是湿了")]}},
            mor(-2),
        ],
        "tone": "bad",
        "verdict": "fail",
        "headline": "被潮水抢走了一点东西",
    },
    {
        "id": "wreck",
        "title": "一截新的船骸",
        "weight": 14,
        "illust": "arrival",
        "minDay": 2,
        "maxDay": 12,
        "text": "又有一截船舱被冲上岸。木头很硬，上面还嵌着一块反光的玻璃。",
        "effects": [add(wood=4, mirror=1), mor(2)],
        "tone": "good",
        "verdict": "success",
        "headline": "木头和镜面一起送上门",
    },
    {
        "id": "fever_event",
        "title": "有人突然烧起来",
        "weight": 16,
        "illust": "wound",
        "minDay": 3,
        "maxDay": 12,
        "text": "睡着的时候还好好的，半夜开始抖。摸额头烫得吓人。",
        "effects": [status("fever", "random"), mor(-3)],
        "tone": "bad",
        "verdict": "fail",
        "headline": "有人发烧了",
    },
    {
        "id": "gull",
        "title": "海鸟蛋",
        "weight": 12,
        "illust": "beast",
        "minDay": 2,
        "maxDay": 12,
        "text": "礁石顶上有一窝蛋，母鸟在不远处盘旋、尖叫。",
        "effects": [add(food=3), chance(0.3, [hurt(1, "assigned0", "被鸟啄"), mor(-1)])],
        "tone": "mixed",
        "verdict": "mixed",
        "headline": "掏了一窝蛋，挨了两下啄",
    },
    {
        "id": "fire",
        "title": "夜火差点烧了棚屋",
        "weight": 12,
        "illust": "campfire",
        "minDay": 3,
        "maxDay": 12,
        "text": "风把火星吹到了棚顶，干藤一下就着了。几个人用手拍、用沙盖，才压住。",
        "effects": [flag(shelter=False), mor(-4), chance(0.4, [hurt(1, "random", "拍火")])],
        "tone": "bad",
        "verdict": "fail",
        "headline": "棚顶烧掉了一半",
    },
    {
        "id": "cave",
        "title": "石缝里的洞穴",
        "weight": 12,
        "illust": "arrival",
        "minDay": 4,
        "maxDay": 12,
        "text": "退潮之后，礁石下露出一个能钻进去的洞。里头干、凉，还挡风。",
        "effects": [mor(3), add(stamina=2), note("以后下雨可以躲进去")],
        "tone": "good",
        "verdict": "success",
        "headline": "找到了一个能躲雨的地方",
    },
    {
        "id": "rain_clean",
        "title": "一场干净的雨",
        "weight": 16,
        "illust": "storm",
        "minDay": 5,
        "maxDay": 12,
        "text": "雨下得很干净，没有风。所有能盛水的东西都摆了出去。",
        "effects": [add(water=6), mor(2)],
        "tone": "good",
        "verdict": "success",
        "headline": "接满了所有容器",
    },
    # ---------------- 夜间专属
    {
        "id": "night_safe",
        "title": "一夜无事",
        "weight": 30,
        "illust": "campfire",
        "minDay": 1,
        "maxDay": 12,
        "night": True,
        "text": "火堆一直没灭。有人翻了个身，说了句梦话。",
        "effects": [mor(1)],
        "tone": "good",
        "verdict": "mixed",
        "headline": "平安过夜",
    },
    {
        "id": "night_cry",
        "title": "夜里的哭声",
        "weight": 16,
        "illust": "rift",
        "minDay": 2,
        "maxDay": 12,
        "night": True,
        "text": "声音很小，但在安静的沙滩上很清楚。有人把脸埋在胳膊里，肩膀在抖。",
        "effects": [mor1(-6, "random", "夜里崩溃"), mor(-2)],
        "tone": "bad",
        "verdict": "fail",
        "headline": "有人夜里哭了",
    },
    {
        "id": "night_beast",
        "title": "野兽靠近营地",
        "weight": 18,
        "illust": "beast",
        "minDay": 2,
        "maxDay": 12,
        "night": True,
        "text": "火堆外面有东西在走动，脚步很轻，绕着营地转了两圈。",
        "effects": [
            {"chance": {"p": 0.55, "effects": [add(food=-2), hurt(3, "random", "野兽撕咬"), mor(-6)]}},
            {"chance": {"p": 0.45, "effects": [mor(-2), note("野兽绕了一圈走了")]}},
        ],
        "tone": "bad",
        "verdict": "fatal",
        "headline": "有东西在外面转",
    },
    {
        "id": "night_rain",
        "title": "夜里下雨",
        "weight": 20,
        "illust": "storm",
        "minDay": 1,
        "maxDay": 12,
        "night": True,
        "text": "雨来得突然，睡得正沉的人全被浇醒。",
        "effects": [
            add(water=2),
            mor(-2),
            chance(0.3, [status("sick", "random")]),
        ],
        "tone": "mixed",
        "verdict": "mixed",
        "headline": "接了水，也淋了人",
    },
    {
        "id": "night_storm",
        "title": "风暴的前锋",
        "weight": 22,
        "illust": "storm",
        "minDay": 6,
        "maxDay": 12,
        "night": True,
        "text": "风把棚顶掀开一道口子，雨水横着灌进来。所有人挤在一起，一直到天亮。",
        "effects": [
            flag(shelter=False),
            mor(-4),
            {"chance": {"p": 0.4, "effects": [status("sick", "random"), hurt(1, "random", "淋雨")]}},
        ],
        "tone": "bad",
        "verdict": "fail",
        "headline": "棚顶被掀了",
    },
    {
        "id": "night_supply_loss",
        "title": "物资被冲走",
        "weight": 16,
        "illust": "crate",
        "minDay": 3,
        "maxDay": 12,
        "night": True,
        "text": "潮水在夜里涨上来，堆在滩上的东西被卷走了一部分。",
        "effects": [add(wood=-2, food=-1), mor(-3)],
        "tone": "bad",
        "verdict": "fail",
        "headline": "东西被浪卷走了",
    },
    {
        "id": "night_rat",
        "title": "老鼠偷粮",
        "weight": 14,
        "illust": "crate",
        "minDay": 3,
        "maxDay": 12,
        "night": True,
        "text": "粮袋上有新的咬痕。有人在棚角看见两只眼睛，一闪就没了。",
        "effects": [add(food=-2), mor(-1)],
        "tone": "bad",
        "verdict": "fail",
        "headline": "粮袋被咬了",
    },
    {
        "id": "night_dream",
        "title": "有人说了梦话",
        "weight": 12,
        "illust": "rift",
        "minDay": 4,
        "maxDay": 12,
        "night": True,
        "text": "梦里喊了一个名字，然后又喊了一声。第二天没人提这件事。",
        "effects": [mor(1), mor1(-1, "random")],
        "tone": "neutral",
        "verdict": "mixed",
        "headline": "梦话说得太清楚了",
    },
    {
        "id": "night_windfall",
        "title": "夜里的意外收获",
        "weight": 10,
        "illust": "crate",
        "minDay": 5,
        "maxDay": 12,
        "night": True,
        "text": "守夜的人在外滩发现一只被浪打晕的鱼，还活着。",
        "effects": [add(food=3), mor(1)],
        "tone": "good",
        "verdict": "success",
        "headline": "守夜捡到一条鱼",
    },
]


# ---------------------------------------------------------------- 结局
ENDINGS = {
    "rescue": {
        "title": "光被看见了",
        "subtitle": "巡逻船沿着那道光找了过来",
        "illust": "signal",
        "tier": "good",
        "body": (
            "风暴过后的第二天清晨，一艘船的影子出现在海平线上。它没有走直线，"
            "而是沿着那道光的反方向一路找过来。\n\n"
            "上船之前，{survivors} 三个人站在沙滩上回头看了一眼这座岛。"
            "它看起来很小，小得像一块随手就能扔掉的石头。\n\n"
            "后来有人问你们那十二天是怎么过的。{captain} 想了很久，说："
            "「每天都在选，选错了就少一个人。」"
        ),
    },
    "raft_escape": {
        "title": "筏子撑住了",
        "subtitle": "三个人，一片海，没有回头路",
        "illust": "raft",
        "tier": "good",
        "body": (
            "筏子冲过第一道浪的时候，所有人都以为它要散。它没有。\n\n"
            "第二天下午，{survivors} 在筏上看到了一条船的航迹。"
            "他们把手举起来，举了很久，胳膊酸得发抖也不敢放下去。\n\n"
            "三天后他们被捞了上来。{captain} 是最后一个上船的，"
            "他回头看了一眼那只已经只剩骨架的木筏。"
        ),
    },
    "signal_lost": {
        "title": "功亏一篑",
        "subtitle": "装置没能在风暴里撑住",
        "illust": "signal",
        "tier": "regret",
        "body": (
            "架子撑到了最后一天，镜面没有。风把整个装置从高地上掀下去的时候，"
            "没有人上去拦——拦也拦不住。\n\n"
            "风暴过去之后，{survivors} 在高地下面找到了那几片碎镜。"
            "有人蹲下去捡，捡起来又扔了。\n\n"
            "但这十二天不是白过的。你们把能做的都做到了，只是差那么一点点。"
        ),
    },
    "raft_lost": {
        "title": "筏子散了",
        "subtitle": "离岸三百米，木头开始分开",
        "illust": "raft",
        "tier": "regret",
        "body": (
            "筏子出了浅水区就开始进水。先是藤松了，然后是横木，最后整只筏子像被拆开一样散在水里。\n\n"
            "{survivors} 抓着同一根木头漂了半夜，天亮时被浪推回了岛的另一侧。\n\n"
            "你们躺在沙滩上，看着那些漂走的木头，谁都没有哭。"
            "只是从那天起，没有人再提起「走」这个字。"
        ),
    },
    "split": {
        "title": "各自散去",
        "subtitle": "没有吵架，只是某天早上少了一个人",
        "illust": "rift",
        "tier": "regret",
        "body": (
            "{dead} 在一个没有风的早上走了。带走了半壶水、一卷绷带，"
            "还有一句没说完的话。\n\n"
            "剩下的人找了一整天，在岛的背面找到了脚印，通向雨林深处。"
            "没有人提议去追。\n\n"
            "队伍还在，但已经不是一个队伍了。{survivors} 守着棚屋，"
            "一直守到最后一天。"
        ),
    },
    "dehydration": {
        "title": "最后一口水",
        "subtitle": "喉咙干得说不出话",
        "illust": "pool",
        "tier": "bad",
        "body": (
            "水在第十二天之前就喝完了。最后一天，有人舔石头上残留的湿气，"
            "有人把嘴巴贴在湿沙上。\n\n"
            "{dead} 是最先不动的那个。其余的人守着他，守到自己也不动了。\n\n"
            "这座岛上不缺雨。缺的是把雨接住的力气。"
        ),
    },
    "starvation": {
        "title": "火堆灭了",
        "subtitle": "最后一点力气用来添柴，然后就没有了",
        "illust": "campfire",
        "tier": "bad",
        "body": (
            "先是走不动，然后是站不起来，最后连说话都省了。\n\n"
            "{dead} 把最后半块饼干分成三份，谁也不肯多拿一份。"
            "那块饼干在手里放了很久，最后谁都没吃。\n\n"
            "火堆在某个夜里灭了。第二天没有太阳。"
        ),
    },
    "injury_death": {
        "title": "伤口没有好",
        "subtitle": "没有绷带，没有干净的水，也没有下一次",
        "illust": "wound",
        "tier": "bad",
        "body": (
            "伤口开始发黑的时候，所有人都知道来不及了。\n\n"
            "有人在最后那晚一直握着他的手，说了很多话。"
            "大部分是废话，但没有人在意是不是废话。\n\n"
            "{dead} 在天亮之前没了呼吸。剩下的人没有力气再挖一个坑。"
        ),
    },
    "all_dead": {
        "title": "无人幸存",
        "subtitle": "岛上重新只剩下风和浪",
        "illust": "storm",
        "tier": "bad",
        "body": (
            "最后一个人是在沙滩上停下来的。他面朝海，像是想再看一眼。\n\n"
            "棚屋还在，架子还在，木筏还在。没有人再来用它们。\n\n"
            "很多年以后，如果有一艘船路过这座岛，会看到三堆石头，"
            "和一道用碎镜拼成的、再也不会亮的光。"
        ),
    },
}


# ---------------------------------------------------------------- 值夜与分配
WATCH_OPTIONS = [
    {
        "id": "watch",
        "title": "安排人值夜",
        "subtitle": "有人守着火，东西和人都不容易丢",
        "detail": "值夜的人当晚不能好好休息（体力 -2），但野兽、偷窃、物资损失都能被提前发现。",
    },
    {
        "id": "none",
        "title": "全员睡觉",
        "subtitle": "体力恢复最多，但夜里出事没人拦",
        "detail": "所有人多恢复 1 点体力；野兽与偷窃类事件的代价原样结算。",
    },
    {
        "id": "random",
        "title": "听天由命",
        "subtitle": "轮到谁算谁，睡着了也不叫",
        "detail": "随机指定一人值夜，有 30% 概率他先睡着了：等于没人守，而且他第二天士气 -3。",
    },
]

RATION_OPTIONS = [
    {
        "id": "fair",
        "title": "平均分",
        "subtitle": "每人一份，谁也别多",
        "detail": "够吃时全员士气 +1；不够时按人数顺序有人挨饿。",
    },
    {
        "id": "captain",
        "title": "队长先吃",
        "subtitle": "队长不能倒，队长倒了没人指路",
        "detail": "队长先吃饱（士气 +3）；不够时队员先挨饿，队员士气额外 -4。",
    },
    {
        "id": "weak",
        "title": "伤病优先",
        "subtitle": "快撑不住的人先吃",
        "detail": "伤病最重的人先吃（生命 +1、士气 +3）；不够时健康的人先挨饿。",
    },
]


SCENARIO = {
    "version": 3,
    "totalDays": 12,
    "routeLockDay": 3,
    "days": DAYS,
    "actions": ACTIONS,
    "events": EVENTS,
    "endings": ENDINGS,
    "watchOptions": WATCH_OPTIONS,
    "rationOptions": RATION_OPTIONS,
}


# ---------------------------------------------------------------- 顺路收益
# 一天的活再重，也得顺手带点吃的喝的回来。否则「修东西的那天」就等于全队挨饿，
# 12 天下来必然崩盘。这里给工程/剧情类行动补一点口粮，探索类行动本身就有。
UPKEEP = {
    "d1-c": (2, 0),
    "d2-b": (2, 2),
    "d2-c": (3, 2),
    "s3-a": (0, 2),
    "r3-a": (2, 0),
    "s4-a": (2, 2),
    "r4-a": (2, 1),
    "s5-a": (2, 1),
    "r5-a": (1, 2),
    "s6-a": (2, 1),
    "r6-a": (2, 1),
    "s7-a": (1, 2),
    "r7-a": (2, 1),
    "s8-a": (1, 2),
    "r8-a": (2, 1),
    "s9-a": (0, 4),
    "r9-a": (1, 0),
    "s10-a": (2, 1),
    "r10-a": (2, 1),
    "s11-a": (3, 2),
    "r11-a": (2, 1),
    "s12-a": (2, 2),
    "r12-a": (2, 1),
    "p-build": (2, 1),
}

for _action in ACTIONS:
    _bonus = UPKEEP.get(_action["id"])
    if not _bonus:
        continue
    _food, _water = _bonus
    _extra = []
    if _food:
        _extra.append(add(food=_food))
    if _water:
        _extra.append(add(water=_water))
    for _branch in ("ok", "bad"):
        _effects = _action.get(_branch, {}).get("effects")
        if _effects is not None:
            _action[_branch]["effects"] = _extra + _effects

# 搜刮类行动偶尔能翻出反光碎片：走求救线但前期没拿到镜面时，还有一条补救路
for _action in ACTIONS:
    if _action["id"] == "p-scavenge":
        _action["ok"]["effects"].append(
            chance(0.3, [add(mirror=1), note("在碎木堆里翻出半块还能用的反光片（镜面 +1）")])
        )
