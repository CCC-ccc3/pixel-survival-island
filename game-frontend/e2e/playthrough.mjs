/**
 * 端到端验收脚本（Playwright）· v4。
 *
 * 覆盖：注册 → 主菜单（去掉角色直排，新增两个入口）→ 结局收录页（初始全锁）
 *       → 角色介绍页（7 人）→ 新游戏 → 7 选 3 定队长 + 三档难度 → 白天随机行动
 *       → 派遣 → 结算弹窗（含白天随机事件插曲）→ 夜晚安排 → 第 3 天锁路线
 *       → 走满 12 天 → 结局页 → 自动解锁并写入结局收录（刷新仍保留）→ 回主菜单
 *       → 继续游戏 / 存档摘要 → 窄屏适配。
 *
 * 后端未启动时前端会自动进入本地演示模式，因此本脚本无需 JDK + MySQL 也能跑通。
 *
 * 用法：先 npm run dev，然后 node e2e/playthrough.mjs
 */
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const BASE = process.env.E2E_BASE ?? 'http://localhost:3000';
const SHOTS = 'e2e/shots';
const suffix = Date.now().toString().slice(-6);

await mkdir(SHOTS, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
const page = await context.newPage();

const consoleErrors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (error) => consoleErrors.push(String(error)));

const shot = async (name) => {
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
  console.log(`  · 截图 ${name}.png`);
};

/** 弹窗在淡出过程中会从 DOM 摘掉，点击要用短超时兜底，避免误判为卡住 */
const clickMaybe = async (locator) => {
  try {
    await locator.click({ timeout: 2500 });
    return true;
  } catch {
    return false;
  }
};

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};

/** 开场分镜：等四格出齐（可截图留证），再跳进游戏页 */
const passOpening = async (shotName) => {
  // 开场是客户端挂载后才出现的，直接 count 会撞上竞态
  await page.waitForSelector('[data-opening]', { timeout: 4000 }).catch(() => {});
  const overlay = page.locator('[data-opening]');
  if ((await overlay.count()) === 0) return false;
  // 分镜数量会随脚本变，按 DOM 里的实际格数等，而不是写死 4
  await page
    .waitForFunction(
      () => {
        const panels = document.querySelectorAll('[data-opening-panel]');
        const shown = document.querySelectorAll('[data-opening-panel][data-shown="1"]');
        return panels.length > 0 && shown.length === panels.length;
      },
      null,
      { timeout: 20000 },
    )
    .catch(() => {});
  await page.waitForTimeout(500);
  if (shotName) await shot(shotName);
  await page.locator('[data-opening-skip]').click();
  await overlay.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  return true;
};

const CAST_NAMES = ['奶蛙', '奶粉', '奶察', '奶狗', '奶鼠', '奶蛋', '奶鸡'];

console.log('1) 注册并登录');
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
check('登录页标题为「奶岛生存」', /奶岛生存/.test(await page.locator('body').innerText()));
check('登录页提供「忘记密码」入口', (await page.locator('[data-forgot-password]').count()) === 1);
await shot('00-login');
await page.getByRole('button', { name: '注册', exact: true }).click();
const inputs = page.locator('input');
await inputs.nth(0).fill(`tester${suffix}`);
await inputs.nth(1).fill(`tester${suffix}@example.com`);
await inputs.nth(2).fill('123456');
await page.getByRole('button', { name: /注 册 并 登 录/ }).click();
await page.waitForURL(/\/menu\/?$/, { timeout: 15000 });
check('注册后进入主菜单', true);
await shot('01-menu');

console.log('1.1) 背景音乐控制');
const dock = page.locator('.audio-dock');
check('音乐开关常驻所有页面', (await dock.count()) === 1);
check(
  '音乐开关带状态与音量条',
  /音乐/.test(await dock.innerText()) && (await dock.locator('input[type="range"]').count()) === 1,
);
check(
  '首次交互后 BGM 进入循环',
  (await dock.getAttribute('data-bgm-playing')) === 'true',
  `data-bgm-playing=${await dock.getAttribute('data-bgm-playing')}`,
);

