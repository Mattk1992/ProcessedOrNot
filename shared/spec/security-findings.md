# Security findings (read-only audit)

**Branch:** `monorepo`  
**Scope:** `site/server` — code review only, no live exploitation.  
**Status:** Reported; fixes require explicit approval and separate commits (not mixed with restructure).

## 1. Privilege escalation via account type — **confirmed**

**Location:** `site/server/routes.ts` — `PUT /api/auth/account-type`

**Behaviour:** Any authenticated user (`requireAuth`) may set `accountType` to `Admin`, `Regular`, or `Paid` via request body. No admin check.

**Risk:** Full account-type escalation (Paid features, admin routes).

**Proposed fix:** Restrict to Admin-only (or remove endpoint from public API); set account type only via admin tools or billing webhooks. Flutter/Firebase app must **not** call this route.

---

## 2. Hard-coded third-party API credentials — **confirmed**

| File | Issue |
|------|--------|
| `site/server/lib/edamam.ts` | Literal `EDAMAM_APP_KEY` in source; `EDAMAM_APP_ID` falls back to placeholder if env unset |
| `site/server/lib/spoonacular.ts` | Literal Spoonacular API key in source |

**Risk:** Public repo + git history exposure; provider quota abuse.

**Proposed fix:** Move keys to environment secrets (Replit secrets / CI); rotate keys at Edamam and Spoonacular; grep history for leaks before next public release.

**Do not paste secret values in chat, commits, or this document.**

---

## 3. Unauthenticated debug AI endpoints — **confirmed**

**Location:** `site/server/routes.ts`

- `POST /api/debug/glycemic` — no auth; calls `analyzeGlycemicIndex` (paid AI).
- `POST /api/debug/fix-glycemic` — comment states no auth; batch AI on products without glycemic data.

**Risk:** Unauthenticated abuse → AI cost + data mutation on fix endpoint.

**Proposed fix:** Remove in production, or gate behind `requireAuth` + Admin + `NODE_ENV !== 'production'`. Flutter app must **not** use these.

---

## Flutter / Firebase app

- Do not implement clients for account-type, admin, or debug routes.
- Authorization for mobile: Firebase **custom claims** + Firestore security rules (see `docs/superpowers/plans/2026-08-25-architecture-and-roadmap.md`).