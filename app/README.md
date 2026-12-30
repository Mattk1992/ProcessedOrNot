# ProcessedOrNot Flutter app

Firebase-first mobile client (`com.mkookie.processedornotfoodscanner` on Android).

## Setup

1. `flutter pub get`
2. Run `flutterfire configure` in this directory and replace placeholder values in `lib/firebase_options.dart`.
3. `flutter run`

## Verify

```bash
flutter analyze
flutter test
flutter build apk --debug
```

On some Windows/Gradle/Kotlin toolchains, `firebase_auth` plugin Kotlin compilation may fail until Firebase Flutter plugins align with AGP/Kotlin 2.4. Tests and analyzer do not require an Android build.

## Sprint status

- **Done:** Auth domain, repositories, Riverpod, login/register/forgot/verify screens, routing shell, theme tokens.
- **Next:** Product scan/search (feature matrix P0), then diary/dashboard per `shared/spec/feature-matrix.md`.

Real-device barcode scan: **not tested** in this environment.