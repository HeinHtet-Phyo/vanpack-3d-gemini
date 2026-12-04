/**
 * @license
 * SPDX-License-Identifier: MIT
 */

import { InventoryItem, VanPreset, PlacedItem } from '../types';
import { getLeftoverReason } from './vans';

/**
 * Uniform horizontal safety clearance buffer between adjacent items in cm
 */
export const GAP_CM = 2;

/**
 * Minimum fraction of an item's bottom footprint that must be supported (70%)
 */
export const MIN_SUPPORT_RATIO = 0.70;

interface CandidatePoint {
  x: number;
  y: number;
  z: number;
}

interface Orientation {
  w: number;
  d: number;
  h: number;
  label: string;
}

/**
 * The instance IDs the packer must account for (one per physical piece).
 * Shared with the verifier so "nothing lost, nothing duplicated" is checked against one definition.
 */
export function expandInstanceIds(items: InventoryItem[]): string[] {
  const ids: string[] = [];
  for (const item of items) {
    const qty = Math.max(1, Math.round(item.quantity || 1));
    for (let i = 0; i < qty; i++) ids.push(`${item.id}-${i + 1}`);
  }
  return ids;
}

/**
 * Expands grouped inventory items into individual physical instances and prepares them for packing.
 * Sorts non-fragile before fragile, stackable before non-stackable, then descending by weight and volume.
 *
 * @param items - List of inventory items with quantities
 * @returns Sorted array of individual item instances
 */
type Instance = InventoryItem & { instanceIndex: number; instanceId: string };

/** Packing orders tried by packVan. 'legacy' is the original single order, kept as a baseline. */
export type PackOrder = 'floor-first' | 'legacy' | 'volume' | 'footprint';
export const PACK_ORDERS: PackOrder[] = ['floor-first', 'legacy', 'volume', 'footprint'];

const vol = (i: InventoryItem) => i.width_cm * i.depth_cm * i.height_cm;
const footprint = (i: InventoryItem) => i.width_cm * i.depth_cm;

/** Items that should claim floor space first: anything nothing may stand on, and heavy pieces. */
export function isFloorFirstItem(i: InventoryItem): boolean {
  return !i.can_stack_on_top || i.category === 'Appliances' || i.weight_kg >= 40;
}

/**
 * Re-orders expanded instances for one packing attempt. Fragile items always go last (they sit on
 * top or near the doors); ties fall back to the item id so every order is deterministic.
 */
export function orderInstances(instances: Instance[], order: PackOrder): Instance[] {
  if (order === 'legacy') return instances; // expandAndSortInventory's order
  const byKey = (a: Instance, b: Instance, ka: number, kb: number) =>
    kb - ka || (a.instanceId < b.instanceId ? -1 : a.instanceId > b.instanceId ? 1 : 0);
  return [...instances].sort((a, b) => {
    if (a.fragile !== b.fragile) return a.fragile ? 1 : -1;
    if (order === 'floor-first') {
      const fa = isFloorFirstItem(a), fb = isFloorFirstItem(b);
      if (fa !== fb) return fa ? -1 : 1;
      return byKey(a, b, footprint(a), footprint(b)) || byKey(a, b, vol(a), vol(b));
    }
    if (order === 'volume') return byKey(a, b, vol(a), vol(b));
    return byKey(a, b, footprint(a), footprint(b)) || byKey(a, b, vol(a), vol(b));
  });
}

export function expandAndSortInventory(
  items: InventoryItem[]
): Instance[] {
  const instances: Instance[] = [];

  for (const item of items) {
    const qty = Math.max(1, Math.round(item.quantity || 1));
    for (let i = 0; i < qty; i++) {
      instances.push({
        ...item,
        instanceIndex: i + 1,
        instanceId: `${item.id}-${i + 1}`,
      });
    }
  }

  // Deterministic multi-tier sort:
  // 1. Sturdy / Non-fragile first (fragile last so they sit on top / near rear doors)
  // 2. Can stack on top first (so stable bases are loaded first onto the floor)
  // 3. Heaviest items first (low center of gravity near cab wall)
  // 4. Largest volume first
  instances.sort((a, b) => {
    if (a.fragile !== b.fragile) {
      return a.fragile ? 1 : -1;
    }
    if (a.can_stack_on_top !== b.can_stack_on_top) {
      return a.can_stack_on_top ? -1 : 1;
    }
    if (b.weight_kg !== a.weight_kg) {
      return b.weight_kg - a.weight_kg;
    }
    const volA = a.width_cm * a.depth_cm * a.height_cm;
    const volB = b.width_cm * b.depth_cm * b.height_cm;
    return volB - volA;
  });

  return instances;
}

