# Media Engine

Media is a **first-class pipeline stage**, not an afterthought bolted onto the
compiler:

```
Blueprint → Design System → Media Plan → Generate Candidates → Select / QA →
Media Manifest → Compile → Visual QA
```

Source: `packages/compiler/src/media/`. Run it with `rrde media <fixture>`.
It writes committed artifacts (images + manifest) that the compiler then
consumes — so day-to-day `compile`/`deploy` never need a browser.

## Stages

1. **Media Plan** (`media/plan.ts`, pure): derive the required slots +
   art-direction briefs from the **Blueprint** (services, geography) and
   **Design System** (archetype, palette). Deterministic. Slots: `hero`,
   `method`, `area`, and one `service:<id>` per primary service. Each slot
   carries dimensions, a brief (subject + mood), a **provenance policy** (which
   image kinds are acceptable in production), and honest alt text.

2. **Generate Candidates** (`media/generator.ts`): a swappable `MediaGenerator`
   turns each slot's brief into N candidate images. Today: `SvgDioramaGenerator`
   — deterministic, **palette-driven** SVG compositions (hero dusk scene, method
   cross-section, area map, service tiles). An `AiImageGenerator` or
   `StockProvider` can implement the same interface later without changing the
   pipeline.

3. **Rasterize** (injected): candidates are rasterized to JPEG. The rasterizer
   is **injected** (`RasterizeFn`) so the engine core stays browser-free and
   unit-testable; the `rrde media` CLI wires a Playwright/Chrome rasterizer,
   tests pass a stub.

4. **Select / QA** (`media/engine.ts`): each candidate is QA-checked (valid
   JPEG, byte budget, aspect ratio matches the plan, sufficient resolution). The
   first QA-passing candidate per slot is selected. Failures are reported.

5. **Media Manifest**: the engine writes the resolved `MediaManifest`
   (`media/<assetId>.json`) — selected `src`, provenance, alt, and
   `depictsRealWork: false`. This replaces any hand-authored manifest.

6. **Compile → Visual QA**: `buildSiteModel` attaches the manifest to
   `model.media`; components render real `<img>` slots. `scripts/shoot.mjs`
   captures desktop + mobile screenshots with basic checks (overflow, broken
   images, CTA/form presence).

## Integrity

Every image carries a typed **provenance** (`operator_provided`,
`licensed_stock`, `ai_generated`, `generated_diagram`, `geographic_reference`,
`placeholder`) and `depictsRealWork`. Generated/stock/AI imagery is **never**
presented as an actual completed customer project; only `operator_provided`
photos may be captioned as real work. The current concrete images are honest
`placeholder`/`generated_diagram`/`geographic_reference` illustrations —
production still requires real photography dropped into the same slots (the plan
already declares each slot's acceptable production provenances).

## Extending

- **Real photos**: implement a `MediaGenerator` (AI or stock) returning
  candidates with `operator_provided`/`licensed_stock`/`ai_generated`
  provenance; the Select/QA + manifest stages are unchanged.
- **More slots**: add them in `buildMediaPlan`; components read by slot role/id.
- Scoped to the **Concrete Leveling** golden site for now; not yet run for other
  niches.

## AI generator (photorealistic)

`rrde media <fixture> --ai` swaps the SVG diorama for `AiImageGenerator`
(`media/ai-generator.ts`), which produces photorealistic JPEG candidates via
Google's Gemini image model through OpenRouter (`OPENROUTER_API_KEY` in the
environment). Candidates are tagged `ai_generated`, never presented as real
completed work, and are crop/scale-fit to each slot's exact dimensions before
the same Select/QA + manifest stages. Non-deterministic by nature (the model is
swapped under the same `MediaGenerator` interface).

## Brand logo

`rrde brand <fixture>` generates a horizontal-lockup brand logo (light + dark)
from the derived site name — never renaming the business — and attaches it to
the committed media manifest as `logoLight`/`logoDark` slots. Header/Footer
render the lockup when present, falling back to the vector mark otherwise.
