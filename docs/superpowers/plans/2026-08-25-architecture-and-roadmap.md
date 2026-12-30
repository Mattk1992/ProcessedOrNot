# ProcessedOrNot — Firebase Architecture & Sprint Roadmap

**Date:** 2026-08-25
**Spec:** `flutter_export_guide.md` (API §1, schema §2, business logic §3, screens §4)
**Decision:** Full Firebase migration (Auth + Firestore + Cloud Functions), Flutter client, Riverpod.

This document is the shared context every sprint plan argues from. Executors read
this **and** the spec.

---

## 1. Target Architecture

```
Flutter (Riverpod)
      │  Firebase SDKs (auth state, Firestore streams)
      ▼
Firebase Auth ──── custom claims: { accountType: Regular|Paid|Admin }
      │
Cloud Firestore ── user-scoped subcollections + global catalogues
      │
Cloud Functions ── ALL third-party egress (18 food DBs, 4 AI providers,
                   AssemblyAI). No API key ever ships in the client.
```

**What Firebase replaces outright** (net deletion from the spec):

| Spec §3 mechanism | Replaced by |
|---|---|
| bcrypt (12 rounds) password hashing | Firebase Auth |
| `express-session` + Postgres `session` table | Firebase ID tokens (auto-refresh) |
| SendGrid/Nodemailer verification + reset mail | Firebase Auth built-in templates |
| SHA-256 email-hash uniqueness table | Firebase Auth email uniqueness |
| `?paiduser=true` URL-suffix account signalling | Custom claims + security rules |

That is a large, genuine simplification — roughly all of spec §3.1 and §3.5 disappears.

---

## 2. Firestore Data Model

Postgres tables (spec §2) map as follows. `{uid}` is the Firebase Auth UID,
which replaces `users.id` as the universal foreign key.

### User-scoped (private; rules: `request.auth.uid == uid`)

| Path | Replaces | Notes |
|---|---|---|
| `users/{uid}` | `users` | Profile only. Email/password live in Auth, not here. |
| `users/{uid}/private/onboarding` | `user_onboarding` | 1:1 doc. Separate path so rules can treat it differently from the profile. |
| `users/{uid}/diaryEntries/{id}` | `diary_entries` | Fields `date` (`YYYY-MM-DD` string), `mealType`, denormalized `productName`/macros. |
| `users/{uid}/dailySummaries/{date}` | *(new)* | Function-maintained rollup. See §3. |
| `users/{uid}/weightEntries/{id}` | weight tracking | |
| `users/{uid}/calendarEntries/{id}` | `calendar_entries` | |
| `users/{uid}/savedRecipes/{recipeId}` | `saved_recipes` | Write gated on `accountType == 'Paid'`. |
| `users/{uid}/searchHistory/{id}` | `search_history` | Admin reads via **collection-group query**. |
| `users/{uid}/notifications/{id}` | notifications | |

### Global catalogues (public read, Functions-only write)

| Path | Replaces | Notes |
|---|---|---|
| `products/{barcode}` | `products` | **Barcode is the document ID** — turns the primary lookup into a single `get`, no query, no index. |
| `products/{barcode}/analysis/{lang}` | AI analysis columns | One doc per language; the 7 locales are 7 docs fetched on demand, not one fat product row. |
| `recipes/{id}` | `recipes` | |
| `blogPosts/{slug}` | blog | Public read, unauthenticated. |
| `releases/{id}` | releases | |

### Admin / system (rules: Admin claim, or Functions-only)

| Path | Replaces | Notes |
|---|---|---|
| `config/ai` | AI config | Provider, model, temperature, system prompts, **cascade order array**. |
| `promptHistory/{id}` | `prompt_history` | Functions-only write. Token counts + latency for cost tracking. |

### Deliberate denormalization

Firestore has no joins. Diary entries copy `productName`, `brand`, `imageUrl`,
`calories`, and macros at write time. A later edit to `products/{barcode}` does
**not** retroactively change historical diary entries — which is correct behaviour
for a food log: it records what you ate as it was recorded then.

---

## 3. The Two Hard Parts, Answered

These are the places Firestore genuinely fights this schema. Both have concrete
resolutions; neither is hand-waved.

**(a) Daily/trend aggregates.** Spec §4.3–4.4 need macro totals per meal, a daily
calorie ring, and a processing-score trend over time.

- *Single day view:* compute client-side. A day holds roughly 5–25 entries; fetching
  and folding them in Dart is cheaper and simpler than any server aggregate.
- *Multi-day trend:* a Firestore trigger (`onDiaryEntryWrite`) maintains
  `users/{uid}/dailySummaries/{date}` with totals. The dashboard then reads 30
  summary docs instead of ~600 entries. The rollup is idempotent — recomputed from
  the day's entries, never incremented — so retries and out-of-order deliveries are safe.

**(b) Admin cross-user queries.** Spec §4.5 needs a full search log with filters
and CSV export across all users.

- Use a **collection-group query** on `searchHistory`, restricted by a security rule
  requiring the Admin claim. This is precisely what collection groups exist for.
- CSV export runs in a Function (paginated), not the client — an admin export must
  never stream every user's history through a phone.

---

## 4. Decisions That Deviate From the Spec

Recorded as ADRs. Each needs sign-off before the sprint that depends on it.

