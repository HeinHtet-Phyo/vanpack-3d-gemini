/**
 * @license
 * SPDX-License-Identifier: MIT
 */

import { VanPreset, PlacedItem } from '../types';

/**
 * UK self-drive fleet: 10 vehicles from a small car-derived van to an 18-tonne removal lorry.
 *
 * Load dimensions are the INTERNAL load floor length, usable width and height from manufacturer
 * spec sheets or UK hire-company pages (sources on each van and in docs/assumptions.md, checked
 * 4 Dec 2026). For panel vans the width is the width BETWEEN THE WHEEL ARCHES, because the packer
 * models the load space as a box: using the wider maximum width would let it place items where
 * the arches are. Box bodies (Luton, trucks) have flat floors and use their full width.
 *
 * Day rates are typical UK self-drive prices (the middle of published ranges from several hire
 * companies, not one quote) and are editable. Payloads vary by engine and spec; the values are
 * typical for the hire-fleet versions.
 */
export const DEFAULT_VANS: VanPreset[] = [
  {
    id: 'micro',
    name: 'Small Car-Derived Van (Citroën Berlingo M)',
    label: 'Micro Van',
    length_cm: 181,
    width_cm: 123,
    height_cm: 120,
    max_payload_kg: 750,
    price_gbp: 50,
    mpg: 50,
    licenceType: 'car',
    licenceLabel: 'Car licence (Cat B)',
    requiresSpecialLicence: false,
    description: 'Citroën Berlingo M / Peugeot Partner. A few boxes, suitcases and a desk chair.',
    specSource: 'Vansdirect / Parkers Berlingo M: load length ~1,817 mm, ~1,230 mm between arches, 1,200–1,236 mm high, payload 642–982 kg',
    specUrl: 'https://www.vansdirect.co.uk/load-sizing-guide/citroen-berlingo-dimensions/',
  },
  {
    id: 'small',
    name: 'Small Van (Ford Transit Connect L2)',
    label: 'Small Van',
    length_cm: 215,
    width_cm: 122,
    height_cm: 126,
    max_payload_kg: 750,
    price_gbp: 60,
    mpg: 45,
    licenceType: 'car',
    licenceLabel: 'Car licence (Cat B)',
    requiresSpecialLicence: false,
    description: 'Ford Transit Connect L2 / VW Caddy Maxi. Boxes, luggage and a few small pieces of furniture.',
    specSource: 'Ford Transit Connect feature sheet + Vansdirect: L2 load length 2,150–2,231 mm, 1,228 mm between arches, ~1,263–1,269 mm high, payload ~593–876 kg',
    specUrl: 'https://www.ford.co.uk/content/dam/guxeu/uk/documents/feature-pdfs/FT-Transit_Connect.pdf',
  },
  {
    id: 'medium',
    name: 'Medium Van (Ford Transit Custom L1 H1)',
    label: 'Medium Van',
    length_cm: 260,
    width_cm: 139,
    height_cm: 126,
    max_payload_kg: 1000,
    price_gbp: 70,
    mpg: 38,
    licenceType: 'car',
    licenceLabel: 'Car licence (Cat B)',
    requiresSpecialLicence: false,
    description: 'Ford Transit Custom SWB / Vauxhall Vivaro. Studio moves with a single bed and a desk.',
    specSource: 'Parkers Transit Custom (2023-on): L1 floor length 2,602 mm, 1,392 mm between arches; Vansdirect L1 H1 load height 1,267 mm; payload ~1,000–1,400 kg depending on version',
    specUrl: 'https://parkers.co.uk/vans-pickups/ford/transit-custom/2024-dimensions',
  },
  {
    id: 'lwb_medium',
    name: 'Medium Van LWB (Ford Transit Custom L2 H2)',
    label: 'LWB Medium Van',
    length_cm: 300,
    width_cm: 139,
    height_cm: 177,
    max_payload_kg: 1100,
    price_gbp: 80,
    mpg: 35,
    licenceType: 'car',
    licenceLabel: 'Car licence (Cat B)',
    requiresSpecialLicence: false,
    description: 'Ford Transit Custom LWB high roof. Longer floor and near-standing headroom for bigger studios.',
    specSource: 'Parkers Transit Custom: L2 floor length 2,921 mm (2012–23) / ~3,002 mm (2023-on), 1,351–1,392 mm between arches, H2 load height 1,778 mm; gross payload up to 1,395 kg',
    specUrl: 'https://parkers.co.uk/vans-pickups/ford/transit-custom/2012-dimensions',
  },
  {
    id: 'large',
    name: 'Large Van (Ford Transit L3 H3)',
    label: 'Large Van',
    length_cm: 349,
    width_cm: 139,
    height_cm: 212,
    max_payload_kg: 1200,
    price_gbp: 95,
    mpg: 30,
    licenceType: 'car',
    licenceLabel: 'Car licence (Cat B)',
    requiresSpecialLicence: false,
    description: 'Ford Transit LWB high roof (the classic hire "large van"). Compact 1-bed flats.',
    specSource: 'Ford E-Transit spec sheet / Vanreviewer Transit L3 H3: load length 3,494–3,533 mm, 1,392 mm between arches, load height 2,125 mm; payload ~1,239 kg (330 L3 H3)',
    specUrl: 'https://vanreviewer.co.uk/ford/transit/dimensions/1801/',
  },
  {
    id: 'xlwb',
    name: 'Extra-Long Van (Mercedes Sprinter L4 H2)',
    label: 'Sprinter XLWB',
    length_cm: 470,
    width_cm: 135,
    height_cm: 194,
    max_payload_kg: 1000,
    price_gbp: 105,
    mpg: 28,
    licenceType: 'car',
    licenceLabel: 'Car licence (Cat B)',
    requiresSpecialLicence: false,
    description: 'Mercedes Sprinter extra-long high roof. 4.7 m floor for long sofas; 194 cm ceiling.',
    specSource: 'Parkers Sprinter: extra-long high roof load length 4,800 mm (2013–18), ~4,700 mm (2018-on), load height 1,940 mm, 15.5 m³; Vanguide ~1,350 mm between arches; 3.5 t L4 payload ~1,038 kg',
    specUrl: 'https://www.parkers.co.uk/vans-pickups/mercedes-benz/sprinter/2018-dimensions',
  },
  {
    id: 'luton',
    name: 'Luton Van with Tail Lift',
    label: 'Luton Van',
    length_cm: 391,
    width_cm: 202,
    height_cm: 216,
    max_payload_kg: 1000,
    price_gbp: 110,
    mpg: 22,
    licenceType: 'car',
    licenceLabel: 'Car licence (Cat B)',
    requiresSpecialLicence: false,
    description: '3.5 t box body with tail lift (Ford Transit / Peugeot Boxer Luton). 1–2 bed flats.',
    specSource: 'Alcove Van Hire Luton: 3,910 × 2,020 × 2,160 mm, 17.1 m³, payload 1,150 kg; Enterprise: up to 19 m³, payload 789–1,000 kg (tail lift reduces payload)',
    specUrl: 'https://alcovanhire.co.uk/luton',
  },
  {
    id: 'luton_xl',
    name: 'Low-Floor Luton (no tail lift)',
    label: 'Low-Floor Luton',
    length_cm: 410,
    width_cm: 202,
    height_cm: 218,
    max_payload_kg: 1000,
    price_gbp: 115,
    mpg: 22,
    licenceType: 'car',
    licenceLabel: 'Car licence (Cat B)',
    requiresSpecialLicence: false,
    description: 'Longest 3.5 t box van: low floor and walk-up ramp instead of a tail lift. Small 2-bed homes.',
    specSource: 'Nationwide Hire Luton low-loader: internal 4.10 × 2.02 × 2.18 m, payload 1,000 kg',
    specUrl: 'https://nationwidehireuk.co.uk/vans-for-hire/luton-low-loader',
  },
  {
    id: 'truck_75t',
    name: '7.5-Tonne Box Truck',
    label: '7.5t Truck',
    length_cm: 600,
    width_cm: 235,
    height_cm: 225,
    max_payload_kg: 2500,
    price_gbp: 150,
    mpg: 14,
    licenceType: 'c1',
    licenceLabel: '⚠ Needs a C1 licence (or a pre-1997 car licence)',
    requiresSpecialLicence: true,
    description: '7.5 t box truck with tail lift (DAF LF / Iveco Eurocargo). Multi-bedroom homes.',
    specSource: 'Nationwide Hire 7.5 t box truck: internal 6.0 × 2.35 × 2.25 m, payload ~2,900 kg (tail lift reduces it); price: Bury Van Hire £125/day + VAT',
    specUrl: 'https://www.nationwidehireuk.co.uk/trucks-for-hire/7-5-tonne-box-truck-with-tail-lift',
  },
  {
    id: 'lorry_18t',
    name: '18-Tonne Removal Lorry',
    label: '18t Removal Lorry',
    length_cm: 731,
    width_cm: 243,
    height_cm: 243,
    max_payload_kg: 9000,
    price_gbp: 300,
    mpg: 9,
    licenceType: 'c',
    licenceLabel: '⚠ Needs a C licence + professional driver',
    requiresSpecialLicence: true,
    description: 'Rigid 18 t lorry (43 m³). Normally booked with a removal crew, not self-drive.',
    specSource: 'Nationwide Hire 18 t: internal 7.31 × 2.43 × 2.43 m, payload 9,000 kg; hire price is on application, so £300/day is a rough placeholder',
    specUrl: 'https://nationwidehireuk.co.uk/trucks-for-hire/18-tonne-curtainside-truck',
  },
];

