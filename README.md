# ProcessedOrNot monorepo

This repository hosts the production web app, shared product contracts, and the Flutter mobile client.

## Layout

| Path | Purpose |
|------|---------|
| [`site/`](site/) | React + Vite client, Express server, Drizzle `@shared` schema, Firebase config, Replit deployment sources |
| [`app/`](app/) | Flutter mobile app (Android / iOS) |
| [`shared/`](shared/) | Language-neutral specs: API contract, design tokens, i18n exports, feature matrix |
| [`.replit`](.replit) | Replit run/build configuration (must stay at repo root) |

Legacy Expo prototypes remain under `site/mobile-app/` and `site/mobile-app-fresh/` for reference.

## Commands

### Web (`site/`)

Run from the `site` directory (Replit uses `cd site && …` via `.replit`):

```bash
cd site
npm ci
npm run check
npm run build
npm run dev
```

Off Replit, `npm ci` may fail if `package-lock.json` still references Replit’s internal registry URLs; use the Replit deployment environment for authoritative installs.

### Flutter (`app/`)

```bash
cd app
flutter pub get
flutter analyze
flutter test
flutter run --dart-define=API_BASE_URL=https://processedornot.com
```

Configure Firebase with `flutterfire configure` inside `app/` before release builds.

## Branches

- `ProcessedOrNot` — original single-package layout on GitHub
- `monorepo` — this structure; do not merge without validating Replit paths under `site/`

## Planning

See [`processedornot-monorepo-prompt.md`](processedornot-monorepo-prompt.md) and [`shared/spec/`](shared/spec/) for reverse-engineering output and build order.