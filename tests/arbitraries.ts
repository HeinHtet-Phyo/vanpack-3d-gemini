import fc from 'fast-check';
import { InventoryItem, ItemCategory, VanPreset } from '../src/types';
import { DEFAULT_VANS } from '../src/features/vans';

const NAMES: [string, ItemCategory][] = [
  ['Medium Box', 'Boxes'],
  ['Large Box', 'Boxes'],
  ['Single Mattress', 'Furniture'],
  ['2-Seat Sofa', 'Furniture'],
  ['Bed Frame', 'Furniture'],
  ['Bookshelf', 'Furniture'],
  ['Desk', 'Furniture'],
  ['Fridge-Freezer', 'Appliances'],
  ['Washing Machine', 'Appliances'],
  ['50" TV', 'Electronics'],
  ['Monitor', 'Electronics'],
  ['Suitcase', 'Luggage'],
  ['Plant', 'Misc'],
  ['Lamp', 'Misc'],
];

export const itemArb = (id: string): fc.Arbitrary<InventoryItem> =>
  fc
    .record({
      nameCat: fc.constantFrom(...NAMES),
      quantity: fc.integer({ min: 1, max: 4 }),
      width_cm: fc.integer({ min: 5, max: 250 }),
      depth_cm: fc.integer({ min: 5, max: 250 }),
      height_cm: fc.integer({ min: 5, max: 250 }),
      weight_kg: fc.integer({ min: 1, max: 120 }),
      fragile: fc.boolean(),
      can_stack_on_top: fc.boolean(),
      can_rotate: fc.boolean(),
    })
    .map(({ nameCat, ...rest }) => ({
      id,
      name: nameCat[0],
      category: nameCat[1],
      confidence: 1,
      ...rest,
    }));

/** 0–12 item lines (up to ~48 physical pieces) with unique ids. */
export const inventoryArb: fc.Arbitrary<InventoryItem[]> = fc
  .integer({ min: 0, max: 12 })
  .chain((n) => fc.tuple(...Array.from({ length: n }, (_, i) => itemArb(`it${i}`))));

/** A real fleet van, or a random box-shaped van. */
export const vanArb: fc.Arbitrary<VanPreset> = fc.oneof(
  fc.constantFrom(...DEFAULT_VANS),
  fc
    .record({
      length_cm: fc.integer({ min: 100, max: 500 }),
      width_cm: fc.integer({ min: 100, max: 250 }),
      height_cm: fc.integer({ min: 100, max: 250 }),
      max_payload_kg: fc.integer({ min: 100, max: 2000 }),
    })
    .map((dims) => ({
      id: 'random',
      name: 'Random Van',
      label: 'Random Van',
      price_gbp: 50,
      description: 'random',
      ...dims,
    }))
);
