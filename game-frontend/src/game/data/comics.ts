/**
 * 漫画过场的分镜数据（开场 + 十个结局）。
 *
 * 每一页由若干「行」组成，行内按权重分栏、行高由版面决定 —— 这样能排出参考图那种
 * 大小不一、有主次的分镜，而不是四张一样大的幻灯片。
 * 画面复用 `public/images/illust/` 里的像素插图，靠取景（focus / zoom）与色罩区分情绪。
 */

export interface ComicLine {
  who?: string;
  text: string;
  /** 气泡贴在画面的哪一侧 */
  side?: 'left' | 'right';
}

export interface ComicPanel {
  /** 分镜编号（印在左上角） */
  no: string;
  image: string;
  alt: string;
  /** 行内宽度权重，越大越宽 */
  weight?: number;
  /** 取景：object-position */
  focus?: string;
  /** 画面倍率，1.15 相当于推近 */
  zoom?: number;
  /** 旁白（纸底黑字） */
  caption?: string;
  /** 对白气泡 */
  line?: ComicLine;
  /** 拟声词，压在画面上 */
  sfx?: string;
}

export interface ComicRow {
  /** 这一行的高度权重，越大越高 */
  weight: number;
  panels: ComicPanel[];
}

export interface ComicScript {
  eyebrow: string;
  title: string;
  /** 强调色：开场用海蓝，结局按档位分 */
  accent: string;
  rows: ComicRow[];
  cta: string;
  footnote?: string;
}

const ILL = (name: string) => `/images/illust/${name}.webp`;

/* ------------------------------ 开场 ------------------------------ */

export const OPENING_COMIC: ComicScript = {
  eyebrow: 'PROLOGUE · 落难的第一夜',
  title: '风暴之后，三个人',
  accent: '#6b93a8',
  cta: '开始第 1 天 ▶',
  footnote: '10 天 · 三档难度 · 十种结局',
  rows: [
    {
      weight: 1.15,
      panels: [
        {
          no: '01',
          image: ILL('storm'),
          alt: '风暴压在海面上',
          weight: 1.35,
          focus: '50% 38%',
          zoom: 1.05,
          caption: '第九天夜里，货轮在东南方向断了。',
          sfx: '轰——',
        },
        {
          no: '02',
          image: ILL('ship'),
          alt: '货轮沉下去，救生筏被推出来',
          weight: 1,
          focus: '52% 50%',
          caption: '救生筏上只剩三个人、半箱压缩饼干，和一罐进了水的火柴。',
          line: { who: '？', text: '抓着！别松手！', side: 'right' },
        },
      ],
    },
    {
      weight: 1,
      panels: [
        {
          no: '03',
          image: ILL('arrival'),
          alt: '救生筏被浪推上沙滩',
          weight: 1,
          focus: '50% 62%',
          zoom: 1.08,
          caption: '漂了两天两夜。第三天清晨，浪把筏子推上一片没有名字的沙洲。',
          line: { who: '奶蛙', text: '……还活着。', side: 'left' },
        },
        {
          no: '04',
          image: ILL('desolate'),
          alt: '空荡的海岛与远处的崖壁',
          weight: 1.25,
          focus: '46% 52%',
          caption: '没有船，没有信号，没有淡水。海图上也没有这座岛。',
        },
      ],
    },
    {
      weight: 0.95,
      panels: [
        {
          no: '05',
          image: ILL('pool'),
          alt: '岩缝里积着的半池雨水',
          weight: 1,
          focus: '50% 58%',
          zoom: 1.12,
          caption: '三个人翻遍每一道岩缝，只找到半池雨水和几把能烧的枯枝。',
        },
        {
          no: '06',
          image: ILL('campfire'),
          alt: '第一夜升起的火堆',
          weight: 1.35,
          focus: '50% 56%',
          caption: '第一夜，火点起来了。从今天起，每天只回答两个问题：白天谁出去，晚上谁守夜。',
          line: { who: '队长', text: '先活过今晚。', side: 'right' },
        },
      ],
    },
  ],
};

/* ------------------------------ 结局 ------------------------------ */

const ENDING_ACCENT = {
  good: '#6fbf73',
  regret: '#e0a04c',
  bad: '#c74a3f',
  secret: '#c58bf2',
} as const;

