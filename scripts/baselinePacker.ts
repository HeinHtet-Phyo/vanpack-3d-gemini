/**
 * Baseline for the benchmark: largest-volume-first, no rotation, first valid extreme point.
 * It uses the SAME placement rules as the real packer (2 cm gap, ≥70% support, fragile and
 * stacking rules, payload), so differences come only from ordering, rotation and scoring.
 */
import { InventoryItem, PlacedItem, VanPreset } from '../src/types';
import {
  GAP_CM,
  MIN_SUPPORT_RATIO,
  calculateBaseSupport,
  isPlacementCollisionFree,
  violatesStackingRules,
} from '../src/features/packer';
import { getLeftoverReason } from '../src/features/vans';

export function packVanBaseline(van: VanPreset, items: InventoryItem[]) {
  const instances = items.flatMap((it) =>
    Array.from({ length: Math.max(1, Math.round(it.quantity || 1)) }, (_, i) => ({ ...it, instanceId: `${it.id}-${i + 1}` }))
  );
  instances.sort((a, b) => b.width_cm * b.depth_cm * b.height_cm - a.width_cm * a.depth_cm * a.height_cm);

  const placedItems: PlacedItem[] = [];
  const leftoverItems: PlacedItem[] = [];
  let points = [{ x: 0, y: 0, z: 0 }];
  let payload = 0;

  for (const it of instances) {
    const base: PlacedItem = {
      instanceId: it.instanceId, itemId: it.id, name: it.name, category: it.category, stepOrder: 0,
      x_cm: 0, y_cm: 0, z_cm: 0, w_cm: it.width_cm, d_cm: it.depth_cm, h_cm: it.height_cm,
      original_w_cm: it.width_cm, original_d_cm: it.depth_cm, original_h_cm: it.height_cm,
      orientationLabel: 'Baseline', weight_kg: it.weight_kg, fragile: it.fragile,
      can_stack_on_top: it.can_stack_on_top, supportRatio: 0,
    };
    let spot: { x: number; y: number; z: number; support: number } | null = null;
    if (payload + it.weight_kg <= van.max_payload_kg) {
      for (const p of points) {
        const { width_cm: w, depth_cm: d, height_cm: h } = it;
        if (!isPlacementCollisionFree(p.x, p.y, p.z, w, d, h, van, placedItems)) continue;
        if (violatesStackingRules(p.x, p.y, p.z, w, d, h, it.fragile, it.can_stack_on_top, placedItems)) continue;
        const support = calculateBaseSupport(p.x, p.y, p.z, w, d, placedItems);
        if (support < MIN_SUPPORT_RATIO) continue;
        spot = { ...p, support };
        break;
      }
    }
    if (!spot) {
      const lo = { ...base, isLeftover: true, orientationLabel: payload + it.weight_kg > van.max_payload_kg ? 'Leftover (Exceeds payload)' : 'Leftover' };
      lo.leftoverReason = getLeftoverReason(lo, van);
      leftoverItems.push(lo);
      continue;
    }
    const placed = { ...base, x_cm: spot.x, y_cm: spot.y, z_cm: spot.z, supportRatio: spot.support, stepOrder: placedItems.length + 1 };
    placedItems.push(placed);
    payload += it.weight_kg;
    points.push(
      { x: spot.x + it.width_cm + GAP_CM, y: spot.y, z: spot.z },
      { x: spot.x, y: spot.y, z: spot.z + it.depth_cm + GAP_CM },
      { x: spot.x, y: spot.y + it.height_cm, z: spot.z }
    );
    points = points
      .filter((p) => p.x < van.length_cm && p.y < van.height_cm && p.z < van.width_cm)
      .sort((a, b) => a.y - b.y || a.x - b.x || a.z - b.z);
  }
  return { placedItems, leftoverItems };
}
