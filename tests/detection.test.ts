import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  validateItemSanity,
  isValidGeminiRawItem,
  normalizeGeminiItems,
  mergeDuplicateItems,
  detectItemsFromSinglePhoto,
  UploadedPhoto,
} from '../src/features/detection';
import { makeItem } from './helpers';

describe('validateItemSanity: 5–300 cm, ≤ 200 kg', () => {
  it.each([
    [{ width_cm: 5, depth_cm: 300, height_cm: 50, weight_kg: 200 }, true],
    [{ width_cm: 4, depth_cm: 50, height_cm: 50, weight_kg: 10 }, false],
    [{ width_cm: 50, depth_cm: 301, height_cm: 50, weight_kg: 10 }, false],
    [{ width_cm: 50, depth_cm: 50, height_cm: 50, weight_kg: 201 }, false],
    [{ width_cm: 50, depth_cm: 50, height_cm: 50, weight_kg: 0 }, false],
    [{ width_cm: NaN, depth_cm: 50, height_cm: 50, weight_kg: 10 }, false],
    [{ width_cm: 50, depth_cm: 50, height_cm: Infinity, weight_kg: 10 }, false],
  ])('%o → valid=%s', (dims, valid) => {
    expect(validateItemSanity(makeItem(dims)).isValid).toBe(valid);
  });
  it('reports every failing field', () => {
    const r = validateItemSanity(makeItem({ width_cm: 1, depth_cm: 999, weight_kg: 500 }));
    expect(r.errors).toHaveLength(3);
  });
});

describe('isValidGeminiRawItem: malformed items are rejected', () => {
  const good = { name: 'Desk', width_cm: 120, depth_cm: 60, height_cm: 75, weight_kg: 22 };
  it('accepts a well-formed item (numeric strings included)', () => {
    expect(isValidGeminiRawItem(good)).toBe(true);
    expect(isValidGeminiRawItem({ ...good, width_cm: '120' })).toBe(true);
  });
  it.each([
    ['null', null],
    ['a string', 'Desk 120x60'],
    ['an array', [good]],
    ['missing name', { ...good, name: undefined }],
    ['blank name', { ...good, name: '   ' }],
    ['non-numeric width', { ...good, width_cm: 'wide' }],
    ['negative depth', { ...good, depth_cm: -5 }],
    ['zero height', { ...good, height_cm: 0 }],
    ['missing weight', { ...good, weight_kg: undefined }],
  ])('rejects %s', (_label, raw) => {
    expect(isValidGeminiRawItem(raw)).toBe(false);
  });
});

describe('normalizeGeminiItems', () => {
  const photo = { id: 'p1', thumbnailUrl: 'data:,' };
  it('drops invalid items, rounds numbers, clamps confidence, maps unknown categories', () => {
    const items = normalizeGeminiItems(
      [
        { name: 'Sofa', category: 'furniture', width_cm: 150.6, depth_cm: 85, height_cm: 85, weight_kg: 45.2, confidence: 1.7 },
        { name: '', width_cm: 10, depth_cm: 10, height_cm: 10, weight_kg: 1 },
        { name: 'Thing', category: 'Spaceship', width_cm: 10, depth_cm: 10, height_cm: 10, weight_kg: 1, confidence: -2 },
      ],
      photo
    );
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ category: 'Furniture', width_cm: 151, weight_kg: 45, confidence: 1, source: 'photo' });
    expect(items[1]).toMatchObject({ category: 'Misc', confidence: 0 });
  });
  it('keeps impossible sizes so the sanity check can flag them for the user', () => {
    const [item] = normalizeGeminiItems([{ name: 'Wardrobe', width_cm: 900, depth_cm: 60, height_cm: 200, weight_kg: 80 }], photo);
    expect(item.width_cm).toBe(900);
    expect(validateItemSanity(item).isValid).toBe(false);
  });
  it('clamps an out-of-range 2D box into 0..1000', () => {
    const [item] = normalizeGeminiItems([{ name: 'Box', width_cm: 40, depth_cm: 40, height_cm: 40, weight_kg: 5, box_2d: [-50, 100, 2000, 300] }], photo);
    expect(item.box_2d).toEqual([0, 100, 1000, 300]);
  });
});

describe('mergeDuplicateItems', () => {
  it('merges the same object seen in two photos (similar name and size)', () => {
    const a = makeItem({ id: 'a', name: 'Large Wooden Desk', width_cm: 120, depth_cm: 60, height_cm: 75, source: 'photo', confidence: 0.6 });
    const b = makeItem({ id: 'b', name: 'Desk', width_cm: 125, depth_cm: 58, height_cm: 74, source: 'photo', confidence: 0.9 });
    const { mergedList, mergedCount } = mergeDuplicateItems([a], [b]);
    expect(mergedCount).toBe(1);
    expect(mergedList).toHaveLength(1);
    expect(mergedList[0]).toMatchObject({ mergedDuplicate: true, confidence: 0.9 });
  });
  it('keeps two different-sized items separate', () => {
    const a = makeItem({ id: 'a', name: 'Box', width_cm: 30, source: 'photo' });
    const b = makeItem({ id: 'b', name: 'Box', width_cm: 60, source: 'photo' });
    expect(mergeDuplicateItems([a], [b]).mergedList).toHaveLength(2);
  });
});

describe('detectItemsFromSinglePhoto: malformed Gemini JSON is rejected safely', () => {
  const photo: UploadedPhoto = { id: 'p', name: 'room.jpg', mimeType: 'image/jpeg', base64Data: 'AAAA', thumbnailUrl: 'data:,' };
  const respond = (body: unknown, status = 200) =>
    Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function stub(fetchImpl: (...a: any[]) => Promise<Response>) {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'groupCollapsed').mockImplementation(() => {});
    vi.spyOn(console, 'groupEnd').mockImplementation(() => {});
    vi.stubGlobal('setTimeout', (fn: () => void) => { fn(); return 0; }); // skip backoff waits
    const f = vi.fn(fetchImpl);
    vi.stubGlobal('fetch', f);
    return f;
  }

  it('items is not an array → retries once, then throws a friendly error', async () => {
    const f = stub(() => respond({ success: true, items: 'not-an-array' }));
    await expect(detectItemsFromSinglePhoto(photo)).rejects.toThrow(/malformed JSON/);
    expect(f.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('every item invalid → throws rather than returning garbage', async () => {
    stub(() => respond({ success: true, items: [{ name: 'x', width_cm: 'big' }] }));
    await expect(detectItemsFromSinglePhoto(photo)).rejects.toThrow(/invalid item fields/);
  });

  it('a mix of valid and invalid → returns only the valid items', async () => {
    stub(() =>
      respond({
        success: true,
        items: [
          { name: 'Desk', width_cm: 120, depth_cm: 60, height_cm: 75, weight_kg: 22 },
          { name: 'Ghost', width_cm: -1, depth_cm: 1, height_cm: 1, weight_kg: 1 },
        ],
      })
    );
    const items = await detectItemsFromSinglePhoto(photo);
    expect(items.map((i) => i.name)).toEqual(['Desk']);
  });

  it('a non-JSON server response → throws, never crashes the app', async () => {
    stub(() => Promise.resolve(new Response('<html>502</html>', { status: 502 })));
    await expect(detectItemsFromSinglePhoto(photo)).rejects.toThrow();
  });
});
