# Sprint 1: Foundation & Auth — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the Flutter app skeleton and a complete Firebase Auth flow — register, login, email verification, password reset, sign-out — with a routing guard, Firestore security rules, and a profile-creation Cloud Function.

**Architecture:** Feature-first folders (`lib/features/<feature>/{domain,data,application,presentation}`). Firebase Auth owns credentials; Firestore `users/{uid}` holds profile only. Riverpod providers wrap repositories behind abstract interfaces so every test runs against fakes, never the network. `go_router` reads auth state to gate routes.

**Tech Stack:** Flutter 3.38.9 · Dart 3.10.8 · `firebase_core`, `firebase_auth`, `cloud_firestore` · `flutter_riverpod` · `go_router` · `intl` + `flutter_localizations` · tests: `flutter_test`, `firebase_auth_mocks`, `fake_cloud_firestore`, `mocktail` · Functions: TypeScript + `firebase-functions-test` + Jest

**Spec:** `flutter_export_guide.md` §1.1 (auth endpoints), §3.1 (auth flow), §3.6 (security), §4.1 (auth screens)

**Architecture doc:** `docs/superpowers/plans/2026-08-25-architecture-and-roadmap.md` — read §2 (data model), §4 (ADRs), §5 (global constraints) before Task 1.

## Global Constraints

Copied from the architecture doc §5. Every task's requirements implicitly include these.

- Flutter 3.38.9 stable · Dart 3.10.8
- `flutter_riverpod` only. No `setState` across widget boundaries; no `provider`, no `bloc`.
- **No API key, secret, or credential in the Flutter client — ever.**
- TDD mandatory: write the failing test, *run it and confirm it fails*, then implement.
- Unit/widget tests use `firebase_auth_mocks` + `fake_cloud_firestore`. Emulator is for integration only.
- Locales: `en, es, fr, de, nl, zh, ja`. Every user-facing string goes through `AppLocalizations`.
- Account types are exactly `Regular`, `Paid`, `Admin` (spec §1.1).
- Commit after every green cycle. Conventional commit prefixes.

## Blocking Precondition

**Before Task 12, answer architecture-doc §7 Q1: do production users exist today?**
If yes, this sprint additionally needs a `firebase auth:import` step with the Replit
bcrypt config (rounds = 12) or every existing user is locked out at cutover. Do not
sign off Sprint 1 without a written answer.

---

### Task 1: Project scaffold, dependencies, lint gate

**Files:**
- Create: `pubspec.yaml` (via `flutter create`), `analysis_options.yaml`, `lib/main.dart`, `lib/app.dart`
- Create: `test/smoke_test.dart`

**Interfaces:**
- Consumes: nothing (first task)
- Produces: a `flutter test` command that runs green; package name `processed_or_not`

- [ ] **Step 1: Generate the project into the existing directory**

```bash
flutter create --org com.processedornot --project-name processed_or_not \
  --platforms android,ios --empty .
```

`--empty` skips the counter demo. The existing `.claude/`, `docs/`, and
`flutter_export_guide.md` are left untouched.

- [ ] **Step 2: Add dependencies**

```bash
flutter pub add firebase_core firebase_auth cloud_firestore flutter_riverpod go_router intl
flutter pub add flutter_localizations --sdk=flutter
flutter pub add --dev firebase_auth_mocks fake_cloud_firestore mocktail flutter_lints
```

Use `pub add` rather than hand-pinning versions — it resolves what is actually
compatible with Dart 3.10.8 today.

- [ ] **Step 3: Tighten the lint gate**

Replace `analysis_options.yaml`:

```yaml
include: package:flutter_lints/flutter.yaml

analyzer:
  errors:
    prefer_const_constructors: error
    always_declare_return_types: error
    unused_import: error
  exclude:
    - "**/*.g.dart"
    - "**/*.freezed.dart"

linter:
  rules:
    - always_declare_return_types
    - prefer_const_constructors
    - prefer_final_locals
    - require_trailing_commas
```

- [ ] **Step 4: Write the smoke test**

```dart
// test/smoke_test.dart
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('test harness runs', () {
    expect(1 + 1, 2);
  });
}
```

- [ ] **Step 5: Run tests and analyzer**

```bash
flutter test test/smoke_test.dart
flutter analyze
```

Expected: test PASSES, analyze reports "No issues found!".

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "chore: scaffold Flutter app with Firebase and Riverpod dependencies"
```

---

### Task 2: `AccountType` and `AppUser` domain model

**Files:**
- Create: `lib/features/auth/domain/account_type.dart`
- Create: `lib/features/auth/domain/app_user.dart`
- Test: `test/features/auth/domain/app_user_test.dart`

**Interfaces:**
- Consumes: nothing
- Produces:
  - `enum AccountType { regular, paid, admin }` with `static AccountType fromClaim(Object? value)` and `String get claimValue`
  - `class AppUser` with named-required ctor, `AppUser.fromFirestore(String uid, Map<String, dynamic> data)`, `Map<String, dynamic> toFirestore()`, `String get displayName`, and `AppUser copyWith({...})`

- [ ] **Step 1: Write the failing test**

```dart
// test/features/auth/domain/app_user_test.dart
import 'package:flutter_test/flutter_test.dart';
import 'package:processed_or_not/features/auth/domain/account_type.dart';
import 'package:processed_or_not/features/auth/domain/app_user.dart';

void main() {
  group('AccountType', () {
    test('maps spec claim strings', () {
      expect(AccountType.fromClaim('Regular'), AccountType.regular);
      expect(AccountType.fromClaim('Paid'), AccountType.paid);
      expect(AccountType.fromClaim('Admin'), AccountType.admin);
    });

    test('defaults to regular for unknown, null, or non-string claims', () {
      expect(AccountType.fromClaim(null), AccountType.regular);
      expect(AccountType.fromClaim('Enterprise'), AccountType.regular);
      expect(AccountType.fromClaim(42), AccountType.regular);
    });

    test('round-trips through claimValue', () {
      for (final type in AccountType.values) {
        expect(AccountType.fromClaim(type.claimValue), type);
      }
    });
  });

  group('AppUser', () {
    final user = AppUser(
      uid: 'uid-1',
      email: 'john@example.com',
      username: 'johndoe',
      firstName: 'John',
      lastName: 'Doe',
      accountType: AccountType.paid,
      timezone: 'UTC',
      language: 'en',
      onboardingCompleted: true,
      dailyCaloriesGoal: 2000,
    );

    test('round-trips through Firestore serialization', () {
      final restored = AppUser.fromFirestore('uid-1', user.toFirestore());
      expect(restored, user);
    });

    test('toFirestore never writes the uid into the document body', () {
      expect(user.toFirestore().containsKey('uid'), isFalse);
    });

    test('fromFirestore applies spec defaults for a sparse document', () {
      final sparse = AppUser.fromFirestore('uid-2', const {});
      expect(sparse.accountType, AccountType.regular);
      expect(sparse.timezone, 'UTC');
      expect(sparse.language, 'en');
      expect(sparse.onboardingCompleted, isFalse);
      expect(sparse.dailyCaloriesGoal, 2000);
      expect(sparse.email, '');
    });

    test('displayName falls back to username when names are blank', () {
      expect(user.displayName, 'John Doe');
      expect(user.copyWith(firstName: '', lastName: '').displayName, 'johndoe');
    });

    test('copyWith replaces only the named field', () {
      expect(user.copyWith(dailyCaloriesGoal: 1800).dailyCaloriesGoal, 1800);
      expect(user.copyWith(dailyCaloriesGoal: 1800).username, 'johndoe');
    });
  });
}
```

- [ ] **Step 2: Run test to verify it fails**

```bash
flutter test test/features/auth/domain/app_user_test.dart
```

Expected: FAIL — `Target of URI doesn't exist: '.../account_type.dart'`.

- [ ] **Step 3: Write the implementation**

```dart
// lib/features/auth/domain/account_type.dart

/// Access tier for a user. The authoritative value lives in the Firebase Auth
/// custom claim `accountType`; the copy on `users/{uid}` is for UI only and is
/// never trusted for access control (architecture doc ADR-002).
enum AccountType {
  regular('Regular'),
  paid('Paid'),
  admin('Admin');

  const AccountType(this.claimValue);

  /// Wire value used by the custom claim and by Firestore. Matches spec §1.1.
  final String claimValue;

  /// Anything unrecognized degrades to the least-privileged tier.
  static AccountType fromClaim(Object? value) {
    for (final type in AccountType.values) {
      if (type.claimValue == value) return type;
    }
    return AccountType.regular;
  }
}
```

