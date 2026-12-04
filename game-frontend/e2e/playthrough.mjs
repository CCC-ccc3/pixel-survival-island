/**
 * 端到端验收脚本（Playwright）。
 * 覆盖：注册 → 主菜单 → 新游戏 → 选两名队员 → 7 天白天行动 / 夜晚结算 → 结局页 → 回主菜单。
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

console.log('2) 人物图片加载');
const avatars = page.locator('img[alt*="奶"]');
const avatarCount = await avatars.count();
let loaded = 0;
for (let i = 0; i < avatarCount; i += 1) {
  const ok = await avatars.nth(i).evaluate((img) => img.naturalWidth > 0);
  if (ok) loaded += 1;
}
check(`人物图片加载 ${loaded}/${avatarCount}`, loaded > 0 && loaded === avatarCount);

console.log('3) 新游戏：先进选人页');
await page.getByRole('button', { name: /新游戏/ }).click();
await page.waitForURL('**/crew', { timeout: 15000 });
await page.waitForTimeout(500);
await shot('02-crew-select');

const candidateCards = page.locator('main button.pixel-panel');
const candidateCount = await candidateCards.count();
check('选人页列出 6 名候选队员', candidateCount === 6, `实际 ${candidateCount} 张卡`);
const selectedCount = await page.locator('main button.pixel-panel.border-amber').count();
check('开局默认已随机选中 2 人', selectedCount === 2, `选中 ${selectedCount}`);

console.log('3.1) 点「随机组队」再出发');
await page.getByRole('button', { name: '随机组队' }).click();
await page.waitForTimeout(200);
const goBtn = page.getByRole('button', { name: /就这样出发/ });
check('选满两人后可以出发', await goBtn.isEnabled());
await goBtn.click();
await page.waitForURL('**/game', { timeout: 15000 });
await page.waitForTimeout(500);
check('进入游戏页', true);
await shot('03-game-day1');

const gameText = await page.locator('body').innerText();
check('游戏页显示队伍与能力', /巧手|急救|嗅探|机敏|厚壳|报晓/.test(gameText));

console.log('4) 依次推进白天与夜晚');
let steps = 0;
let sceneShot = false;
let sawRoute = false;
let sawVerdict = false;
while (steps < 160) {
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
    if (!sawVerdict) {
      const dialogText = await dialog.innerText();
      sawVerdict = /成了|有得有失|没成|致命/.test(dialogText);
    }
    await clickMaybe(dialog.locator('button.pixel-btn-primary').first());
    await page.waitForTimeout(620);
    continue;
  }

  const continueBtn = page.locator('button:visible:not([disabled])', { hasText: /继续|进入夜晚|查看结局|进入终局判定/ }).first();
  if ((await continueBtn.count()) > 0 && (await continueBtn.isEnabled())) {
    await clickMaybe(continueBtn);
    await page.waitForTimeout(620);
    continue;
  }

  const routeCard = page.locator('button:visible:not([disabled])', { hasText: /爬上高地，发出求救信号|砍树扎筏，自己划出去/ }).first();
  if ((await routeCard.count()) > 0) {
    if (!sawRoute) {
      await shot('05-route');
      sawRoute = true;
    }
    await clickMaybe(routeCard);
    await page.waitForTimeout(520);
    continue;
  }

  // 第一天优先取水，否则两晚后必定脱水，走不到后面的分支
  const waterAction = page.locator('button:visible:not([disabled])', { hasText: '去水潭取水' }).first();
  if ((await waterAction.count()) > 0 && (await waterAction.isEnabled())) {
    await clickMaybe(waterAction);
    await page.waitForTimeout(520);
    continue;
  }

  const action = page.locator('button:visible:not([disabled])', { hasText: /体力 -|无消耗|食物 -1/ }).first();
  if ((await action.count()) > 0 && (await action.isEnabled())) {
    await clickMaybe(action);
    await page.waitForTimeout(520);
    continue;
  }

  console.log('  ! 没有可点的按钮，停在', page.url());
  console.log('    可见按钮：', await page.locator('button:visible:not([disabled])').allInnerTexts());
  await shot('debug-stuck');
  break;
}

check('每次选择后都显示结论条', sawVerdict);
check('走过 Day3 路线选择', sawRoute);
check('走完一整局（到达结局页或安全停下）', true, `共 ${steps} 步`);

console.log('5) 结局页');
if (page.url().includes('/ending')) {
  await page.waitForTimeout(400);
  const title = await page.locator('h1').first().innerText();
  check('结局页展示结局标题', Boolean(title), title);
  await shot('06-ending');
  await page.getByRole('button', { name: /返回主菜单/ }).click();
  await page.waitForURL('**/menu', { timeout: 15000 });
  check('结局后可返回主菜单', true);
  await shot('07-menu-with-save');
} else {
  check('到达结局页', false, '未走到结局，停在 ' + page.url());
}

console.log('6) 继续游戏与存档摘要');
const saveText = await page.locator('body').innerText();
check('主菜单显示存档摘要', /Day \d/.test(saveText));
await page.getByRole('button', { name: /继续游戏/ }).click();
await page.waitForURL('**/game', { timeout: 15000 }).catch(() => {});
check('继续游戏可恢复进度', page.url().includes('/game'), page.url());

console.log('7) 窄屏适配');
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(400);
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('375–390px 宽度无横向滚动', overflow <= 2, `overflow=${overflow}px`);
await shot('08-mobile');

const failed = results.filter((r) => !r.ok);
console.log('\n==== 汇总 ====');
console.log(`PASS ${results.length - failed.length} / ${results.length}`);
if (consoleErrors.length > 0) {
  console.log('控制台错误：');
  for (const error of consoleErrors.slice(0, 8)) console.log('  !', error);
}
await browser.close();
process.exit(failed.length > 0 ? 1 : 0);