// v3: fleet re-specified from manufacturer / hire-company data (4 Dec 2026); old saved presets are ignored.
const LOCAL_STORAGE_KEY = 'vanpack3d_vans_presets_v3';

/**
 * Loads current van presets from localStorage or returns the 10 default UK presets.
 */
export function loadVanPresets(): VanPreset[] {
  if (typeof window === 'undefined') {
    return DEFAULT_VANS;
  }
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return DEFAULT_VANS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length === DEFAULT_VANS.length) {
      return parsed;
    }
  } catch {
    // Fall back to defaults on corrupt storage
  }
  return DEFAULT_VANS;
}

/**
 * Saves customized van presets to localStorage.
 */
export function saveVanPresets(vans: VanPreset[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(vans));
  } catch (err) {
    console.warn('Could not save van presets to localStorage:', err);
  }
}

/**
 * Resets van presets to factory defaults.
 */
export function resetVanPresetsToDefault(): VanPreset[] {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(LOCAL_STORAGE_KEY);
  }
  return [...DEFAULT_VANS];
}

/**
 * Calculates internal cargo volume in cubic metres (m³).
 */
export function calculateVanVolumeM3(van: VanPreset): number {
  const volumeM3 = (van.length_cm * van.width_cm * van.height_cm) / 1_000_000;
  return Math.round(volumeM3 * 100) / 100;
}

