# Site findings — ProcessedOrNot

Evidence tags: **source** (repo), **observed live** (production scrape/browser), **inferred**.

## Stack and data

| Finding | Tag | Evidence |
|---------|-----|----------|
| React 18 + Vite client in `site/client/` | source | `site/vite.config.ts`, `site/package.json` |
| Express API in `site/server/routes.ts` (~6k lines) | source | file path |
| Live storage is Firestore via `runtime-storage.ts` | source | `site/server/runtime-storage.ts` imports `FirestoreStorage` |
| Postgres `storage.ts` retained for migration/rollback | source | `site/docs/firestore-migration.md`, `runtime-storage.ts` header |
| Session store is Firestore-backed `express-session` | source | `site/server/routes.ts` `FirestoreSessionStore` |
| Zod/Drizzle shared types in `site/shared/schema.ts` | source | `@shared` alias in `site/tsconfig.json` |

## Routing (user-facing)

From **source** `site/client/src/App.tsx`:

- Home `/`, product lookup `/product-lookup` and `/scan`
- Auth `/login`, `/register`, `/auth`
- Onboarding `/onboarding` (guarded by `OnboardingGuard`)
- Nutrition hub `/nutri-dashboard`, diary, progress, profile, calendar
- Recipes `/recipes`, `/recipes/:id`, `/saved-recipes` (Paid-gated in UI)
- History `/lookup-history`, search detail `/search-history/view/:id`
- Settings under `/nutri-dashboard/settings`
- Marketing/legal: about, features, help, blog, contact, privacy, terms
- Admin suite under `/admin*` — **out of Flutter scope**
- URL query suffixes `?paiduser=true` etc. modify URLs for testing; **not separate screens** (source `App.tsx` `usePaidUserNavigation`)

**Observed live:** `https://processedornot.com/` serves marketing home with feature list, 7 languages claim, scan CTA (Firecrawl scrape 2026-12-30).

## Core product flow

| Step | Tag | Detail |
|------|-----|--------|
| Barcode / manual / voice input | source | `product-lookup.tsx`, `barcode-scanner.tsx`, `voice-search-button.tsx` |
| Multi-DB cascade + persist product | source | `site/server/lib/product-lookup.ts`, DB libs under `site/server/lib/` |
| 0–10 processing score + AI sections | source | `GET /api/products/:barcode/analysis`, product-results UI |
| Manual product create | source | `POST /api/products` |
| Search history | source | `GET /api/search-history` |
| NutriBot | source | `POST /api/nutribot/chat` |
| Voice | source | `POST /api/voice/transcribe`, `GET /api/voice/status` |

## Sessions (web)

| Item | Tag | Detail |
|------|-----|--------|
| Mechanism | source | Cookie session (`express-session`), not JWT |
| Store | source | Firestore session documents |
| Cookie name | inferred | Default `connect.sid` (no custom `name` in session config) |
| Keep logged in | source | `POST /api/auth/login` body `keepLoggedIn`: maxAge **10 years** vs **24h** (`routes.ts` ~306–311) |
| Anonymous use | source | Product lookup and marketing pages work without auth; diary/profile require auth |

## API path duplication

| Area | Site usage | Tag |
|------|------------|-----|
| Diary CRUD | **`/api/nutrition/diary`** (primary) | source `nutri-diary.tsx` |
| Quick add from results | **`/api/nutrition-diary`** POST | source `product-results.tsx` |
| Legacy | `GET/DELETE /api/nutrition-diary` still registered | source `_api-routes.txt` |

Flutter/Firestore target: **single diary model** under `users/{uid}/diaryEntries` (architecture doc); no duplicate REST paths in app.

## i18n

| Finding | Tag |
|---------|-----|
| Languages `en, es, fr, de, zh, ja, nl` | source `translations.ts` |
| Exported flat JSON in `shared/i18n/*.json` | source `site/scripts/export-i18n.ts` |
| Missing keys | source | es has more keys than en in export counts; nl/zh/fr/de/ja have fewer — **incomplete parity** |

## Contradictions and unknowns

| Topic | Contradiction |
|-------|----------------|
| Database | `flutter_export_guide.md` describes Postgres; **live code uses Firestore** for app data |
| Mobile API | Monorepo prompt assumed Dio + cookies; **approved plan uses Firebase Auth/Firestore** for `app/` |
| REA skill | reverse-engineer-anything / REA toolchain **not run** (Node OK; dry-run setup not executed); live pass limited to homepage scrape |
| ADR-001 | Drop client PII encryption vs spec — **user decision pending** |

## Security

See [security-findings.md](./security-findings.md) (account-type escalation, hard-coded API keys, debug glycemic endpoints).