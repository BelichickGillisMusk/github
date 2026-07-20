# NorCal CARB Mobile — Dual-Facing App Implementation Plan (Google Ecosystem)

**Project owner / admin identity:** `bryan@norcalcarbmobile.com` (already the hardcoded Firebase admin in `workers/silverback-ai-studio/firestore.rules` — reuse the same pattern here).

**Scope:** Two applications sharing one Google Cloud / Firebase project:

1. **Public Customer Interface** — captures demographics, attributes leads to affiliates, and redirects customers to the CARB Clean Truck Check compliance portal. Ships first, before the June compliance deadline.
2. **Internal Admin Portal** — password-protected AppSheet app for Bryan and staff, integrating the AI capabilities from the uploaded operations guides (e.g., the 15-Skill Autonomous Operations Platform), with 1-Tap VIN OCR, real-time CRM sync, and AI workflow automations.

**Stack constraint:** Google-only — Google AI Studio, Vertex AI, Gemini, Firebase, Google Cloud (Cloud Run, Cloud Functions, Cloud Workflows, Pub/Sub, BigQuery), AppSheet, Google Analytics 4.

**Relationship to this repo today:** `norcalcarbmobile.com` (Cloudflare Worker in `workers/norcalcarbmobile/`) stays as the SEO/brochure front door. The new customer app lives on Firebase (e.g., `app.norcalcarbmobile.com`) and the brochure site's CTAs link into it. The CSV mini-CRM in `norcal-toolkit/` (`03_crm_tracker.py`, `data/crm.csv`) is the seed dataset that migrates into Firestore.

> **Note on the uploaded guides:** the "15-Skill Autonomous Operations Platform" and related guides referenced in the brief are **not yet in this repository**. When available, commit them under `docs/norcalcarb-google-dual-app/guides/` so the skill-to-automation mapping in §3.3 can be finalized against the actual guide text.

---

## 1. Target architecture

```
                        ┌─────────────────────────────────────────────┐
                        │        Google Cloud project: norcalcarb      │
                        │        (one project, two app surfaces)       │
                        └─────────────────────────────────────────────┘

 PUBLIC (customers)                                    INTERNAL (staff)
 ┌──────────────────────────┐                          ┌──────────────────────────┐
 │ Firebase Hosting / App    │                          │ Google AppSheet app       │
 │ Hosting (web app, PWA)    │                          │ (password-protected,      │
 │  • Demographic Intake     │                          │  Google Sign-In only)     │
 │    Logger                 │                          │  • 1-Tap VIN OCR          │
 │  • Affiliate Attribution  │                          │  • CRM pipeline views     │
 │    Core                   │                          │  • AI automation buttons  │
 │  • Smart Redirect Gate ───┼──► CARB Clean Truck      └───────────┬──────────────┘
 └────────────┬─────────────┘     Check portal                      │
              │                   (cleantruckcheck.arb.ca.gov)      │
              ▼                                                     ▼
 ┌──────────────────────────────────────────────────────────────────────────┐
 │ Firestore (single source of truth)                                        │
 │   leads / affiliates / attributions / vehicles / jobs / automations_log   │
 └──────────┬──────────────────────────┬────────────────────────────────────┘
            │ triggers                 │ sync (Cloud Function ⇄ AppSheet API)
            ▼                          ▼
 ┌────────────────────┐   ┌─────────────────────────────────────────────┐
 │ Cloud Functions     │   │ AI layer                                     │
 │ (2nd gen, Node)     │   │  • Gemini API (prototyped in AI Studio)      │
 │  • intake validate  │   │  • Vertex AI (production endpoints, OCR,     │
 │  • attribution      │   │    lead scoring, doc extraction)             │
 │  • redirect logging │   │  • Cloud Workflows (multi-step automations)  │
 └────────────────────┘   └─────────────────────────────────────────────┘
            │
            ▼
 ┌────────────────────┐   ┌────────────────────┐
 │ GA4 + BigQuery      │   │ Firebase Auth +     │
 │ (attribution &      │   │ App Check           │
 │  funnel analytics)  │   │ (abuse protection)  │
 └────────────────────┘   └────────────────────┘
```