```dart
// lib/features/auth/domain/app_user.dart
import 'package:processed_or_not/features/auth/domain/account_type.dart';

/// Profile half of a user. Credentials (email/password, verification state) are
/// owned by Firebase Auth; this is what lives at `users/{uid}` in Firestore.
class AppUser {
  const AppUser({
    required this.uid,
    required this.email,
    required this.username,
    required this.firstName,
    required this.lastName,
    required this.accountType,
    required this.timezone,
    required this.language,
    required this.onboardingCompleted,
    required this.dailyCaloriesGoal,
  });

  factory AppUser.fromFirestore(String uid, Map<String, dynamic> data) {
    return AppUser(
      uid: uid,
      email: data['email'] as String? ?? '',
      username: data['username'] as String? ?? '',
      firstName: data['firstName'] as String? ?? '',
      lastName: data['lastName'] as String? ?? '',
      accountType: AccountType.fromClaim(data['accountType']),
      timezone: data['timezone'] as String? ?? 'UTC',
      language: data['language'] as String? ?? 'en',
      onboardingCompleted: data['onboardingCompleted'] as bool? ?? false,
      dailyCaloriesGoal: data['dailyCaloriesGoal'] as int? ?? 2000,
    );
  }

  final String uid;
  final String email;
  final String username;
  final String firstName;
  final String lastName;
  final AccountType accountType;
  final String timezone;
  final String language;
  final bool onboardingCompleted;
  final int dailyCaloriesGoal;

  /// The uid is the document key, so it is deliberately absent from the body.
  Map<String, dynamic> toFirestore() => <String, dynamic>{
        'email': email,
        'username': username,
        'firstName': firstName,
        'lastName': lastName,
        'accountType': accountType.claimValue,
        'timezone': timezone,
        'language': language,
        'onboardingCompleted': onboardingCompleted,
        'dailyCaloriesGoal': dailyCaloriesGoal,
      };

  String get displayName {
    final full = '$firstName $lastName'.trim();
    return full.isEmpty ? username : full;
  }

  AppUser copyWith({
    String? email,
    String? username,
    String? firstName,
    String? lastName,
    AccountType? accountType,
    String? timezone,
    String? language,
    bool? onboardingCompleted,
    int? dailyCaloriesGoal,
  }) {
    return AppUser(
      uid: uid,
      email: email ?? this.email,
      username: username ?? this.username,
      firstName: firstName ?? this.firstName,
      lastName: lastName ?? this.lastName,
      accountType: accountType ?? this.accountType,
      timezone: timezone ?? this.timezone,
      language: language ?? this.language,
      onboardingCompleted: onboardingCompleted ?? this.onboardingCompleted,
      dailyCaloriesGoal: dailyCaloriesGoal ?? this.dailyCaloriesGoal,
    );
  }

  @override
  bool operator ==(Object other) =>
      other is AppUser &&
      other.uid == uid &&
      other.email == email &&
      other.username == username &&
      other.firstName == firstName &&
      other.lastName == lastName &&
      other.accountType == accountType &&
      other.timezone == timezone &&
      other.language == language &&
      other.onboardingCompleted == onboardingCompleted &&
      other.dailyCaloriesGoal == dailyCaloriesGoal;

  @override
  int get hashCode => Object.hash(uid, email, username, firstName, lastName,
      accountType, timezone, language, onboardingCompleted, dailyCaloriesGoal);
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
flutter test test/features/auth/domain/app_user_test.dart
```