/**
 * Returns all valid 3D orientations for an item depending on its can_rotate flag.
 * Respects can_rotate; mattresses, flat-pack frames, bookshelves, and sofas can stand on edge.
 *
 * @param item - The item to generate orientations for
 * @returns Array of width (X), depth (Z), height (Y) orientations
 */
/** Long, rigid household items that can safely be laid down or on their side. */
const LIE_DOWN_OK = /\b(lamp|mirror|rug|ironing|picture|artwork|canvas|frame|pole|rail|curtain|guitar|coat stand|hat stand|broom|mop|vacuum|hoover|ladder|skis?|snowboard|easel)\b/i;
/** Items that must travel upright (compressor oil, glass, screens, soil, water). */
const UPRIGHT_ONLY = /\b(fridge|freezer|refrigerator|plant|aquarium|fish ?tank|washing machine|dryer|dishwasher|tv|television|monitor|screen)\b/i;

/** True when an item may be laid down or on its side even though it isn't furniture or a box. */
export function canLieDown(item: InventoryItem): boolean {
  return LIE_DOWN_OK.test(item.name) && !UPRIGHT_ONLY.test(item.name);
}

export function getValidOrientations(item: InventoryItem, allowLieDown = true): Orientation[] {
  const { width_cm: w, depth_cm: d, height_cm: h, can_rotate, name, category } = item;
  const lower = name.toLowerCase();
  const isMattress = lower.includes('mattress');
  const isSofa = lower.includes('sofa');
  const isBedFrame = lower.includes('bed');
  const isShelving = lower.includes('book') || lower.includes('shelf');

  if (!can_rotate) {
    return [{ w, d, h, label: 'Upright standard' }];
  }

  // Horizontal 90-degree yaw rotations (maintaining original height H)
  const orientations: Orientation[] = [
    { w, d, h, label: 'Standard flat' },
    { w: d, d: w, h, label: 'Rotated 90°' },
  ];

  // Upright / on-edge orientations for mattresses, sofas, flat-packs, shelves, and boxes
  const lieDown = allowLieDown && canLieDown(item);
  if (isMattress || isBedFrame || isShelving || isSofa || category === 'Furniture' || category === 'Boxes' || lieDown) {
    orientations.push(
      { w, d: h, h: d, label: 'On-edge lengthwise' },
      { w: h, d, h: w, label: 'On-edge crosswise' },
      { w: d, d: h, h: w, label: 'Upright on-edge 90°' },
      { w: h, d: w, h: d, label: 'Upright side-wall' }
    );
  }

  // Deduplicate identical dimension combinations
  const seen = new Set<string>();
  const uniqueOrientations: Orientation[] = [];
  for (const o of orientations) {
    const key = `${o.w}x${o.d}x${o.h}`;
    if (!seen.has(key)) {
      seen.add(key);
      uniqueOrientations.push(o);
    }
  }

  return uniqueOrientations;
}

/**
 * Checks if a candidate box placement collides with van boundaries or any already placed item.
 * Enforces a strict 2 cm horizontal safety gap between items.
 *
 * @param x - Candidate X position in cm
 * @param y - Candidate Y position in cm
 * @param z - Candidate Z position in cm
 * @param w - Item width in cm (X)
 * @param d - Item depth in cm (Z)
 * @param h - Item height in cm (Y)
 * @param van - Van specifications
 * @param placed - Already placed items
 * @returns True if the candidate placement is completely inside boundaries and collision-free
 */
export function isPlacementCollisionFree(
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  h: number,
  van: VanPreset,
  placed: PlacedItem[]
): boolean {
  // 1. Inside van cargo boundaries
  if (x < 0 || y < 0 || z < 0) return false;
  if (x + w > van.length_cm) return false;
  if (y + h > van.height_cm) return false;
  if (z + d > van.width_cm) return false;

  // 2. Pairwise non-collision with 2cm horizontal safety buffer
  for (const p of placed) {
    const yOverlap = Math.max(y, p.y_cm) < Math.min(y + h, p.y_cm + p.h_cm);
    if (!yOverlap) continue;

    const noXCollision = x + w + GAP_CM <= p.x_cm || p.x_cm + p.w_cm + GAP_CM <= x;
    const noZCollision = z + d + GAP_CM <= p.z_cm || p.z_cm + p.d_cm + GAP_CM <= z;

    if (!noXCollision && !noZCollision) {
      return false;
    }
  }

  return true;
}