**Key decisions**

- **One GCP project** (`norcalcarb-prod`, plus `norcalcarb-dev`) so Firestore, Auth, Functions, Vertex AI, and AppSheet share data and IAM. Firebase and AppSheet both attach to it.
- **Firestore is the single source of truth.** AppSheet reads/writes Firestore through a thin Cloud Run connector (AppSheet's native databases are Sheets/AppSheet DB/Cloud SQL; the connector pattern keeps Firestore canonical — see §3.2 for the alternative if the connector is too heavy).
- **Gemini prototyping happens in Google AI Studio**, then graduates to **Vertex AI** endpoints for production (quota, monitoring, IAM-scoped service accounts instead of API keys).
- **No secrets in client code.** All Gemini/Vertex calls go through Cloud Functions/Cloud Run with service-account auth; Firebase App Check gates the public endpoints.

---

## 2. Workstream A — Public Customer Interface (ships first)

Goal: a customer lands (from the brochure site, a Google Business Profile link, or an affiliate link), enters minimal info, and is handed off to the CARB Clean Truck Check portal — with the demographic record and affiliate attribution captured before the redirect. Must be live before the June compliance deadline, so this workstream has no dependencies on Workstream B.

### 2.1 Demographic Intake Logger

- **UI:** single-page form (Firebase Hosting, mobile-first — truckers on phones). Fields: name, phone, email, fleet size, vehicle type(s), ZIP/county, preferred language (EN/ES), how-did-you-hear. Progressive disclosure: only name + phone required to proceed; everything else optional.
- **Storage:** `leads/{leadId}` in Firestore with server timestamp, GA4 client ID, and the attribution snapshot from §2.2.
- **Validation & enrichment:** Cloud Function trigger on lead create — normalize phone to E.164, geocode ZIP to county (Google Maps Geocoding API), flag counties in the NorCal service area, and call a Gemini prompt (via Vertex AI) to classify lead quality (fleet size × urgency × service area) into `hot/warm/cold`.
- **Privacy:** consent checkbox + link to privacy policy on the brochure site; Firestore security rules deny all public reads (writes only via the Function endpoint with App Check).

### 2.2 Affiliate Attribution Core

- **Link format:** `app.norcalcarbmobile.com/go?aff=<affiliateId>&c=<campaign>` plus standard UTMs. Affiliates get short links from this format.
- **Capture:** first touch persisted immediately (Firestore `attributions/{sessionId}` + first-party cookie/localStorage with a defined attribution window), so attribution survives even if the customer bounces and returns directly later. Last-touch also recorded; report both.
- **Ledger:** `affiliates/{affiliateId}` holds partner metadata and payout terms; a Cloud Function stamps every lead and every completed job with the winning attribution and appends to an append-only `attribution_events` collection (audit trail for payouts).
- **Analytics:** GA4 events (`affiliate_visit`, `intake_started`, `intake_completed`, `redirect_fired`) with the affiliate ID as a parameter; enable the free GA4 → BigQuery export so payout reports are a SQL query, not a manual pull.

### 2.3 Smart Redirect Gate

- **Behavior:** after intake (or on "skip"), an interstitial confirms what happens next, fires the `redirect_fired` event, writes the redirect record to the lead, then forwards to the CARB Clean Truck Check portal (`cleantruckcheck.arb.ca.gov`). "Smart" logic:
  - If the lead is in-service-area and `hot`, show a "Want us to just handle it? Book a mobile test" branch before the portal link (books via phone link or a Firestore-backed booking request).
  - Language-aware: Spanish speakers get the Spanish interstitial and the portal's Spanish resources.
  - Deadline-aware: interstitial displays the customer's next compliance deadline window when derivable from intake answers.
- **Never a dead end:** the CARB portal link always renders even if logging fails (log asynchronously; redirect is not blocked on the write).

### 2.4 Definition of done for Workstream A

- Form live at `app.norcalcarbmobile.com`, linked from the brochure site's CTAs.
- A test affiliate link produces: attribution doc → lead doc with attribution snapshot → GA4 event chain → redirect record → landing on the CARB portal.
- Firestore rules reviewed (public writes only through the App Check-gated Function; reads admin-only).
- Lighthouse mobile performance ≥ 90 (this page is the business's front door on cellular connections).

---

## 3. Workstream B — Internal Admin Portal (AppSheet)

Goal: a password-protected internal app on Bryan's phone — "AI at your fingertips" — that surfaces the same Firestore data and turns the uploaded operations guides into tap-level automations.

### 3.1 Access & security

- AppSheet app locked to Google Sign-In, allow-list: `bryan@norcalcarbmobile.com` (admin) + named staff accounts (viewer/operator roles), mirroring the admin/viewer role pattern already used in `workers/silverback-ai-studio/firestore.rules`.
- AppSheet security filters per role; audit log slice showing `automations_log`.

### 3.2 Data plumbing (real-time CRM sync)

- **Primary pattern:** Cloud Run connector exposing Firestore collections (`leads`, `vehicles`, `jobs`, `affiliates`) to AppSheet via its API/data-source interface; Firestore triggers push changes to AppSheet (webhook) so the portal is real-time, and AppSheet edits write back through the connector.
- **Fallback pattern (faster to ship):** AppSheet Database as the portal's working store with a bidirectional sync Cloud Function (Firestore trigger → AppSheet API; AppSheet bot → HTTPS Function). Choose this if the connector adds too much surface for v1 — the sync contract is the same either way.
- **Migration:** one-time script imports `norcal-toolkit/data/crm.csv` (and `leads.csv`) into Firestore; `03_crm_tracker.py` gets a `--firestore` export so nothing is lost during transition, then the CSV workflow is retired.

### 3.3 AI capabilities (from the uploaded guides)

Map each skill in the 15-Skill Autonomous Operations Platform guide to one of three implementation tiers (finalize once the guides are committed — see note at top):

| Tier | Mechanism | Examples |
|---|---|---|
| Tap-triggered | AppSheet action button → Cloud Function → Gemini/Vertex | 1-Tap VIN OCR, draft follow-up email/SMS, summarize lead history |
| Event-triggered | Firestore trigger → Cloud Workflows | new hot lead → notify + draft outreach; job completed → invoice + review request (replaces `04_invoice_generator.py`, `05_review_request.py`) |
| Scheduled | Cloud Scheduler → Cloud Workflows | daily pipeline digest (replaces `daily_workflow.py`), follow-ups due, compliance-deadline sweeps |

- **1-Tap VIN OCR:** AppSheet camera capture → image to Cloud Storage → Cloud Function calls Gemini multimodal (Vertex AI) to extract the 17-char VIN with checksum validation → decode via the free NHTSA vPIC dataset mirrored into Firestore → vehicle record pre-filled (year/make/model/GVWR → CARB applicability) for confirmation. Fall back to Document AI OCR if Gemini extraction accuracy on door-jamb photos is insufficient.
- **Lead scoring / prioritization:** the §2.1 Gemini classifier's output surfaces as the portal's default sort.
- **All prompts** are versioned in this repo (`docs/norcalcarb-google-dual-app/prompts/`) and iterated in Google AI Studio before promotion to Vertex AI.

### 3.4 Definition of done for Workstream B

- Bryan signs in on his phone, sees the live pipeline, snaps a VIN, and gets a pre-filled vehicle record in one tap.
- A change made in the public intake form appears in the portal without manual refresh beyond AppSheet's sync interval.
- At least the top-3 guide skills are live as automations with entries in `automations_log`.

---

## 4. Workstream C — Scalability, performance, mobile apps

- **Serverless-first:** Firebase Hosting/App Hosting + Cloud Functions 2nd gen + Cloud Run scale to zero and burst automatically; no capacity planning at this business's traffic level, with headroom if an affiliate campaign spikes.
- **Performance:** static-first public app (minimal JS, no heavy framework needed for one form + interstitial), Firebase CDN edge caching, image-free critical path, GA4 loaded async.
- **Android & iOS via Firebase:**
  - v1: ship the public app as a **PWA**, then wrap as an Android **Trusted Web Activity** for a Play Store listing — near-zero extra code.
  - v2 (if native features are needed): **Flutter** app sharing the same Firebase backend (FlutterFire: Auth, Firestore, Analytics, Messaging), giving Android + iOS from one codebase; distribute betas via **Firebase App Distribution**; add **Firebase Cloud Messaging** for compliance-deadline reminder pushes (a real retention hook for annual/semiannual re-testing).
  - The internal portal needs no store presence — AppSheet's own mobile apps cover iOS/Android natively.
- **Observability:** Cloud Logging/Monitoring dashboards + alerting on Function error rates; GA4 + BigQuery for funnel and affiliate reporting; budget alerts (see §5).

---

## 5. Workstream D — Google Developer Program & cost posture

- **Free tiers carry v1 entirely:** Firebase Spark→Blaze (Blaze required for outbound Functions calls, but usage stays within always-free quotas at current volume), Firestore free quota, Cloud Run/Functions free tier, GA4 + BigQuery export (free), AppSheet Starter via Google Workspace, NHTSA vPIC (free, non-Google but public-domain data mirrored into Firestore).
- **Credits:** apply the Google Cloud new-customer credit ($300) to the prod project if eligible; claim **Google Developer Program** member benefits on Bryan's developer profile — including Cloud credits and **Google Cloud Skills Boost** credits where offered.
- **Badges & classes ("passport"):** route learning through Google Cloud Skills Boost / Cloud Innovators so completed labs earn profile badges. Priority paths, matched to this build: *Firebase fundamentals*, *Build with Gemini/Vertex AI*, *AppSheet automation*. Track completions in this doc's changelog.
- **Guardrails:** set GCP budget alerts at $10/$25/$50; all AI calls proxied server-side so a scraped key can't burn quota; Vertex AI quotas set to modest ceilings.

---

## 6. Phasing & sequencing (no calendar estimates — dependency order only)

| Phase | Deliverable | Depends on |
|---|---|---|
| 0 | GCP + Firebase projects, Auth, Firestore, budget alerts, GA4 property | — |
| 1 | **Workstream A live**: intake form + attribution + redirect gate on `app.norcalcarbmobile.com`, brochure-site CTAs updated (via `sites/` / worker edit per repo conventions) | 0 |
| 2 | CRM migration from `norcal-toolkit` CSVs; AppSheet portal with pipeline views + Google Sign-In allow-list | 0 |
| 3 | 1-Tap VIN OCR + Gemini lead scoring (AI Studio → Vertex promotion) | 2 |
| 4 | Guide-skill automations (event + scheduled tiers), invoice/review flows replacing the Python scripts | 2, 3, guides committed |
| 5 | PWA → TWA Android listing; FCM deadline reminders; Flutter evaluation for iOS | 1 |
| 6 | Affiliate payout reporting in BigQuery; observability dashboards | 1 |

Phase 1 is the June-deadline-critical path and is deliberately decoupled from everything else.

## 7. Risks

- **AppSheet ⇄ Firestore is not native** — the connector/sync Function is the main custom plumbing; mitigate by keeping the sync contract small (4 collections) and choosing the fallback pattern (§3.2) if v1 stalls.
- **Uploaded guides not in repo** — §3.3 mapping is provisional until they're committed.
- **Attribution loss on redirect** — the CARB portal is third-party; conversion there can't be tracked. Mitigation: treat `redirect_fired` as the conversion event for affiliate payouts, and capture "booked with us instead" as the higher-value branch.
- **Domain/DNS:** `app.` subdomain needs a one-time DNS entry (Cloudflare-managed zone today) pointing at Firebase Hosting — same one-time-manual-DNS caveat as the repo's existing custom-domain workflow.

## Changelog

- 2026-07 — Initial plan committed (requested by project lead, `bryan@norcalcarbmobile.com`).
