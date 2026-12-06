#!/usr/bin/env node
/**
 * tools/optimize-media.mjs
 * 零外部 npm/pip 依赖的全站媒体瘦身与图床打包工具（依赖本机 node + ffmpeg/ffprobe）。
 *
 * 用法：
 *   node tools/optimize-media.mjs           # 压缩图片与音频、更新清单、生成 media-upload-pack/
 *   node tools/optimize-media.mjs --no-pack # 仅原地优化，不复制 media-upload-pack/
 */
'use strict';

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ASSETS = path.join(ROOT, 'assets');
const PACK_DIR = path.join(ROOT, 'media-upload-pack', 'assets');
const CONCURRENCY = Math.max(2, Math.min(6, os.cpus().length - 1));
const SKIP_PACK = process.argv.includes('--no-pack');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function fileSize(p) {
  try { return fs.statSync(p).size; } catch { return 0; }
}

function dirTotalBytes(dir) {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += dirTotalBytes(full);
    else total += fileSize(full);
  }
  return total;
}

function fmtMB(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

function fmtKB(bytes) {
  return (bytes / 1024).toFixed(1) + ' KB';
}

async function runPool(items, worker, limit = CONCURRENCY) {
  const results = new Array(items.length);
  let cursor = 0;
  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  }
  const runners = Array.from({ length: Math.min(limit, items.length) }, () => next());
  await Promise.all(runners);
  return results;
}

async function ffprobe(file, selectStream, entries) {
  const { stdout } = await execFileAsync('ffprobe', [
    '-v', 'error',
    '-select_streams', selectStream,
    '-show_entries', entries,
    '-of', 'json',
    file,
  ], { windowsHide: true });
  return JSON.parse(stdout || '{}');
}

async function probeImageSize(file) {
  const info = await ffprobe(file, 'v:0', 'stream=width,height');
  const s = info.streams && info.streams[0];
  return s ? { w: Number(s.width) || 0, h: Number(s.height) || 0 } : { w: 0, h: 0 };
}

async function probeAudioBitrate(file) {
  const info = await ffprobe(file, 'a:0', 'stream=bit_rate');
  const s = info.streams && info.streams[0];
  return s ? Number(s.bit_rate) || 0 : 0;
}

async function toWebP(input, output, { vf = null, quality = 82 } = {}) {
  const tmp = output + '.tmp.webp';
  const args = ['-y', '-v', 'error', '-i', input];
  if (vf) args.push('-vf', vf);
  args.push('-frames:v', '1', '-c:v', 'libwebp', '-quality', String(quality), '-compression_level', '6', tmp);
  await execFileAsync('ffmpeg', args, { windowsHide: true });
  const size = fileSize(tmp);
  if (size <= 0) {
    try { fs.unlinkSync(tmp); } catch {}
    throw new Error('Empty WebP output for ' + input);
  }
  fs.renameSync(tmp, output);
  return size;
}

async function transcodeMp3(input, bitrateK = 160) {
  const tmp = input + '.tmp.mp3';
  await execFileAsync('ffmpeg', [
    '-y', '-v', 'error',
    '-i', input,
    '-map', '0:a:0',
    '-c:a', 'libmp3lame',
    '-b:a', `${bitrateK}k`,
    '-id3v2_version', '3',
    tmp,
  ], { windowsHide: true });
  const before = fileSize(input);
  const after = fileSize(tmp);
  if (after > 0 && after < before) {
    fs.renameSync(tmp, input);
    return { before, after, changed: true };
  }
  try { fs.unlinkSync(tmp); } catch {}
  return { before, after: before, changed: false };
}

function encodePathSegments(relPosix) {
  return relPosix.split('/').map((seg) => encodeURIComponent(seg)).join('/');
}

function galleryTitleOf(filename) {
  const stem = path.parse(filename).name;
  const cleaned = stem.replace(/^\d+_p\d+[-_ ]*/, '').trim();
  return cleaned || stem;
}

