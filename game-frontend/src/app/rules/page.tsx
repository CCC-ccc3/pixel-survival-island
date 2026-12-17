'use client';

/**
 * 玩法与数值说明：把散落在角色页、文档里的规则集中到一页。
 * 数字都直接对应 engine.ts / state.ts 里的实现，改数值时记得同步这里。
 */

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import PixelBackdrop from '@/components/PixelBackdrop';
import PixelIcon from '@/components/PixelIcon';
import { TOTAL_DAYS } from '@/game/state';

const SUCCESS_ROWS: Array<[string, string]> = [
  ['基础成功率', '卡面上写的百分比'],
  ['技能', '每 1 点对口技能 +9%'],
  ['服从度', '按派遣的人取平均：0.55 + 服从度 / 220'],
  ['精神状态', '精神错乱 −12%，痴呆 −25%（按人累加，最多 −40%）'],
  ['难度', '简单 +12%，适中 0，困难 −10%'],
  ['上限', '夹在 5% – 96% 之间'],
];

const TALENT_ROWS: Array<[string, string]> = [
  ['两栖（奶蛙）', '取水 / 涉水不掷骰，100% 成功'],
  ['机敏（奶鼠）', '搜刮 / 攀爬 +15%，成功后有 25% 多带一份木材或藤蔓'],
  ['巧手（奶粉）', '建造类行动的材料需求与消耗各少 1'],
  ['急救（奶察）', '每次白天行动后自动处理一名伤病者（伤口 / 中毒 / 高烧），不耗绷带'],
  ['嗅探（奶狗）', '所有食物收益 +1；野兽夜袭时 50% 概率先闻到动静'],
  ['厚壳（奶蛋）', '自己掉 SAN 时损失 −40%，自己第一次生命归零时保留 1 点'],
  ['报晓（奶鸡）', '值夜不掉体力也不会睡着，拦下夜间事件 85%；在队时全队次日 +2 体力'],
];

const MENTAL_ROWS: Array<[string, string]> = [
  ['SAN < 32', '精神错乱：服从度 −18，派遣 −12%，夜间 25% 说胡话（SAN 再 −2），守夜一半概率失效，体力恢复 −1'],
  ['SAN < 14', '痴呆：服从度 −35，派遣 −25%，对口技能按 0 算，不能单独出门；夜间 30% 走失并带走 1 份水，全队 SAN −6'],
  ['恢复门槛', '错乱要回到 42 才清醒；痴呆要先回到 26 才退回错乱。用滞回避免临界点反复横跳'],
  ['有人死了', '任一队友阵亡：全队 SAN −12；队长阵亡再 −8，并立刻由 SAN 最高的活人接手领队'],
  ['怎么回血', '平安夜全队 +2（有棚屋 +3）、公平分粮 +1、休整类卡片直接加 SAN；只有活人才会被扣或回'],
  ['兜底', '如果活下来的全都痴呆，仍然允许派人，不会卡在白天无法推进'],
];

const STATUS_ROWS: Array<[string, string]> = [
  ['受伤', '每夜生命 −1，直到有人包扎'],
  ['中毒', '每夜生命 −2、SAN −3'],
  ['高烧', '每夜生命 −2'],
  ['中暑', '当晚体力恢复减半，SAN −2'],
  ['生病', '当晚体力恢复 −2、SAN −2，15% 概率传给队友'],
  ['伤残', '每夜 SAN −3，服从度 −8'],
];

const DIFFICULTY_ROWS: Array<[string, string, string, string]> = [
  ['简单', '食物/水 +8、体力 +4、绷带 +2', '成功 +12% / 坏事件 ×0.65', '伤害 ×0.65、SAN ×0.8'],
  ['适中', '标准开局', '成功 0 / 坏事件 ×1', '伤害 ×1、SAN ×1'],
  ['困难', '食物/水 −5、体力 −3、绷带 −1', '成功 −10% / 坏事件 ×1.6', '伤害 ×1.4、SAN ×1.25'],
];



const ENDING_ROWS: Array<[string, string]> = [
  ['1', '三人都不在了 → 各奔东西 / 脱水 / 饿死 / 伤口没撑住 / 团灭'],
  ['2', '隐藏结局：三个人都还在、路已经走得通，却决定留下'],
  ['3', '主线达成 → 求救信号（进度 ≥2 且已加固）/ 木筏（进度 3，或进度 ≥2 且已加固）'],
  ['4', '其余 → 有人离队且活人 ≤1、SAN 崩盘判「散了」，否则按路线判「功亏一篑 / 筏子没撑住」'],
];

function Section({
  title,
  eyebrow,
  children,
  icon,
}: {
  title: string;
  eyebrow: string;
  children: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <section className="pixel-panel fx-rise px-4 py-3.5 sm:px-5">
      <div className="flex items-center gap-2">
        {icon}
        <p className="eyebrow">{eyebrow}</p>
      </div>
      <h2 className="mt-0.5 text-[14px] font-bold tracking-[0.1em] text-sand">{title}</h2>
      <div className="mt-2.5 space-y-2 text-[12px] leading-[1.95] text-[#a8b4bd]">{children}</div>
    </section>
  );
}

