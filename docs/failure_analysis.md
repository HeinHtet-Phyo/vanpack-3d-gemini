# Failure analysis

Bugs found by the test suite added in December 2026 (after the hackathon). Each has a regression
test that fails on the old code and passes on the fix.

| # | Area | Found by | Effect for the user |
|---|---|---|---|
| 1 | Packer + verifier: base support | Property test (fast-check) | Valid vans rejected; worse packing |
| 2 | Packer: stacking under overhangs | Property test (fast-check) | Packer could place cargo on a fragile or non-stackable item |
| 3 | Cost engine: congestion postcode | Unit test | Demo route to SE1 7PB was not flagged for the Congestion Charge |
| 4 | Dispatcher's Note number check | Unit test | A note saying "£1,000,000" could be stamped FIGURES CHECKED ✓ |
| 5 | 3D loading list: page scroll | Playwright (iPhone 13) | On phones the page jumped down to the loading list on every animation step |
| 6 | Per-IP rate limit on Render | Live-site check | The rate limit never triggered in production: every call looked like a new client |
| 7 | Gemini model retired | Live-site check + eval | Photo measuring returned 502 on the live site: `gemini-4-argon` is no longer offered to new API keys |
| 8 | Cost engine: hire per extra trip | Realism review + unit test | Each extra trip added 0.9 of a day's hire, even when both trips fit in one working day |
| 9 | Cost engine: trip count | Realism review + benchmark | Trips used `volume ÷ 65% efficiency`, a figure nobody measured (the packer fills 27–44%) |
| 10 | Cost engine: Congestion Charge zone | New boundary tests | Whole districts (N1, NW1, E1, SE1, W1, SW1) counted as in the zone, so King's Cross, Camden Town and Mile End were charged £15 |
| 11 | Van fleet: sizes didn't match names | Spec check against manufacturer data | "Small Van (Transit Connect)" was 150 cm wide (the real van is 122 cm between the arches); several vans were 25–36 cm too wide |
| 12 | Packer: boxes carpeted the floor first | Benchmark (old vs new) | Sofas and other non-stackable items loaded late found no floor space, so vans that could fit were rejected |

---

## 1. Base support was zeroed by an unrelated item elsewhere in the van

**Input** (`tests/packer.test.ts`, "regression: failure_analysis.md #1"):
a stackable 50 cm box at the cab wall, and a non-stackable 50 cm sofa 120 cm away on the other side
of the van. Candidate: a box resting fully on top of the first box (y = 50).

**Wrong result:** `calculateBaseSupport(...) = 0` (should be `1.0`).

**Cause:** the loop rejected the candidate as soon as it saw *any* item whose top was at the same
height and which was fragile or non-stackable, **before** checking whether that item was actually
underneath the candidate's footprint.

```ts
// before
if (p.fragile || !p.can_stack_on_top) return 0;   // ran for every item at this height
const xOverlap = ...; const zOverlap = ...;
```

Two consequences:
- **Packer:** once any non-stackable or fragile item of height *h* was loaded, every stacking spot at
  height *h* anywhere in the van was refused, so loads were spread out more than needed.
- **Verifier:** the verifier re-runs the same function after packing. A box stacked correctly
  *before* the sofa was loaded would fail check 03 *afterwards*, so a van that actually fits could
  be marked REJECTED and a bigger, more expensive van recommended.

**How it was found:** the first property-test run (`tests/packer.property.test.ts`) found a random
move where the packer's own output failed check 03 after 47 cases; fast-check shrank it to 11 items.

**Fix:** skip items whose footprint does not overlap the candidate; only then apply the
fragile/non-stackable rule (`src/features/packer.ts`, `calculateBaseSupport`).

## 2. A later item could be slid underneath an earlier item's overhang

**Input** (shrunk by fast-check): a Micro van; a 48 × 51 cm stackable board on the floor, a
50 × 68 cm non-stackable board stacked on it with 72 % support (so 28 % overhangs), then three tiny
5 cm non-stackable boxes.

**Wrong result:** the packer put a 5 cm box on the floor *under the overhang*, so the board above
was resting on it. The verifier then failed check 03 (resting on a non-stackable item). In another
shrunk case the item slid underneath was fragile, and check 05 failed.

**Cause:** the packer only looked **down** from each new item (base support). It never checked
whether an already placed item would end up **above** the new one. Fragile and non-stackable rules
are about what is above an item, so they were only enforced in one direction.

**Fix:** new `violatesStackingRules()` in `src/features/packer.ts`, called for every candidate
position. It rejects a position if the new item would be above a fragile item, if the new item is
fragile and something is already above it, or if the new item is non-stackable and something
already rests on its top.