function workTitleOf(filename, titleMap) {
  if (titleMap[filename]) return titleMap[filename];
  const stem = path.parse(filename).name;
  for (const [k, v] of Object.entries(titleMap)) {
    if (path.parse(k).name === stem) return v;
  }
  return stem;
}

async function optimizeRootImages() {
  console.log('\n[1/6] Optimizing root images (hero, avatars, album cover)...');
  const heroSrc = fs.existsSync(path.join(ASSETS, 'hero.jpeg'))
    ? path.join(ASSETS, 'hero.jpeg')
    : path.join(ASSETS, 'hero.webp');
  if (fs.existsSync(heroSrc)) {
    const before = fileSize(heroSrc);
    const desktopOut = path.join(ASSETS, 'hero.webp');
    const mobileOut = path.join(ASSETS, 'hero-mobile.webp');
    const dSize = await toWebP(heroSrc, desktopOut, {
      vf: "scale='min(1920,iw)':'min(1920,ih)':force_original_aspect_ratio=decrease",
      quality: 82,
    });
    const mSize = await toWebP(heroSrc, mobileOut, {
      vf: "scale='min(960,iw)':'min(960,ih)':force_original_aspect_ratio=decrease",
      quality: 80,
    });
    if (heroSrc.endsWith('.jpeg') && dSize > 0 && mSize > 0) {
      fs.unlinkSync(heroSrc);
    }
    console.log(`  hero: ${fmtKB(before)} -> desktop ${fmtKB(dSize)} + mobile ${fmtKB(mSize)}`);
  }

  const singleTargets = [
    ['avatar-yunshangnanchen.jpg', 'avatar-yunshangnanchen.webp', 84],
    ['avatar-canfengplaeir.jpg', 'avatar-canfengplaeir.webp', 84],
    ['avatar-zeionl.png', 'avatar-zeionl.webp', 84],
    ['j_m_DVSP-0160.jpg', 'j_m_DVSP-0160.webp', 84],
  ];
  for (const [srcName, dstName, q] of singleTargets) {
    const src = path.join(ASSETS, srcName);
    const dst = path.join(ASSETS, dstName);
    if (!fs.existsSync(src)) continue;
    const before = fileSize(src);
    const after = await toWebP(src, dst, { quality: q });
    fs.unlinkSync(src);
    console.log(`  ${srcName} -> ${dstName}: ${fmtKB(before)} -> ${fmtKB(after)}`);
  }
}

