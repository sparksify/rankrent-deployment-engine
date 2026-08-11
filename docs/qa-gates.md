# QA gates

QA runs in two layers. Errors **block a release**; warnings are advisory.

## Layer 1 — model-level QA (`packages/compiler/src/qa/qa.ts`)

Runs against the compiled `site-model.json` *before* Astro builds, so most SEO/integrity failures
are caught deterministically and cheaply. `runQa(model)` returns `{ ok, findings[], summary }` and
the CLI exits non-zero when `ok === false`.

| Check | Severity | Fails when |
|---|---|---|
| `internal-links` | error | A nav/footer/breadcrumb target does not resolve to a real page |
| `duplicate-titles` | error | Two pages share an SEO title (cannibalization) |
| `duplicate-descriptions` | error | Two pages share a meta description |
| `canonical-consistency` | error | `canonical` ≠ `origin + slug` |
| `structured-data` | error | JSON-LD missing `@type`, unserializable, FAQPage without `mainEntity`, or rating/review without evidence |
| `sitemap-coverage` | error | An indexable page is missing from the sitemap, or a noindex page is present |
| `robots` | error | Missing robots directive, or an indexable page marked `noindex` |
| `conversion-elements` | error | A page has no CTA/form/phone; contact page missing a lead form |
| `unverified-claims` | error | Rendered copy contains a fabricated trust claim without evidence |
| `heading-structure` | error / warning | No H1 source (error) or multiple H1 candidates (warning) |
| `nav-targets` | warning | Primary navigation is empty |

## Layer 2 — build-output QA (`cli.ts` `checkDist()`)

After `astro build`, confirms the emitted artifacts exist:

- `dist/` exists and `index.html` emitted (build success)
- a sitemap emitted (`sitemap-index.xml` / `sitemap-0.xml`)
- `robots.txt` emitted

## Where gates run

- `npm run qa` — Layer 1 only (fast, no build). Exit 1 on error.
- `npm run pipeline` — Layer 1 → if OK, build → Layer 2. Halts on any failure.
- `npm test` — unit tests that assert the gates themselves catch injected regressions
  (duplicate title, fabricated claim, schema rating, broken link).

## Extending QA

Add a check function in `qa/qa.ts`, push findings with a `check` slug + `severity`, and add the
slug to the `CHECKS` list. Add a matching regression test in `test/qa.test.ts`. Prefer model-level
checks (deterministic, fast) over post-build parsing when the signal exists in the model.

## Severity policy

Anything that would ship a broken, duplicative, non-crawlable, non-converting, or **deceptive**
page is an **error** and blocks release. Cosmetic or ambiguous signals are warnings.