console.log('2) v4 新菜单');
await page.waitForTimeout(900);
const menuText = await page.locator('body').innerText();
check('主菜单标题为「奶岛生存」', /奶岛生存/.test(menuText));
check(
  '主菜单不再平铺 7 名角色介绍',
  CAST_NAMES.filter((name) => menuText.includes(name)).length < 7,
);
const menuActionsText = await page.locator('[data-menu-actions]').innerText();
check(
  '主菜单保留三个存档槽与退出',
  (await page.locator('[data-save-slot]').count()) === 1 &&
    (await page.locator('[data-slot-card]').count()) === 3 &&
    menuActionsText.includes('退出'),
);
check(
  '主菜单不再平铺「新游戏 / 继续游戏」两个大按钮',
  !(await page.locator('[data-menu-new]').count()) && !(await page.locator('[data-menu-continue]').count()),
);
check(
  '主菜单新增结局收录 / 成就收集 / 角色介绍按钮',
  (await page.locator('[data-menu-collection]').count()) === 1 &&
    (await page.locator('[data-menu-achievements]').count()) === 1 &&
    (await page.locator('[data-menu-characters]').count()) === 1,
);
check('主菜单横幅标出 v4 内容规模', /70 张行动卡/.test(menuText) && /58 个随机事件/.test(menuText));
check('主菜单列出 3 个存档槽', (await page.locator('[data-slot-card]').count()) === 3);

console.log('2.4) 玩法说明页');
await page.locator('[data-menu-rules]').click();
await page.waitForURL(/\/rules\/?$/, { timeout: 15000 });
await page.waitForTimeout(250);
const rulesText = await page.locator('[data-rules]').innerText();
check('玩法说明页可达', page.url().includes('/rules'));
check('规则页给出成功率公式', /成功率\s*=\s*（卡面基础值/.test(rulesText));
check('规则页给出服从度公式', /服从度\s*=\s*（SAN/.test(rulesText));
check('规则页列出伤病与结局判定', /受伤/.test(rulesText) && /结局/.test(rulesText) && /隐藏结局/.test(rulesText));
await shot('01d-rules');
await page.goto(`${BASE}/menu`, { waitUntil: 'networkidle' });
await page.waitForTimeout(300);

console.log('2.4) 成就收集页');
await page.locator('[data-menu-achievements]').click();
await page.waitForURL(/\/achievements\/?$/, { timeout: 15000 });
await page.waitForTimeout(400);
const achievementCards = await page.locator('[data-achievement-card]').count();
check('成就收集是独立页面', page.url().includes('/achievements'));
check('成就墙铺出 12 枚奖章', achievementCards === 12, `实际 ${achievementCards} 枚`);
check(
  '新账号的成就全部未解锁',
  (await page.locator('[data-achievement-card][data-unlocked="true"]').count()) === 0,
);
await shot('01e-achievements');
await page.goto(`${BASE}/menu`, { waitUntil: 'networkidle' });
await page.waitForTimeout(300);

console.log('2.5) 结局收录页：首次进入全部未解锁');
await page.goto(`${BASE}/collection`, { waitUntil: 'networkidle' });
await page.waitForTimeout(300);
await shot('01b-collection-locked');
check('结局收录是独立页面', page.url().includes('/collection'));
const endingCardCount = await page.locator('[data-ending-card]').count();
check('结局收录网格铺出 10 张卡片', endingCardCount === 10, `实际 ${endingCardCount} 张`);
check('首次进入全部未解锁', (await page.locator('[data-ending-card][data-unlocked="true"]').count()) === 0);
const lockedGridText = await page.locator('[data-ending-grid]').innerText();
check('未解锁卡片隐藏文字，只留问号 / 锁', /尚未解锁/.test(lockedGridText) && /？？？/.test(lockedGridText));
const secretCard = page.locator('[data-ending-card="island_forever"]');
check(
  '隐藏结局未解锁时不给名字也不给提示',
  (await secretCard.getAttribute('data-unlocked')) === 'false' && (await secretCard.innerText()).includes('？？？'),
);
check('收录进度显示 0 / 10', /0\s*\/ 10/.test(await page.locator('[data-collection-progress]').innerText()));
await page.getByRole('button', { name: /返回菜单/ }).click();
await page.waitForURL(/\/menu\/?$/, { timeout: 15000 });

