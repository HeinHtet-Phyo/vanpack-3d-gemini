/**
 * Renders each CC0 Poly Haven model in a simple room next to a standard UK door (76 × 198 cm)
 * with Three.js in headless Chromium (Playwright). 2–3 photos per item with different camera
 * angles, lighting and yaw. True sizes come from each model's bounding box.
 *
 * Output: eval/synthetic/images/*.jpg and eval/synthetic/items.csv
 * Run: npx tsx scripts/fetch_models.ts && npx tsx scripts/render_scenes.ts
 */
import http from 'http';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'fs';
import path from 'path';
import { chromium } from 'playwright';
import { MODEL_IDS } from './fetch_models';
import { mulberry32 } from './moveGenerator';

const ROOT = process.cwd();
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.jpg': 'image/jpeg', '.png': 'image/png' };
const ALLOWED = ['/scripts/render/', '/node_modules/three/', '/eval/synthetic/models/'];

function serve(): Promise<{ url: string; close: () => void }> {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url!, 'http://x').pathname);
    const file = path.resolve(ROOT, '.' + p);
    if (!ALLOWED.some((a) => p.startsWith(a)) || !file.startsWith(ROOT) || !existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    const { port } = server.address() as any;
    resolve({ url: `http://127.0.0.1:${port}`, close: () => server.close() });
  }));
}

/** Published Poly Haven dimensions (mm) from sources.csv, for the scale check. */
function publishedDims(): Record<string, number[]> {
  const rows = readFileSync('eval/synthetic/sources.csv', 'utf8').trim().split('\n').slice(1);
  return Object.fromEntries(rows.map((r) => { const c = r.split(','); return [c[0], c[c.length - 1].split('x').map(Number)]; }));
}

const SHOTS: { camera: string; lighting: string }[] = [
  { camera: 'front', lighting: 'daylight' },
  { camera: 'left34', lighting: 'warm' },
  { camera: 'right34', lighting: 'overcast' },
];

async function main() {
  const { url, close } = await serve();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 960 } });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(`${url}/scripts/render/scene.html`);
  await page.waitForFunction('window.sceneReady === true');

  mkdirSync('eval/synthetic/images', { recursive: true });
  const pub = publishedDims();
  const rand = mulberry32(7);
  const rows = ['image,model_id,item_type,true_width_cm,true_depth_cm,true_height_cm,camera,lighting,yaw_deg,item_box_2d,door_box_2d'];
  const dropped: string[] = [];

  const ids = Object.keys(MODEL_IDS);
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const dir = `eval/synthetic/models/${id}`;
    const gltf = readdirSync(dir).find((f) => f.endsWith('.gltf'))!;
    const nShots = i % 2 === 0 ? 3 : 2; // 30 items → 75 photos
    for (let s = 0; s < nShots; s++) {
      const shot = SHOTS[(s + i) % SHOTS.length];
      const yawDeg = Math.round((rand() - 0.5) * 50);
      const r: any = await page.evaluate((args) => (window as any).renderScene(args), {
        modelUrl: `/${dir}/${gltf}`, yawDeg, camera: shot.camera, lighting: shot.lighting, seed: i * 10 + s,
      });
      const dims = [r.trueDims.width_cm, r.trueDims.depth_cm, r.trueDims.height_cm].map((d: number) => Math.round(d * 10) / 10);
      if (s === 0) {
        // Scale check: bounding box must match Poly Haven's published size within 3%.
        const ours = [...dims].sort((a, b) => a - b);
        const theirs = [...(pub[id] || [])].map((mm) => mm / 10).sort((a, b) => a - b);
        const worst = Math.max(...ours.map((d, k) => Math.abs(d - theirs[k]) / theirs[k]));
        console.log(id.padEnd(28), 'bbox cm', dims.join(' × '), '| published', theirs.join('/'), '| diff', (worst * 100).toFixed(1) + '%');
        if (!(worst < 0.03)) { dropped.push(`${id}: bbox differs from published size by ${(worst * 100).toFixed(0)}%`); break; }
      }
      if (!r.itemVisible || !r.doorVisible) { console.warn('  framing problem, skipping shot', id, shot.camera); continue; }
      const file = `${id}__${shot.camera}_${shot.lighting}.jpg`;
      await page.locator('canvas').screenshot({ path: `eval/synthetic/images/${file}`, type: 'jpeg', quality: 85 });
      rows.push([file, id, MODEL_IDS[id], ...dims, shot.camera, shot.lighting, yawDeg, `"${r.itemBox2d.join(' ')}"`, `"${r.doorBox2d.join(' ')}"`].join(','));
    }
  }
  writeFileSync('eval/synthetic/items.csv', rows.join('\n') + '\n');
  if (dropped.length) writeFileSync('eval/synthetic/dropped.txt', dropped.join('\n') + '\n');
  console.log(`\n${rows.length - 1} images; dropped: ${dropped.length ? dropped.join('; ') : 'none'}`);
  await browser.close();
  close();
}

main().catch((e) => { console.error(e); process.exit(1); });