/**
 * Checks the stacking rules that involve items ABOVE a candidate, which base-support alone
 * cannot see because it only looks downwards. Without this, a later item could be slid
 * underneath an earlier item's overhang (see docs/failure_analysis.md #2).
 *
 * Rejects the candidate if:
 * - it would sit anywhere above a fragile item's footprint, or
 * - it is fragile and something already placed is above its footprint, or
 * - it is non-stackable and something already placed rests directly on its top.
 */
export function violatesStackingRules(
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  h: number,
  fragile: boolean,
  canStackOnTop: boolean,
  placed: PlacedItem[]
): boolean {
  for (const p of placed) {
    const xOverlap = Math.min(x + w, p.x_cm + p.w_cm) - Math.max(x, p.x_cm);
    const zOverlap = Math.min(z + d, p.z_cm + p.d_cm) - Math.max(z, p.z_cm);
    if (xOverlap <= 0 || zOverlap <= 0) continue;

    if (p.fragile && y >= p.y_cm + p.h_cm - 0.5) return true;
    if (fragile && p.y_cm >= y + h - 0.5) return true;
    if (!canStackOnTop && Math.abs(p.y_cm - (y + h)) < 0.5) return true;
  }
  return false;
}

/**
 * Calculates the exact supported area fraction (0.0 to 1.0) of an item's base footprint.
 * Enforces that items resting directly below must have can_stack_on_top = true and fragile = false.
 *
 * @param x - Candidate X position in cm
 * @param y - Candidate Y position in cm
 * @param z - Candidate Z position in cm
 * @param w - Item width in cm
 * @param d - Item depth in cm
 * @param placed - Already placed items
 * @returns Support ratio between 0 and 1.0
 */
export function calculateBaseSupport(
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  placed: PlacedItem[]
): number {
  if (y <= 0.01) {
    return 1.0;
  }

  const baseArea = w * d;
  if (baseArea <= 0) return 0;

  let supportedArea = 0;

  for (const p of placed) {
    const isDirectlyBelow = Math.abs(p.y_cm + p.h_cm - y) < 0.5;
    if (!isDirectlyBelow) continue;

    const xOverlap = Math.max(0, Math.min(x + w, p.x_cm + p.w_cm) - Math.max(x, p.x_cm));
    const zOverlap = Math.max(0, Math.min(z + d, p.z_cm + p.d_cm) - Math.max(z, p.z_cm));
    // Only items actually underneath the footprint matter. (Previously ANY fragile or
    // non-stackable item whose top was at this height zeroed the support, even one on
    // the other side of the van — see docs/failure_analysis.md #1.)
    if (xOverlap <= 0 || zOverlap <= 0) continue;

    if (p.fragile || !p.can_stack_on_top) {
      return 0;
    }

    supportedArea += xOverlap * zOverlap;
  }

  return Math.min(1.0, supportedArea / baseArea);
}

/**
 * Generates a human-friendly, deterministic loading instruction based on an item's exact 3D placement.
 *
 * @param item - The placed item
 * @param allPlaced - All placed items in the van
 * @returns Short actionable loading instruction string
 */
export function getLoadingInstruction(item: PlacedItem, allPlaced?: PlacedItem[]): string {
  if (item.isLeftover) {
    return 'Does not fit in this van size';
  }
  const parts: string[] = [];
  if (item.y_cm <= 0.5) {
    if (item.x_cm <= 5) {
      parts.push('load on floor against cab wall');
    } else {
      parts.push(`load on floor (${Math.round(item.x_cm)}cm from cab)`);
    }
  } else {
    // Find primary supporting item beneath it
    const supporter = allPlaced?.find(
      (p) =>
        p.instanceId !== item.instanceId &&
        Math.abs(p.y_cm + p.h_cm - item.y_cm) < 1 &&
        Math.max(item.x_cm, p.x_cm) < Math.min(item.x_cm + item.w_cm, p.x_cm + p.w_cm) &&
        Math.max(item.z_cm, p.z_cm) < Math.min(item.z_cm + item.d_cm, p.z_cm + p.d_cm)
    );
    if (supporter) {
      parts.push(`stack on top of ${supporter.name}`);
    } else {
      parts.push(`stack at ${Math.round(item.y_cm)}cm height`);
    }
  }

  if (item.orientationLabel.toLowerCase().includes('edge') || item.orientationLabel.toLowerCase().includes('upright')) {
    parts.push(item.orientationLabel.toLowerCase());
  }
  if (item.fragile) {
    parts.push('fragile — keep nothing on top');
  }

  return parts.join(', ');
}

export interface PackResult {
  placedItems: PlacedItem[];
  leftoverItems: PlacedItem[];
}