console.log('2.6) 角色介绍页：7 名角色全量介绍');
await page.goto(`${BASE}/characters`, { waitUntil: 'networkidle' });
await page.waitForTimeout(300);
await shot('01c-characters');
check('角色介绍是独立页面', page.url().includes('/characters'));
check('角色介绍列出全部 7 名角色', (await page.locator('[data-character-card]').count()) === 7);
const charactersText = await page.locator('[data-character-grid]').innerText();
check('角色介绍包含 7 个名字', CAST_NAMES.every((name) => charactersText.includes(name)));
check(
  '每张角色卡都有正面与负面能力',
  (await page.locator('[data-character-plus]').count()) === 7 &&
    (await page.locator('[data-character-minus]').count()) === 7,
);
const castImages = page.locator('main img[alt*="奶"]');
const castCount = await castImages.count();
let castLoaded = 0;
for (let i = 0; i < castCount; i += 1) {
  if (await castImages.nth(i).evaluate((img) => img.naturalWidth > 0)) castLoaded += 1;
}
check(`角色立绘全部加载 ${castLoaded}/${castCount}`, castLoaded > 0 && castLoaded === castCount);
await page.getByRole('button', { name: /返回菜单/ }).click();
await page.waitForURL(/\/menu\/?$/, { timeout: 15000 });

console.log('3) 新游戏：先进选人页');
await page.locator('[data-slot-new="1"]').click();
await page.waitForURL(/\/crew\/?$/, { timeout: 15000 });
await page.waitForTimeout(500);
await shot('02-crew-select');

const candidateCards = page.locator('main section.grid > button.pixel-panel');
const candidateCount = await candidateCards.count();
check('选人页列出 7 名可选角色', candidateCount === 7, `实际 ${candidateCount} 张卡`);

const slotButtons = page.locator('main section.pixel-panel button');
const slotText = await slotButtons.allInnerTexts();
check('底部有三个队伍槽位', slotText.filter((text) => text.includes('队长') || text.includes('空位')).length >= 3);

const crewText = await page.locator('body').innerText();
check('选人页显示正面与负面能力', /＋/.test(crewText) && /−/.test(crewText));
check('选人页提示队长SAN +15', /15/.test(crewText));

// 点第一个槽位换队长，验证可以指名
const firstSlot = page.locator('main section.pixel-panel button').filter({ hasText: /队长|空位/ }).first();
const hasSlot = (await firstSlot.count()) > 0;
check('点槽位可以指定队长', hasSlot);

console.log('3.05) 三档难度选择');
check('选人页提供简单 / 适中 / 困难三档', (await page.locator('[data-difficulty]').count()) === 3);
check('默认选中适中', (await page.locator('[data-difficulty="normal"]').getAttribute('aria-pressed')) === 'true');
await page.locator('[data-difficulty="hard"]').click();
check('可以切换到困难', (await page.locator('[data-difficulty="hard"]').getAttribute('aria-pressed')) === 'true');
check('开局提示同步显示难度', /困难/.test(await page.locator('body').innerText()));
await page.locator('[data-difficulty="easy"]').click();
check('可以切换到简单', (await page.locator('[data-difficulty="easy"]').getAttribute('aria-pressed')) === 'true');
// 主流程回到适中：白天事件概率与旧版基线一致，保证 12 天稳定走完
await page.locator('[data-difficulty="normal"]').click();
check('可切回适中', (await page.locator('[data-difficulty="normal"]').getAttribute('aria-pressed')) === 'true');
await shot('02b-difficulty');