function Rows({ rows }: { rows: Array<[string, string]> }) {
  return (
    <dl className="divide-y divide-line-soft/70 border-y border-line-soft/70">
      {rows.map(([key, value]) => (
        <div key={key} className="flex gap-3 py-1.5">
          <dt className="w-[86px] shrink-0 text-[11px] tracking-[0.06em] text-[#6f7d87]">{key}</dt>
          <dd className="text-[12px] text-[#c9c4ba]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function RulesPage() {
  const router = useRouter();

  useEffect(() => {
    document.body.classList.add('backdrop-on');
    return () => document.body.classList.remove('backdrop-on');
  }, []);

  return (
    <>
      <PixelBackdrop weather="day" />
      <main className="mx-auto w-full max-w-4xl px-3 py-6 pb-24 sm:px-6" data-rules>
        <header className="fx-page-in mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-line-soft pb-3">
          <div>
            <p className="eyebrow">规则 · 数值说明</p>
            <h1 className="mt-1 text-lg font-black tracking-[0.14em] text-sand">玩法说明</h1>
            <p className="mt-1 text-[11px] text-[#6f7d87]">{TOTAL_DAYS} 天、3 个人、1 条路。</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => router.back()} className="pixel-btn px-3 py-1.5 text-[11px]">
              返回
            </button>
            <button type="button" onClick={() => router.push('/menu')} className="pixel-btn px-3 py-1.5 text-[11px]">
              主菜单
            </button>
          </div>
        </header>

        <div className="space-y-2.5">
          <Section title="一天的流程" eyebrow="LOOP">
            <p>
              每天先做<b className="text-sand">一次白日行动</b>（每天随机 4–5 张卡里选 1 张，自己挑人派出去），然后进入夜晚：
              <b className="text-sand">派谁值夜</b>、<b className="text-sand">口粮怎么分</b>，结算完进入下一天。
            </p>
            <p>
              第 3 天必须二选一锁定主线（求救信号 / 自制木筏），之后不能回头；第 {TOTAL_DAYS} 天夜里风暴登陆，一次性结算结局。
              全员阵亡会提前结束。
            </p>
          </Section>

          <Section title="成功率怎么算" eyebrow="CHANCE" icon={<PixelIcon name="stamina" size={12} color="#8fb2c6" />}>
            <p className="border-l-2 border-amber/60 pl-2.5 text-[12px] text-[#d9d2c2]">
              成功率 =（卡面基础值 + 0.09 × 技能点和）×（0.55 + 平均服从度 ÷ 220）+ 0.05 + 难度修正
            </p>
            <Rows rows={SUCCESS_ROWS} />
            <p className="text-[11px] text-[#8e9ba5]">
              另外几种特例：<b className="text-sand">体力不够硬撑</b>时固定 12%；<b className="text-sand">两栖</b>
              做水里的事必成；两个人才能干稳的活只派一个人，成功率 −15%；精神错乱 / 痴呆的人同行还要再扣 SAN。
            </p>
          </Section>

          <Section title="SAN 与服从度" eyebrow="SAN" icon={<PixelIcon name="san" size={12} color="#d0a05c" />}>
            <p className="border-l-2 border-line pl-2.5">
              服从度 =（SAN − 5）× 1.15 − 疲劳 × 3 − 伤残 8 −（生病或中毒）5，夹在 0–100
            </p>
            <p>
              服从度低于 30，这个人会按（30 − 服从度）÷ 100 的概率偷东西；低于 15，有 45% 概率半夜走人，
              还会带走 1 份食物，全队 SAN −6。值夜的人能当场抓住偷东西的（偷的人 −8 SAN）。
            </p>
            <p>
              队长 SAN 低于 40 时，队员只肯听一半的话（不能两人同行）；低于 22 时只有他自己肯动。
              队长阵亡后不再有这条约束。
            </p>
          </Section>

          <Section title="精神状态：从错乱到痴呆" eyebrow="MENTAL" icon={<PixelIcon name="san" size={12} color="#c9964f" />}>
            <p className="border-l-2 border-amber/60 pl-2.5 text-[12px] text-[#d9d2c2]">
              SAN 不只是个数字。跌破阈值会改变这个人能不能听懂话、能不能派人、夜里会不会自己走掉。
            </p>
            <Rows rows={MENTAL_ROWS} />
          </Section>

          <Section title="队长不在了：物资与人怎么分" eyebrow="SUCCESSION">
            <p>
              <b className="text-sand">物资</b>：队长留下的那一份不再判给死人。口粮优先给还清醒、还能干活的人；
              「队长优先」会自动改成现任领队先吃，但队员每人 −4 SAN，所以这时候更推荐<b className="text-sand">平均分</b>
              或<b className="text-sand">伤病优先</b>。痴呆的人仍照常消耗口粮，别把有限的补给全押在他身上。
            </p>
            <p>
              <b className="text-sand">人员</b>：继任者 = 活人里 SAN 最高（并列按队伍顺序），界面上显示「代队长」。
              错乱 / 痴呆的人不能单独出门，派他一定要搭一个清醒的人；值夜尽量交给报晓或 SAN 还稳的人。
              先把 SAN 拉回 32 以上再冲主线，比硬派效率更高。
            </p>
          </Section>

          <Section title="角色能力" eyebrow="TALENTS" icon={<PixelIcon name="bandage" size={12} color="#6d9878" />}>
            <Rows rows={TALENT_ROWS} />
            <p className="text-[11px] text-[#8e9ba5]">
              负面能力：慢性子（体力 +1）、莽撞（涉险 15% 受伤）、迟缓（不能单独干细活、体力上限 −2）、
              手快（SAN &lt;40 时偷窃概率翻倍）、贪凉（夜里多喝 1 份水、中暑判定翻倍）、
              体弱（夜里少恢复 1 点、生病判定翻倍）、神经质（SAN &lt;40 时少恢复 1 点）。
            </p>
          </Section>

          <Section title="伤病" eyebrow="STATUS">
            <Rows rows={STATUS_ROWS} />
            <p className="border-l-2 border-line pl-2.5 text-[#8e9ba5]">
              有人<b className="text-sand">第一次受伤、生病、中毒、中暑、精神错乱，或者倒下 / 离队</b>时，
              结算弹窗会先播一段插画：警示条标出是谁出了事，逐张显影后自动退场。按空格 / 点「跳过」可直接跳过。
              同一个伤一直带着不会每晚重播；系统开了「减少动态效果」时也会自动略过。
            </p>
          </Section>

          <Section title="夜晚：值夜与口粮" eyebrow="NIGHT">
            <p>
              每人每晚消耗 1 份食物 + 1 份淡水。分不够时按你选的方式决定谁挨饿：
              <b className="text-sand">公平</b>（随机顺序）、<b className="text-sand">队长优先</b>（队员 −10 SAN）、
              <b className="text-sand">伤病优先</b>（最惨的人先吃，还能多回 1 点生命）。
            </p>
            <p>
              不派人值夜：所有人都睡死，可被发现的夜间事件（野兽 / 偷粮 / 老鼠 / 风暴）一定生效，但次日恢复 +1。
              派人值夜：60% 拦下这些事件（报晓 85%），守夜的人次日相对少 4 点体力（恢复少 1、再扣 2、放弃不守夜的 +1）；
              听天由命：不提前公布人选，随机抽一人，抽中者获得「天选」—— 拦下概率 +10%（普通 70% / 奶鸡 95%），但有 15% 概率睡着（睡着时 SAN -3、等于没人守），次日体力照常按守夜扣（奶鸡不扣）。
            </p>
            <p className="border-l-2 border-line pl-2.5">
              夜间恢复 = 5 + 无值夜 1 + 有棚屋 1 + 报晓 2 − 守夜 1 − 体弱 1 − 神经质 1 − 生病 2 − 错乱 1 − 痴呆 2（中暑再减半；奶鸡报晓不扣守夜那 1 点与体力 2 点）
            </p>
            <p>
              这一夜如果<b className="text-sand">没出事</b>（平安夜，或值夜提前发现并拦下），全队 SAN +2；有棚屋 +3。
              这是把人从错乱边缘拉回来的关键，不要在 SAN 见底时还连着几晚不守夜。
            </p>
          </Section>

          <Section title="主线与结局" eyebrow="ENDING">
            <Rows rows={ENDING_ROWS} />
            <p className="text-[11px] text-[#8e9ba5]">
              结局档位先看<b className="text-sand">有没有真的离开岛</b>：三人一起走 = 好结局；有人没能一起走 = 遗憾结局；
              其余（没走成、散了、团灭、饿死、渴死）一律坏结局。
              隐藏结局只有紫色那一档，触发条件不写在这里 —— 但它确实存在。
            </p>
          </Section>

          <Section title="三档难度" eyebrow="DIFFICULTY">
            <div className="grid gap-2 sm:grid-cols-3">
              {DIFFICULTY_ROWS.map(([name, start, chance, cost]) => (
                <div key={name} className="border border-line-soft bg-[#0a1015]/60 px-2.5 py-2">
                  <p className="text-[12px] font-bold text-sand">{name}</p>
                  <p className="mt-1 text-[10.5px] leading-relaxed text-[#a8b4bd]">开局：{start}</p>
                  <p className="text-[10.5px] leading-relaxed text-[#a8b4bd]">概率：{chance}</p>
                  <p className="text-[10.5px] leading-relaxed text-[#a8b4bd]">代价：{cost}</p>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-[#8e9ba5]">
              第 7 天起风暴逼近：夜间坏事件权重 ×1.6、白天坏插曲 ×1.4，每晚额外烧掉 2 份食物。
            </p>
          </Section>
        </div>

        <div className="mt-4 flex justify-center">
          <button type="button" onClick={() => router.push('/menu')} className="pixel-btn pixel-btn-primary px-6 py-2 text-[12px]">
            看完了，回主菜单
          </button>
        </div>
      </main>
    </>
  );
}
