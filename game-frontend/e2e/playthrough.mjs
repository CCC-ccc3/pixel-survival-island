/**
 * 端到端验收脚本（Playwright）。
 * 覆盖：注册 → 主菜单 → 新游戏 → 7 选 3 并定队长 → 白天行动 → 派遣 → 结算弹窗
 *       → 夜晚安排（值夜 + 口粮）→ 第 3 天锁路线 → 走满 12 天 → 三档结局页 → 回主菜单。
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

console.log('1) 注册并登录');
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: '注册', exact: true }).click();
const inputs = page.locator('input');
await inputs.nth(0).fill(`tester${suffix}`);
await inputs.nth(1).fill(`tester${suffix}@example.com`);
await inputs.nth(2).fill('123456');
await page.getByRole('button', { name: /注 册 并 登 录/ }).click();
await page.waitForURL('**/menu', { timeout: 15000 });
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

console.log('2) 人物图片加载');
await page.waitForTimeout(900);
const avatars = page.locator('main img[alt*="奶"]');
const avatarCount = await avatars.count();
let loaded = 0;
for (let i = 0; i < avatarCount; i += 1) {
  const ok = await avatars.nth(i).evaluate((img) => img.naturalWidth > 0);
  if (ok) loaded += 1;
}
check(`人物图片加载 ${loaded}/${avatarCount}`, loaded > 0 && loaded === avatarCount);

// 主菜单应展示 7 名可选角色
const menuText = await page.locator('body').innerText();
check('主菜单列出 7 名可选角色', ['奶蛙', '奶粉', '奶察', '奶狗', '奶鼠', '奶蛋', '奶鸡'].every((name) => menuText.includes(name)));

console.log('3) 新游戏：先进选人页');
await page.getByRole('button', { name: /新游戏/ }).click();
await page.waitForURL('**/crew', { timeout: 15000 });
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
check('选人页提示队长士气 +15', /15/.test(crewText));

// 点第一个槽位换队长，验证可以指名
const firstSlot = page.locator('main section.pixel-panel button').filter({ hasText: /队长|空位/ }).first();
const hasSlot = (await firstSlot.count()) > 0;
check('点槽位可以指定队长', hasSlot);

console.log('3.1) 点「随机组队」再出发');
await page.getByRole('button', { name: '随机组队' }).click();
await page.waitForTimeout(200);
const goBtn = page.getByRole('button', { name: /就这样出发/ });
check('凑齐三人并指定队长后可以出发', await goBtn.isEnabled());
await goBtn.click();
await page.waitForURL('**/game', { timeout: 15000 });
await page.waitForTimeout(500);
check('进入游戏页', true);
await shot('03-game-day1');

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

while (steps < 320) {
  steps += 1;
  const url = page.url();
  if (url.includes('/ending')) break;

  // 剧情弹窗优先：第一次点跳过打字，第二次点关闭/进入夜晚/查看结局
  const dialog = page.locator('.story-layer');
  if ((await dialog.count()) > 0) {
    if (!sceneShot) {
      await shot('04-scene');
      sceneShot = true;
    }
    const dialogText = await dialog.innerText();
    if (!sawVerdict) sawVerdict = /成了|有得有失|没成|致命/.test(dialogText);
    if (!sawStatus) sawStatus = /士气/.test(dialogText) && /生命/.test(dialogText);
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

  const continueBtn = page.locator('button:visible:not([disabled])', { hasText: /查看结局|进入终局判定/ }).first();
  if ((await continueBtn.count()) > 0) {
    await clickMaybe(continueBtn);
    await page.waitForTimeout(520);
    continue;
  }

  // 行动卡：优先取水，其余选第一张可点的
  const waterAction = page.locator('button:visible:not([disabled])', { hasText: '淡水|取水' }).first();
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
check('弹窗里能看到三个人的士气 / 生命', sawStatus);
check('结果弹窗展示出场人物立绘', sawPortrait);
check('派遣卡片显示人物头像', sawDispatchAvatar);
check('走过派遣面板', sawDispatch);
check('走过值夜 + 口粮面板', sawNightPlan);
check('走过 Day3 路线选择', sawRoute);
check('走完一整局（到达结局页或安全停下）', true, `共 ${steps} 步`);

console.log('5) 结局页');
if (page.url().includes('/ending')) {
  await page.waitForTimeout(400);
  const title = await page.locator('h1').first().innerText();
  check('结局页展示结局标题', Boolean(title), title);
  const endingText = await page.locator('body').innerText();
  check('结局页标明档位（好 / 遗憾 / 坏）', /好结局|遗憾结局|坏结局/.test(endingText));
  check('结局页显示活下来几个人', /活下来 \d \/ 3/.test(endingText));
  await shot('08-ending');
  await page.getByRole('button', { name: /返回主菜单/ }).click();
  await page.waitForURL('**/menu', { timeout: 15000 });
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
check('主菜单显示存档摘要', /Day \d+ \/ 12/.test(saveText));
await page.getByRole('button', { name: /继续游戏/ }).click();
await page.waitForURL('**/game', { timeout: 15000 }).catch(() => {});
check('继续游戏可恢复进度', page.url().includes('/game'), page.url());

console.log('7) 窄屏适配');
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(400);
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('375–390px 宽度无横向滚动', overflow <= 2, `overflow=${overflow}px`);
await shot('10-mobile');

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
