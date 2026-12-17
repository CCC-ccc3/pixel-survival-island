/**
 * 流畅度体检（Playwright + CDP）。
 *
 * 目的：回答「电脑端 / 手机端玩起来会不会卡」。指标都取自主线程真实数据：
 *   - 长任务（>50ms）次数与最长值 → 直接对应「点一下要等」
 *   - 任务 / 脚本 / 布局 / 样式重算耗时 → 卡在哪一步
 *   - 每帧间隔（rAF）→ 动画与滚动掉帧
 *   - 传输字节 → 手机上首屏要等多久
 *   - JS 堆与 DOM 节点 → 打满 12 天后会不会越玩越卡
 *
 * 手机场景用 CDP 把 CPU 降速 4 倍、网络限成「快 3G」（1.6Mbps / 150ms RTT），
 * 接近一台中端机在移动网络下的真实表现，而不是本机跑分。
 *
 * 用法：
 *   node e2e/perf.mjs                                  # 默认测 http://localhost:3000
 *   PERF_BASE=https://xxx.github.io/pixel-survival-island node e2e/perf.mjs
 * 单页应用就绪即可，后端在不在都行（不在则自动走本地演示模式）。
 */
import { chromium } from 'playwright';

const BASE = (process.env.PERF_BASE ?? 'http://localhost:3000').replace(/\/$/, '');
const suffix = Date.now().toString().slice(-6);

const SCENARIOS = [
  { key: 'desktop', label: '桌面端 1440×900', viewport: { width: 1440, height: 900 }, cpu: 1, net: null },
  {
    key: 'mobile',
    label: '手机 390×844（4× CPU + 快 3G）',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    cpu: 4,
    net: { offline: false, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8, latency: 150 },
  },
  { key: 'mobile-fast', label: '手机 390×844（本机性能，无网络模拟）', viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, cpu: 1, net: null },
];

const INST_VITALS = () => {
  window.__vitals = { longtasks: [], lcp: 0, cls: 0 };
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        window.__vitals.longtasks.push({ duration: entry.duration, start: entry.startTime });
      }
    }).observe({ type: 'longtask', buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last) window.__vitals.lcp = Math.max(window.__vitals.lcp, last.startTime);
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) window.__vitals.cls += entry.value;
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch {}
};

const bytesByType = {};
const bytesByUrl = new Map();
let bytesTotal = 0;

function trackNetwork(cdp) {
  const typeById = new Map();
  const urlById = new Map();
  cdp.on('Network.responseReceived', (event) => {
    typeById.set(event.requestId, event.type);
    urlById.set(event.requestId, event.response.url);
  });
  cdp.on('Network.loadingFinished', (event) => {
    const type = typeById.get(event.requestId) ?? 'Other';
    bytesByType[type] = (bytesByType[type] ?? 0) + event.encodedDataLength;
    const url = urlById.get(event.requestId) ?? '?';
    bytesByUrl.set(url, (bytesByUrl.get(url) ?? 0) + event.encodedDataLength);
    bytesTotal += event.encodedDataLength;
  });
}

const metricsNow = async (cdp) => {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(metrics.map((item) => [item.name, item.value]));
};

/** CDP 计数器在整页跳转后归零，此时差值为负：用跳转后的绝对值近似这段时间的开销 */
const delta = (before, after, name) => {
  const value = (after[name] ?? 0) - (before[name] ?? 0);
  return Math.round((value < 0 ? (after[name] ?? 0) : value) * 1000);
};

