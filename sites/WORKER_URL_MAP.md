# Worker ↔ URL map (one URL = one worker)

**Hard rule:** A hostname (custom domain or `*.workers.dev` name) may be bound to **exactly one** Cloudflare Worker. Never attach the same route to two workers. Never keep a deleted legacy worker live on Cloudflare if a generated replacement owns its domain.

Account: Silverbackai Agency (`bafa242dd95d3fdce72540d20accd0a2`)

Source of truth in git:

| Kind | Path |
|------|------|
| Brochure / CARB / law sites | `sites/sites.json` → `sites/dist/<id>/` via `node sites/build.mjs` |
| Hand-written agency workers | `workers/<name>/wrangler.toml` |

## Agency / product workers (`workers/`)

| Worker name | Source | Custom domain(s) | workers.dev |
|-------------|--------|------------------|-------------|
| `silverbackai` | `workers/silverbackai/` | `silverbackai.agency`, `www.silverbackai.agency` | `https://silverbackai.silverbackai.workers.dev/` |
| `silverbackai-toolkit` | `workers/silverbackai-toolkit/` | `toolkit.silverbackai.agency` | `https://silverbackai-toolkit.silverbackai.workers.dev/` |
| `security-silverbackai` | `workers/security-silverbackai/` | `security.silverbackai.agency/*` | `https://security-silverbackai.silverbackai.workers.dev/` |
| `portfolio-showcase` | `workers/portfolio-showcase/` | `showcase.silverbackai.agency` (+ `/rent-ruby` for rent-roll) | `https://portfolio-showcase.silverbackai.workers.dev/` |
| `norcalcarbmobile` | `workers/norcalcarbmobile/` | *(routes commented — attach only after preview OK)* `norcalcarbmobile.com`, `www.norcalcarbmobile.com` | `https://norcalcarbmobile.silverbackai.workers.dev/` |

`workers/silverback-ai-studio/` is **not** a Cloudflare Worker (Cloud Run).

## Generated brochure sites (`sites/dist/`)

Worker **name** = `sites.json` `id`. Custom domain = `sites.json` `domain`. Deploy via `.github/workflows/deploy-sites.yml` only.

| Worker name | Custom domain | workers.dev |
|-------------|---------------|-------------|
| `chigbulaws` | `chigbulaws.com` | `https://chigbulaws.silverbackai.workers.dev/` |
| `mobilecarbsmoketest` | `mobilecarbsmoketest.com` | `https://mobilecarbsmoketest.silverbackai.workers.dev/` |
| `cleantruckcheck-roseville` | `cleantruckcheckroseville.com` | `https://cleantruckcheck-roseville.silverbackai.workers.dev/` |
| `cleantruckcheck-fairfield` | `cleantruckcheckfairfield.com` | `https://cleantruckcheck-fairfield.silverbackai.workers.dev/` |
| `cleantruckcheck-lodi` | `cleantruckchecklodi.com` | `https://cleantruckcheck-lodi.silverbackai.workers.dev/` |
| `carbteststockton` | `carbteststockton.com` | `https://carbteststockton.silverbackai.workers.dev/` |
| `cleantruckcheck-stockton` | `cleantruckcheckstockton.com` | `https://cleantruckcheck-stockton.silverbackai.workers.dev/` |
| `cleantruckcheck-hayward` | `cleantruckcheckhayward.com` | `https://cleantruckcheck-hayward.silverbackai.workers.dev/` |
| `carb-clean-truck-check` | `carb-clean-truck-check.com` | `https://carb-clean-truck-check.silverbackai.workers.dev/` |
| `mobilecarbtest` | `mobilecarbtest.com` | `https://mobilecarbtest.silverbackai.workers.dev/` |
| `mobilesmoketest` | `mobilesmoketest.com` | `https://mobilesmoketest.silverbackai.workers.dev/` |

Custom `[[routes]]` in generated `wrangler.toml` files stay **commented** until DNS is ready; attach the domain once in the dashboard (or uncomment + deploy), then leave it alone.

## Known dual-worker conflicts (resolved in git — clean up dashboard if leftovers remain)

### 1. Stockton — **the** one-URL / two-workers bug

| | Legacy (wrong) | Canonical (correct) |
|--|----------------|---------------------|
| Worker name | `cleantruckcheckstockton` (no hyphen) | `cleantruckcheck-stockton` (hyphen) |
| Source | `workers/cleantruckcheckstockton/` (**deleted**) | `sites/dist/cleantruckcheck-stockton/` |
| Domain | `cleantruckcheckstockton.com` | `cleantruckcheckstockton.com` |

What landed in git:

- Sites rebuild (`#9` / `9ed8539`) removed the legacy worker folder and generated the hyphenated replacement.
- Stale workflow `.github/workflows/deploy-stockton-worker.yml` still targeted the deleted path — **removed** so it cannot resurrect the orphan worker name.

**Dashboard one-time cleanup (if still present):**

1. Cloudflare → Workers → if `cleantruckcheckstockton` exists, remove its custom domain / routes, then **delete** that worker.
2. Ensure `cleantruckcheckstockton.com` (and `www` if used) is attached **only** to `cleantruckcheck-stockton`.

### 2. dmc-properties (already fixed in repo — PR #44)

- Orphan `workers/dmc-properties/` (only `rent-roll.html`, no `wrangler.toml`) caused Cloudflare Git-integration build failures.
- Rent-roll is served by **`portfolio-showcase`** at `showcase.silverbackai.agency/rent-ruby`.
- If a Cloudflare project named `dmc-properties` still exists in the dashboard, delete that project so it stops building on every push.

## Do not recreate

- `workers/cleantruckcheckstockton/`
- `workers/dmc-properties/`
- A second deploy workflow for any site that already deploys via `deploy-sites.yml`

## How to verify

```bash
# Repo inventory
rg -n '^name\s*=' workers/*/wrangler.toml sites/dist/*/wrangler.toml
jq -r '.sites[] | "\(.id)\t\(.domain)"' sites/sites.json

# Live smoke (GitHub Actions → 🩺 Site Health Check, or locally with CF egress)
curl -fI "https://<worker-name>.silverbackai.workers.dev/"
curl -fI "https://<custom-domain>/"
```