/**
 * Packs a van with several item orders and keeps the plan that places the most volume (ties: the
 * most pieces, then the shorter load from the cab, then the first order tried). Every attempt
 * obeys the same 6 rules, so the choice can only change which valid plan is returned.
 */
export function packVan(van: VanPreset, items: InventoryItem[]): PackResult {
  let best: { r: PackResult; vol: number; n: number; reach: number } | null = null;
  for (const order of PACK_ORDERS) {
    const r = packVanWithOrder(van, items, order);
    const placedVol = r.placedItems.reduce((s, p) => s + p.w_cm * p.d_cm * p.h_cm, 0);
    const reach = r.placedItems.reduce((m, p) => Math.max(m, p.x_cm + p.w_cm), 0);
    const better =
      !best ||
      placedVol > best.vol + 1e-6 ||
      (Math.abs(placedVol - best.vol) <= 1e-6 && (r.placedItems.length > best.n || (r.placedItems.length === best.n && reach < best.reach)));
    if (better) best = { r, vol: placedVol, n: r.placedItems.length, reach };
    if (r.leftoverItems.length === 0) break; // everything fits: no need to try other orders
  }
  return best!.r;
}

/**
 * The original single-order packer (before Dec 2026): one fixed order, no lying-down of long
 * items. Kept as a baseline for the benchmark.
 */
export function packVanLegacy(van: VanPreset, items: InventoryItem[]): PackResult {
  return packVanWithOrder(van, items, 'legacy', false);
}

/**
 * Runs the deterministic extreme-point 3D bin-packing heuristic with one item order.
 */