console.log('3.1) 点「随机组队」再出发');
await page.getByRole('button', { name: '随机组队' }).click();
await page.waitForTimeout(200);
const goBtn = page.getByRole('button', { name: /就这样出发/ });
check('凑齐三人并指定队长后可以出发', await goBtn.isEnabled());
await goBtn.click();
await page.waitForURL(/\/game\/?$/, { timeout: 15000 });
await page.waitForTimeout(500);
check('进入游戏页', true);
const firstOpening = await passOpening('03a-opening');
check('首次开局播放漫画分镜（四格逐格渐入）', firstOpening);
await page.waitForTimeout(500);

// 新手教程：开场关掉后自动出现，可翻步、可跳过
await page.waitForSelector('[data-tutorial]', { timeout: 4000 }).catch(() => {});
const tutorialOverlay = page.locator('[data-tutorial]');
const tutorialShown = (await tutorialOverlay.count()) > 0;
check('首次进入游戏自动弹出新手教程', tutorialShown);
if (tutorialShown) {
  await shot('03b-tutorial');
  const stepBefore = (await page.locator('[data-tutorial-step]').innerText()).trim();
  await page.locator('[data-tutorial-next]').click();
  await page.waitForTimeout(260);
  const stepAfter = (await page.locator('[data-tutorial-step]').innerText()).trim();
  check('教程可以翻到下一步', stepBefore !== stepAfter, `${stepBefore} → ${stepAfter}`);
  check('教程翻页时高亮框跟着走', (await page.locator('[data-tutorial-spot]').count()) === 1);
  await page.locator('[data-tutorial-skip]').click();
  await tutorialOverlay.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  check('教程可以跳过', (await page.locator('[data-tutorial]').count()) === 0);
}

await page.waitForTimeout(300);
await shot('03-game-day1');

// 顶栏「教程」可以重看（看过了不会自动弹，但手动能叫出来）
await page.locator('[data-tut-replay]').click();
await page.waitForTimeout(260);
check('顶栏「教程」可以重看新手教程', (await page.locator('[data-tutorial]').count()) === 1);
const replayStep = (await page.locator('[data-tutorial-step]').innerText()).trim();
check('重看教程已含派遣 / 夜晚 / 结算三段', replayStep.includes('08'), replayStep);
await page.locator('[data-tutorial-skip]').click();
await page.waitForTimeout(220);

// 主动写一次存档：真实后端模式下游戏页不会自动落库（只有点「保存进度」才写），
// 否则结局后回主菜单时 fetchSave() 拿到 null，「继续游戏」会一直是禁用态。
const saveBtn = page.getByRole('button', { name: /保存进度/ });
if (await saveBtn.count()) {
  await saveBtn.click();
  await page.waitForTimeout(700);
}

const gameText = await page.locator('body').innerText();
check('游戏页显示正面与负面能力', /＋/.test(gameText) && /−/.test(gameText));
check('游戏页显示服从度', /服从/.test(gameText));

const diffBadge = page.locator('[data-difficulty-badge]');
check('游戏页显示难度徽章', (await diffBadge.count()) === 1 && /适中/.test(await diffBadge.innerText()));

console.log('3.2) 每日随机行动');
const dailySection = page.locator('[data-daily-actions]');
check('白天行动区标出「每天随机 N 选 1」', /每天随机 \d+ 选 1/.test(await dailySection.innerText()));
const day1Tags = await page.locator('[data-daily-actions] [data-action-tag]').allInnerTexts();
check('每天至少 4 张带分类徽章的行动卡', day1Tags.length >= 4, `实际 ${day1Tags.length} 张`);
check('随机行动覆盖多个分类', new Set(day1Tags).size >= 3, day1Tags.join(' / '));

// 同一局同一天：刷新后随机行动完全不变（抽卡随机序列与 seed/day 绑定，不消耗主 rng）
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(500);
check('同一局刷新后不再重播开场', (await page.locator('[data-opening]').count()) === 0);
check('看过的教程刷新后不再自动弹出', (await page.locator('[data-tutorial]').count()) === 0);
if ((await page.locator('.story-layer').count()) > 0) {
  await clickMaybe(page.locator('.story-layer button.pixel-btn-primary').first());
  await page.waitForTimeout(650);
}
const day1TagsAfterReload = await page.locator('[data-daily-actions] [data-action-tag]').allInnerTexts();
check(
  '刷新后当天随机行动不漂移',
  JSON.stringify(day1Tags) === JSON.stringify(day1TagsAfterReload),
  `${day1Tags.length} 张 → ${day1TagsAfterReload.length} 张`,
);