Expected: PASS (all 8 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/features/auth/domain test/features/auth/domain
git commit -m "feat(auth): add AppUser and AccountType domain model"
```

---

### Task 3: Password strength estimator

Spec §4.1 requires a password strength meter on the register screen. Pure logic
first, widget later (Task 7).

**Files:**
- Create: `lib/features/auth/domain/password_strength.dart`
- Test: `test/features/auth/domain/password_strength_test.dart`

**Interfaces:**
- Consumes: nothing
- Produces: `enum PasswordStrength { weak, fair, good, strong }` and
  `PasswordStrength estimatePasswordStrength(String password)`

- [ ] **Step 1: Write the failing test**

```dart
// test/features/auth/domain/password_strength_test.dart
import 'package:flutter_test/flutter_test.dart';
import 'package:processed_or_not/features/auth/domain/password_strength.dart';

void main() {
  group('estimatePasswordStrength', () {
    test('anything under 8 characters is weak regardless of variety', () {
      expect(estimatePasswordStrength(''), PasswordStrength.weak);
      expect(estimatePasswordStrength('Ab1!'), PasswordStrength.weak);
      expect(estimatePasswordStrength('Ab1!xy'), PasswordStrength.weak);
    });

    test('single character class at minimum length is fair', () {
      expect(estimatePasswordStrength('abcdefgh'), PasswordStrength.fair);
    });

    test('three character classes is good', () {
      expect(estimatePasswordStrength('Abcdefg1'), PasswordStrength.good);
    });

    test('four character classes is strong', () {
      expect(estimatePasswordStrength('Abcdefg1!'), PasswordStrength.strong);
    });

    test('length alone can reach strong at 12+ characters', () {
      expect(estimatePasswordStrength('abcdefghijkl1'), PasswordStrength.good);
      expect(estimatePasswordStrength('Abcdefghijkl1'), PasswordStrength.strong);
    });
  });
}
```

- [ ] **Step 2: Run test to verify it fails**

```bash
flutter test test/features/auth/domain/password_strength_test.dart
```

Expected: FAIL — `Target of URI doesn't exist`.

- [ ] **Step 3: Write the implementation**

```dart
// lib/features/auth/domain/password_strength.dart

enum PasswordStrength { weak, fair, good, strong }

/// Minimum length Firebase Auth itself enforces. Below this we never report
/// better than [PasswordStrength.weak], however varied the characters are —
/// a short password with four character classes is still short.
const int kMinPasswordLength = 8;

/// Deterministic, dependency-free strength estimate for the register screen
/// meter (spec §4.1). Scores one point per character class present, plus one
/// for length >= 12.
PasswordStrength estimatePasswordStrength(String password) {
  if (password.length < kMinPasswordLength) return PasswordStrength.weak;

  var score = 0;
  if (password.contains(RegExp(r'[a-z]'))) score++;
  if (password.contains(RegExp(r'[A-Z]'))) score++;
  if (password.contains(RegExp(r'[0-9]'))) score++;
  if (password.contains(RegExp(r'[^A-Za-z0-9]'))) score++;
  if (password.length >= 12) score++;

  return switch (score) {
    <= 1 => PasswordStrength.fair,
    2 => PasswordStrength.fair,
    3 => PasswordStrength.good,
    _ => PasswordStrength.strong,
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
flutter test test/features/auth/domain/password_strength_test.dart
```

Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/features/auth/domain/password_strength.dart test/features/auth/domain/password_strength_test.dart
git commit -m "feat(auth): add password strength estimator"
```

---

### Task 4: `AuthRepository` over Firebase Auth

**Files:**
- Create: `lib/features/auth/data/auth_repository.dart`
- Test: `test/features/auth/data/auth_repository_test.dart`

**Interfaces:**
- Consumes: `AccountType` (Task 2)
- Produces: `abstract class AuthRepository` and `class FirebaseAuthRepository implements AuthRepository`, with:
  - `Stream<User?> authStateChanges()`
  - `User? get currentUser`
  - `Future<UserCredential> signIn({required String email, required String password})`
  - `Future<UserCredential> register({required String email, required String password})`
  - `Future<void> sendEmailVerification()`
  - `Future<void> sendPasswordResetEmail(String email)`
  - `Future<void> signOut()`
  - `Future<AccountType> accountType({bool forceRefresh = false})`

- [ ] **Step 1: Write the failing test**

```dart
// test/features/auth/data/auth_repository_test.dart
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:processed_or_not/features/auth/data/auth_repository.dart';
import 'package:processed_or_not/features/auth/domain/account_type.dart';

void main() {
  group('FirebaseAuthRepository', () {
    test('register creates a user and exposes it as current', () async {
      final repo = FirebaseAuthRepository(MockFirebaseAuth());

      final credential = await repo.register(
        email: 'new@example.com',
        password: 'Abcdefg1!',
      );

      expect(credential.user, isNotNull);
      expect(repo.currentUser, isNotNull);
    });

    test('signIn succeeds against a signed-out mock', () async {
      final repo = FirebaseAuthRepository(MockFirebaseAuth());

      await repo.signIn(email: 'john@example.com', password: 'Abcdefg1!');

      expect(repo.currentUser, isNotNull);
    });

    test('signOut clears the current user', () async {
      final auth = MockFirebaseAuth(signedIn: true);
      final repo = FirebaseAuthRepository(auth);
      expect(repo.currentUser, isNotNull);

      await repo.signOut();

      expect(repo.currentUser, isNull);
    });

    test('authStateChanges emits null after sign-out', () async {
      final auth = MockFirebaseAuth(signedIn: true);
      final repo = FirebaseAuthRepository(auth);

      final emissions = repo.authStateChanges().take(2).toList();
      await repo.signOut();

      expect(await emissions, [isNotNull, isNull]);
    });

    test('accountType degrades to regular when no claim is present', () async {
      final repo = FirebaseAuthRepository(MockFirebaseAuth(signedIn: true));

      expect(await repo.accountType(), AccountType.regular);
    });

    test('accountType is regular when signed out', () async {
      final repo = FirebaseAuthRepository(MockFirebaseAuth());

      expect(await repo.accountType(), AccountType.regular);
    });
  });
}
```

- [ ] **Step 2: Run test to verify it fails**

```bash
flutter test test/features/auth/data/auth_repository_test.dart
```

Expected: FAIL — `Target of URI doesn't exist: '.../auth_repository.dart'`.

- [ ] **Step 3: Write the implementation**

```dart
// lib/features/auth/data/auth_repository.dart
import 'package:firebase_auth/firebase_auth.dart';
import 'package:processed_or_not/features/auth/domain/account_type.dart';

/// Everything the app is allowed to do with credentials. Kept abstract so the
/// application layer can be tested against fakes without a Firebase binding.
abstract class AuthRepository {
  Stream<User?> authStateChanges();
  User? get currentUser;
  Future<UserCredential> signIn({required String email, required String password});
  Future<UserCredential> register({required String email, required String password});
  Future<void> sendEmailVerification();
  Future<void> sendPasswordResetEmail(String email);
  Future<void> signOut();

  /// Reads the `accountType` custom claim. Pass [forceRefresh] after an upgrade,
  /// otherwise the cached ID token keeps reporting the old tier until it expires
  /// (architecture doc ADR-002).
  Future<AccountType> accountType({bool forceRefresh = false});
}

class FirebaseAuthRepository implements AuthRepository {
  FirebaseAuthRepository(this._auth);

  final FirebaseAuth _auth;

  @override
  Stream<User?> authStateChanges() => _auth.authStateChanges();

  @override
  User? get currentUser => _auth.currentUser;

  @override
  Future<UserCredential> signIn({
    required String email,
    required String password,
  }) {
    return _auth.signInWithEmailAndPassword(email: email, password: password);
  }

  @override
  Future<UserCredential> register({
    required String email,
    required String password,
  }) {
    return _auth.createUserWithEmailAndPassword(
      email: email,
      password: password,
    );
  }

  @override
  Future<void> sendEmailVerification() async {
    await _auth.currentUser?.sendEmailVerification();
  }

  @override
  Future<void> sendPasswordResetEmail(String email) {
    return _auth.sendPasswordResetEmail(email: email);
  }

  @override
  Future<void> signOut() => _auth.signOut();

  @override
  Future<AccountType> accountType({bool forceRefresh = false}) async {
    final user = _auth.currentUser;
    if (user == null) return AccountType.regular;
    final token = await user.getIdTokenResult(forceRefresh);
    return AccountType.fromClaim(token.claims?['accountType']);
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
flutter test test/features/auth/data/auth_repository_test.dart
```

Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/features/auth/data test/features/auth/data
git commit -m "feat(auth): add AuthRepository over Firebase Auth"
```

---

### Task 5: `UserProfileRepository` over Firestore

**Files:**
- Create: `lib/features/auth/data/user_profile_repository.dart`
- Test: `test/features/auth/data/user_profile_repository_test.dart`

**Interfaces:**
- Consumes: `AppUser` (Task 2)
- Produces: `class UserProfileRepository` with `Future<void> createProfile(AppUser user)`,
  `Future<AppUser?> fetchProfile(String uid)`, `Stream<AppUser?> watchProfile(String uid)`,
  `Future<void> updateProfile(String uid, Map<String, dynamic> changes)`

- [ ] **Step 1: Write the failing test**

```dart
// test/features/auth/data/user_profile_repository_test.dart
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:processed_or_not/features/auth/data/user_profile_repository.dart';
import 'package:processed_or_not/features/auth/domain/account_type.dart';
import 'package:processed_or_not/features/auth/domain/app_user.dart';

AppUser _user({String uid = 'uid-1'}) => AppUser(
      uid: uid,
      email: 'john@example.com',
      username: 'johndoe',
      firstName: 'John',
      lastName: 'Doe',
      accountType: AccountType.regular,
      timezone: 'UTC',
      language: 'en',
      onboardingCompleted: false,
      dailyCaloriesGoal: 2000,
    );

void main() {
  group('UserProfileRepository', () {
    late FakeFirebaseFirestore db;
    late UserProfileRepository repo;

    setUp(() {
      db = FakeFirebaseFirestore();
      repo = UserProfileRepository(db);
    });

    test('createProfile writes to users/{uid}', () async {
      await repo.createProfile(_user());

      final snapshot = await db.collection('users').doc('uid-1').get();
      expect(snapshot.exists, isTrue);
      expect(snapshot.data()!['username'], 'johndoe');
      expect(snapshot.data()!.containsKey('uid'), isFalse);
    });

    test('fetchProfile returns the stored user', () async {
      await repo.createProfile(_user());

      expect(await repo.fetchProfile('uid-1'), _user());
    });

    test('fetchProfile returns null for an unknown uid', () async {
      expect(await repo.fetchProfile('nobody'), isNull);
    });

    test('watchProfile emits null then the profile once written', () async {
      final emissions = repo.watchProfile('uid-1').take(2).toList();

      await repo.createProfile(_user());

      expect(await emissions, [null, _user()]);
    });

    test('updateProfile merges without clobbering other fields', () async {
      await repo.createProfile(_user());

      await repo.updateProfile('uid-1', {'dailyCaloriesGoal': 1800});

      final updated = await repo.fetchProfile('uid-1');
      expect(updated!.dailyCaloriesGoal, 1800);
      expect(updated.username, 'johndoe');
    });
  });
}
```

- [ ] **Step 2: Run test to verify it fails**

```bash
flutter test test/features/auth/data/user_profile_repository_test.dart
```

Expected: FAIL — `Target of URI doesn't exist`.

- [ ] **Step 3: Write the implementation**

```dart
// lib/features/auth/data/user_profile_repository.dart
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:processed_or_not/features/auth/domain/app_user.dart';

/// Reads and writes the profile half of a user at `users/{uid}`.
/// Credentials are Firebase Auth's job — nothing here touches them.
class UserProfileRepository {
  UserProfileRepository(this._db);

  final FirebaseFirestore _db;

  DocumentReference<Map<String, dynamic>> _doc(String uid) =>
      _db.collection('users').doc(uid);

  Future<void> createProfile(AppUser user) {
    return _doc(user.uid).set(user.toFirestore());
  }

  Future<AppUser?> fetchProfile(String uid) async {
    final snapshot = await _doc(uid).get();
    final data = snapshot.data();
    if (!snapshot.exists || data == null) return null;
    return AppUser.fromFirestore(uid, data);
  }

  Stream<AppUser?> watchProfile(String uid) {
    return _doc(uid).snapshots().map((snapshot) {
      final data = snapshot.data();
      if (!snapshot.exists || data == null) return null;
      return AppUser.fromFirestore(uid, data);
    });
  }

  /// Merge-updates so a partial write never erases fields it did not name.
  Future<void> updateProfile(String uid, Map<String, dynamic> changes) {
    return _doc(uid).set(changes, SetOptions(merge: true));
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
flutter test test/features/auth/data/user_profile_repository_test.dart
```

Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/features/auth/data/user_profile_repository.dart test/features/auth/data/user_profile_repository_test.dart
git commit -m "feat(auth): add UserProfileRepository over Firestore"
```

---

### Task 6: Riverpod providers and `AuthController`

**Files:**
- Create: `lib/features/auth/application/auth_providers.dart`
- Create: `lib/features/auth/application/auth_controller.dart`
- Test: `test/features/auth/application/auth_controller_test.dart`

**Interfaces:**
- Consumes: `AuthRepository` (Task 4), `UserProfileRepository` (Task 5), `AppUser` (Task 2)
- Produces:
  - `final authRepositoryProvider = Provider<AuthRepository>(...)` — **throws unless overridden**
  - `final userProfileRepositoryProvider = Provider<UserProfileRepository>(...)` — **throws unless overridden**
  - `final authStateProvider = StreamProvider<User?>(...)`
  - `final authControllerProvider = AsyncNotifierProvider<AuthController, void>(AuthController.new)`
  - `AuthController` methods: `signIn`, `register`, `signOut`, `sendPasswordResetEmail`, `resendVerification`

- [ ] **Step 1: Write the failing test**

```dart
// test/features/auth/application/auth_controller_test.dart
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:processed_or_not/features/auth/application/auth_controller.dart';
import 'package:processed_or_not/features/auth/application/auth_providers.dart';
import 'package:processed_or_not/features/auth/data/auth_repository.dart';
import 'package:processed_or_not/features/auth/data/user_profile_repository.dart';

ProviderContainer _container({MockFirebaseAuth? auth, FakeFirebaseFirestore? db}) {
  final container = ProviderContainer(
    overrides: [
      authRepositoryProvider.overrideWithValue(
        FirebaseAuthRepository(auth ?? MockFirebaseAuth()),
      ),
      userProfileRepositoryProvider.overrideWithValue(
        UserProfileRepository(db ?? FakeFirebaseFirestore()),
      ),
    ],
  );
  addTearDown(container.dispose);
  return container;
}

void main() {
  group('AuthController', () {
    test('register creates the auth user and the profile document', () async {
      final db = FakeFirebaseFirestore();
      final container = _container(db: db);

      await container.read(authControllerProvider.notifier).register(
            email: 'new@example.com',
            password: 'Abcdefg1!',
            username: 'newbie',
            firstName: 'New',
            lastName: 'Bie',
            timezone: 'UTC',
            language: 'en',
          );

      final profiles = await db.collection('users').get();
      expect(profiles.docs, hasLength(1));
      expect(profiles.docs.single.data()['username'], 'newbie');
      expect(container.read(authControllerProvider).hasError, isFalse);
    });

    test('signIn leaves the controller in a non-error state', () async {
      final container = _container();

      await container.read(authControllerProvider.notifier).signIn(
            email: 'john@example.com',
            password: 'Abcdefg1!',
          );

      expect(container.read(authControllerProvider).hasError, isFalse);
    });

    test('signOut clears the session', () async {
      final auth = MockFirebaseAuth(signedIn: true);
      final container = _container(auth: auth);

      await container.read(authControllerProvider.notifier).signOut();

      expect(auth.currentUser, isNull);
    });

    test('a failing operation surfaces as an error state, not a throw', () async {
      final container = _container(
        auth: MockFirebaseAuth(
          authExceptions: AuthExceptions(
            signInWithEmailAndPassword: FirebaseAuthException(code: 'wrong-password'),
          ),
        ),
      );

      await container.read(authControllerProvider.notifier).signIn(
            email: 'john@example.com',
            password: 'wrong',
          );

      expect(container.read(authControllerProvider).hasError, isTrue);
    });

    test('reading authRepositoryProvider without an override fails loudly',
        () {
      final bare = ProviderContainer();
      addTearDown(bare.dispose);

      expect(() => bare.read(authRepositoryProvider), throwsUnimplementedError);
    });
  });
}
```

- [ ] **Step 2: Run test to verify it fails**

```bash
flutter test test/features/auth/application/auth_controller_test.dart
```

Expected: FAIL — `Target of URI doesn't exist`.

- [ ] **Step 3: Write the providers**

```dart
// lib/features/auth/application/auth_providers.dart
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:processed_or_not/features/auth/data/auth_repository.dart';
import 'package:processed_or_not/features/auth/data/user_profile_repository.dart';
import 'package:processed_or_not/features/auth/domain/app_user.dart';

/// Overridden at the root of the app once Firebase has initialized, and in every
/// test with a fake. Throwing here means a forgotten override fails immediately
/// and obviously rather than silently reaching for a real Firebase binding.
final authRepositoryProvider = Provider<AuthRepository>((ref) {
  throw UnimplementedError('authRepositoryProvider must be overridden');
});

final userProfileRepositoryProvider = Provider<UserProfileRepository>((ref) {
  throw UnimplementedError('userProfileRepositoryProvider must be overridden');
});

/// The single source of truth for "is somebody signed in".
final authStateProvider = StreamProvider<User?>((ref) {
  return ref.watch(authRepositoryProvider).authStateChanges();
});

/// Profile document for the signed-in user, or null when signed out.
final currentProfileProvider = StreamProvider<AppUser?>((ref) {
  final user = ref.watch(authStateProvider).valueOrNull;
  if (user == null) return Stream<AppUser?>.value(null);
  return ref.watch(userProfileRepositoryProvider).watchProfile(user.uid);
});
```

- [ ] **Step 4: Write the controller**

```dart
// lib/features/auth/application/auth_controller.dart
import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:processed_or_not/features/auth/application/auth_providers.dart';
import 'package:processed_or_not/features/auth/domain/account_type.dart';
import 'package:processed_or_not/features/auth/domain/app_user.dart';

/// Write-side of auth. Every method routes through [AsyncValue.guard] so a
/// FirebaseAuthException becomes an error *state* the UI can render, rather than
/// an exception the caller has to catch.
class AuthController extends AsyncNotifier<void> {
  @override
  FutureOr<void> build() {}

  Future<void> signIn({required String email, required String password}) async {
    state = const AsyncLoading<void>();
    state = await AsyncValue.guard(() async {
      await ref.read(authRepositoryProvider).signIn(
            email: email,
            password: password,
          );
    });
  }

  /// Creates the credential, then the profile document, then sends the
  /// verification mail. The profile write is also performed server-side by the
  /// `onUserCreate` Function (Task 13); both are idempotent `set` calls on the
  /// same path, so whichever lands second simply overwrites with equal data.
  Future<void> register({
    required String email,
    required String password,
    required String username,
    required String firstName,
    required String lastName,
    required String timezone,
    required String language,
  }) async {
    state = const AsyncLoading<void>();
    state = await AsyncValue.guard(() async {
      final auth = ref.read(authRepositoryProvider);
      final credential = await auth.register(email: email, password: password);
      final uid = credential.user!.uid;

      await ref.read(userProfileRepositoryProvider).createProfile(
            AppUser(
              uid: uid,
              email: email,
              username: username,
              firstName: firstName,
              lastName: lastName,
              accountType: AccountType.regular,
              timezone: timezone,
              language: language,
              onboardingCompleted: false,
              dailyCaloriesGoal: 2000,
            ),
          );

      await auth.sendEmailVerification();
    });
  }

  Future<void> signOut() async {
    state = const AsyncLoading<void>();
    state = await AsyncValue.guard(
      () => ref.read(authRepositoryProvider).signOut(),
    );
  }

  Future<void> sendPasswordResetEmail(String email) async {
    state = const AsyncLoading<void>();
    state = await AsyncValue.guard(
      () => ref.read(authRepositoryProvider).sendPasswordResetEmail(email),
    );
  }

  Future<void> resendVerification() async {
    state = const AsyncLoading<void>();
    state = await AsyncValue.guard(
      () => ref.read(authRepositoryProvider).sendEmailVerification(),
    );
  }
}

final authControllerProvider =
    AsyncNotifierProvider<AuthController, void>(AuthController.new);
```

- [ ] **Step 5: Run test to verify it passes**

```bash
flutter test test/features/auth/application/auth_controller_test.dart
```

Expected: PASS (5 tests). If `AuthExceptions` is not available in the installed
`firebase_auth_mocks` version, replace that one test's setup with a hand-written
`AuthRepository` fake whose `signIn` throws `FirebaseAuthException(code: 'wrong-password')`
— the assertion stays identical.

- [ ] **Step 6: Commit**

```bash
git add lib/features/auth/application test/features/auth/application
git commit -m "feat(auth): add Riverpod auth providers and AuthController"
```

---

### Task 7: `PasswordStrengthMeter` widget

**Files:**
- Create: `lib/features/auth/presentation/widgets/password_strength_meter.dart`
- Test: `test/features/auth/presentation/widgets/password_strength_meter_test.dart`

**Interfaces:**
- Consumes: `estimatePasswordStrength`, `PasswordStrength` (Task 3)
- Produces: `class PasswordStrengthMeter extends StatelessWidget` with a
  `const PasswordStrengthMeter({required String password, super.key})` constructor

- [ ] **Step 1: Write the failing test**

```dart
// test/features/auth/presentation/widgets/password_strength_meter_test.dart
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:processed_or_not/features/auth/presentation/widgets/password_strength_meter.dart';

Future<void> _pump(WidgetTester tester, String password) {
  return tester.pumpWidget(
    MaterialApp(
      home: Scaffold(body: PasswordStrengthMeter(password: password)),
    ),
  );
}

void main() {
  group('PasswordStrengthMeter', () {
    testWidgets('renders nothing for an empty password', (tester) async {
      await _pump(tester, '');

      expect(find.byType(LinearProgressIndicator), findsNothing);
    });

    testWidgets('shows a filled bar and label for a strong password',
        (tester) async {
      await _pump(tester, 'Abcdefg1!');

      final bar = tester.widget<LinearProgressIndicator>(
        find.byType(LinearProgressIndicator),
      );
      expect(bar.value, 1.0);
      expect(find.text('Strong'), findsOneWidget);
    });

    testWidgets('shows a quarter-filled bar for a weak password',
        (tester) async {
      await _pump(tester, 'abc');

      final bar = tester.widget<LinearProgressIndicator>(
        find.byType(LinearProgressIndicator),
      );
      expect(bar.value, 0.25);
      expect(find.text('Weak'), findsOneWidget);
    });
  });
}
```

- [ ] **Step 2: Run test to verify it fails**

```bash
flutter test test/features/auth/presentation/widgets/password_strength_meter_test.dart
```

Expected: FAIL — `Target of URI doesn't exist`.

- [ ] **Step 3: Write the implementation**

```dart
// lib/features/auth/presentation/widgets/password_strength_meter.dart
import 'package:flutter/material.dart';
import 'package:processed_or_not/features/auth/domain/password_strength.dart';

/// Bar + label under the password field on the register screen (spec §4.1).
class PasswordStrengthMeter extends StatelessWidget {
  const PasswordStrengthMeter({required this.password, super.key});

  final String password;

  @override
  Widget build(BuildContext context) {
    if (password.isEmpty) return const SizedBox.shrink();

    final strength = estimatePasswordStrength(password);
    final (value, color, label) = switch (strength) {
      PasswordStrength.weak => (0.25, Colors.red, 'Weak'),
      PasswordStrength.fair => (0.5, Colors.orange, 'Fair'),
      PasswordStrength.good => (0.75, Colors.lightGreen, 'Good'),
      PasswordStrength.strong => (1.0, Colors.green, 'Strong'),
    };

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        LinearProgressIndicator(
          value: value,
          color: color,
          backgroundColor: Theme.of(context).colorScheme.surfaceContainerHighest,
        ),
        const SizedBox(height: 4),
        Text(label, style: Theme.of(context).textTheme.bodySmall),
      ],
    );
  }
}
```

**Note on i18n:** the labels are hardcoded English here so this task stays
self-contained. Task 11 introduces `AppLocalizations`; moving `Weak/Fair/Good/Strong`
into the ARB files is an explicit step of that task.

- [ ] **Step 4: Run test to verify it passes**

```bash
flutter test test/features/auth/presentation/widgets/password_strength_meter_test.dart
```

Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/features/auth/presentation/widgets test/features/auth/presentation/widgets
git commit -m "feat(auth): add password strength meter widget"
```

---

### Task 8: Login screen

**Files:**
- Create: `lib/features/auth/presentation/login_screen.dart`
- Test: `test/features/auth/presentation/login_screen_test.dart`

**Interfaces:**
- Consumes: `authControllerProvider`, `authRepositoryProvider`, `userProfileRepositoryProvider` (Task 6)
- Produces: `class LoginScreen extends ConsumerStatefulWidget` with `const LoginScreen({super.key})`.
  Field keys for tests: `Key('login-email')`, `Key('login-password')`, `Key('login-submit')`.

- [ ] **Step 1: Write the failing test**

```dart
// test/features/auth/presentation/login_screen_test.dart
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:processed_or_not/features/auth/application/auth_providers.dart';
import 'package:processed_or_not/features/auth/data/auth_repository.dart';
import 'package:processed_or_not/features/auth/data/user_profile_repository.dart';
import 'package:processed_or_not/features/auth/presentation/login_screen.dart';

Future<void> _pump(WidgetTester tester, MockFirebaseAuth auth) {
  return tester.pumpWidget(
    ProviderScope(
      overrides: [
        authRepositoryProvider.overrideWithValue(FirebaseAuthRepository(auth)),
        userProfileRepositoryProvider
            .overrideWithValue(UserProfileRepository(FakeFirebaseFirestore())),
      ],
      child: const MaterialApp(home: LoginScreen()),
    ),
  );
}

void main() {
  group('LoginScreen', () {
    testWidgets('rejects an empty email', (tester) async {
      await _pump(tester, MockFirebaseAuth());

      await tester.tap(find.byKey(const Key('login-submit')));
      await tester.pump();

      expect(find.text('Enter your email'), findsOneWidget);
    });

    testWidgets('rejects a malformed email', (tester) async {
      await _pump(tester, MockFirebaseAuth());

      await tester.enterText(find.byKey(const Key('login-email')), 'not-an-email');
      await tester.enterText(find.byKey(const Key('login-password')), 'Abcdefg1!');
      await tester.tap(find.byKey(const Key('login-submit')));
      await tester.pump();

      expect(find.text('Enter a valid email'), findsOneWidget);
    });

    testWidgets('signs in with valid input', (tester) async {
      final auth = MockFirebaseAuth();
      await _pump(tester, auth);

      await tester.enterText(
          find.byKey(const Key('login-email')), 'john@example.com');
      await tester.enterText(
          find.byKey(const Key('login-password')), 'Abcdefg1!');
      await tester.tap(find.byKey(const Key('login-submit')));
      await tester.pumpAndSettle();

      expect(auth.currentUser, isNotNull);
    });
  });
}
```

- [ ] **Step 2: Run test to verify it fails**

```bash
flutter test test/features/auth/presentation/login_screen_test.dart
```

Expected: FAIL — `Target of URI doesn't exist`.

- [ ] **Step 3: Write the implementation**

```dart
// lib/features/auth/presentation/login_screen.dart
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:processed_or_not/features/auth/application/auth_controller.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _password = TextEditingController();

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    await ref.read(authControllerProvider.notifier).signIn(
          email: _email.text.trim(),
          password: _password.text,
        );
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(authControllerProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Sign In')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Form(
          key: _formKey,
          child: Column(
            children: <Widget>[
              TextFormField(
                key: const Key('login-email'),
                controller: _email,
                keyboardType: TextInputType.emailAddress,
                decoration: const InputDecoration(labelText: 'Email'),
                validator: (value) {
                  final email = value?.trim() ?? '';
                  if (email.isEmpty) return 'Enter your email';
                  if (!email.contains('@') || !email.contains('.')) {
                    return 'Enter a valid email';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 12),
              TextFormField(
                key: const Key('login-password'),
                controller: _password,
                obscureText: true,
                decoration: const InputDecoration(labelText: 'Password'),
                validator: (value) =>
                    (value == null || value.isEmpty) ? 'Enter your password' : null,
              ),
              const SizedBox(height: 24),
              if (state.hasError)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Text(
                    'Sign in failed. Check your details and try again.',
                    style: TextStyle(color: Theme.of(context).colorScheme.error),
                  ),
                ),
              FilledButton(
                key: const Key('login-submit'),
                onPressed: state.isLoading ? null : _submit,
                child: state.isLoading
                    ? const SizedBox(
                        height: 16,
                        width: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Text('Sign In'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
flutter test test/features/auth/presentation/login_screen_test.dart
```

Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/features/auth/presentation/login_screen.dart test/features/auth/presentation/login_screen_test.dart
git commit -m "feat(auth): add login screen"
```

---

### Task 9: Register screen

**Files:**
- Create: `lib/features/auth/presentation/register_screen.dart`
- Test: `test/features/auth/presentation/register_screen_test.dart`

**Interfaces:**
- Consumes: `authControllerProvider` (Task 6), `PasswordStrengthMeter` (Task 7)
- Produces: `class RegisterScreen extends ConsumerStatefulWidget` with
  `const RegisterScreen({super.key})`. Field keys: `register-username`,
  `register-email`, `register-password`, `register-first-name`,
  `register-last-name`, `register-submit`.

- [ ] **Step 1: Write the failing test**

```dart
// test/features/auth/presentation/register_screen_test.dart
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:processed_or_not/features/auth/application/auth_providers.dart';
import 'package:processed_or_not/features/auth/data/auth_repository.dart';
import 'package:processed_or_not/features/auth/data/user_profile_repository.dart';
import 'package:processed_or_not/features/auth/presentation/register_screen.dart';
import 'package:processed_or_not/features/auth/presentation/widgets/password_strength_meter.dart';

Future<void> _pump(
  WidgetTester tester,
  MockFirebaseAuth auth,
  FakeFirebaseFirestore db,
) {
  return tester.pumpWidget(
    ProviderScope(
      overrides: [
        authRepositoryProvider.overrideWithValue(FirebaseAuthRepository(auth)),
        userProfileRepositoryProvider
            .overrideWithValue(UserProfileRepository(db)),
      ],
      child: const MaterialApp(home: RegisterScreen()),
    ),
  );
}

void main() {
  group('RegisterScreen', () {
    testWidgets('rejects a password under 8 characters', (tester) async {
      await _pump(tester, MockFirebaseAuth(), FakeFirebaseFirestore());

      await tester.enterText(find.byKey(const Key('register-password')), 'Ab1!');
      await tester.tap(find.byKey(const Key('register-submit')));
      await tester.pump();

      expect(find.text('At least 8 characters'), findsOneWidget);
    });

    testWidgets('shows the strength meter once a password is typed',
        (tester) async {
      await _pump(tester, MockFirebaseAuth(), FakeFirebaseFirestore());
      expect(find.byType(LinearProgressIndicator), findsNothing);

      await tester.enterText(
          find.byKey(const Key('register-password')), 'Abcdefg1!');
      await tester.pump();

      expect(find.byType(PasswordStrengthMeter), findsOneWidget);
      expect(find.text('Strong'), findsOneWidget);
    });

    testWidgets('registers and writes the profile document', (tester) async {
      final auth = MockFirebaseAuth();
      final db = FakeFirebaseFirestore();
      await _pump(tester, auth, db);

      await tester.enterText(
          find.byKey(const Key('register-username')), 'newbie');
      await tester.enterText(
          find.byKey(const Key('register-email')), 'new@example.com');
      await tester.enterText(
          find.byKey(const Key('register-password')), 'Abcdefg1!');
      await tester.enterText(
          find.byKey(const Key('register-first-name')), 'New');
      await tester.enterText(
          find.byKey(const Key('register-last-name')), 'Bie');
      await tester.tap(find.byKey(const Key('register-submit')));
      await tester.pumpAndSettle();

      final profiles = await db.collection('users').get();
      expect(profiles.docs, hasLength(1));
      expect(profiles.docs.single.data()['username'], 'newbie');
    });
  });
}
```

- [ ] **Step 2: Run test to verify it fails**

```bash
flutter test test/features/auth/presentation/register_screen_test.dart
```

Expected: FAIL — `Target of URI doesn't exist`.

- [ ] **Step 3: Write the implementation**

```dart
// lib/features/auth/presentation/register_screen.dart
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:processed_or_not/features/auth/application/auth_controller.dart';
import 'package:processed_or_not/features/auth/domain/password_strength.dart';
import 'package:processed_or_not/features/auth/presentation/widgets/password_strength_meter.dart';

class RegisterScreen extends ConsumerStatefulWidget {
  const RegisterScreen({super.key});

  @override
  ConsumerState<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends ConsumerState<RegisterScreen> {
  final _formKey = GlobalKey<FormState>();
  final _username = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _firstName = TextEditingController();
  final _lastName = TextEditingController();

  @override
  void initState() {
    super.initState();
    // Redraw the strength meter as the password is typed.
    _password.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _username.dispose();
    _email.dispose();
    _password.dispose();
    _firstName.dispose();
    _lastName.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    await ref.read(authControllerProvider.notifier).register(
          email: _email.text.trim(),
          password: _password.text,
          username: _username.text.trim(),
          firstName: _firstName.text.trim(),
          lastName: _lastName.text.trim(),
          timezone: DateTime.now().timeZoneName,
          language: Localizations.localeOf(context).languageCode,
        );
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(authControllerProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Create Account')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Form(
          key: _formKey,
          child: Column(
            children: <Widget>[
              TextFormField(
                key: const Key('register-username'),
                controller: _username,
                decoration: const InputDecoration(labelText: 'Username'),
                validator: (value) => (value == null || value.trim().isEmpty)
                    ? 'Choose a username'
                    : null,
              ),
              TextFormField(
                key: const Key('register-email'),
                controller: _email,
                keyboardType: TextInputType.emailAddress,
                decoration: const InputDecoration(labelText: 'Email'),
                validator: (value) {
                  final email = value?.trim() ?? '';
                  if (email.isEmpty) return 'Enter your email';
                  if (!email.contains('@') || !email.contains('.')) {
                    return 'Enter a valid email';
                  }
                  return null;
                },
              ),
              TextFormField(
                key: const Key('register-password'),
                controller: _password,
                obscureText: true,
                decoration: const InputDecoration(labelText: 'Password'),
                validator: (value) =>
                    (value == null || value.length < kMinPasswordLength)
                        ? 'At least $kMinPasswordLength characters'
                        : null,
              ),
              const SizedBox(height: 8),
              PasswordStrengthMeter(password: _password.text),
              const SizedBox(height: 8),
              TextFormField(
                key: const Key('register-first-name'),
                controller: _firstName,
                decoration: const InputDecoration(labelText: 'First name'),
              ),
              TextFormField(
                key: const Key('register-last-name'),
                controller: _lastName,
                decoration: const InputDecoration(labelText: 'Last name'),
              ),
              const SizedBox(height: 24),
              if (state.hasError)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Text(
                    'Registration failed. That email or username may be taken.',
                    style: TextStyle(color: Theme.of(context).colorScheme.error),
                  ),
                ),
              FilledButton(
                key: const Key('register-submit'),
                onPressed: state.isLoading ? null : _submit,
                child: state.isLoading
                    ? const SizedBox(
                        height: 16,
                        width: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Text('Create Account'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
flutter test test/features/auth/presentation/register_screen_test.dart
```

Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/features/auth/presentation/register_screen.dart test/features/auth/presentation/register_screen_test.dart
git commit -m "feat(auth): add register screen with password strength meter"
```

---

### Task 10: Forgot-password and verify-email screens

**Files:**
- Create: `lib/features/auth/presentation/forgot_password_screen.dart`
- Create: `lib/features/auth/presentation/verify_email_screen.dart`
- Test: `test/features/auth/presentation/forgot_password_screen_test.dart`

**Interfaces:**
- Consumes: `authControllerProvider` (Task 6)
- Produces: `ForgotPasswordScreen` (keys: `forgot-email`, `forgot-submit`) and
  `VerifyEmailScreen` (keys: `verify-resend`, `verify-signout`)

Note: there is no reset-password screen. Firebase hosts the reset form via its own
emailed link, which deletes spec §1.1's `POST /api/auth/reset-password` entirely.

- [ ] **Step 1: Write the failing test**

```dart
// test/features/auth/presentation/forgot_password_screen_test.dart
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:processed_or_not/features/auth/application/auth_providers.dart';
import 'package:processed_or_not/features/auth/data/auth_repository.dart';
import 'package:processed_or_not/features/auth/data/user_profile_repository.dart';
import 'package:processed_or_not/features/auth/presentation/forgot_password_screen.dart';

Future<void> _pump(WidgetTester tester) {
  return tester.pumpWidget(
    ProviderScope(
      overrides: [
        authRepositoryProvider
            .overrideWithValue(FirebaseAuthRepository(MockFirebaseAuth())),
        userProfileRepositoryProvider
            .overrideWithValue(UserProfileRepository(FakeFirebaseFirestore())),
      ],
      child: const MaterialApp(home: ForgotPasswordScreen()),
    ),
  );
}

void main() {
  group('ForgotPasswordScreen', () {
    testWidgets('rejects an empty email', (tester) async {
      await _pump(tester);

      await tester.tap(find.byKey(const Key('forgot-submit')));
      await tester.pump();

      expect(find.text('Enter your email'), findsOneWidget);
    });

    testWidgets('confirms after a successful send', (tester) async {
      await _pump(tester);

      await tester.enterText(
          find.byKey(const Key('forgot-email')), 'john@example.com');
      await tester.tap(find.byKey(const Key('forgot-submit')));
      await tester.pumpAndSettle();

      expect(find.textContaining('Check your inbox'), findsOneWidget);
    });
  });
}
```

- [ ] **Step 2: Run test to verify it fails**

```bash
flutter test test/features/auth/presentation/forgot_password_screen_test.dart
```

Expected: FAIL — `Target of URI doesn't exist`.

- [ ] **Step 3: Write the forgot-password screen**

```dart
// lib/features/auth/presentation/forgot_password_screen.dart
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:processed_or_not/features/auth/application/auth_controller.dart';

class ForgotPasswordScreen extends ConsumerStatefulWidget {
  const ForgotPasswordScreen({super.key});

  @override
  ConsumerState<ForgotPasswordScreen> createState() =>
      _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends ConsumerState<ForgotPasswordScreen> {
  final _formKey = GlobalKey<FormState>();
  final _email = TextEditingController();
  bool _sent = false;

  @override
  void dispose() {
    _email.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    await ref
        .read(authControllerProvider.notifier)
        .sendPasswordResetEmail(_email.text.trim());
    if (!mounted) return;
    // Confirm unconditionally: revealing whether an address is registered would
    // turn this screen into an account-enumeration oracle.
    setState(() => _sent = true);
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(authControllerProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Reset Password')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: _sent
            ? const Center(
                child: Text(
                  'Check your inbox for a reset link.',
                  textAlign: TextAlign.center,
                ),
              )
            : Form(
                key: _formKey,
                child: Column(
                  children: <Widget>[
                    TextFormField(
                      key: const Key('forgot-email'),
                      controller: _email,
                      keyboardType: TextInputType.emailAddress,
                      decoration: const InputDecoration(labelText: 'Email'),
                      validator: (value) =>
                          (value == null || value.trim().isEmpty)
                              ? 'Enter your email'
                              : null,
                    ),
                    const SizedBox(height: 24),
                    FilledButton(
                      key: const Key('forgot-submit'),
                      onPressed: state.isLoading ? null : _submit,
                      child: const Text('Send Reset Link'),
                    ),
                  ],
                ),
              ),
      ),
    );
  }
}
```

- [ ] **Step 4: Write the verify-email screen**

```dart
// lib/features/auth/presentation/verify_email_screen.dart
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:processed_or_not/features/auth/application/auth_controller.dart';

class VerifyEmailScreen extends ConsumerWidget {
  const VerifyEmailScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final controller = ref.read(authControllerProvider.notifier);

    return Scaffold(
      appBar: AppBar(title: const Text('Verify Your Email')),
      body: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: <Widget>[
            const Text(
              'We sent you a verification link. Open it, then come back and '
              'reload.',
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 24),
            FilledButton(
              key: const Key('verify-resend'),
              onPressed: controller.resendVerification,
              child: const Text('Resend Email'),
            ),
            TextButton(
              key: const Key('verify-signout'),
              onPressed: controller.signOut,
              child: const Text('Sign Out'),
            ),
          ],
        ),
      ),
    );
  }
}
```

- [ ] **Step 5: Run test to verify it passes**

```bash
flutter test test/features/auth/presentation/forgot_password_screen_test.dart
```

Expected: PASS (2 tests).

- [ ] **Step 6: Commit**

```bash
git add lib/features/auth/presentation test/features/auth/presentation
git commit -m "feat(auth): add forgot-password and verify-email screens"
```

---

### Task 11: Router with auth guard, localization, and app entrypoint

**Files:**
- Create: `lib/core/router/app_router.dart`
- Create: `lib/l10n/app_en.arb`
- Create: `l10n.yaml`
- Create: `lib/app.dart`, `lib/main.dart` (overwrite Task 1 stubs)
- Test: `test/core/router/app_router_test.dart`

**Interfaces:**
- Consumes: `authStateProvider`, `currentProfileProvider` (Task 6); all screens (Tasks 8–10)
- Produces: `GoRouter buildRouter(Ref ref)` and `final routerProvider = Provider<GoRouter>(buildRouter)`.
  Routes: `/login`, `/register`, `/forgot-password`, `/verify-email`, `/onboarding`, `/`

Redirect rules, in order:
1. Not signed in and not already on an auth route → `/login`
2. Signed in, email unverified → `/verify-email`
3. Signed in, verified, `onboardingCompleted == false` → `/onboarding`
4. Signed in and fully set up but sitting on an auth route → `/`

- [ ] **Step 1: Write the failing test**

```dart
// test/core/router/app_router_test.dart
import 'package:flutter_test/flutter_test.dart';
import 'package:processed_or_not/core/router/app_router.dart';

void main() {
  group('resolveRedirect', () {
    test('sends a signed-out visitor to /login', () {
      expect(
        resolveRedirect(
          location: '/',
          signedIn: false,
          emailVerified: false,
          onboardingCompleted: false,
        ),
        '/login',
      );
    });

    test('leaves a signed-out visitor alone on auth routes', () {
      for (final route in <String>['/login', '/register', '/forgot-password']) {
        expect(
          resolveRedirect(
            location: route,
            signedIn: false,
            emailVerified: false,
            onboardingCompleted: false,
          ),
          isNull,
        );
      }
    });

    test('sends an unverified user to /verify-email', () {
      expect(
        resolveRedirect(
          location: '/',
          signedIn: true,
          emailVerified: false,
          onboardingCompleted: false,
        ),
        '/verify-email',
      );
    });

    test('sends a verified but un-onboarded user to /onboarding', () {
      expect(
        resolveRedirect(
          location: '/',
          signedIn: true,
          emailVerified: true,
          onboardingCompleted: false,
        ),
        '/onboarding',
      );
    });

    test('bounces a fully set-up user off auth routes to /', () {
      expect(
        resolveRedirect(
          location: '/login',
          signedIn: true,
          emailVerified: true,
          onboardingCompleted: true,
        ),
        '/',
      );
    });

    test('leaves a fully set-up user alone on app routes', () {
      expect(
        resolveRedirect(
          location: '/',
          signedIn: true,
          emailVerified: true,
          onboardingCompleted: true,
        ),
        isNull,
      );
    });

    test('does not loop: /verify-email is stable while unverified', () {
      expect(
        resolveRedirect(
          location: '/verify-email',
          signedIn: true,
          emailVerified: false,
          onboardingCompleted: false,
        ),
        isNull,
      );
    });
  });
}
```

- [ ] **Step 2: Run test to verify it fails**

```bash
flutter test test/core/router/app_router_test.dart
```

Expected: FAIL — `Target of URI doesn't exist`.

- [ ] **Step 3: Write the router**

Note the redirect logic is a **pure function**, deliberately separated from
`GoRouter` so it is testable without pumping a navigator.

```dart
// lib/core/router/app_router.dart
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:processed_or_not/features/auth/application/auth_providers.dart';
import 'package:processed_or_not/features/auth/presentation/forgot_password_screen.dart';
import 'package:processed_or_not/features/auth/presentation/login_screen.dart';
import 'package:processed_or_not/features/auth/presentation/register_screen.dart';
import 'package:processed_or_not/features/auth/presentation/verify_email_screen.dart';

const Set<String> kAuthRoutes = <String>{
  '/login',
  '/register',
  '/forgot-password',
};

/// Pure redirect policy. Returns the path to redirect to, or null to stay put.
String? resolveRedirect({
  required String location,
  required bool signedIn,
  required bool emailVerified,
  required bool onboardingCompleted,
}) {
  final onAuthRoute = kAuthRoutes.contains(location);

  if (!signedIn) return onAuthRoute ? null : '/login';

  if (!emailVerified) {
    return location == '/verify-email' ? null : '/verify-email';
  }

  if (!onboardingCompleted) {
    return location == '/onboarding' ? null : '/onboarding';
  }

  return onAuthRoute || location == '/verify-email' ? '/' : null;
}

GoRouter buildRouter(Ref ref) {
  return GoRouter(
    initialLocation: '/',
    redirect: (context, state) {
      final user = ref.read(authStateProvider).valueOrNull;
      final profile = ref.read(currentProfileProvider).valueOrNull;
      return resolveRedirect(
        location: state.matchedLocation,
        signedIn: user != null,
        emailVerified: user?.emailVerified ?? false,
        // Treat a not-yet-loaded profile as onboarded so the guard does not
        // flash /onboarding while the first Firestore snapshot is in flight.
        onboardingCompleted: profile?.onboardingCompleted ?? true,
      );
    },
    routes: <RouteBase>[
      GoRoute(path: '/login', builder: (_, __) => const LoginScreen()),
      GoRoute(path: '/register', builder: (_, __) => const RegisterScreen()),
      GoRoute(
        path: '/forgot-password',
        builder: (_, __) => const ForgotPasswordScreen(),
      ),
      GoRoute(
        path: '/verify-email',
        builder: (_, __) => const VerifyEmailScreen(),
      ),
      GoRoute(
        path: '/onboarding',
        builder: (_, __) => const Scaffold(
          body: Center(child: Text('Onboarding — Sprint 2')),
        ),
      ),
      GoRoute(
        path: '/',
        builder: (_, __) => const Scaffold(
          body: Center(child: Text('Product Lookup — Sprint 3')),
        ),
      ),
    ],
  );
}

final routerProvider = Provider<GoRouter>(buildRouter);
```

- [ ] **Step 4: Wire localization**

`l10n.yaml`:

```yaml
arb-dir: lib/l10n
template-arb-file: app_en.arb
output-localization-file: app_localizations.dart
```

`lib/l10n/app_en.arb` — seed with the strings hardcoded in Tasks 7–10:

```json
{
  "@@locale": "en",
  "signIn": "Sign In",
  "createAccount": "Create Account",
  "resetPassword": "Reset Password",
  "verifyYourEmail": "Verify Your Email",
  "email": "Email",
  "password": "Password",
  "username": "Username",
  "firstName": "First name",
  "lastName": "Last name",
  "enterYourEmail": "Enter your email",
  "enterAValidEmail": "Enter a valid email",
  "enterYourPassword": "Enter your password",
  "chooseAUsername": "Choose a username",
  "passwordTooShort": "At least {count} characters",
  "@passwordTooShort": {
    "placeholders": { "count": { "type": "int" } }
  },
  "strengthWeak": "Weak",
  "strengthFair": "Fair",
  "strengthGood": "Good",
  "strengthStrong": "Strong",
  "sendResetLink": "Send Reset Link",
  "checkYourInbox": "Check your inbox for a reset link.",
  "resendEmail": "Resend Email",
  "signOut": "Sign Out"
}
```

Copy `app_en.arb` to `app_es.arb`, `app_fr.arb`, `app_de.arb`, `app_nl.arb`,
`app_zh.arb`, `app_ja.arb`, changing `@@locale` in each. Translations land in
Sprint 9; English placeholders are acceptable now, and having the files present
from the start is what makes the sweep cheap later.

Add to `pubspec.yaml` under `flutter:`:

```yaml
  generate: true
```

- [ ] **Step 5: Write the app entrypoint**

```dart
// lib/app.dart
import 'package:flutter/material.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:processed_or_not/core/router/app_router.dart';

class ProcessedOrNotApp extends ConsumerWidget {
  const ProcessedOrNotApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return MaterialApp.router(
      title: 'ProcessedOrNot',
      routerConfig: ref.watch(routerProvider),
      themeMode: ThemeMode.system,
      theme: ThemeData(colorSchemeSeed: Colors.green, useMaterial3: true),
      darkTheme: ThemeData(
        colorSchemeSeed: Colors.green,
        brightness: Brightness.dark,
        useMaterial3: true,
      ),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
    );
  }
}
```

```dart
// lib/main.dart
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:processed_or_not/app.dart';
import 'package:processed_or_not/features/auth/application/auth_providers.dart';
import 'package:processed_or_not/features/auth/data/auth_repository.dart';
import 'package:processed_or_not/features/auth/data/user_profile_repository.dart';
import 'package:processed_or_not/firebase_options.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp(
    options: DefaultFirebaseOptions.currentPlatform,
  );

  runApp(
    ProviderScope(
      overrides: <Override>[
        authRepositoryProvider.overrideWithValue(
          FirebaseAuthRepository(FirebaseAuth.instance),
        ),
        userProfileRepositoryProvider.overrideWithValue(
          UserProfileRepository(FirebaseFirestore.instance),
        ),
      ],
      child: const ProcessedOrNotApp(),
    ),
  );
}
```

- [ ] **Step 6: Generate the Firebase config**

**You must run this yourself — it opens a browser for Google sign-in and I cannot
authenticate as you:**

```bash
dart pub global activate flutterfire_cli
flutterfire configure --project=<your-firebase-project-id>
```

This writes `lib/firebase_options.dart`, `android/app/google-services.json`, and
`ios/Runner/GoogleService-Info.plist`. All three are already gitignored.
In the Firebase console, enable **Authentication → Sign-in method → Email/Password**
and turn on **Email link verification**.

- [ ] **Step 7: Run the full suite**

```bash
flutter gen-l10n
flutter test
flutter analyze
```

Expected: all tests PASS, analyze clean.

- [ ] **Step 8: Move the hardcoded strings into ARB**

Replace the literals in Tasks 7–10 with `AppLocalizations.of(context)!.<key>`.
Update the widget tests to pump with `localizationsDelegates` and assert on the
English ARB values (the assertions themselves do not change — the strings are identical).

Re-run `flutter test`. Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add -A
git commit -m "feat(core): add auth-guarded router, localization, and app entrypoint"
```

---

### Task 12: Firestore security rules

**Files:**
- Create: `firestore.rules`
- Create: `firebase.json`
- Create: `test/rules/package.json`, `test/rules/firestore.rules.test.js`

**Interfaces:**
- Consumes: the data model in architecture doc §2
- Produces: deployed-ready `firestore.rules` enforcing per-user isolation, the
  Paid gate on `savedRecipes`, and the Admin gate on `config` and collection-group
  `searchHistory`

**Prerequisite:** the rules emulator needs **Java 11+** on PATH. Verify with
`java -version` before starting; install a JDK if absent.

- [ ] **Step 1: Write the failing rules test**

```js
// test/rules/firestore.rules.test.js
const fs = require('fs');
const path = require('path');
const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require('@firebase/rules-unit-testing');
const { setDoc, doc, getDoc } = require('firebase/firestore');

let testEnv;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'processedornot-rules-test',
    firestore: {
      rules: fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

afterAll(() => testEnv.cleanup());
beforeEach(() => testEnv.clearFirestore());

const alice = () => testEnv.authenticatedContext('alice').firestore();
const bob = () => testEnv.authenticatedContext('bob').firestore();
const anon = () => testEnv.unauthenticatedContext().firestore();
const paidBob = () =>
  testEnv.authenticatedContext('bob', { accountType: 'Paid' }).firestore();
const admin = () =>
  testEnv.authenticatedContext('root', { accountType: 'Admin' }).firestore();

describe('users/{uid}', () => {
  test('a user can write their own profile', async () => {
    await assertSucceeds(
      setDoc(doc(alice(), 'users/alice'), { username: 'alice' }),
    );
  });

  test('a user cannot read another user profile', async () => {
    await assertFails(getDoc(doc(bob(), 'users/alice')));
  });

  test('a user cannot forge their own accountType', async () => {
    await assertFails(
      setDoc(doc(alice(), 'users/alice'), {
        username: 'alice',
        accountType: 'Admin',
      }),
    );
  });

  test('anonymous access is refused', async () => {
    await assertFails(getDoc(doc(anon(), 'users/alice')));
  });
});

describe('savedRecipes Paid gate', () => {
  test('a Regular user cannot save a recipe', async () => {
    await assertFails(
      setDoc(doc(bob(), 'users/bob/savedRecipes/r1'), { recipeId: 'r1' }),
    );
  });

  test('a Paid user can save a recipe', async () => {
    await assertSucceeds(
      setDoc(doc(paidBob(), 'users/bob/savedRecipes/r1'), { recipeId: 'r1' }),
    );
  });
});

describe('products and config', () => {
  test('any signed-in user can read a product', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'products/5449000000996'), {
        productName: 'Coca-Cola',
      });
    });
    await assertSucceeds(getDoc(doc(alice(), 'products/5449000000996')));
  });

  test('a client cannot write a product', async () => {
    await assertFails(
      setDoc(doc(alice(), 'products/123'), { productName: 'forged' }),
    );
  });

  test('only an Admin can read config/ai', async () => {
    await assertFails(getDoc(doc(alice(), 'config/ai')));
    await assertSucceeds(getDoc(doc(admin(), 'config/ai')));
  });
});
```

- [ ] **Step 2: Install the test harness and run it to verify it fails**

```bash
cd test/rules
npm init -y
npm install --save-dev jest firebase @firebase/rules-unit-testing
cd ../..
firebase emulators:exec --only firestore "cd test/rules && npx jest"
```

Expected: FAIL — `firestore.rules` does not exist yet.

- [ ] **Step 3: Write the rules**

```
// firestore.rules
rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {

    function signedIn() {
      return request.auth != null;
    }

    function isOwner(uid) {
      return signedIn() && request.auth.uid == uid;
    }

    // accountType lives in the custom claim; the copy on users/{uid} is
    // untrusted UI state (architecture doc ADR-002).
    function claimType() {
      return signedIn() && 'accountType' in request.auth.token
        ? request.auth.token.accountType
        : 'Regular';
    }

    function isAdmin() {
      return claimType() == 'Admin';
    }

    function isPaid() {
      return claimType() == 'Paid' || isAdmin();
    }

    // A client may never set its own tier. Only the setAccountType Function,
    // which runs with admin credentials and bypasses rules, may change it.
    function accountTypeUnforged(uid) {
      return !('accountType' in request.resource.data)
        || request.resource.data.accountType == claimType();
    }

    match /users/{uid} {
      allow read: if isOwner(uid) || isAdmin();
      allow create, update: if isOwner(uid) && accountTypeUnforged(uid);
      allow delete: if false;

      match /private/{docId} {
        allow read, write: if isOwner(uid);
      }

      match /savedRecipes/{recipeId} {
        allow read: if isOwner(uid);
        allow write: if isOwner(uid) && isPaid();
      }

      match /searchHistory/{entryId} {
        allow read: if isOwner(uid) || isAdmin();
        allow create: if isOwner(uid);
        allow update, delete: if false;
      }

      // diaryEntries, weightEntries, calendarEntries, notifications,
      // dailySummaries: plain owner-scoped access.
      match /{collection}/{docId} {
        allow read, write: if isOwner(uid)
          && collection in ['diaryEntries', 'weightEntries',
                            'calendarEntries', 'notifications'];
        // dailySummaries are Function-maintained: readable, never client-written.
        allow read: if isOwner(uid) && collection == 'dailySummaries';
      }
    }

    // Admin search log via collection-group query.
    match /{path=**}/searchHistory/{entryId} {
      allow read: if isAdmin();
    }

    // Global catalogues: read-only to clients, written only by Functions.
    match /products/{barcode} {
      allow read: if signedIn();
      allow write: if false;

      match /analysis/{lang} {
        allow read: if signedIn();
        allow write: if false;
      }
    }

    match /recipes/{recipeId} {
      allow read: if signedIn();
      allow write: if isAdmin();
    }

    match /blogPosts/{slug} {
      allow read: if true;          // public marketing content
      allow write: if isAdmin();
    }

    match /releases/{releaseId} {
      allow read: if signedIn();
      allow write: if isAdmin();
    }

    match /config/{docId} {
      allow read, write: if isAdmin();
    }

    match /promptHistory/{entryId} {
      allow read: if isAdmin();
      allow write: if false;        // Functions only
    }

    // Anything not matched above is denied.
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

`firebase.json`:

```json
{
  "firestore": {
    "rules": "firestore.rules",
    "indexes": "firestore.indexes.json"
  },
  "emulators": {
    "firestore": { "port": 8080 },
    "auth": { "port": 9099 },
    "ui": { "enabled": true }
  }
}
```

- [ ] **Step 4: Run the rules tests to verify they pass**

```bash
firebase emulators:exec --only firestore "cd test/rules && npx jest"
```

Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add firestore.rules firebase.json test/rules
git commit -m "feat(security): add Firestore security rules with rules unit tests"
```

---

### Task 13: `onUserCreate` Cloud Function

**Files:**
- Create: `functions/package.json`, `functions/tsconfig.json`
- Create: `functions/src/index.ts`, `functions/src/auth/on_user_create.ts`
- Test: `functions/test/on_user_create.test.ts`

**Interfaces:**
- Consumes: the `users/{uid}` shape from `AppUser.toFirestore()` (Task 2)
- Produces: exported `onUserCreate` trigger that sets the default `accountType: 'Regular'`
  custom claim and ensures the profile document exists

Spec §3.1 also notifies all admins on registration. That is Sprint 8 work (it needs
the notifications collection and an admin index); this task covers claim + profile only.

- [ ] **Step 1: Initialize the Functions workspace**

```bash
firebase init functions   # TypeScript, ESLint yes, do not overwrite existing files
cd functions
npm install --save-dev firebase-functions-test jest ts-jest @types/jest
```

- [ ] **Step 2: Write the failing test**

```ts
// functions/test/on_user_create.test.ts
import * as admin from 'firebase-admin';
import functionsTest from 'firebase-functions-test';

const testEnv = functionsTest();

jest.mock('firebase-admin', () => {
  const setCustomUserClaims = jest.fn().mockResolvedValue(undefined);
  const set = jest.fn().mockResolvedValue(undefined);
  return {
    initializeApp: jest.fn(),
    auth: () => ({ setCustomUserClaims }),
    firestore: Object.assign(
      () => ({ collection: () => ({ doc: () => ({ set }) }) }),
      { FieldValue: { serverTimestamp: () => 'ts' } },
    ),
    __mocks: { setCustomUserClaims, set },
  };
});

// eslint-disable-next-line @typescript-eslint/no-var-requires
const mocks = (admin as unknown as { __mocks: Record<string, jest.Mock> }).__mocks;
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { onUserCreate } = require('../src/auth/on_user_create');

afterAll(() => testEnv.cleanup());
beforeEach(() => jest.clearAllMocks());

describe('onUserCreate', () => {
  const user = testEnv.auth.makeUserRecord({
    uid: 'uid-1',
    email: 'new@example.com',
  });

  it('assigns the default Regular claim', async () => {
    await testEnv.wrap(onUserCreate)(user);

    expect(mocks.setCustomUserClaims).toHaveBeenCalledWith('uid-1', {
      accountType: 'Regular',
    });
  });

  it('creates the profile document with spec defaults, merged', async () => {
    await testEnv.wrap(onUserCreate)(user);

    expect(mocks.set).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'new@example.com',
        accountType: 'Regular',
        onboardingCompleted: false,
        dailyCaloriesGoal: 2000,
      }),
      { merge: true },
    );
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

```bash
cd functions && npx jest
```

Expected: FAIL — `Cannot find module '../src/auth/on_user_create'`.

- [ ] **Step 4: Write the implementation**

```ts
// functions/src/auth/on_user_create.ts
import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';

/**
 * Runs once per new Firebase Auth user.
 *
 * Two jobs: stamp the default access tier into a custom claim (the actual
 * security boundary — security rules read this, never the Firestore copy), and
 * make sure a profile document exists even if the client died between
 * createUser and its own profile write.
 *
 * The write is a merge so it can never clobber a profile the client already
 * wrote with richer data (username, names, timezone).
 */
export const onUserCreate = functions.auth.user().onCreate(async (user) => {
  await admin.auth().setCustomUserClaims(user.uid, { accountType: 'Regular' });

  await admin
    .firestore()
    .collection('users')
    .doc(user.uid)
    .set(
      {
        email: user.email ?? '',
        username: '',
        firstName: '',
        lastName: '',
        accountType: 'Regular',
        timezone: 'UTC',
        language: 'en',
        onboardingCompleted: false,
        dailyCaloriesGoal: 2000,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
});
```

```ts
// functions/src/index.ts
import * as admin from 'firebase-admin';

admin.initializeApp();

export { onUserCreate } from './auth/on_user_create';
```

- [ ] **Step 5: Run test to verify it passes**

```bash
cd functions && npx jest
```

Expected: PASS (2 tests).

- [ ] **Step 6: Commit**

```bash
git add functions
git commit -m "feat(functions): add onUserCreate to set default claim and profile"
```

---

## Sprint Exit Criteria

Sprint 1 is done when all of these hold:

- [ ] `flutter test` — all suites green
- [ ] `flutter analyze` — "No issues found!"
- [ ] `firebase emulators:exec --only firestore "cd test/rules && npx jest"` — green
- [ ] `cd functions && npx jest` — green
- [ ] A real device or emulator can register → receive the verification mail →
      verify → land on the `/onboarding` placeholder
- [ ] Signing out returns to `/login` and the back gesture cannot re-enter the app
- [ ] Architecture-doc §7 Q1 (existing production users) has a written answer
- [ ] ADR-001 (dropping AES-256-CBC PII encryption) is explicitly accepted or rejected

## Self-Review Notes

Checked against spec §1.1, §3.1, §3.6, §4.1:

- `POST /api/auth/register` → Task 6 `AuthController.register` + Task 13 `onUserCreate`
- `POST /api/auth/login` → Task 6 `signIn`, Task 8 screen
- `POST /api/auth/logout` → Task 6 `signOut`
- `GET /api/auth/me` → Task 6 `currentProfileProvider` (a Firestore stream, not a poll)
- `POST /api/auth/forgot-password` → Task 6 + Task 10
- `POST /api/auth/reset-password` → **deleted**; Firebase hosts the reset form
- `GET /api/auth/verify-email` → **deleted**; Firebase handles the link
- `PUT /api/auth/account-type` → **deferred to Sprint 8** (needs an admin-only callable;
  the rules in Task 12 already forbid a client from forging the field)
- `PUT /api/auth/profile` → **deferred to Sprint 2** (`updateProfile` exists from Task 5)
- `POST /api/auth/change-password` → **deferred to Sprint 2** (settings screen)
- Password strength meter (§4.1) → Tasks 3 and 7
- Timezone + language capture at registration (§4.1) → Task 9
