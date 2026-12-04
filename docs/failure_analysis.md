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
