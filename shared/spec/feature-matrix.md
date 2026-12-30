# Feature matrix (site → Flutter Firebase)

| Feature | Site behaviour | Site API (if any) | Access | Firebase / app integration | Priority | App status |
|---------|----------------|-------------------|--------|---------------------------|----------|------------|
| Auth register/login/logout | Email/username + password, session cookie | `POST /api/auth/register`, `login`, `logout` | Public | Firebase Auth email/password | P0 | **Done** (`app/` sprint-1 port + router) |
| Session / me | Cookie session | `GET /api/auth/me` | User | Firebase Auth state + `users/{uid}` profile | P0 | **Done** (profile stream wired) |
| Profile update | Form on profile pages | `PUT /api/auth/profile` | User | Firestore `users/{uid}` | P1 | Deferred |
| Onboarding wizard | Multi-step after register | `POST /api/onboarding` | User | `users/{uid}/private/onboarding` | P1 | Deferred |
| Barcode scan | Camera + lookup | `GET /api/products/:barcode` | Public* | Firestore `products/{barcode}` + CF cascade | P0 | Deferred |
| Text search | Search products | `POST /api/products/search` | Public* | CF text search | P0 | Deferred |
| Voice search | Mic → transcript → search | `POST /api/voice/transcribe` | Public* | CF AssemblyAI | P2 | Deferred |
| Product result | Score, ingredients, AI blocks | `GET …/analysis`, AI insight routes | Public* | `products/{id}/analysis/{lang}` | P0 | Deferred |
| Manual product entry | Form creates product | `POST /api/products` | User** | CF create + rules | P1 | Deferred |
| Search / lookup history | Lists past scans | `GET /api/search-history` | User | `users/{uid}/searchHistory` | P1 | Deferred |
| NutriBot chat | Chat UI | `POST /api/nutribot/chat` | User | CF NutriBot | P2 | Deferred |
| Diary | Meals by day | `GET/POST/DELETE /api/nutrition/diary` | User | `users/{uid}/diaryEntries` | P1 | Deferred |
| Dashboard / stats | Rings, trends | `/api/nutrition/daily-stats`, goals | User | Client fold + `dailySummaries` | P1 | Deferred |
| Weight | Log weight | `/api/nutrition/weight`, weight-entries | User | `users/{uid}/weightEntries` | P2 | Deferred |
| Calendar / meal plan | Calendar UI | `/api/calendar/*` | User | `users/{uid}/calendarEntries` | P2 | Deferred |
| Recipes browse | List/search | `GET/POST /api/recipes/search` | Public | `recipes/{id}` read | P2 | Deferred |
| Saved recipes | Save toggle | `POST /api/recipes/save` | Paid | `savedRecipes` + claim | P2 | Deferred |
| Notifications | In-app list | `/api/notifications` | User | `users/{uid}/notifications` | P3 | Deferred |
| Settings | Visibility, camera, speech | `/api/user/settings` | User | Firestore user prefs | P2 | Deferred |
| Theme light/dark | CSS variables | n/a | Public | `shared/design/tokens.json` | P0 | **Done** (`AppTheme`) |
| i18n (7 locales) | `LanguageContext` | n/a | Public | `shared/i18n` + Flutter gen-l10n/ARB | P0 | **Partial** (JSON exported; app wiring deferred) |
| Admin panel | 8+ admin routes | `/api/admin/*` | Admin | **Out of scope** | — | N/A |
| Account type tester | `PUT /api/auth/account-type` | same | User | **Never in app** | — | N/A |
| Debug glycemic | Unauthenticated AI | `/api/debug/glycemic*` | None | **Never in app** | — | N/A |
| Ads / subscription | AdSense, subscription page | settings, ads.txt | Mixed | **Ask user** (IAP/consent) | P3 | Blocked |

\*Public on web for lookup; rate limits and AI costs enforced server-side.  
\*\*Manual create may require sign-in on site — verify in Phase 3 implementation.

## Build order (Firebase-adjusted)

1. Theme, i18n, router, Firebase auth (sprint-1 port), onboarding gate stub  
2. Product scan/search/result/manual entry  
3. AI sections, NutriBot, voice  
4. History, settings  
5. Dashboard, diary, weight, calendar  
6. Recipes (Paid claim)  
7. Notifications, subscription/ads (after user approval)  