/** 采样一段时间的每帧间隔，同时执行 during 里的交互（滚动 / 开弹窗） */
async function sampleFrames(page, ms, during) {
  const run = page.evaluate(
    (duration) =>
      new Promise((resolve) => {
        const gaps = [];
        let last = performance.now();
        const start = last;
        const tick = (now) => {
          gaps.push(now - last);
          last = now;
          if (now - start < duration) requestAnimationFrame(tick);
          else resolve(gaps);
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );
  if (during) await during();
  const gaps = (await run).slice(1).map((gap) => Math.round(gap * 10) / 10);
  if (!gaps.length) return { frames: 0, avgGap: 0, maxGap: 0, dropped: 0, fps: 0 };
  const avgGap = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
  return {
    frames: gaps.length,
    avgGap: Math.round(avgGap * 10) / 10,
    maxGap: Math.max(...gaps),
    dropped: gaps.filter((gap) => gap > 50).length,
    fps: Math.round((1000 / avgGap) * 10) / 10,
  };
}

const scrollBy = async (page, total, steps = 8) => {
  for (let index = 0; index < steps; index += 1) {
    await page.mouse.wheel(0, Math.round(total / steps));
    await page.waitForTimeout(45);
  }
};

async function runScenario(browser, scenario) {
  const context = await browser.newContext({
    viewport: scenario.viewport,
    deviceScaleFactor: scenario.deviceScaleFactor ?? 1,
    isMobile: Boolean(scenario.isMobile),
    hasTouch: Boolean(scenario.hasTouch),
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('Network.enable');
  if (scenario.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: scenario.cpu });
  if (scenario.net) await cdp.send('Network.emulateNetworkConditions', scenario.net);
  trackNetwork(cdp);
  await page.addInitScript(INST_VITALS);

  const consoleErrors = [];
  page.on('pageerror', (error) => consoleErrors.push(String(error)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  const phases = [];
  const stepDurations = [];

  const phase = async (name, fn) => {
    const before = await metricsNow(cdp);
    const longBefore = await page.evaluate(() => window.__vitals?.longtasks.length ?? 0);
    const bytesBefore = bytesTotal;
    const started = Date.now();
    await fn();
    const after = await metricsNow(cdp);
    const longtasks = await page.evaluate((from) => (window.__vitals?.longtasks ?? []).slice(from), longBefore);
    phases.push({
      name,
      wall: Date.now() - started,
      task: delta(before, after, 'TaskDuration'),
      script: delta(before, after, 'ScriptDuration'),
      layout: delta(before, after, 'LayoutDuration'),
      style: delta(before, after, 'RecalcStyleDuration'),
      longtasks: longtasks.length,
      maxLong: longtasks.length ? Math.round(Math.max(...longtasks.map((item) => item.duration))) : 0,
      bytes: bytesTotal - bytesBefore,
    });
  };

  const clickMaybe = async (locator) => {
    const started = Date.now();
    try {
      await locator.click({ timeout: 2500 });
    } catch {
      return false;
    }
    stepDurations.push(Date.now() - started);
    return true;
  };

  // 1) 首屏：登录页
  await phase('打开登录页', async () => {
    await page.goto(`${BASE}/`, { waitUntil: 'load' });
    await page.waitForTimeout(1400);
  });
  const vitals = await page.evaluate(() => ({ lcp: Math.round(window.__vitals.lcp), cls: window.__vitals.cls }));
  const nav = await page.evaluate(() => {
    const entry = performance.getEntriesByType('navigation')[0];
    return entry
      ? {
          dcl: Math.round(entry.domContentLoadedEventEnd - entry.startTime),
          load: Math.round(entry.loadEventEnd - entry.startTime),
          firstByte: Math.round(entry.responseStart - entry.startTime),
        }
      : null;
  });

  const loginFrames = await sampleFrames(page, 1200, () => scrollBy(page, 600));
  const overflowLogin = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );

  // 2) 注册（无后端时自动落本地演示模式）→ 主菜单
  await phase('注册并进入主菜单', async () => {
    await page.getByRole('button', { name: '注册', exact: true }).click();
    const inputs = page.locator('input');
    const perfUser = `perf${suffix}${scenario.key.replace(/-/g, '')}`;
    await inputs.nth(0).fill(perfUser);
    await inputs.nth(1).fill(`${perfUser}@example.com`);
    await inputs.nth(2).fill('123456');
    await page.getByRole('button', { name: /注 册 并 登 录/ }).click();
    await page.waitForURL(/\/menu\/?$/, { timeout: 20000 });
    await page.waitForTimeout(700);
  });
  const menuFrames = await sampleFrames(page, 1200, () => scrollBy(page, 400));

  // 3) 新游戏 → 选人
  await phase('新游戏 → 选人页', async () => {
    await page.locator('[data-slot-new="1"]').first().click();
    await page.waitForURL(/\/crew\/?$/, { timeout: 20000 });
    await page.waitForTimeout(500);
  });
  const crewFrames = await sampleFrames(page, 900, () => page.locator('[data-difficulty="hard"]').click().catch(() => {}));

  // 4) 出发 → 游戏页
  await phase('随机组队并出发', async () => {
    await page.getByRole('button', { name: '随机组队' }).click();
    await page.waitForTimeout(150);
    await page.locator('[data-difficulty="normal"]').click().catch(() => {});
    await page.getByRole('button', { name: /就这样出发/ }).click();
    await page.waitForURL(/\/game\/?$/, { timeout: 20000 });
    await page.waitForTimeout(600);
    // 新开局的漫画开场会盖住界面，先跳过再采样
    await page.waitForSelector('[data-opening]', { timeout: 2500 }).catch(() => {});
    if (await page.locator('[data-opening]').count()) {
      await page.locator('[data-opening-skip]').click().catch(() => {});
      await page.waitForTimeout(400);
    }
    // 情境提示会盖住面板，测帧率时先标记为已看过
    await page.evaluate(() => {
      for (const key of ['psi.tip.dispatch.v1', 'psi.tip.night.v1', 'psi.tip.result.v1']) {
        window.localStorage.setItem(key, '1');
      }
    });
    // 新手教程会自动弹出，先跳过再采样，免得遮罩挡住滚动与点击
    await page.waitForSelector('[data-tutorial]', { timeout: 1500 }).catch(() => {});
    if (await page.locator('[data-tutorial]').count()) {
      await page.locator('[data-tutorial-skip]').click();
      await page.waitForTimeout(250);
    }
  });
  const gameFrames = await sampleFrames(page, 1200, () => scrollBy(page, 900));

  // 5) 推进若干天：行动 → 派遣 → 值夜，统计每次点击的主线程开销
  let daysSeen = 1;
  let dialogFrames = { frames: 0, avgGap: 0, maxGap: 0, dropped: 0, fps: 0 };
  await phase('推进 4 天（行动 / 派遣 / 值夜）', async () => {
    let steps = 0;
    while (steps < 90 && daysSeen < 5) {
      steps += 1;
      if (page.url().includes('/ending')) break;

      const moment = page.locator('[data-personal-moment]');
      if ((await moment.count()) > 0) {
        await clickMaybe(moment.locator('button').first());
        await page.waitForTimeout(260);
        continue;
      }

      const dialog = page.locator('.story-layer');
      if ((await dialog.count()) > 0) {
        if (dialogFrames.frames === 0) {
          dialogFrames = await sampleFrames(page, 700, async () => {
            await clickMaybe(dialog.locator('button.pixel-btn-primary').first());
          });
        } else {
          await clickMaybe(dialog.locator('button.pixel-btn-primary').first());
        }
        await page.waitForTimeout(420);
        continue;
      }

      const dispatch = page.locator('button:visible:not([disabled])', { hasText: '派出去' }).first();
      if ((await dispatch.count()) > 0) {
        await clickMaybe(dispatch);
        await page.waitForTimeout(380);
        continue;
      }

      const night = page.locator('button:visible:not([disabled])', { hasText: '睡过去' }).first();
      if ((await night.count()) > 0) {
        await clickMaybe(night);
        await page.waitForTimeout(380);
        const text = await page.locator('body').innerText();
        const match = text.match(/Day\s*(\d+)/);
        if (match) daysSeen = Number(match[1]);
        continue;
      }

      const route = page
        .locator('button:visible:not([disabled])', { hasText: /爬上高地，发出求救信号|砍树扎筏，自己划出去/ })
        .first();
      if ((await route.count()) > 0) {
        await clickMaybe(route);
        await page.waitForTimeout(380);
        continue;
      }

      const action = page.locator('[data-daily-actions] button:visible:not([disabled])').first();
      if ((await action.count()) > 0) {
        await clickMaybe(action);
        await page.waitForTimeout(340);
        continue;
      }

      const any = page.locator('button:visible:not([disabled])', { hasText: /体力 -|无消耗|查看结局/ }).first();
      if ((await any.count()) > 0) {
        await clickMaybe(any);
        await page.waitForTimeout(340);
        continue;
      }
      break;
    }
  });

  const runtime = await cdp.send('Runtime.getHeapUsage').catch(() => null);
  const heapMb = runtime ? Math.round((runtime.usedSize / 1048576) * 10) / 10 : null;
  const domNodes = await page.evaluate(() => document.getElementsByTagName('*').length);
  const overflowAfterPlay = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );

  // 6) 收录页
  await phase('结局收录页', async () => {
    await page.evaluate((base) => {
      window.location.href = `${base}/collection/`;
    }, BASE);
    await page.waitForTimeout(1600);
  });
  const collectionFrames = await sampleFrames(page, 1000, () => scrollBy(page, 700));

  const longtasks = await page.evaluate(() => (window.__vitals?.longtasks ?? []).map((item) => Math.round(item.duration)));
  const sorted = [...stepDurations].sort((left, right) => left - right);
  const p95 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)] : 0;

  await context.close();

  const totals = phases.reduce(
    (acc, item) => ({
      task: acc.task + item.task,
      script: acc.script + item.script,
      longtasks: acc.longtasks + item.longtasks,
      maxLong: Math.max(acc.maxLong, item.maxLong),
    }),
    { task: 0, script: 0, longtasks: 0, maxLong: 0 },
  );

  return {
    scenario,
    phases,
    nav,
    vitals,
    frames: {
      登录页滚动: loginFrames,
      主菜单滚动: menuFrames,
      选人页切换: crewFrames,
      游戏页滚动: gameFrames,
      结算弹窗: dialogFrames,
      收录页滚动: collectionFrames,
    },
    bytes: {
      total: bytesTotal,
      js: bytesByType.Script ?? 0,
      image: bytesByType.Image ?? 0,
      css: bytesByType.Stylesheet ?? 0,
      font: bytesByType.Font ?? 0,
      audio: bytesByType.Media ?? 0,
      other: bytesByType.Other ?? 0,
    },
    heapMb,
    domNodes,
    overflow: overflowLogin + overflowAfterPlay,
    longtasks: { count: longtasks.length, max: longtasks.length ? Math.max(...longtasks) : 0, all: longtasks },
    totals,
    stepP95: p95,
    stepMax: sorted.length ? sorted[sorted.length - 1] : 0,
    steps: stepDurations.length,
    daysSeen,
    consoleErrors,
  };
}

const mb = (bytes) => `${Math.round((bytes / 1048576) * 100) / 100}MB`;
const kb = (bytes) => `${Math.round(bytes / 1024)}KB`;

const browser = await chromium.launch();
const results = [];

// PERF_ONLY=desktop / mobile 可只跑一组，方便改完样式后快验
const picked = process.env.PERF_ONLY
  ? SCENARIOS.filter((item) => process.env.PERF_ONLY.split(',').includes(item.key))
  : SCENARIOS;

for (const scenario of picked) {
  console.log(`\n▶ ${scenario.label}`);
  const result = await runScenario(browser, scenario);
  results.push(result);

  console.log(`  首屏：TTFB ${result.nav?.firstByte ?? '?'}ms · DCL ${result.nav?.dcl ?? '?'}ms · load ${result.nav?.load ?? '?'}ms · LCP ${result.vitals.lcp}ms · CLS ${Math.round(result.vitals.cls * 1000) / 1000}`);
  console.log(`  传输：合计 ${mb(result.bytes.total)}（JS ${kb(result.bytes.js)} · 图片 ${mb(result.bytes.image)} · CSS ${kb(result.bytes.css)} · 音频 ${mb(result.bytes.audio)}）`);
  for (const item of result.phases) {
    console.log(`  · ${item.name}：${item.wall}ms ｜ 主线程任务 ${item.task}ms（脚本 ${item.script} / 布局 ${item.layout} / 样式 ${item.style}）｜ 长任务 ${item.longtasks} 次，最长 ${item.maxLong}ms ｜ 传输 ${kb(item.bytes)}`);
  }
  for (const [name, frame] of Object.entries(result.frames)) {
    console.log(`  帧率 ${name}：${frame.fps}fps，最大帧间隔 ${frame.maxGap}ms，掉帧(>50ms) ${frame.dropped}/${frame.frames}`);
  }
  console.log(`  点击：${result.steps} 次，p95 ${result.stepP95}ms / 最慢 ${result.stepMax}ms`);
  console.log(`  长任务总计 ${result.longtasks.count} 次，最长 ${result.longtasks.max}ms；主线程忙 ${result.totals.task}ms（脚本 ${result.totals.script}ms）`);
  console.log(`  内存：JS 堆 ${result.heapMb ?? '?'}MB · DOM ${result.domNodes} 节点 · 横向溢出 ${result.overflow}px · 游戏页第 ${result.daysSeen} 天`);
  if (process.env.PERF_DEBUG) {
    const top = [...bytesByUrl.entries()].sort((left, right) => right[1] - left[1]).slice(0, 8);
    for (const [url, size] of top) console.log(`  最大请求 ${kb(size)} ${url.replace(BASE, '')}`);
  }
  if (result.consoleErrors.length) console.log(`  控制台错误 ${result.consoleErrors.length} 条：${result.consoleErrors.slice(0, 3).join(' | ')}`);
}

await browser.close();

console.log('\n=== 判定 ===');
for (const result of results) {
  const worstFrame = Object.values(result.frames).reduce((worst, frame) => (frame.maxGap > worst.maxGap ? frame : worst), { maxGap: 0 });
  const verdicts = [
    ['最长帧间隔 ≤120ms', worstFrame.maxGap <= 120, `${worstFrame.maxGap}ms`],
    ['平均帧率 ≥50fps', Object.values(result.frames).every((frame) => frame.fps >= 50), Object.values(result.frames).map((frame) => frame.fps).join(' / ')],
    ['最长长任务 ≤250ms', result.longtasks.max <= 250, `${result.longtasks.max}ms`],
    ['点击 p95 ≤300ms', result.stepP95 <= 300, `${result.stepP95}ms`],
    ['LCP ≤2500ms', result.vitals.lcp <= 2500, `${result.vitals.lcp}ms`],
    ['JS 堆 ≤150MB', (result.heapMb ?? 0) <= 150, `${result.heapMb ?? '?'}MB`],
    ['无横向溢出', result.overflow <= 0, `${result.overflow}px`],
    ['0 控制台错误', result.consoleErrors.length === 0, `${result.consoleErrors.length} 条`],
  ];
  const failed = verdicts.filter(([, ok]) => !ok);
  console.log(`\n${failed.length ? 'FAIL' : 'PASS'} ${result.scenario.label}`);
  for (const [name, ok, detail] of verdicts) console.log(`  ${ok ? '✓' : '✗'} ${name}（${detail}）`);
}