/**
 * Computes the day-rate difference between the chosen van and the Luton Van.
 */
export function calculatePriceSavings(chosenVan: VanPreset | null, allVans: VanPreset[]): number {
  if (!chosenVan) return 0;
  const luton = allVans.find((v) => v.id === 'luton') || allVans[allVans.length - 1];
  const diff = luton.price_gbp - chosenVan.price_gbp;
  return Math.max(0, diff);
}

/**
 * Generates a plain-English reason why a leftover item could not fit inside a given van.
 * Example: "Tall Bookshelf 200cm is taller than the Large Van's 190cm height"
 */
export function getLeftoverReason(item: PlacedItem, van: VanPreset): string {
  const w = item.original_w_cm || item.w_cm;
  const d = item.original_d_cm || item.d_cm;
  const h = item.original_h_cm || item.h_cm;

  if (item.orientationLabel.toLowerCase().includes('payload')) {
    return `${item.name} (${item.weight_kg}kg) exceeds the ${van.label}'s ${van.max_payload_kg}kg payload limit`;
  }

  const maxItemDim = Math.max(w, d, h);
  const maxVanDim = Math.max(van.length_cm, van.width_cm, van.height_cm);

  if (h > van.height_cm && (h === maxItemDim || !item.can_stack_on_top)) {
    if (h > maxVanDim) {
      return `${item.name} ${h}cm is taller than the ${van.label}'s ${van.height_cm}cm height (and ${van.length_cm}cm floor)`;
    }
    return `${item.name} ${h}cm is taller than the ${van.label}'s ${van.height_cm}cm height`;
  }

  if (maxItemDim > van.length_cm) {
    return `${item.name} ${maxItemDim}cm is longer than the ${van.label}'s ${van.length_cm}cm floor`;
  }

  if (w > van.width_cm && d > van.width_cm) {
    return `${item.name} (${w}×${d}cm) is wider than the ${van.label}'s ${van.width_cm}cm width`;
  }

  return `${item.name} (${w}×${d}×${h}cm) has no remaining floor or ≥70% supported stacking space in the ${van.label}`;
}