**After the fix:** 9,000 random moves (3 runs × 3,000) with no counterexample; the property test now
runs 500 cases on every CI build.

## 3. "SE1 7PB" was read as outward code "SE17"

**Input:** `isCentralLondonCongestionPostcode('SE1 7PB')`, the destination in the README's demo
move (Waterloo, inside the Congestion Charge zone).

**Wrong result:** `false`.

**Cause:** the function strips spaces first ("SE17PB") and then took the outward code with a
greedy regex `^[A-Z]{1,2}\d[A-Z\d]?`, which matched `SE17` (Walworth). The same thing broke
`E1 6AN` → `E16`, `N1 9GU` → `N19` and `NW1 6XE` → `NW16`.

**Fix:** a full UK postcode always ends in a 3-character inward code (digit + 2 letters), so the
outward code is now everything before the last 3 characters. Outward-only input ("SE1") still works.
`SE17 1AA` and `N19 5AA` are correctly outside the zone.

## 4. "£1,000,000" was read as 1000 and 0

**Input:** a Dispatcher's Note containing `£1,000,000`, checked against the verified JSON for
the Small Studio demo.

**Wrong result:** the extractor returned `['1000', '0']`. Both numbers are in the verified JSON
(`max_payload_kg: 1000`, `congestion_cost_gbp: 0`), so the note passed: **FIGURES CHECKED ✓**.

**Cause:** the separator regex `(\d),(\d{3})\b` replaces matches without overlapping, so in
`1,000,000` it consumed `1,000` and left `,000`.

**Fix:** match the whole grouped number (`\d{1,3}(?:,\d{3})+`) and strip all its commas at once.
Lists such as `1,2` and `3, 500` are still read as separate numbers.

## 5. The loading animation scrolled the whole page on phones

**Input:** iPhone 13 viewport, Small Studio demo, press **Play loading** while reading the answer.

**Wrong result:** `window.scrollY` changed by **238 px** within 2.5 s; the page kept jumping to
the loading-sequence list. Found while reviewing the Playwright screenshots, which kept showing the
wrong part of the page.

**Cause:** each animation step highlights the current row with
`row.scrollIntoView({ block: 'nearest' })`. `scrollIntoView` scrolls **every** scrollable
ancestor, including the window. On desktop the list sits beside the 3D view, so this was barely
visible; on a phone the list is below the fold, so the page scrolled.

**Fix:** scroll only the list container (`list.scrollBy(...)`) when the row is outside it
(`src/features/scene3d.tsx`). `e2e/demo.spec.ts` now asserts the page does not move during playback
(fails at 238 px before the fix, passes after).

Also fixed in the same pass (layout, not logic): step tabs were truncated on a 390 px screen
("1 YOUR STUF"), and the sticky header plus step bar used about 21% of the screen. On phones the
header now scrolls away and the tabs use short labels.

## 6. The rate limit never triggered behind Render

**Input:** 11 `POST /api/gemini/explain-plan` calls within a minute to the live site.

**Wrong result:** none got `429`; `/health` showed the daily counter fall by 11. The unit test
passed, because it sent a single-hop `X-Forwarded-For`.

**Cause:** Express was set to `trust proxy = 1`, so `req.ip` was the *last* `X-Forwarded-For`
entry. On Render's free plan the request passes Cloudflare and then Render's own proxy, so the
header is `[client, Cloudflare edge, Render proxy]` (measured with a temporary endpoint that
returned only salted hashes). The last two change on every request, so every call had a new key.

