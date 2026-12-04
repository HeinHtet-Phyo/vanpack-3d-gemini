/**
 * Seeded random UK house moves (studio → 3-bed) for the packer benchmark.
 * Item sizes are typical UK retail sizes with ±10% jitter; quantities scale with move size.
 * Volumes (net item volume, seed 42) are checked against published UK removal guides in
 * docs/assumptions.md: guides quote the van space a move needs (items + packing loss) for fully
 * furnished homes, so these net volumes are deliberately below them, especially for London renters
 * moving out of furnished flats.
 */
import { InventoryItem, ItemCategory } from '../src/types';

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Spec = {
  name: string;
  category: ItemCategory;
  w: number; d: number; h: number; kg: number;
  fragile?: boolean; stack?: boolean; rotate?: boolean;
};

const CATALOGUE: Record<string, Spec> = {
  singleMattress: { name: 'Single Mattress', category: 'Furniture', w: 90, d: 190, h: 20, kg: 20, stack: false },
  doubleMattress: { name: 'Double Mattress', category: 'Furniture', w: 135, d: 190, h: 25, kg: 30, stack: false },
  kingMattress: { name: 'King Mattress', category: 'Furniture', w: 150, d: 200, h: 28, kg: 38, stack: false },
  bedFrame: { name: 'Bed Frame (Flat-packed)', category: 'Furniture', w: 200, d: 35, h: 20, kg: 28 },
  sofa2: { name: '2-Seat Sofa', category: 'Furniture', w: 155, d: 88, h: 85, kg: 45, stack: false },
  sofa3: { name: '3-Seat Sofa', category: 'Furniture', w: 205, d: 92, h: 88, kg: 60, stack: false },
  armchair: { name: 'Armchair', category: 'Furniture', w: 85, d: 85, h: 90, kg: 25, stack: false },
  desk: { name: 'Desk', category: 'Furniture', w: 120, d: 60, h: 75, kg: 22 },
  officeChair: { name: 'Office Chair', category: 'Furniture', w: 65, d: 65, h: 100, kg: 14, stack: false, rotate: false },
  diningTable: { name: 'Dining Table', category: 'Furniture', w: 150, d: 90, h: 75, kg: 35 },
  diningChair: { name: 'Dining Chair', category: 'Furniture', w: 45, d: 50, h: 90, kg: 6, stack: false },
  wardrobe: { name: 'Wardrobe', category: 'Furniture', w: 100, d: 60, h: 190, kg: 70 },
  drawers: { name: 'Chest of Drawers', category: 'Furniture', w: 80, d: 45, h: 90, kg: 35 },
  bookshelf: { name: 'Bookshelf', category: 'Furniture', w: 80, d: 30, h: 180, kg: 30 },
  bedside: { name: 'Bedside Table', category: 'Furniture', w: 45, d: 40, h: 55, kg: 10 },
  tv: { name: '50" TV', category: 'Electronics', w: 115, d: 15, h: 72, kg: 12, fragile: true, stack: false, rotate: false },
  monitor: { name: 'Monitor', category: 'Electronics', w: 60, d: 20, h: 45, kg: 5, fragile: true, stack: false },
  fridge: { name: 'Fridge-Freezer', category: 'Appliances', w: 60, d: 65, h: 175, kg: 60, stack: false, rotate: false },
  washer: { name: 'Washing Machine', category: 'Appliances', w: 60, d: 60, h: 85, kg: 70, rotate: false },
  mediumBox: { name: 'Medium Box', category: 'Boxes', w: 45, d: 35, h: 35, kg: 12 },
  largeBox: { name: 'Large Box', category: 'Boxes', w: 55, d: 45, h: 45, kg: 18 },
  suitcase: { name: 'Suitcase', category: 'Luggage', w: 75, d: 50, h: 30, kg: 18 },
  lamp: { name: 'Floor Lamp', category: 'Misc', w: 35, d: 35, h: 160, kg: 5, fragile: true, stack: false },
  plant: { name: 'Plant', category: 'Misc', w: 40, d: 40, h: 80, kg: 8, fragile: true, stack: false, rotate: false },
  bike: { name: 'Bicycle', category: 'Misc', w: 175, d: 60, h: 105, kg: 14, stack: false },
};