async function optimizeWorks() {
  console.log('\n[2/6] Optimizing assets/works/ (full-res WebP, max 2048px) & regenerating assets/works-thumb/...');
  const worksDir = path.join(ASSETS, 'works');
  const thumbDir = path.join(ASSETS, 'works-thumb');
  const titlesPath = path.join(ROOT, 'tools', 'works-titles.json');
  const worksListPath = path.join(ROOT, 'js', 'works-list.js');
  ensureDir(thumbDir);

  let titleMap = {};
  try { titleMap = JSON.parse(fs.readFileSync(titlesPath, 'utf8')); } catch {}

  const rawFiles = fs.readdirSync(worksDir)
    .filter((f) => /\.(jpe?g|png|webp|avif)$/i.test(f))
    .sort();

  const beforeFull = dirTotalBytes(worksDir);
  const beforeThumb = dirTotalBytes(thumbDir);

  const processed = await runPool(rawFiles, async (file) => {
    const src = path.join(worksDir, file);
    const stem = path.parse(file).name;
    const dstName = stem + '.webp';
    const dst = path.join(worksDir, dstName);
    const origSize = await probeImageSize(src);

    if (!file.toLowerCase().endsWith('.webp')) {
      await toWebP(src, dst, {
        vf: "scale='min(2048,iw)':'min(2048,ih)':force_original_aspect_ratio=decrease",
        quality: 82,
      });
      fs.unlinkSync(src);
    }
    const finalSize = await probeImageSize(dst);
    return {
      fullName: dstName,
      w: finalSize.w || origSize.w,
      h: finalSize.h || origSize.h,
      t: workTitleOf(file, titleMap),
    };
  });

  processed.sort((a, b) => a.fullName.localeCompare(b.fullName));

  // Rebuild works-thumb as .webp and clean old .jpg thumbnails
  const keepThumbs = new Set();
  const listOut = await runPool(processed, async (item, idx) => {
    const thumbName = `w${String(idx + 1).padStart(2, '0')}.webp`;
    keepThumbs.add(thumbName);
    const fullPath = path.join(worksDir, item.fullName);
    const thumbPath = path.join(thumbDir, thumbName);
    await toWebP(fullPath, thumbPath, {
      vf: "scale='min(480,iw)':-1",
      quality: 78,
    });
    return {
      f: thumbName,
      full: encodeURIComponent(item.fullName),
      w: item.w,
      h: item.h,
      t: item.t,
    };
  });

  for (const existing of fs.readdirSync(thumbDir)) {
    if (!keepThumbs.has(existing)) {
      fs.unlinkSync(path.join(thumbDir, existing));
    }
  }

  // Update tools/works-titles.json keys to .webp
  const nextTitleMap = {};
  for (const item of processed) {
    nextTitleMap[item.fullName] = item.t;
  }
  fs.writeFileSync(titlesPath, JSON.stringify(nextTitleMap, null, 2) + '\n', 'utf8');

  // Regenerate js/works-list.js
  const worksJs = [
    '/* 由 tools/optimize-media.mjs 生成，请勿手改。',
    '   字段：f=缩略图文件名(WebP)，full=高清大图文件名(WebP)，w/h=尺寸，t=标题 */',
    'window.NCJ_WORKS = ' + JSON.stringify(listOut) + ';',
    '',
  ].join('\n');
  fs.writeFileSync(worksListPath, worksJs, 'utf8');

  console.log(`  works/:       ${fmtMB(beforeFull)} -> ${fmtMB(dirTotalBytes(worksDir))} (${processed.length} files)`);
  console.log(`  works-thumb/: ${fmtMB(beforeThumb)} -> ${fmtMB(dirTotalBytes(thumbDir))} (${listOut.length} files)`);
}

async function optimizeCovers() {
  console.log('\n[3/6] Optimizing assets/covers/ (320px WebP)...');
  const coversDir = path.join(ASSETS, 'covers');
  const before = dirTotalBytes(coversDir);
  const files = fs.readdirSync(coversDir)
    .filter((f) => /\.(jpe?g|png)$/i.test(f))
    .sort();

  await runPool(files, async (file) => {
    const src = path.join(coversDir, file);
    const dst = path.join(coversDir, path.parse(file).name + '.webp');
    await toWebP(src, dst, { quality: 78 });
    fs.unlinkSync(src);
  });

  console.log(`  covers/: ${fmtMB(before)} -> ${fmtMB(dirTotalBytes(coversDir))} (${files.length} converted)`);
}

async function optimizeGallery() {
  console.log('\n[4/6] Generating assets/gallery-thumb/ (440px WebP strips) & updating js/gallery-list.js...');
  const galDir = path.join(ASSETS, 'gallery');
  const thumbDir = path.join(ASSETS, 'gallery-thumb');
  const galListPath = path.join(ROOT, 'js', 'gallery-list.js');
  ensureDir(thumbDir);

  const names = fs.readdirSync(galDir)
    .filter((n) => /\.(avif|webp|png|jpe?g)$/i.test(n))
    .sort((a, b) => {
      const ha = crypto.createHash('md5').update(a, 'utf8').digest('hex');
      const hb = crypto.createHash('md5').update(b, 'utf8').digest('hex');
      return ha.localeCompare(hb);
    });

  const keepThumbs = new Set();
  const entries = await runPool(names, async (name, idx) => {
    const src = path.join(galDir, name);
    const thumbName = `g${String(idx + 1).padStart(3, '0')}.webp`;
    keepThumbs.add(thumbName);
    const thumbPath = path.join(thumbDir, thumbName);
    const dim = await probeImageSize(src);
    await toWebP(src, thumbPath, {
      vf: "scale='min(iw,800)':'min(ih,440)':force_original_aspect_ratio=decrease",
      quality: 78,
    });
    return {
      s: `assets/gallery-thumb/${thumbName}`,
      full: encodePathSegments(`assets/gallery/${name}`),
      w: dim.w,
      h: dim.h,
      t: galleryTitleOf(name),
    };
  });

  for (const existing of fs.readdirSync(thumbDir)) {
    if (!keepThumbs.has(existing)) {
      fs.unlinkSync(path.join(thumbDir, existing));
    }
  }

  const galJs = [
    '/* 由 tools/optimize-media.mjs 生成，请勿手改。',
    '   字段：s=滚动条缩略图(WebP)，full=灯箱高清原图(AVIF)，w/h=原始尺寸，t=作品名 */',
    'window.GALLERY = ' + JSON.stringify(entries) + ';',
    '',
  ].join('\n');
  fs.writeFileSync(galListPath, galJs, 'utf8');

  console.log(`  gallery/ (full AVIF kept for lightbox): ${fmtMB(dirTotalBytes(galDir))} (${names.length} files)`);
  console.log(`  gallery-thumb/ (strip WebP generated):  ${fmtMB(dirTotalBytes(thumbDir))} (${entries.length} files)`);
}