**Fix:** trust exactly 3 hops on Render (`TRUST_PROXY=3` in `render.yaml`, and the default
when Render's `RENDER` env var is set). `req.ip` is now the real client, and entries a client
adds to the left are still ignored. A new server test reproduces the live header layout, with
rotating proxy IPs and a forged prefix; it fails on the old setting (200 instead of 429) and
passes now.

## 7. The Gemini model was retired for new keys

**Input:** any photo on the live site, or the accuracy eval, with a newly created API key.

**Wrong result:** `502` on the live site; `404` in the eval: "models/gemini-4-argon is no longer
available to new users". The suggested replacement `gemini-4-carbon` (and `gemini-4-neon`)
has a free-tier quota of 0.

**Cause:** the model name was hard-coded; the demo mode masked it locally, and the e2e test
uses demo moves, so nothing exercised a real Gemini call.

**Fix:** default to `gemini-3.8-flash` (free tier), overridable with `GEMINI_MODEL`, and the
accuracy eval uses the same setting so it measures the model the app actually runs.

---

## 8. An extra trip cost 0.9 of a day's hire

**Input** (`tests/costEngine.test.ts`, "two trips on the same day cost ONE day of hire"): 28 boxes in
the Micro van (2 trips, a job of a few hours).

**Wrong result:** hire = day rate × (1 + 0.9 × extra trips) = 1.9 days, though the whole job takes
half a day.

**Fix:** hire days come only from the job's total hours (`ceil(hours ÷ 9)`, minimum 1). An extra trip
now costs what it really costs: fuel for the extra miles, time and, if movers are paid, their hours.
**Consequence:** with friends helping, two trips in a cheaper van can now be the cheaper option in
cash. The app says so, and shows the extra time.

## 9. Trips were "volume ÷ 65% efficiency"

**Wrong:** `trips = max(packer trips, ceil(item volume ÷ (van volume × 0.65)))`. The 65% was never
measured; the benchmark shows the packer fills 27% (old) to 44% (new) of the recommended van.

**Fix:** trips come from the packer only. Load what fits, re-pack the leftovers into an empty van, and
repeat until everything is placed. An item bigger than the empty van is reported as "can't carry
everything" rather than given a trip count. Volume ÷ van volume is shown only as a hint (a theoretical
minimum). Test: "28 boxes need exactly as many Micro van trips as re-packing the leftovers takes".

## 10. The Congestion Charge zone was a list of postcode districts

**Input:** N1 9GU (King's Cross), NW1 8NH (Camden Town), E1 4NS (Mile End), SE1 6TH (Elephant &
Castle side of SE1).

**Wrong result:** all four were flagged as inside the zone. All are outside.

**Fix:** test the postcodes.io coordinates against TfL's official boundary polygon (see
[assumptions.md §3](assumptions.md#3-congestion-charge-zone)). Districts are only a fallback until
coordinates arrive, and partly-inside districts return "maybe". There are 18 postcode tests, including
the borderline NW1 2DB (outside) vs WC1H 0AJ (inside) on either side of Euston Road, plus a Playwright check.

## 11. Van sizes didn't match the vans they were named after

Checked against manufacturer brochures and hire-company load sizes ([assumptions.md §2](assumptions.md#2-van-fleet)).
The "Small Van (Transit Connect SWB)" was 180 × 150 × 120 cm. A real L2 is 215 cm long and 122 cm
between the arches. The Medium and Large vans were 36–39 cm too wide (the maximum width, not
between the arches), and the "Luton XL" (450 cm) doesn't exist as a 3.5 t car-licence van.

**Fix:** every van now matches a named model and cites its source (`specSource`, `specUrl`; a test
checks every van has one). **The demo story changed:** the Micro van fails (mattress longer than its
181 cm floor) and the Small van fits, so the old "Small fails by 10 cm, book the Medium" story was
dropped rather than kept by tuning sizes.

## 12. The packer laid boxes on the floor before sofas

**Input** (`tests/packer.test.ts`, "recovers moves the legacy order fails"): a 160 × 120 × 100 cm
space, 6 medium boxes and a 150 × 80 cm two-seat sofa that can't be stacked on.

**Wrong result:** the old order packs stackable items first, so the boxes spread across the floor
and the sofa has nowhere to go.

**Fix:** `packVan` now tries four orders (floor-first, the old order, by volume, by footprint) and keeps
the plan that places the most volume. Long items such as lamps, rugs and bed frames may lie down;
fridges, TVs and plants may not. Property tests check that every order obeys all the rules and
that the new packer never places less volume than the old one. The old packer is kept as
`packVanLegacy` and benchmarked alongside the new one (README).

## How much did #1 and #2 matter on realistic moves?

Running the pre-fix packer (commit `891b982`) on the 50 benchmark moves × 10 vans
(`scripts/benchmark.ts`, seed 42) and auditing its output with the current verifier:

| | Packings | Broke a stacking rule (checks 1–5) | Vans that fit everything |
|---|---|---|---|
| Before fixes | 500 | **20 (4%)** | 184 |
| After fixes | 500 | **0** | 184 |

All 20 bad packings were in vans that already failed because of leftovers, so no recommendation
changed on this benchmark. The bugs still mattered: the property tests found random moves where
they produced an invalid plan or rejected a van that fits.

## Known limitation (not a bug, kept as a documented test)

The number check proves every figure in Gemini's note **exists** in the verified data, not that it
is **used in the right place**: "the van costs £140" passes if 140 is the van's height in cm. See
`tests/dispatcherNote.test.ts`, "known limitation".
