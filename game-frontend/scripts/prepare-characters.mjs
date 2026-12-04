/**
 * 人物立绘处理：把原始 JPG（背景为烘焙进图片的灰白棋盘格）转成
 * 透明背景 PNG，裁掉多余空白后按高度缩放，输出到 public/images/characters/。
 *
 * 用法：node scripts/prepare-characters.mjs <src.jpg> <outName>
 *   例：node scripts/prepare-characters.mjs ../../naiva.jpg naiva
 *
 * 做法：从四边向内做泛洪，把「亮度高 + 低彩度」的像素判为背景并置透明；
 * 再把紧贴背景的一圈亮边吃掉，避免深色面板上出现白边光晕。
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const OUT_DIR = path.resolve('public/images/characters');
const TARGET_HEIGHT = 900;

function isBackgroundLike(r, g, b, min = 200, chroma = 14) {
  const max = Math.max(r, g, b);
  const low = Math.min(r, g, b);
  return low >= min && max - low <= chroma;
}

async function processOne(src, name) {
  const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels } = info;
  const idx = (x, y) => (y * w + x) * channels;

  const bg = new Uint8Array(w * h);
  const stack = [];

  // 四边所有「背景色」像素作为种子
  for (let x = 0; x < w; x += 1) {
    for (const y of [0, h - 1]) {
      const i = idx(x, y);
      if (isBackgroundLike(data[i], data[i + 1], data[i + 2])) {
        bg[y * w + x] = 1;
        stack.push(y * w + x);
      }
    }
  }
  for (let y = 0; y < h; y += 1) {
    for (const x of [0, w - 1]) {
      const i = idx(x, y);
      if (isBackgroundLike(data[i], data[i + 1], data[i + 2]) && !bg[y * w + x]) {
        bg[y * w + x] = 1;
        stack.push(y * w + x);
      }
    }
  }

  // 8 邻域泛洪
  while (stack.length) {
    const p = stack.pop();
    const px = p % w;
    const py = (p - px) / w;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const nx = px + dx;
        const ny = py + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const np = ny * w + nx;
        if (bg[np]) continue;
        const i = idx(nx, ny);
        if (isBackgroundLike(data[i], data[i + 1], data[i + 2])) {
          bg[np] = 1;
          stack.push(np);
        }
      }
    }
  }

  // 去掉紧贴背景的一圈浅色边（抗锯齿残留），避免白晕
  const edge = [];
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const p = y * w + x;
      if (bg[p]) continue;
      let touching = false;
      for (let dy = -1; dy <= 1 && !touching; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          if (bg[(y + dy) * w + (x + dx)]) {
            touching = true;
            break;
          }
        }
      }
      if (!touching) continue;
      const i = idx(x, y);
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      // 只有很浅、几乎无彩色的边缘才吃掉，主体颜色不受影响
      if (isBackgroundLike(r, g, b, 190, 30)) edge.push(p);
    }
  }
  for (const p of edge) bg[p] = 1;

  for (let p = 0; p < w * h; p += 1) {
    if (bg[p]) data[p * channels + 3] = 0;
  }

  // 清掉孤立的小碎块（右下角的浅灰水印字会被切成这种小块）
  const label = new Int32Array(w * h).fill(-1);
  const MIN_AREA = 1200;
  for (let start = 0; start < w * h; start += 1) {
    if (bg[start] || label[start] !== -1) continue;
    const comp = [start];
    label[start] = start;
    for (let k = 0; k < comp.length; k += 1) {
      const p = comp[k];
      const px = p % w;
      const py = (p - px) / w;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = px + dx;
          const ny = py + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const np = ny * w + nx;
          if (bg[np] || label[np] !== -1) continue;
          label[np] = start;
          comp.push(np);
        }
      }
    }
    if (comp.length < MIN_AREA) {
      for (const p of comp) {
        bg[p] = 1;
        data[p * channels + 3] = 0;
      }
    }
  }

  // 计算不透明区域包围盒
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = idx(x, y);
      if (data[i + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (minX > maxX) throw new Error(`${name}: 没有检测到主体，抠图失败`);

  const boxW = maxX - minX + 1;
  const boxH = maxY - minY + 1;

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const out = path.join(OUT_DIR, `${name}.png`);
  await sharp(Buffer.from(data), { raw: { width: w, height: h, channels } })
    .extract({ left: minX, top: minY, width: boxW, height: boxH })
    .resize({ height: TARGET_HEIGHT, fit: 'inside', kernel: 'lanczos3' })
    .extend({ top: 6, bottom: 10, left: 6, right: 6, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9, palette: false })
    .toFile(out);

  const meta = await sharp(out).metadata();
  console.log(`${name}: ${w}x${h} -> ${meta.width}x${meta.height}  ${(fs.statSync(out).size / 1024).toFixed(0)}KB`);

  // 再出一张头部特写，给小尺寸头像用（列表/状态栏里比裁肚子好看）
  const fw = meta.width;
  const fh = meta.height;
  const { data: fdata, info: finfo } = await sharp(out).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const topRow = (() => {
    for (let y = 0; y < fh; y += 1) {
      for (let x = 0; x < fw; x += 1) {
        if (fdata[(y * fw + x) * finfo.channels + 3] > 40) return y;
      }
    }
    return 0;
  })();
  // 头部区域：最上面一小段高度内取横向范围，用它定特写的中心
  const headBand = Math.max(16, Math.round(fh * 0.03));
  let hMin = fw;
  let hMax = 0;
  for (let y = topRow; y < Math.min(fh, topRow + headBand); y += 1) {
    for (let x = 0; x < fw; x += 1) {
      if (fdata[(y * fw + x) * finfo.channels + 3] > 40) {
        if (x < hMin) hMin = x;
        if (x > hMax) hMax = x;
      }
    }
  }
  const cx = (hMin + hMax) / 2;
  // 三张图统一到同一高度，所以按图高比例取景最稳定：约 1/3 图高 = 头 + 一点肩
  const side = Math.round(Math.min(fw, fh, fh * 0.45));
  const bustTop = Math.max(0, Math.min(fh - side, topRow - Math.round(side * 0.01)));
  const bustLeft = Math.max(0, Math.min(fw - side, Math.round(cx - side / 2)));

  const bustOut = path.join(OUT_DIR, `${name}-bust.png`);
  await sharp(out)
    .extract({ left: bustLeft, top: bustTop, width: side, height: side })
    .resize({ width: 256, height: 256 })
    .png({ compressionLevel: 9 })
    .toFile(bustOut);
  console.log(`  bust: ${side}px @(${bustLeft},${bustTop}) -> 256x256`);
}

const [src, name] = process.argv.slice(2);
if (!src || !name) {
  console.error('用法: node scripts/prepare-characters.mjs <src.jpg> <outName>');
  process.exit(1);
}
await processOne(src, name);