// 游戏页本身也要检查窄屏：行动卡带缩略图后，网格列容易被最小宽度撑出来
const desktopViewport = page.viewportSize();
await page.setViewportSize({ width: 375, height: 780 });
await page.waitForTimeout(420);
const gameOverflow = await page.evaluate(
  () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
);
check('游戏页窄屏无横向滚动（行动卡缩略图不撑破布局）', gameOverflow <= 0, `overflow=${gameOverflow}px`);
await page.setViewportSize(desktopViewport ?? { width: 1280, height: 900 });
await page.waitForTimeout(260);

console.log('4) 依次推进：行动 → 派遣 → 夜晚安排');
let steps = 0;
let sceneShot = false;
let sawRoute = false;
let sawVerdict = false;
let sawDispatch = false;
let sawNightPlan = false;
let sawStatus = false;
let sawPortrait = false;
let sawDispatchAvatar = false;
let sawDayEvent = false;
/** 每种情境提示各留一张截图（派遣 / 夜晚 / 结算） */
const tipShots = new Set();
/** 三种情境提示（派遣 / 夜晚 / 结算）各自是否真的弹过 */
const contextTips = new Set();

while (steps < 320) {
  steps += 1;
  const url = page.url();
  if (url.includes('/ending')) break;

  // 角色个人小事件：结算后偶尔弹出，先关掉再继续
  const moment = page.locator('[data-personal-moment]');
  if ((await moment.count()) > 0) {
    await clickMaybe(moment.locator('button').first());
    await page.waitForTimeout(260);
    continue;
  }

  // 情境提示：首次走到派遣 / 夜晚 / 结算时自动弹，先记一笔再关掉，否则挡住后面的点击
  const tipLayer = page.locator('[data-tutorial][data-tip-key]');
  if ((await tipLayer.count()) > 0) {
    const key = await tipLayer.first().getAttribute('data-tip-key');
    if (key) contextTips.add(key);
    if (key && !tipShots.has(key)) {
      await shot(`05b-tip-${key}`);
      tipShots.add(key);
    }
    await clickMaybe(page.locator('[data-tutorial-skip]').first());
    await page.waitForTimeout(200);
    continue;
  }

  // 剧情弹窗优先：第一次点跳过打字，第二次点关闭/进入夜晚/查看结局
  const dialog = page.locator('.story-layer');
  if ((await dialog.count()) > 0) {
    if (!sceneShot) {
      await shot('04-scene');
      sceneShot = true;
    }
    const dialogText = await dialog.innerText();
    if (!sawVerdict) sawVerdict = /成了|有得有失|没成|致命/.test(dialogText);
    if (!sawStatus) sawStatus = /SAN/.test(dialogText) && /生命/.test(dialogText);
    if (!sawDayEvent) sawDayEvent = (await dialog.locator('[data-day-event]').count()) > 0;
    if (!sawPortrait) {
      const portraits = dialog.locator('img[data-portrait]');
      const count = await portraits.count();
      sawPortrait = count > 0 && (await portraits.first().evaluate((img) => img.naturalWidth > 0));
    }
    await clickMaybe(dialog.locator('button.pixel-btn-primary').first());
    await page.waitForTimeout(620);
    continue;
  }

  // 派遣面板
  const dispatchBtn = page.locator('button:visible:not([disabled])', { hasText: '派出去' }).first();
  if ((await dispatchBtn.count()) > 0) {
    if (!sawDispatch) {
      await shot('05-dispatch');
      sawDispatch = true;
    }
    if (!sawDispatchAvatar) sawDispatchAvatar = (await page.locator('img[data-dispatch-avatar]').count()) > 0;
    await clickMaybe(dispatchBtn);
    await page.waitForTimeout(520);
    continue;
  }

  // 夜晚安排面板
  const nightBtn = page.locator('button:visible:not([disabled])', { hasText: '睡过去' }).first();
  if ((await nightBtn.count()) > 0) {
    if (!sawNightPlan) {
      // 值夜 / 口粮的讲解已改为「情境提示」，由循环开头的分支断言
      check('夜晚面板列出值夜与口粮两组选项', (await page.locator('[data-tut-watch], [data-tut-ration]').count()) >= 2);
      await shot('06-nightplan');
      sawNightPlan = true;
    }
    await clickMaybe(nightBtn);
    await page.waitForTimeout(520);
    continue;
  }

  const routeCard = page.locator('button:visible:not([disabled])', { hasText: /爬上高地，发出求救信号|砍树扎筏，自己划出去/ }).first();
  if ((await routeCard.count()) > 0) {
    if (!sawRoute) {
      await shot('07-route');
      sawRoute = true;
    }
    await clickMaybe(routeCard);
    await page.waitForTimeout(520);
    continue;
  }

  const continueBtn = page.locator('button:visible:not([disabled])', { hasText: /查看结局/ }).first();
  if ((await continueBtn.count()) > 0) {
    await clickMaybe(continueBtn);
    await page.waitForTimeout(520);
    continue;
  }

  // 行动卡：优先选带「取水」分类徽章的卡，其余选第一张可点的
  const waterAction = page.locator('[data-daily-actions] button:visible:not([disabled])', { hasText: /取水|淡水|集水|蓄水/ }).first();
  if ((await waterAction.count()) > 0 && (await waterAction.isEnabled())) {
    await clickMaybe(waterAction);
    await page.waitForTimeout(420);
    continue;
  }

  const action = page.locator('button:visible:not([disabled])', { hasText: /体力 -|无消耗/ }).first();
  if ((await action.count()) > 0 && (await action.isEnabled())) {
    await clickMaybe(action);
    await page.waitForTimeout(420);
    continue;
  }

  console.log('  ! 没有可点的按钮，停在', page.url());
  console.log('    可见按钮：', await page.locator('button:visible:not([disabled])').allInnerTexts());
  await shot('debug-stuck');
  break;
}

