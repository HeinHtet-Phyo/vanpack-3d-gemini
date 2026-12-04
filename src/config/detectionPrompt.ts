/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * The exact prompt and response schema used for photo item detection. Shared by server.ts and
 * scripts/measure_eval.ts so the accuracy benchmark measures the same request the app sends.
 * Server-side only (imports @google/genai).
 */
import { Type, ThinkingLevel } from '@google/genai';

export function buildDetectionPrompt(imageCount: number): string {
  return `Analyze this room/belongings photo for moving house in London.
Identify all distinct furniture, appliances, boxes, and personal belongings.
Estimate realistic real-world dimensions in centimetres (cm) and approximate weight in kilograms (kg) using standard UK references:
- Doors are typically ≈ 200 cm high and ≈ 76-80 cm wide
- Standard UK double mattress: 135 x 190 x 25 cm (~30kg)
- Standard UK single mattress: 90 x 190 x 20 cm (~20kg)
- Standard 2-seater sofa: ~150-170 x 85-95 x 85 cm (~45-55kg)
- Standard medium removal box: 45 x 35 x 35 cm (~12-15kg)
- Large removal box: 55 x 45 x 45 cm (~20-25kg)
- Desk: ~120 x 60 x 75 cm (~20-25kg)
- Office chair: ~65 x 65 x 95 cm (~12-15kg)
- Fridge-freezer: ~55-60 x 60 x 145-170 cm (~50-65kg)

For each item:
- name: concise description (e.g. "2-Seat Sofa", "Large Removal Box", "50\\" TV")
- category: "Furniture", "Boxes", "Appliances", "Electronics", "Luggage", or "Misc"
- quantity: integer count of identical items detected
- width_cm, depth_cm, height_cm: integers in cm
- weight_kg: integer in kg
- fragile: boolean (true for TVs, monitors, glassware, mirrors, ceramic plants, delicate lamps)
- can_stack_on_top: boolean (can other heavy boxes be safely stacked ON TOP of this item? False for sofas, chairs, mattresses, open baskets, plants, TVs)
- can_rotate: boolean (can this item be turned sideways/on edge during van loading? False for fridges with compressors, liquids, delicate TVs, plants, irregular chairs)
- confidence: float between 0.0 and 1.0 (if dimensions are uncertain or occluded, set confidence lower, e.g. 0.4 - 0.65)
- reasoning_short: 1 short sentence explaining the reference object used (e.g. "Compared to the door frame ≈ 200cm").
- box_2d: array of 4 integers [ymin, xmin, ymax, xmax] normalized from 0 to 1000 giving the 2D bounding box of this item in the image.
- photo_index: 0-indexed integer indicating which uploaded photo (0 to ${Math.max(0, imageCount - 1)}) this item appears in.`;
}

export const DETECTION_CONFIG = {
  thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
  responseMimeType: 'application/json',
  responseSchema: {
    type: Type.OBJECT,
    properties: {
      items: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            category: { type: Type.STRING },
            quantity: { type: Type.INTEGER },
            width_cm: { type: Type.INTEGER },
            depth_cm: { type: Type.INTEGER },
            height_cm: { type: Type.INTEGER },
            weight_kg: { type: Type.INTEGER },
            fragile: { type: Type.BOOLEAN },
            can_stack_on_top: { type: Type.BOOLEAN },
            can_rotate: { type: Type.BOOLEAN },
            confidence: { type: Type.NUMBER },
            reasoning_short: { type: Type.STRING },
            box_2d: {
              type: Type.ARRAY,
              items: { type: Type.INTEGER },
            },
            photo_index: { type: Type.INTEGER },
          },
          required: [
            'name',
            'category',
            'quantity',
            'width_cm',
            'depth_cm',
            'height_cm',
            'weight_kg',
            'fragile',
            'can_stack_on_top',
            'can_rotate',
            'confidence',
            'reasoning_short',
            'box_2d',
          ],
        },
      },
    },
    required: ['items'],
  },
};