export function packVanWithOrder(
  van: VanPreset,
  items: InventoryItem[],
  order: PackOrder,
  allowLieDown = order !== 'legacy'
): PackResult {
  const instances = orderInstances(expandAndSortInventory(items), order);
  const placedItems: PlacedItem[] = [];
  const leftoverItems: PlacedItem[] = [];

  let currentPayloadKg = 0;

  // Extreme candidate points initialized at cab-left-floor origin (0, 0, 0)
  const candidatePoints: CandidatePoint[] = [{ x: 0, y: 0, z: 0 }];

  function addCandidatePoints(
    itemX: number,
    itemY: number,
    itemZ: number,
    itemW: number,
    itemD: number,
    itemH: number
  ) {
    const nextX = itemX + itemW + GAP_CM;
    const nextZ = itemZ + itemD + GAP_CM;
    const nextY = itemY + itemH;

    // Primary extreme points from the newly placed box
    candidatePoints.push(
      { x: nextX, y: itemY, z: itemZ },
      { x: itemX, y: itemY, z: nextZ },
      { x: itemX, y: nextY, z: itemZ },
      // Projections onto floor and sidewalls
      { x: nextX, y: 0, z: itemZ },
      { x: nextX, y: 0, z: 0 },
      { x: itemX, y: 0, z: nextZ },
      { x: 0, y: 0, z: nextZ },
      { x: nextX, y: itemY, z: 0 },
      { x: 0, y: itemY, z: nextZ }
    );

    // Projections onto top surfaces of existing items for tight multi-box stacking
    for (const p of placedItems) {
      const topY = p.y_cm + p.h_cm;
      if (topY < van.height_cm) {
        candidatePoints.push(
          { x: nextX, y: topY, z: itemZ },
          { x: itemX, y: topY, z: nextZ }
        );
      }
    }

    // Deduplicate and filter out points outside van bounds
    const unique = new Map<string, CandidatePoint>();
    for (const pt of candidatePoints) {
      if (pt.x >= 0 && pt.x < van.length_cm && pt.y >= 0 && pt.y < van.height_cm && pt.z >= 0 && pt.z < van.width_cm) {
        const key = `${Math.round(pt.x)}_${Math.round(pt.y)}_${Math.round(pt.z)}`;
        if (!unique.has(key)) {
          unique.set(key, pt);
        }
      }
    }

    candidatePoints.length = 0;
    candidatePoints.push(...Array.from(unique.values()));
    candidatePoints.sort((a, b) => {
      if (Math.abs(a.y - b.y) > 0.01) return a.y - b.y;
      if (Math.abs(a.x - b.x) > 0.01) return a.x - b.x;
      return a.z - b.z;
    });
  }

  for (const instance of instances) {
    // Check if adding this item would exceed van max payload
    if (currentPayloadKg + instance.weight_kg > van.max_payload_kg) {
      leftoverItems.push({
        instanceId: instance.instanceId,
        itemId: instance.id,
        name: instance.name,
        category: instance.category,
        stepOrder: 0,
        x_cm: van.length_cm + 35 + (leftoverItems.length % 3) * 65,
        y_cm: 0,
        z_cm: Math.floor(leftoverItems.length / 3) * 65,
        w_cm: instance.width_cm,
        d_cm: instance.depth_cm,
        h_cm: instance.height_cm,
        original_w_cm: instance.width_cm,
        original_d_cm: instance.depth_cm,
        original_h_cm: instance.height_cm,
        orientationLabel: 'Leftover (Exceeds payload)',
        weight_kg: instance.weight_kg,
        fragile: instance.fragile,
        can_stack_on_top: instance.can_stack_on_top,
        supportRatio: 0,
        isLeftover: true,
      });
      continue;
    }

    const orientations = getValidOrientations(instance, allowLieDown);
    let bestPlacement: {
      pt: CandidatePoint;
      orient: Orientation;
      supportRatio: number;
      score: number;
    } | null = null;

    for (const pt of candidatePoints) {
      for (const orient of orientations) {
        if (!isPlacementCollisionFree(pt.x, pt.y, pt.z, orient.w, orient.d, orient.h, van, placedItems)) {
          continue;
        }

        if (
          violatesStackingRules(
            pt.x, pt.y, pt.z, orient.w, orient.d, orient.h,
            instance.fragile, instance.can_stack_on_top, placedItems
          )
        ) {
          continue;
        }

        const supportRatio = calculateBaseSupport(pt.x, pt.y, pt.z, orient.w, orient.d, placedItems);
        if (supportRatio < MIN_SUPPORT_RATIO) {
          continue;
        }

        // Orientation tie-breaker:
        // - If item is stackable, prefer flat orientation (smaller height orient.h) to create a wide shelf
        // - If item is NOT stackable (e.g. mattress, bookshelf), prefer standing on edge (smaller floor area orient.w * orient.d)
        const orientationBias = instance.can_stack_on_top && !instance.fragile
          ? orient.h * 0.5 + orient.w * 0.2
          : (orient.w * orient.d) * 0.005 + orient.w * 0.2;

        // Primary score favors lowest Y (floor), then closest to cab (X), then sidewall (Z)
        const score = pt.y * 10_000 + pt.x * 120 + pt.z * 20 + orientationBias;

        if (!bestPlacement || score < bestPlacement.score) {
          bestPlacement = {
            pt,
            orient,
            supportRatio,
            score,
          };
        }
      }
    }

    if (bestPlacement) {
      const placed: PlacedItem = {
        instanceId: instance.instanceId,
        itemId: instance.id,
        name: instance.name,
        category: instance.category,
        stepOrder: placedItems.length + 1,
        x_cm: bestPlacement.pt.x,
        y_cm: bestPlacement.pt.y,
        z_cm: bestPlacement.pt.z,
        w_cm: bestPlacement.orient.w,
        d_cm: bestPlacement.orient.d,
        h_cm: bestPlacement.orient.h,
        original_w_cm: instance.width_cm,
        original_d_cm: instance.depth_cm,
        original_h_cm: instance.height_cm,
        orientationLabel: bestPlacement.orient.label,
        weight_kg: instance.weight_kg,
        fragile: instance.fragile,
        can_stack_on_top: instance.can_stack_on_top,
        supportRatio: bestPlacement.supportRatio,
        isLeftover: false,
      };

      placedItems.push(placed);
      currentPayloadKg += instance.weight_kg;

      addCandidatePoints(placed.x_cm, placed.y_cm, placed.z_cm, placed.w_cm, placed.d_cm, placed.h_cm);
    } else {
      leftoverItems.push({
        instanceId: instance.instanceId,
        itemId: instance.id,
        name: instance.name,
        category: instance.category,
        stepOrder: 0,
        x_cm: van.length_cm + 35 + (leftoverItems.length % 3) * 65,
        y_cm: 0,
        z_cm: Math.floor(leftoverItems.length / 3) * 65,
        w_cm: instance.width_cm,
        d_cm: instance.depth_cm,
        h_cm: instance.height_cm,
        original_w_cm: instance.width_cm,
        original_d_cm: instance.depth_cm,
        original_h_cm: instance.height_cm,
        orientationLabel: 'Leftover (Does not fit space)',
        weight_kg: instance.weight_kg,
        fragile: instance.fragile,
        can_stack_on_top: instance.can_stack_on_top,
        supportRatio: 0,
        isLeftover: true,
      });
    }
  }

  for (const lo of leftoverItems) {
    lo.leftoverReason = getLeftoverReason(lo, van);
  }

  return { placedItems, leftoverItems };
}
