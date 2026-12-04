/**
 * Downloads the CC0 Poly Haven models used by the synthetic accuracy benchmark into
 * eval/synthetic/models/ (gitignored) and writes eval/synthetic/sources.csv.
 * Run: npx tsx scripts/fetch_models.ts
 */
import { mkdirSync, writeFileSync, existsSync } from 'fs';
import path from 'path';

export const MODEL_IDS: Record<string, string> = {
  ArmChair_01: 'armchair', GreenChair_01: 'armchair', Sofa_01: 'sofa', Ottoman_01: 'ottoman',
  dining_chair_02: 'chair', mid_century_lounge_chair: 'armchair', plastic_monobloc_chair_01: 'chair',
  painted_wooden_stool: 'stool', CoffeeTable_01: 'table', ClassicNightstand_01: 'cabinet',
  ClassicConsole_01: 'table', side_table_01: 'table', round_wooden_table_02: 'table', dining_table: 'table',
  metal_office_desk: 'desk', SchoolDesk_01: 'desk', Shelf_01: 'shelf', drawer_cabinet: 'cabinet',
  painted_wooden_cabinet: 'cabinet', painted_wooden_shelves: 'shelf', modern_wooden_cabinet: 'cabinet',
  old_bed_frame: 'bed', Television_01: 'electronics', electric_stove: 'appliance', cardboard_box_01: 'box',
  plastic_container: 'box', ornate_mirror_01: 'mirror', desk_lamp_arm_01: 'lamp', GothicCommode_01: 'cabinet',
  painted_wooden_nightstand: 'cabinet',
};

const UA = { 'User-Agent': 'vanpack-eval/1.0' };
const OUT = 'eval/synthetic/models';

async function getJson(url: string) {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

async function download(url: string, dest: string) {
  if (existsSync(dest)) return;
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  mkdirSync(path.dirname(dest), { recursive: true });
  writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
}

async function main() {
  const assets = await getJson('https://api.polyhaven.com/assets?t=models');
  const rows = ['model_id,name,item_type,source_url,licence,authors,published_dims_mm'];
  for (const [id, type] of Object.entries(MODEL_IDS)) {
    const a = assets[id];
    if (!a) { console.warn('missing', id); continue; }
    const files = await getJson(`https://api.polyhaven.com/files/${id}`);
    const g = files.gltf?.['1k']?.gltf;
    if (!g) { console.warn('no 1k gltf', id); continue; }
    const dir = path.join(OUT, id);
    // Only write inside this model's folder, whatever paths the listing contains.
    const safe = (rel: string) => {
      const p = path.resolve(dir, rel);
      if (!p.startsWith(path.resolve(dir) + path.sep)) throw new Error(`unsafe path ${rel}`);
      return p;
    };
    await download(g.url, safe(path.basename(new URL(g.url).pathname)));
    for (const [rel, f] of Object.entries<any>(g.include || {})) await download(f.url, safe(rel));
    const authors = Object.keys(a.authors || {}).join(' & ');
    const dims = (a.dimensions || []).map((d: number) => Math.round(d)).join('x');
    rows.push([id, `"${a.name}"`, type, `https://polyhaven.com/a/${id}`, 'CC0', `"${authors}"`, dims].join(','));
    console.log('ok', id);
  }
  writeFileSync('eval/synthetic/sources.csv', rows.join('\n') + '\n');
}

if (process.argv[1]?.endsWith('fetch_models.ts')) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
