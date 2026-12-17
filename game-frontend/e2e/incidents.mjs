/**
 * 状态插图专项验收：真实跑一局，确认伤病 / 死亡插画会弹出来并正常加载。
 * 复用 playthrough 的注册与推进套路，只盯 [data-incident-reel]。
 *
 * 用法：node e2e/incidents.mjs
 */
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const BASE = process.env.E2E_BASE ?? 'http://localhost:3000';
const SHOTS = 'e2e/shots';
await mkdir(SHOTS, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
const page = await context.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

const clickMaybe = async (locator) => {
  try { await locator.click({ timeout: 2500 }); return true; } catch { return false; }
};
const check = (name, ok, detail = '') =>
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);

// 注册一个临时账号
const suffix = `${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 100)}`;
await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
await page.getByRole('button', { name: '注册', exact: true }).click();
const inputs = page.locator('input');
await inputs.nth(0).fill(`inc${suffix}`);
await inputs.nth(1).fill(`inc${suffix}@example.com`);
await inputs.nth(2).fill('123456');
await page.getByRole('button', { name: /注 册 并 登 录/ }).click();
await page.waitForURL(/\/menu\/?$/, { timeout: 15000 });
await page.waitForTimeout(400);
if (!page.url().includes('/menu')) throw new Error('注册后未进入主菜单，后续验证无法进行');
await page.locator('[data-slot-new="1"]').click();
await page.waitForURL(/\/crew\/?$/, { timeout: 15000 });
await page.getByRole('button', { name: '随机组队' }).click();
await page.getByRole('button', { name: /就这样出发/ }).click();
await page.waitForURL(/\/game\/?$/, { timeout: 15000 });

// 本脚本只验收状态插画，情境提示（派遣 / 夜晚 / 结算）会盖住面板，先标记为已看过
await page.evaluate(() => {
  for (const key of ['psi.tip.dispatch.v1', 'psi.tip.night.v1', 'psi.tip.result.v1']) {
    window.localStorage.setItem(key, '1');
  }
});
// 跳过开场（等分镜出齐再跳，避免点不到按钮）
await page.waitForSelector('[data-opening]', { timeout: 4000 }).catch(() => {});
await page.waitForFunction(() => {
  const all = document.querySelectorAll('[data-opening-panel]');
  const shown = document.querySelectorAll('[data-opening-panel][data-shown="1"]');
  return all.length > 0 && shown.length === all.length;
}, null, { timeout: 20000 }).catch(() => {});
await clickMaybe(page.locator('[data-opening-skip]'));
await page.waitForTimeout(500);
// 新手教程（首次开局自动弹出）：直接跳过，别挡着后面的推进
await page.waitForSelector('[data-tutorial]', { timeout: 1500 }).catch(() => {});
await clickMaybe(page.locator('[data-tutorial-skip]'));
await page.waitForTimeout(250);

let sawReel = false;
let reelKind = '';
let loaded = false;
let steps = 0;
while (steps < 320 && !page.url().includes('/ending')) {
  steps += 1;
  const moment = page.locator('[data-personal-moment]');
  if (await moment.count()) {
    await clickMaybe(moment.locator('button').first());
    await page.waitForTimeout(240);
    continue;
  }
  const dialog = page.locator('.story-layer');
  if (await dialog.count()) {
    const reel = page.locator('[data-incident-reel]');
    if (await reel.count()) {
      const panel = reel.locator('img[data-incident-panel]');
      if (await panel.count()) {
        sawReel = true;
        reelKind = (await panel.first().getAttribute('data-incident-panel')) ?? '';
        loaded = await panel.first().evaluate((img) => img.complete && img.naturalWidth > 0);
        await page.screenshot({ path: `${SHOTS}/11-incident-${reelKind}.png` });
        check('状态插画在剧情弹窗中弹出', true, `事件=${reelKind}`);
        check('插画图片成功加载', loaded);
        const banner = await reel.innerText();
        check('插画带警示条与角色名', /状态变化|严重情况|险情解除/.test(banner) && /·/.test(banner));
        // 第一下推进只关插画，不翻页
        await clickMaybe(page.locator('[data-incident-skip]'));
        await page.waitForTimeout(300);
        check('插画可跳过', (await reel.count()) === 0);
        break;
      }
    }
    await clickMaybe(dialog.locator('button.pixel-btn-primary').first());
    await page.waitForTimeout(560);
    continue;
  }
  const dispatchBtn = page.locator('button:visible:not([disabled])', { hasText: '派出去' }).first();
  if (await dispatchBtn.count()) { await clickMaybe(dispatchBtn); await page.waitForTimeout(200); continue; }
  const nightBtn = page.locator('button:visible:not([disabled])', { hasText: '睡过去' }).first();
  if (await nightBtn.count()) { await clickMaybe(nightBtn); await page.waitForTimeout(200); continue; }
  const routeBtn = page.locator('button:visible:not([disabled])', { hasText: /爬上高地，发出求救信号|砍树扎筏，自己划出去/ }).first();
  if (await routeBtn.count()) { await clickMaybe(routeBtn); await page.waitForTimeout(300); continue; }
  const continueBtn = page.locator('button:visible:not([disabled])', { hasText: /查看结局/ }).first();
  if (await continueBtn.count()) { await clickMaybe(continueBtn); await page.waitForTimeout(300); continue; }
  const action = page.locator('button:visible:not([disabled])', { hasText: /体力 -|无消耗/ }).first();
  if (await action.count()) { await clickMaybe(action); await page.waitForTimeout(300); continue; }
  await page.waitForTimeout(200);
}

if (!sawReel) check('状态插画在剧情弹窗中弹出', false, `跑了 ${steps} 步未遇到状态事件`);
check('全流程 0 控制台错误', errors.length === 0, errors.slice(0, 2).join(' | '));
await browser.close();
process.exit(sawReel && loaded && errors.length === 0 ? 0 : 1);
