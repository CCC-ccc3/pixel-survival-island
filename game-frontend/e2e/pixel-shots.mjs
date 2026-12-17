/**
 * 像素视觉验收截图（Playwright）· v4。
 * 覆盖：v4 新菜单 / 结局收录（锁定态与解锁态）/ 角色介绍 / 难度选择 →
 *       选人页 → 白天背景 → 派遣面板 → 行动弹窗（淡入/打字/全文，含随机事件插曲）→
 *       值夜面板 → 夜晚弹窗 → 逐天背景 → 结局页 → 窄屏。
 * 后端未启动时自动走本地演示模式，无需 JDK + MySQL。
 *
 * 用法：先 npm run dev，然后 node e2e/pixel-shots.mjs
 */
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const BASE = process.env.E2E_BASE ?? 'http://localhost:3000';
const SHOTS = 'e2e/shots/pixel';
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
  console.log(`  · ${name}.png`);
};

/** 开场分镜：等四格出齐可先截图，然后跳过；没有开场时直接返回 */
const passOpening = async (shotName) => {
  await page.waitForSelector('[data-opening]', { timeout: 4000 }).catch(() => {});
  const overlay = page.locator('[data-opening]');
  if ((await overlay.count()) === 0) return false;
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
  await page.waitForTimeout(600);
  if (shotName) await shot(shotName);
  await page.locator('[data-opening-skip]').click();
  await overlay.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  return true;
};

console.log('1) 注册进入');
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: '注册', exact: true }).click();
const inputs = page.locator('input');
await inputs.nth(0).fill(`pix${suffix}`);
await inputs.nth(1).fill(`pix${suffix}@example.com`);
await inputs.nth(2).fill('123456');
await page.getByRole('button', { name: /注 册 并 登 录/ }).click();
await page.waitForURL(/\/menu\/?$/, { timeout: 15000 });

