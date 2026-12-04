import { InventoryItem, PlacedItem, VanPreset } from '../src/types';

/** A plain 200 × 150 × 150 cm test van with a 500 kg payload. */
export const TEST_VAN: VanPreset = {
  id: 'test',
  name: 'Test Van',
  label: 'Test Van',
  length_cm: 200,
  width_cm: 150,
  height_cm: 150,
  max_payload_kg: 500,
  price_gbp: 50,
  mpg: 30,
  description: 'Test fixture',
};

export function makeItem(overrides: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id: 'item',
    name: 'Box',
    category: 'Boxes',
    quantity: 1,
    width_cm: 50,
    depth_cm: 50,
    height_cm: 50,
    weight_kg: 10,
    fragile: false,
    can_stack_on_top: true,
    can_rotate: true,
    confidence: 1,
    ...overrides,
  };
}

/** A hand-placed item. `id` becomes itemId and instanceId `${id}-1`, matching the packer. */
export function place(
  id: string,
  pos: { x: number; y: number; z: number },
  size: { w: number; d: number; h: number },
  extra: Partial<PlacedItem> = {}
): PlacedItem {
  return {
    instanceId: `${id}-1`,
    itemId: id,
    name: id,
    category: 'Boxes',
    stepOrder: 1,
    x_cm: pos.x,
    y_cm: pos.y,
    z_cm: pos.z,
    w_cm: size.w,
    d_cm: size.d,
    h_cm: size.h,
    original_w_cm: size.w,
    original_d_cm: size.d,
    original_h_cm: size.h,
    orientationLabel: 'Standard flat',
    weight_kg: 10,
    fragile: false,
    can_stack_on_top: true,
    supportRatio: 1,
    isLeftover: false,
    ...extra,
  };
}

/** Inventory that matches a list of hand-placed items (one piece each). */
export function inventoryFor(placed: PlacedItem[]): InventoryItem[] {
  return placed.map((p) =>
    makeItem({
      id: p.itemId,
      name: p.name,
      width_cm: p.original_w_cm,
      depth_cm: p.original_d_cm,
      height_cm: p.original_h_cm,
      weight_kg: p.weight_kg,
      fragile: p.fragile,
      can_stack_on_top: p.can_stack_on_top,
    })
  );
}