export type MoveSize = 'studio' | '1-bed' | '2-bed' | '3-bed';

/** [catalogue key, min qty, max qty] per move size. */
const RECIPES: Record<MoveSize, [string, number, number][]> = {
  studio: [
    ['singleMattress', 0, 1], ['doubleMattress', 0, 1], ['bedFrame', 1, 1], ['desk', 0, 1], ['officeChair', 0, 1],
    ['armchair', 0, 1], ['drawers', 0, 1], ['bookshelf', 0, 1],
    ['mediumBox', 8, 15], ['largeBox', 2, 4], ['suitcase', 1, 2], ['monitor', 0, 1], ['plant', 0, 1], ['lamp', 0, 1],
  ],
  '1-bed': [
    ['doubleMattress', 1, 1], ['bedFrame', 1, 1], ['sofa2', 1, 1], ['armchair', 0, 1], ['desk', 0, 1], ['officeChair', 0, 1],
    ['wardrobe', 0, 1], ['bookshelf', 0, 1], ['drawers', 0, 1], ['tv', 0, 1], ['diningTable', 0, 1], ['diningChair', 0, 2],
    ['bedside', 1, 2], ['mediumBox', 15, 25], ['largeBox', 3, 6], ['suitcase', 1, 3], ['plant', 0, 2], ['lamp', 0, 1],
  ],
  '2-bed': [
    ['doubleMattress', 1, 2], ['singleMattress', 0, 1], ['bedFrame', 2, 2], ['sofa3', 0, 1], ['sofa2', 0, 1],
    ['armchair', 0, 1], ['wardrobe', 1, 2], ['drawers', 1, 2], ['bookshelf', 1, 2], ['tv', 1, 1], ['diningTable', 0, 1],
    ['diningChair', 0, 4], ['washer', 0, 1], ['bedside', 2, 3], ['mediumBox', 18, 28], ['largeBox', 4, 8],
    ['suitcase', 2, 4], ['plant', 1, 3], ['bike', 0, 1],
  ],
  '3-bed': [
    ['kingMattress', 1, 1], ['doubleMattress', 1, 2], ['singleMattress', 0, 1], ['bedFrame', 3, 3], ['sofa3', 1, 1],
    ['armchair', 1, 2], ['wardrobe', 2, 3], ['drawers', 2, 3], ['bookshelf', 1, 3], ['tv', 1, 2], ['diningTable', 1, 1],
    ['diningChair', 4, 6], ['fridge', 0, 1], ['washer', 0, 1], ['desk', 0, 1], ['bedside', 3, 4],
    ['mediumBox', 25, 40], ['largeBox', 6, 12], ['suitcase', 3, 5], ['plant', 1, 4], ['bike', 0, 2], ['lamp', 0, 2],
  ],
};

export function generateMove(size: MoveSize, rand: () => number, moveId: string): InventoryItem[] {
  const jitter = (v: number) => Math.max(5, Math.round(v * (0.9 + rand() * 0.2)));
  const items: InventoryItem[] = [];
  for (const [key, min, max] of RECIPES[size]) {
    const qty = min + Math.floor(rand() * (max - min + 1));
    if (qty === 0) continue;
    const s = CATALOGUE[key];
    items.push({
      id: `${moveId}-${key}`,
      name: s.name,
      category: s.category,
      quantity: qty,
      width_cm: jitter(s.w),
      depth_cm: jitter(s.d),
      height_cm: jitter(s.h),
      weight_kg: jitter(s.kg),
      fragile: Boolean(s.fragile),
      can_stack_on_top: s.stack !== false,
      can_rotate: s.rotate !== false,
      confidence: 1,
    });
  }
  return items;
}

export function generateBenchmarkMoves(seed = 42, count = 50): { id: string; size: MoveSize; items: InventoryItem[] }[] {
  const rand = mulberry32(seed);
  const sizes: MoveSize[] = ['studio', '1-bed', '2-bed', '3-bed'];
  return Array.from({ length: count }, (_, i) => {
    const size = sizes[i % sizes.length];
    const id = `move${String(i + 1).padStart(2, '0')}`;
    return { id, size, items: generateMove(size, rand, id) };
  });
}