**ADR-001 — Drop application-layer AES-256-CBC PII encryption.**
Spec §3.6 encrypts `firstName`/`lastName`/`email` at rest with AES-256-CBC. Under
Firebase, email moves into Firebase Auth (Google-managed, encrypted at rest, never
in Firestore). For names, Firestore is already encrypted at rest, and app-layer
encryption would make those fields unqueryable and unsortable while putting the key
in a Function's environment — a smaller threat-model improvement than it appears.
**Proposal:** rely on Firestore at-rest encryption plus strict per-user security
rules; drop the AES layer.
*This changes your GDPR posture and is your call, not mine.* If your compliance
position depends on app-layer encryption of names, ADR-001 flips — the cost is
losing name search in the admin panel.

**ADR-002 — Account type in custom claims, mirrored to the user doc.**
Claims are the security boundary (rules read them). The mirrored
`users/{uid}.accountType` field is for UI only and is never trusted for access
control. Claims refresh on token refresh, so an upgrade requires a forced
`getIdToken(true)` client-side.

**ADR-003 — NutriBot chat over an HTTPS streaming Function, not a callable.**
Callable Functions buffer the entire response, which would kill token streaming.
Use `onRequest` with SSE, protected by App Check plus a verified ID token.

**ADR-004 — Replit/Postgres retained read-only during migration.**
The existing `products` rows are worth keeping; a one-off script backfills
`products/{barcode}`. No user data migrates automatically — Firebase Auth cannot
import bcrypt-hashed passwords without a documented `firebase auth:import` hash
config. **If production users exist today, this blocks Sprint 1** (see §7).

---

## 5. Global Constraints

Every task's requirements implicitly include this section.

- **Flutter** 3.38.9 stable · **Dart** 3.10.8 (installed and verified 2026-08-25)
- **Null safety** required. `analysis_options.yaml` runs `flutter_lints` with
  `prefer_const_constructors` and `always_declare_return_types` promoted to errors.
- **State:** `flutter_riverpod` only. No `setState` for anything crossing a widget
  boundary; no `provider`, no `bloc`.
- **No API key, secret, or provider credential in the Flutter client — ever.** All
  third-party egress happens in Cloud Functions using Secret Manager.
- **TDD is mandatory.** Every task writes a failing test first and runs it to confirm
  the failure before implementing.
- **Tests use fakes, not the network:** `firebase_auth_mocks` + `fake_cloud_firestore`
  for unit and widget tests. The Firebase emulator suite is for integration tests only.
- **Locales:** `en, es, fr, de, nl, zh, ja` (spec §4.8). Every user-facing string goes
  through `AppLocalizations` from the first sprint — retrofitting i18n across 30
  screens later costs far more than doing it from the start.
- **Processing score bands** (spec §3.2), used verbatim wherever a score renders:
  `0–2` Minimally Processed 🟢 · `3–5` Processed 🟡 · `6–8` Highly Processed 🟠 ·
  `9–10` Ultra-Processed 🔴
- **Commit after every green test cycle.** Small commits, conventional prefixes.

---

## 6. Sprint Roadmap

Each sprint gets its own executable plan file and produces working, testable
software on its own.

| # | Sprint | Plan file | Delivers | Depends on |
|---|---|---|---|---|
| 1 | **Foundation & Auth** | `2026-08-25-sprint-1-foundation-auth.md` | Scaffold, Firebase wiring, register/login/verify/reset, routing guard, security rules, `onUserCreate` | — |
| 2 | Onboarding wizard | *(to write)* | Multi-step profile capture → `private/onboarding` | 1 |
| 3 | Product lookup core | *(to write)* | `lookupProduct` Function (cascade), barcode scanner, results screen, processing score | 1 |
| 4 | AI analysis pipeline | *(to write)* | 9-step analysis, multi-provider routing, `promptHistory` cost tracking | 3 |
| 5 | Diary & dashboard | *(to write)* | Diary CRUD, `dailySummaries` rollup, calorie ring, trend chart | 2, 3 |
| 6 | NutriBot chat | *(to write)* | Streaming SSE Function, chat UI, personalization, reporting | 4 |
| 7 | Recipes + Paid gating | *(to write)* | Recipe browse/save, claim-gated rules | 1 |
| 8 | Admin panel | *(to write)* | 8 tabs, collection-group search log, CSV export Function, AI config | 4 |
| 9 | Voice, i18n sweep, legal | *(to write)* | AssemblyAI Function, 7-locale ARB completion, legal screens, CMP | 3 |

**Sprint 3 is the riskiest.** The 18-database cascade is where this project actually
gets hard — rate limits, inconsistent schemas, partial failures, latency budget.
Plan for it to take longer than it looks, and read the `error-handling-guide`,
`retry-strategy`, and `circuit-breaker-pattern` skills before starting it rather
than after.

---

## 7. Open Questions Blocking Later Sprints

1. **Do production users exist today?** If yes, password migration needs
   `firebase auth:import` with the matching bcrypt config (rounds = 12, plus
   whatever salt separator the Replit backend used). **Blocks Sprint 1 sign-off** —
   without it, existing users cannot log in after cutover.
2. **Which of the 18 food databases have live API keys right now?** The cascade
   order in `config/ai` should list only reachable providers. Blocks Sprint 3.
3. **Paid tier billing.** Spec §3.5 notes no Stripe integration exists. Sprint 7
   gates features on the claim, but nothing *sets* `Paid` except an admin. Is in-app
   purchase in scope, or does Paid stay manually granted?
