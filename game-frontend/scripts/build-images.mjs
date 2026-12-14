/**
 * 图片资源构建：把 public/images 下的 PNG 转成按用途分档的 WebP。
 *
 * 为什么需要：原始 PNG 是按「接近原画尺寸」存的，单张 3–5MB。静态站点（GitHub Pages）
 * 上用户要真下载这些字节，手机走 4G 时首屏会被拖到几十秒。这些图在界面里最大也就
 * 显示到 700–1400px 宽，按展示尺寸出图 + WebP 编码后体积能降到原来的 1/8 左右。
 *
 * 产物（PNG 源文件保留，随时可重跑）：
 *   images/bg/<name>.webp             1920px 宽，q80   —— 全屏背景
 *   images/illust/<name>.webp         1400px 宽，q80   —— 结算弹窗 / 结局页插图
 *   images/illust/<name>-thumb.webp    640px 宽，q76   —— 收录页卡片缩略图
 *   images/comic/<id>.webp            1400px 宽，q78   —— 漫画过场的分镜（一格一张）
 *   images/characters/<id>.webp        1024px 内，q88  —— 人物立绘（保留透明）
 *   images/characters/<id>-bust.webp    360px 内，q88  —— 头像（保留透明）
 *
 * 用法：node scripts/build-images.mjs [--force]
 *   --force 即使产物比源文件新也重新生成
 */
import { readdir, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve('public/images');
const force = process.argv.includes('--force');

const JOBS = [
  { dir: 'bg', suffix: '', width: 1920, quality: 80 },
  { dir: 'illust', suffix: '', width: 1400, quality: 80 },
  { dir: 'illust', suffix: '-thumb', width: 640, quality: 76 },
  // 漫画分镜：一格一张，最大显示到 900px 宽左右
  { dir: 'comic', suffix: '', width: 1100, quality: 72, kernel: 'nearest' },
  { dir: 'characters', suffix: '', width: 1024, quality: 88 },
  { dir: 'characters', suffix: '-bust', width: 360, quality: 88 },
];

const isBust = (file) => file.endsWith('-bust.png');
const kb = (bytes) => `${Math.round(bytes / 1024)}KB`;

let totalBefore = 0;
let totalAfter = 0;
let written = 0;

for (const job of JOBS) {
  const dirPath = path.join(ROOT, job.dir);
  if (!existsSync(dirPath)) continue;
  const files = (await readdir(dirPath)).filter((file) => file.endsWith('.png')).sort();

  for (const file of files) {
    // characters 目录里 <id>.png 与 <id>-bust.png 是两套档位，避免互相覆盖
    if (job.suffix === '' && job.dir === 'characters' && isBust(file)) continue;
    if (job.suffix === '-bust' && !isBust(file)) continue;

    const source = path.join(dirPath, file);
    const stem = file.replace(/\.png$/, '').replace(/-bust$/, '');
    const target = path.join(dirPath, `${stem}${job.suffix}.webp`);
    const sourceStat = await stat(source);
    totalBefore += sourceStat.size;

    if (!force && existsSync(target) && (await stat(target)).mtimeMs >= sourceStat.mtimeMs) {
      totalAfter += (await stat(target)).size;
      continue;
    }

    // comic 的源图是 320×200，要放大：用最近邻保住像素颗粒
    const pipeline = sharp(source).resize({
      width: job.width,
      withoutEnlargement: !job.kernel,
      kernel: job.kernel,
    });
    const buffer = await pipeline.webp({ quality: job.quality, alphaQuality: 90, effort: 6 }).toBuffer();
    await writeFile(target, buffer);
    totalAfter += buffer.length;
    written += 1;
    console.log(`  ${path.relative(ROOT, target)}  ${kb(sourceStat.size)} → ${kb(buffer.length)}`);
  }
}

console.log(
  `\n生成 ${written} 个文件；本次统计 ${kb(totalBefore)} → ${kb(totalAfter)}（${Math.round((1 - totalAfter / totalBefore) * 100)}% 减少）`,
);