async function optimizeAudio() {
  console.log('\n[5/6] Optimizing assets/audio/ (transcoding 320kbps MP3 -> 160kbps MP3, stripping embedded art)...');
  const audioDir = path.join(ASSETS, 'audio');
  const before = dirTotalBytes(audioDir);
  const files = fs.readdirSync(audioDir)
    .filter((f) => /\.mp3$/i.test(f))
    .sort();

  const summary = await runPool(files, async (file) => {
    const full = path.join(audioDir, file);
    const br = await probeAudioBitrate(full);
    if (br > 0 && br <= 170000) {
      return { file, skipped: true, before: fileSize(full), after: fileSize(full), br };
    }
    const res = await transcodeMp3(full, 160);
    return { file, skipped: false, ...res, br };
  }, Math.min(4, CONCURRENCY));

  for (const r of summary) {
    if (r.skipped) {
      console.log(`  [skip] ${r.file}: already ${Math.round(r.br / 1000)}kbps (${fmtMB(r.before)})`);
    } else {
      console.log(`  [ok]   ${r.file}: ${Math.round(r.br / 1000)}kbps -> 160kbps (${fmtMB(r.before)} -> ${fmtMB(r.after)})`);
    }
  }
  console.log(`  audio/: ${fmtMB(before)} -> ${fmtMB(dirTotalBytes(audioDir))}`);
}

function copyRecursive(src, dst) {
  ensureDir(dst);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyRecursive(s, d);
    else fs.copyFileSync(s, d);
  }
}

function buildUploadPack() {
  if (SKIP_PACK) {
    console.log('\n[6/6] Skipping media-upload-pack (--no-pack).');
    return;
  }
  console.log('\n[6/6] Packing media-upload-pack/ for external CDN / object storage upload...');
  fs.rmSync(path.join(ROOT, 'media-upload-pack'), { recursive: true, force: true });
  copyRecursive(ASSETS, PACK_DIR);
  console.log(`  media-upload-pack/assets/: ${fmtMB(dirTotalBytes(PACK_DIR))} ready for upload`);
}

async function main() {
  const startTotal = dirTotalBytes(ASSETS);
  console.log(`Starting media optimization (concurrency=${CONCURRENCY}). Initial assets/ size: ${fmtMB(startTotal)}`);

  await optimizeRootImages();
  await optimizeWorks();
  await optimizeCovers();
  await optimizeGallery();
  await optimizeAudio();
  buildUploadPack();

  const endTotal = dirTotalBytes(ASSETS);
  const saved = startTotal - endTotal;
  const pct = ((saved / startTotal) * 100).toFixed(1);
  console.log('\n=== Optimization Complete ===');
  console.log(`  Before: ${fmtMB(startTotal)}`);
  console.log(`  After:  ${fmtMB(endTotal)}`);
  console.log(`  Saved:  ${fmtMB(saved)} (${pct}%)`);
}

main().catch((err) => {
  console.error('Optimization failed:', err);
  process.exit(1);
});