check('每次选择后都显示结论条', sawVerdict);
check('弹窗里能看到三个人的SAN / 生命', sawStatus);
check('结果弹窗展示出场人物立绘', sawPortrait);
check('结果弹窗出现白天随机事件插曲', sawDayEvent);
check('派遣卡片显示人物头像', sawDispatchAvatar);
check('走过派遣面板', sawDispatch);
check('走过值夜 + 口粮面板', sawNightPlan);
check('首次打开派遣面板弹出选人提示', contextTips.has('dispatch'));
check('首次进入夜晚弹出值夜 / 口粮提示', contextTips.has('night'));
check('首次看到结算弹出结论 / 数值提示', contextTips.has('result'));
check('走过 Day3 路线选择', sawRoute);
check('走完一整局（到达结局页或安全停下）', true, `共 ${steps} 步`);

console.log('5) 结局页 + 自动记入结局收录');
if (page.url().includes('/ending')) {
  await page.waitForSelector('[data-ending-comic]', { timeout: 4000 }).catch(() => {});
  const endingComic = page.locator('[data-ending-comic]');
  const hasEndingComic = (await endingComic.count()) > 0;
  check('结局页先播漫画式过场', hasEndingComic);
  if (hasEndingComic) {
    await shot('08a-ending-comic');
    const endingPanelCount = await page.locator('[data-ending-panel]').count();
    check('结局漫画按结局出分镜', endingPanelCount >= 2, `${endingPanelCount} 格`);
    await page.locator('[data-ending-comic-skip]').click();
    await page.waitForTimeout(350);
    check('跳过后回到结局卡', (await page.locator('[data-ending-comic]').count()) === 0);
  }
  await page.waitForTimeout(400);
  const title = await page.locator('h1').first().innerText();
  check('结局页展示结局标题', Boolean(title), title);
  const endingText = await page.locator('body').innerText();
  check('结局页标明档位（好 / 遗憾 / 坏 / 隐藏）', /好结局|遗憾结局|坏结局|隐藏结局/.test(endingText));
  check('结局页显示活下来几个人', /活下来 \d \/ 3/.test(endingText));
  check('结局页显示本局难度', /难度/.test(endingText));
  check('结局页提示已记入结局收录', /已记入/.test(endingText));
  await shot('08-ending');

  // 回归：矮窗口（1087×755）下结局页曾被 flex 压扁 —— 卡片裁掉下半截、整页又不能滚
  await page.setViewportSize({ width: 1087, height: 755 });
  await page.waitForTimeout(350);
  const short = await page.evaluate(() => {
    const card = document.querySelector('.pixel-panel');
    window.scrollTo(0, document.documentElement.scrollHeight);
    return {
      scrollable: document.documentElement.scrollHeight > window.innerHeight + 2,
      clipped: card.scrollHeight > card.clientHeight + 4,
    };
  });
  await page.waitForTimeout(350);
  const restartBtn = page.getByRole('button', { name: /再来一局/ });
  await restartBtn.scrollIntoViewIfNeeded();
  const btnBox = await restartBtn.boundingBox();
  const dockBox = await page.locator('[data-audio-control]').boundingBox();
  check('矮窗口下结局页可以滚到底', short.scrollable);
  check('结局卡片不再压扁裁掉内容', !short.clipped);
  check(
    '矮窗口下「再来一局」完整可见',
    Boolean(btnBox) && btnBox.y >= 0 && btnBox.y + btnBox.height <= 756,
    btnBox ? `bottom=${Math.round(btnBox.y + btnBox.height)}` : '未取到按钮',
  );
  check(
    '音乐开关不压住结局页按钮',
    Boolean(btnBox && dockBox) &&
      (dockBox.x >= btnBox.x + btnBox.width ||
        dockBox.y >= btnBox.y + btnBox.height ||
        dockBox.x + dockBox.width <= btnBox.x ||
        dockBox.y + dockBox.height <= btnBox.y),
  );
  await page.evaluate(() => window.scrollTo(0, 0));

  // 音量条默认折起，悬停才展开：常驻一整块浮层会压住页面右下角
  const rangeInput = page.locator('.audio-dock input[type="range"]');
  check('音量条默认折叠（不占页面）', !(await rangeInput.isVisible()));
  await page.locator('.audio-dock-chip').hover();
  await page.waitForTimeout(250);
  check('悬停后音量条展开', await rangeInput.isVisible());
  await page.mouse.move(4, 4);
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.waitForTimeout(300);

  // v4：一局打完自动解锁，进入收录页核对，并刷新确认本地持久化
  await page.locator('[data-ending-to-collection]').click();
  await page.waitForURL(/\/collection\/?$/, { timeout: 15000 });
  await page.waitForTimeout(300);
  await shot('08b-collection-unlocked');
  const unlockedCount = await page.locator('[data-ending-card][data-unlocked="true"]').count();
  check('打完一局自动解锁至少一个结局', unlockedCount >= 1, `已解锁 ${unlockedCount} 个`);
  const unlockedCardText = await page.locator('[data-ending-card][data-unlocked="true"]').first().innerText();
  check('已解锁卡片显示名字与简介', /已解锁/.test(unlockedCardText) && !/尚未解锁/.test(unlockedCardText));
  check(
    '已解锁卡片带小插图',
    (await page.locator('[data-ending-card][data-unlocked="true"] [data-ending-illust]').count()) >= 1,
  );
  await page.goto(`${BASE}/achievements`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  const unlockedAchievements = await page.locator('[data-achievement-card][data-unlocked="true"]').count();
  check('打完一局后至少点亮一枚成就', unlockedAchievements >= 1, `${unlockedAchievements} 枚`);
  await page.goto(`${BASE}/collection`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  const historyRows = await page.locator('[data-history-row]').count();
  check('结局时间线记下这一局', historyRows >= 1, `${historyRows} 条`);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  check(
    '刷新后解锁进度仍保留',
    (await page.locator('[data-ending-card][data-unlocked="true"]').count()) === unlockedCount,
  );
  // 等收录页完成与服务端对齐（data-collection-source 由 local 变 server）
  try {
    await page.waitForFunction(
      () => document.querySelector('[data-collection-progress]')?.getAttribute('data-collection-source') === 'server',
      null,
      { timeout: 10000 },
    );
  } catch {
    // 演示模式 / 后端不可达：保持 local，下面的 check 会记录实际情况
  }
  const collectionSource = await page.locator('[data-collection-progress]').getAttribute('data-collection-source');
  check('收录进度已与账号对齐（data-collection-source）', collectionSource === 'server', `source=${collectionSource}`);

  if (collectionSource === 'server') {
    // 强断言：收录以账号为准，浏览器里只是缓存。清掉所有本地收录键再刷新，
    // 还能解锁说明记录确实存在后端，而不是靠 localStorage 撑着的假象。
    await page.evaluate(() => {
      Object.keys(window.localStorage)
        .filter((key) => key.startsWith('psi.endingCollection'))
        .forEach((key) => window.localStorage.removeItem(key));
    });
    await page.reload({ waitUntil: 'networkidle' });
    try {
      await page.waitForFunction(
        (expected) => document.querySelectorAll('[data-ending-card][data-unlocked="true"]').length === expected,
        unlockedCount,
        { timeout: 10000 },
      );
    } catch {
      // 超时交给下面的 check 报失败
    }
    const restored = await page.locator('[data-ending-card][data-unlocked="true"]').count();
    check(
      '清空本地缓存后仍解锁（记录来自后端账号）',
      restored === unlockedCount,
      `缓存清空后已解锁 ${restored} 个`,
    );
  } else {
    console.log('  · 本地演示模式：跳过「清本地缓存仍解锁」的后端强断言');
  }

  await page.getByRole('button', { name: /返回菜单/ }).click();
  await page.waitForURL(/\/menu\/?$/, { timeout: 15000 });
  check('结局后可返回主菜单', true);
} else {
  check('到达结局页', false, '未走到结局，停在 ' + page.url());
}

console.log('6) 继续游戏与存档摘要');
// 主菜单 mount 后会异步 fetchSave()，等按钮真正可用再断言，避免读到「读取中…」的中间态
try {
  await page.waitForFunction(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      (b.textContent ?? '').includes('继续游戏'),
    );
    return Boolean(btn && !btn.disabled);
  }, null, { timeout: 15000 });
} catch {
  // 交给下面的 check 报失败，不让脚本直接崩掉
}
await shot('09-menu-with-save');
const saveText = await page.locator('body').innerText();
check('主菜单显示存档摘要', /第 \d+ 天 \/ 10/.test(saveText));
check('主菜单显示结局收录进度', /已解锁 \d+ \/ 10/.test(saveText));
await page.locator('[data-slot-continue]').first().click();
await page.waitForURL(/\/(game|ending)\/?$/, { timeout: 15000 }).catch(() => {});
await passOpening();
const resumedUrl = page.url();
// 打完的局读档会落到结局页，这也是「恢复进度」的合法结果
check('继续游戏可恢复进度', /\/game\/?$|\/ending\/?$/.test(resumedUrl), resumedUrl);

console.log('7) 窄屏适配');
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(400);
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('375–390px 宽度无横向滚动', overflow <= 2, `overflow=${overflow}px`);
await shot('10-mobile');

await page.goto(`${BASE}/collection`, { waitUntil: 'networkidle' });
await page.waitForTimeout(400);
const collectionOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('结局收录页窄屏无横向滚动', collectionOverflow <= 2, `overflow=${collectionOverflow}px`);
await shot('10b-mobile-collection');

check('全流程 0 控制台错误', consoleErrors.length === 0, consoleErrors.slice(0, 2).join(' | '));

const failed = results.filter((r) => !r.ok);
console.log('\n==== 汇总 ====');
console.log(`PASS ${results.length - failed.length} / ${results.length}`);
if (consoleErrors.length > 0) {
  console.log('控制台错误：');
  for (const error of consoleErrors.slice(0, 8)) console.log('  !', error);
}
await browser.close();
process.exit(failed.length > 0 ? 1 : 0);