export const ENDING_COMICS: Record<string, ComicScript> = {
  rescue: {
    eyebrow: 'GOOD ENDING · 光被看见了',
    title: '光被看见了',
    accent: ENDING_ACCENT.good,
    cta: '看看这一局的结局 ▶',
    rows: [
      {
        weight: 1.1,
        panels: [
          {
            no: '01',
            image: ILL('signal'),
            alt: '高地上的反光装置还在工作',
            weight: 1.3,
            focus: '46% 46%',
            caption: '风暴过去的第二天清晨，高地上那面镜子还立着。',
          },
          {
            no: '02',
            image: ILL('ship'),
            alt: '海平线上出现的船影',
            weight: 1,
            focus: '56% 48%',
            caption: '海平线上多了一道影子。它没有走直线，沿着光的反方向一路找了过来。',
            line: { who: '奶鸡', text: '那边有船！它看见我们了！', side: 'left' },
            sfx: '呜——',
          },
        ],
      },
      {
        weight: 1,
        panels: [
          {
            no: '03',
            image: ILL('arrival'),
            alt: '三个人站在沙滩上回望小岛',
            weight: 1,
            focus: '50% 66%',
            zoom: 1.1,
            caption: '上船之前，三个人在沙滩上回头看了一眼。它小得像一块随手就能扔掉的石头。',
          },
          {
            no: '04',
            image: ILL('desolate'),
            alt: '从船上回望的小岛',
            weight: 1.2,
            focus: '50% 48%',
            caption: '后来有人问那十天是怎么过的，队长想了很久：「每天都在选，选错了就少一个人。」',
          },
        ],
      },
    ],
  },

  raft_escape: {
    eyebrow: 'GOOD ENDING · 筏子撑住了',
    title: '筏子撑住了',
    accent: ENDING_ACCENT.good,
    cta: '看看这一局的结局 ▶',
    rows: [
      {
        weight: 1.15,
        panels: [
          {
            no: '01',
            image: ILL('raft'),
            alt: '木筏冲进第一道浪',
            weight: 1.35,
            focus: '50% 55%',
            zoom: 1.1,
            caption: '筏子冲过第一道浪的时候，所有人都以为它要散。它没有。',
            sfx: '哗——',
          },
          {
            no: '02',
            image: ILL('storm'),
            alt: '海面尽头出现航迹',
            weight: 1,
            focus: '62% 40%',
            caption: '第二天下午，海上出现了一条航迹。',
            line: { who: '奶狗', text: '手举起来，别放下！', side: 'right' },
          },
        ],
      },
      {
        weight: 1,
        panels: [
          {
            no: '03',
            image: ILL('ship'),
            alt: '货船把三个人捞上来',
            weight: 1.15,
            focus: '48% 48%',
            caption: '三天后他们被捞了上来。',
          },
          {
            no: '04',
            image: ILL('raft'),
            alt: '只剩骨架的木筏漂在海上',
            weight: 1,
            focus: '50% 70%',
            zoom: 1.2,
            caption: '队长最后一个上船。他回头看了一眼那只只剩骨架的木筏。',
          },
        ],
      },
    ],
  },

  signal_lost: {
    eyebrow: 'REGRET ENDING · 功亏一篑',
    title: '功亏一篑',
    accent: ENDING_ACCENT.regret,
    cta: '看看这一局的结局 ▶',
    rows: [
      {
        weight: 1.1,
        panels: [
          {
            no: '01',
            image: ILL('signal'),
            alt: '高地上的装置在风里晃',
            weight: 1.3,
            focus: '50% 40%',
            zoom: 1.05,
            caption: '架子撑到了最后一天，镜面没有。',
          },
          {
            no: '02',
            image: ILL('storm'),
            alt: '风暴把装置掀下高地',
            weight: 1,
            focus: '50% 34%',
            caption: '风把整个装置从高地上掀下去的时候，没有人上去拦 —— 拦也拦不住。',
            sfx: '砰！',
          },
        ],
      },
      {
        weight: 1,
        panels: [
          {
            no: '03',
            image: ILL('desolate'),
            alt: '高地下面散落的碎镜',
            weight: 1.25,
            focus: '50% 66%',
            zoom: 1.15,
            caption: '风暴过去之后，他们在高地下面找到了那几片碎镜。有人蹲下去捡，捡起来又扔了。',
            line: { who: '奶蛙', text: '……差那么一点点。', side: 'left' },
          },
        ],
      },
    ],
  },

  raft_lost: {
    eyebrow: 'REGRET ENDING · 筏子散了',
    title: '筏子散了',
    accent: ENDING_ACCENT.regret,
    cta: '看看这一局的结局 ▶',
    rows: [
      {
        weight: 1.1,
        panels: [
          {
            no: '01',
            image: ILL('raft'),
            alt: '木筏离岸后开始进水',
            weight: 1.3,
            focus: '50% 52%',
            zoom: 1.1,
            caption: '筏子出了浅水区就开始进水。先是藤松了，然后是横木。',
            sfx: '咔、咔',
          },
          {
            no: '02',
            image: ILL('storm'),
            alt: '散架的木筏漂在浪里',
            weight: 1,
            focus: '40% 58%',
            caption: '最后整只筏子像被拆开一样，散在水里。',
          },
        ],
      },
      {
        weight: 1,
        panels: [
          {
            no: '03',
            image: ILL('arrival'),
            alt: '天亮时被浪推回岛的另一侧',
            weight: 1.2,
            focus: '50% 72%',
            zoom: 1.15,
            caption: '抓着同一根木头漂了半夜，天亮时被浪推回了岛的另一侧。',
          },
          {
            no: '04',
            image: ILL('desolate'),
            alt: '沙滩上的三个人',
            weight: 1,
            focus: '50% 60%',
            caption: '从那天起，没有人再提起「走」这个字。',
            line: { who: '奶察', text: '先起来吧，涨潮了。', side: 'left' },
          },
        ],
      },
    ],
  },

  split: {
    eyebrow: 'REGRET ENDING · 各自散去',
    title: '各自散去',
    accent: ENDING_ACCENT.regret,
    cta: '看看这一局的结局 ▶',
    rows: [
      {
        weight: 1.1,
        panels: [
          {
            no: '01',
            image: ILL('rift'),
            alt: '营地里的沉默',
            weight: 1.2,
            focus: '50% 46%',
            caption: '他在一个没有风的早上走了。带走了半壶水、一卷绷带，还有一句没说完的话。',
          },
          {
            no: '02',
            image: ILL('forest'),
            alt: '通向雨林深处的脚印',
            weight: 1,
            focus: '46% 62%',
            zoom: 1.12,
            caption: '剩下的人找了一整天，在岛的背面找到了脚印，通向雨林深处。',
          },
        ],
      },
      {
        weight: 1,
        panels: [
          {
            no: '03',
            image: ILL('shelter'),
            alt: '棚屋前的两个人',
            weight: 1.25,
            focus: '50% 58%',
            caption: '队伍还在，但已经不是一个队伍了。他们守着棚屋，一直守到最后一天。',
            line: { who: '队长', text: '别追了。他不会回头。', side: 'right' },
          },
        ],
      },
    ],
  },

  dehydration: {
    eyebrow: 'BAD ENDING · 最后一口水',
    title: '最后一口水',
    accent: ENDING_ACCENT.bad,
    cta: '看看这一局的结局 ▶',
    rows: [
      {
        weight: 1.05,
        panels: [
          {
            no: '01',
            image: ILL('desolate'),
            alt: '晒到发白的沙滩',
            weight: 1.2,
            focus: '50% 42%',
            zoom: 1.08,
            caption: '水在第十天之前就喝完了。',
          },
          {
            no: '02',
            image: ILL('crate'),
            alt: '空掉的补给箱',
            weight: 1,
            focus: '54% 58%',
            zoom: 1.15,
            caption: '最后一点水在昨天分完了。三个人把空壶倒过来，抖了很久。',
            line: { who: '？', text: '……水。', side: 'left' },
          },
        ],
      },
      {
        weight: 1,
        panels: [
          {
            no: '03',
            image: ILL('storm'),
            alt: '远处正在下雨的海面',
            weight: 1.25,
            focus: '66% 44%',
            caption: '这座岛上不缺雨。缺的是把雨接住的力气。',
          },
        ],
      },
    ],
  },

  starvation: {
    eyebrow: 'BAD ENDING · 火堆灭了',
    title: '火堆灭了',
    accent: ENDING_ACCENT.bad,
    cta: '看看这一局的结局 ▶',
    rows: [
      {
        weight: 1.05,
        panels: [
          {
            no: '01',
            image: ILL('campfire'),
            alt: '慢慢暗下去的火堆',
            weight: 1.25,
            focus: '50% 64%',
            zoom: 1.1,
            caption: '先是走不动，然后是站不起来，最后连说话都省了。',
          },
          {
            no: '02',
            image: ILL('crate'),
            alt: '最后半块饼干',
            weight: 1,
            focus: '52% 55%',
            zoom: 1.15,
            caption: '最后半块饼干分成三份，谁也不肯多拿。那块饼干在手里放了很久，最后谁都没吃。',
          },
        ],
      },
      {
        weight: 1,
        panels: [
          {
            no: '03',
            image: ILL('desolate'),
            alt: '熄灭的火堆与阴天的岛',
            weight: 1.3,
            focus: '50% 58%',
            caption: '火堆在某个夜里灭了。第二天没有太阳。',
          },
        ],
      },
    ],
  },

  injury_death: {
    eyebrow: 'BAD ENDING · 伤口没有好',
    title: '伤口没有好',
    accent: ENDING_ACCENT.bad,
    cta: '看看这一局的结局 ▶',
    rows: [
      {
        weight: 1.05,
        panels: [
          {
            no: '01',
            image: ILL('wound'),
            alt: '发黑的伤口',
            weight: 1.2,
            focus: '50% 50%',
            zoom: 1.18,
            caption: '伤口开始发黑的时候，所有人都知道来不及了。',
          },
          {
            no: '02',
            image: ILL('shelter'),
            alt: '棚屋里守着的一夜',
            weight: 1,
            focus: '50% 54%',
            caption: '有人在最后那晚一直握着他的手，说了很多话。大部分是废话。',
            line: { who: '奶察', text: '别睡，跟我说话。', side: 'right' },
          },
        ],
      },
      {
        weight: 1,
        panels: [
          {
            no: '03',
            image: ILL('desolate'),
            alt: '天亮前的沙滩',
            weight: 1.25,
            focus: '50% 68%',
            caption: '他在天亮之前没了呼吸。剩下的人没有力气再挖一个坑。',
          },
        ],
      },
    ],
  },

  all_dead: {
    eyebrow: 'BAD ENDING · 无人幸存',
    title: '无人幸存',
    accent: ENDING_ACCENT.bad,
    cta: '看看这一局的结局 ▶',
    rows: [
      {
        weight: 1.05,
        panels: [
          {
            no: '01',
            image: ILL('arrival'),
            alt: '面朝大海停在沙滩上的人',
            weight: 1.25,
            focus: '50% 70%',
            zoom: 1.15,
            caption: '最后一个人是在沙滩上停下来的。他面朝海，像是想再看一眼。',
          },
          {
            no: '02',
            image: ILL('shelter'),
            alt: '空掉的棚屋',
            weight: 1,
            focus: '50% 50%',
            caption: '棚屋还在，架子还在，木筏还在。没有人再来用它们。',
          },
        ],
      },
      {
        weight: 1,
        panels: [
          {
            no: '03',
            image: ILL('desolate'),
            alt: '很多年后的空岛',
            weight: 1.3,
            focus: '50% 46%',
            caption: '很多年以后，如果有船路过，会看到三堆石头，和一道再也不会亮的光。',
          },
        ],
      },
    ],
  },

  island_forever: {
    eyebrow: 'HIDDEN ENDING · 留下来的人',
    title: '留下来的人',
    accent: ENDING_ACCENT.secret,
    cta: '看看这一局的结局 ▶',
    rows: [
      {
        weight: 1,
        panels: [
          {
            no: '01',
            image: ILL('arrival'),
            alt: '第十天清晨的海滩',
            weight: 1.3,
            focus: '50% 56%',
            caption: '第十天清晨，风暴擦着岛的北边过去了。',
          },
          {
            no: '02',
            image: ILL('raft'),
            alt: '没有推下水的木筏',
            weight: 1,
            focus: '50% 60%',
            caption: '镜面被取下来扣进沙里。木筏没有推下水 —— 它成了棚屋的柱子和一张长桌。',
            line: { who: '队长', text: '不走了。', side: 'right' },
          },
        ],
      },
      {
        weight: 1,
        panels: [
          {
            no: '03',
            image: ILL('campfire'),
            alt: '泉眼边的火与种子',
            weight: 1,
            focus: '50% 62%',
            caption: '他们在泉眼边开出一块地，种下从残骸里找到的几粒种子。',
          },
          {
            no: '04',
            image: ILL('forest'),
            alt: '岛上长起来的绿',
            weight: 1.15,
            focus: '50% 56%',
            caption: '很多年以后，有船路过，远远看见岛上有炊烟，还有三个人影在滩上并排走着。',
          },
        ],
      },
    ],
  },
};

export function endingComic(id: string): ComicScript | null {
  return ENDING_COMICS[id] ?? null;
}
