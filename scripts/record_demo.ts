/**
 * Records the demo flow as a real browser video with Playwright, then converts it to
 * docs/demo.gif with ffmpeg (palette-optimised, ~20 s, < 5 MB).
 * Run: BASE_URL=https://your-live-site npx tsx scripts/record_demo.ts
 */
import { chromium } from 'playwright';
import { execFileSync } from 'child_process';
import { mkdirSync, readdirSync, statSync, rmSync } from 'fs';
import path from 'path';

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4173';
const OUT_DIR = 'test-results/demo-video';
const GIF = process.env.GIF_OUT || 'docs/demo.gif';

async function main() {
  rmSync(OUT_DIR, { recursive: true, force: true });
  mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: OUT_DIR, size: { width: 1280, height: 800 } } });
  const page = await ctx.newPage();
  const t0 = Date.now();
  const mark = (label: string) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s ${label}`);

  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: /WHICH VAN DO YOU NEED/ }).waitFor();
  mark('home');
  await page.waitForTimeout(1800);
  await page.getByRole('button', { name: /TRY A DEMO MOVE/ }).click();
  await page.waitForTimeout(900);
  await page.getByRole('button', { name: /Studio Move \(15 items\)/ }).click();
  await page.getByText(/BOOK THE MEDIUM VAN/).waitFor();
  await page.evaluate(() => window.scrollTo({ top: 0 }));
  mark('answer');
  await page.waitForTimeout(3200);
  // Fleet comparison: Small fails, Medium recommended
  await page.getByText(/ALL 10 VANS COMPARED/).evaluate((el) => {
    el.scrollIntoView({ block: 'start' });
    window.scrollBy(0, -170); // clear the sticky header
  });
  await page.waitForTimeout(2800);
  // 3D van: reset to pavement and play the loading animation
  const canvas = page.locator('canvas').first();
  await canvas.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.getByRole('button', { name: /Reset to Pavement/i }).click();
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: /Play Loading/i }).click();
  mark('loading');
  await page.getByText('LOADED: 15 / 15').waitFor({ timeout: 90_000 });
  mark('loaded');
  await page.waitForTimeout(1500);
  // Dispatcher's note with code number check
  await page.getByText('FIGURES CHECKED ✓').scrollIntoViewIfNeeded();
  await page.waitForTimeout(2500);
  mark('end');
  await ctx.close();
  await browser.close();

  const video = readdirSync(OUT_DIR).find((f) => f.endsWith('.webm'))!;
  const src = path.join(OUT_DIR, video);
  // Trim the blank first frames, 12 fps, 800 px wide, shared palette for small size.
  const vf = 'fps=12,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle';
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '0.8', '-i', src, '-vf', vf, GIF]);
  console.log(`${GIF}: ${(statSync(GIF).size / 1024 / 1024).toFixed(2)} MB from ${src}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