console.log('1.5) v4 新增页面');
await page.waitForTimeout(500);
await shot('v4-01-menu');
await page.goto(`${BASE}/collection`, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
await shot('v4-02-collection-locked');
await page.goto(`${BASE}/characters`, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
await shot('v4-03-characters');
await page.goto(`${BASE}/menu`, { waitUntil: 'networkidle' });
await page.waitForTimeout(400);

await page.locator('[data-slot-new="1"]').first().click();
await page.waitForURL(/\/crew\/?$/, { timeout: 15000 });
await page.waitForTimeout(900);
await shot('00-crew-select');

console.log('1.6) 难度选择');
await page.locator('[data-difficulty="hard"]').click();
await page.locator('[data-difficulty-select]').scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
await shot('v4-04-difficulty-hard');
await page.locator('[data-difficulty="normal"]').click();

await page.getByRole('button', { name: /就这样出发/ }).click();
await page.waitForURL(/\/game\/?$/, { timeout: 15000 });

// 本脚本只验收各页截图，情境提示（派遣 / 夜晚 / 结算）会盖住面板，先标记为已看过
await page.evaluate(() => {
  for (const key of ['psi.tip.dispatch.v1', 'psi.tip.night.v1', 'psi.tip.result.v1']) {
    window.localStorage.setItem(key, '1');
  }
});

// 开场分镜：等四格全部出齐再截图，然后跳过
await passOpening('00b-opening');

// 新手教程：留一张截图，然后跳过
await page.waitForSelector('[data-tutorial]', { timeout: 3000 }).catch(() => {});
if (await page.locator('[data-tutorial]').count()) {
  await page.waitForTimeout(400);
  await shot('00c-tutorial');
  await page.locator('[data-tutorial-skip]').click();
  await page.waitForTimeout(300);
}

await page.waitForTimeout(1200);
await shot('01-day-backdrop');

console.log('2) 派遣面板');
const action = page.locator('button:visible:not([disabled])', { hasText: /体力 -|无消耗/ }).first();
if ((await action.count()) === 0) throw new Error('没找到行动卡');
await action.click();
await page.waitForTimeout(500);
await shot('02-dispatch');

console.log('3) 行动弹窗（淡入 + 打字）');
await page.locator('button:visible:not([disabled])', { hasText: '派出去' }).first().click();
await page.waitForTimeout(260);
await shot('03-dialog-fade-in');
await page.waitForTimeout(900);
await shot('04-dialog-typing');

// 点击弹窗正文区域 → 直接出全文
const dialog = page.locator('.story-layer');
await dialog.click({ position: { x: 900, y: 300 } });
await page.waitForTimeout(280);
await shot('05-dialog-full-text');

console.log('4) 推进整局，逐天记录背景');
const seenDays = new Set();
let nightPlanShot = false;
let nightDialogShot = false;
let dayEventShot = false;
let guard = 0;

const clickMaybe = async (locator) => {
  try {
    await locator.click({ timeout: 2000 });
    return true;
  } catch {
    return false;
  }
};

while (guard < 220 && !page.url().includes('/ending')) {
  guard += 1;

  const moment = page.locator('[data-personal-moment]');
  if ((await moment.count()) > 0) {
    await clickMaybe(moment.locator('button').first());
    await page.waitForTimeout(260);
    continue;
  }

  const dialogs = await page.locator('.story-layer').count();
  if (dialogs > 0) {
    if (!dayEventShot && (await page.locator('.story-layer [data-day-event]').count()) > 0) {
      await page.waitForTimeout(320);
      await shot('v4-05-day-event');
      dayEventShot = true;
    }
    if (!nightDialogShot) {
      const title = await page.locator('.story-layer h2').first().innerText().catch(() => '');
      if (title.includes('夜晚')) {
        await shot('07-night-dialog');
        nightDialogShot = true;
      }
    }
    await clickMaybe(page.locator('.story-layer button.pixel-btn-primary').first());
    await page.waitForTimeout(520);
    continue;
  }

  // 无弹窗 = 选择界面，此时背景完整可见
  const header = await page.locator('header').first().innerText().catch(() => '');
  const dayMatch = header.match(/Day (\d+)/);
  const day = dayMatch ? dayMatch[1] : '?';
  if (day !== '?' && !seenDays.has(day)) {
    seenDays.add(day);
    await page.waitForTimeout(950); // 等背景叠化结束
    await shot(`day${day.padStart(2, '0')}-backdrop`);
  }

  // 值夜面板
  const nightBtn = page.locator('button:visible:not([disabled])', { hasText: '睡过去' }).first();
  if ((await nightBtn.count()) > 0) {
    if (!nightPlanShot) {
      await page.waitForTimeout(400);
      await shot('06-nightplan');
      nightPlanShot = true;
    }
    await clickMaybe(nightBtn);
    await page.waitForTimeout(520);
    continue;
  }

  const routeCard = page.locator('button:visible:not([disabled])', { hasText: /爬上高地，发出求救信号|砍树扎筏，自己划出去/ }).first();
  if ((await routeCard.count()) > 0) {
    await clickMaybe(routeCard);
    await page.waitForTimeout(520);
    continue;
  }
  const dispatch = page.locator('button:visible:not([disabled])', { hasText: '派出去' }).first();
  if ((await dispatch.count()) > 0) {
    await clickMaybe(dispatch);
    await page.waitForTimeout(520);
    continue;
  }
  const card = page.locator('button:visible:not([disabled])', { hasText: /体力 -|无消耗/ }).first();
  if ((await card.count()) > 0) {
    await clickMaybe(card);
    await page.waitForTimeout(420);
    continue;
  }
  console.log('  ! 卡住，可见按钮：', await page.locator('button:visible:not([disabled])').allInnerTexts());
  await shot('debug-stuck');
  break;
}

console.log('5) 结局 + 收录解锁态');
if (page.url().includes('/ending')) {
  // 结局页会先播一页结局漫画：等它全部显影后留一张，再跳过看卡片
  await page.waitForSelector('[data-ending-comic]', { timeout: 4000 }).catch(() => {});
  if ((await page.locator('[data-ending-comic]').count()) > 0) {
    await page.waitForFunction(
      () => {
        const panels = document.querySelectorAll('[data-ending-panel]');
        const shown = document.querySelectorAll('[data-ending-panel][data-shown="1"]');
        return panels.length > 0 && shown.length === panels.length;
      },
      null,
      { timeout: 20000 },
    ).catch(() => {});
    await page.waitForTimeout(600);
    await shot('08a-ending-comic');
    await page.locator('[data-ending-comic-skip]').click();
    await page.waitForTimeout(450);
  }
  await page.waitForTimeout(500);
  await shot('08-ending');
  await page.goto(`${BASE}/collection`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await shot('v4-06-collection-unlocked');
} else {
  console.log('  ! 未走到结局，停在', page.url());
}

console.log('6) 窄屏');
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/game`, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);

// 如果上一局已经结束，/game 会重定向到 /ending；「重新组队」回到选人页
if (page.url().includes('/ending')) {
  const again = page.getByRole('button', { name: /重新组队/ }).first();
  if ((await again.count()) > 0) {
    await again.click();
    await page.waitForURL(/\/crew\/?$/, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(600);
    const go = page.getByRole('button', { name: /就这样出发/ });
    if ((await go.count()) > 0) {
      await go.click();
      await page.waitForURL(/\/game\/?$/, { timeout: 15000 }).catch(() => {});
      // 新一局 = 新 seed，开场会再播一次
      await passOpening();
      await page.waitForTimeout(900);
    }
  }
}
await shot('09-mobile');

// 移动端：派遣面板 + 弹窗各一张
const mobileCard = page.locator('button:visible:not([disabled])', { hasText: /体力 -|无消耗/ }).first();
if ((await mobileCard.count()) > 0) {
  await mobileCard.click();
  await page.waitForTimeout(700);
  await shot('10-mobile-dispatch');
  const mobileDispatch = page.locator('button:visible:not([disabled])', { hasText: '派出去' }).first();
  if ((await mobileDispatch.count()) > 0) {
    await mobileDispatch.click();
    await page.waitForTimeout(900);
    await shot('11-mobile-dialog');
  }
}

const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
console.log(`  横向溢出 ${overflow}px`);

await page.goto(`${BASE}/collection`, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
await shot('v4-07-mobile-collection');

console.log(`\n控制台错误 ${consoleErrors.length} 条`);
for (const error of consoleErrors.slice(0, 6)) console.log('  !', error);

await browser.close();
