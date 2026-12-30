import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:processed_or_not/features/auth/application/auth_providers.dart';
import 'package:processed_or_not/features/auth/data/auth_repository.dart';
import 'package:processed_or_not/features/auth/data/user_profile_repository.dart';
import 'package:processed_or_not/features/auth/domain/account_type.dart';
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

/// Fills every field with valid data, then lets the caller override just the
/// field under test. Keeps each validator test isolated to a single
/// field/condition — otherwise the other fields would also be empty, fail
/// their own validators, and the assertion couldn't tell which validator
/// actually produced the text under test.
Future<void> _fillValidForm(
  WidgetTester tester, {
  String username = 'newbie',
  String email = 'new@example.com',
  String password = 'Abcdefg1!',
  String firstName = 'New',
  String lastName = 'Bie',
}) async {
  await tester.enterText(find.byKey(const Key('register-username')), username);
  await tester.enterText(find.byKey(const Key('register-email')), email);
  await tester.enterText(find.byKey(const Key('register-password')), password);
  await tester.enterText(
      find.byKey(const Key('register-first-name')), firstName);
  await tester.enterText(find.byKey(const Key('register-last-name')), lastName);
}

/// The submit button can sit below the fold at the default test viewport
/// (five fields + the strength meter + an AppBar), and `tap()` fails a hit
/// test on an off-screen widget instead of scrolling to it.
Future<void> _tapSubmit(WidgetTester tester) async {
  await tester.ensureVisible(find.byKey(const Key('register-submit')));
  await tester.tap(find.byKey(const Key('register-submit')));
}

void main() {
  group('RegisterScreen', () {
    testWidgets('rejects a password under 8 characters', (tester) async {
      await _pump(tester, MockFirebaseAuth(), FakeFirebaseFirestore());

      await _fillValidForm(tester, password: 'Ab1!');
      await _tapSubmit(tester);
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

      await _fillValidForm(tester);
      await _tapSubmit(tester);
      await tester.pumpAndSettle();

      final profiles = await db.collection('users').get();
      expect(profiles.docs, hasLength(1));
      final data = profiles.docs.single.data();
      // Two fields, not just one: a happy-path test that only checks
      // `username` cannot tell a correct field mapping from one that wrote
      // every value to the same key.
      expect(data['username'], 'newbie');
      expect(data['email'], 'new@example.com');
      // firstName/lastName are adjacent, same-typed and identically shaped, so
      // a swap at the call site is invisible unless both are asserted.
      expect(data['firstName'], 'New');
      expect(data['lastName'], 'Bie');
      // Without these, timezone and language can be dropped to constants and
      // the whole suite stays green.
      expect(data['timezone'], 'UTC');
      expect(data['language'], 'en');
      // A new user must never be created as anything but Regular. Nothing else
      // in the suite asserts this, and Task 12's security rules are built on
      // the client only ever writing 'Regular'.
      expect(data['accountType'], 'Regular');
      // The banner test proves it CAN appear on failure; without this it could
      // render unconditionally and every test would still pass.
      expect(
        find.text('Registration failed. That email or username may be taken.'),
        findsNothing,
      );
    });

    testWidgets('renders the error banner when registration fails',
        (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authRepositoryProvider.overrideWithValue(_ThrowingAuthRepository()),
            userProfileRepositoryProvider.overrideWithValue(
              UserProfileRepository(FakeFirebaseFirestore()),
            ),
          ],
          child: const MaterialApp(home: RegisterScreen()),
        ),
      );

      await _fillValidForm(tester);
      await _tapSubmit(tester);
      await tester.pump();

      expect(
        find.text('Registration failed. That email or username may be taken.'),
        findsOneWidget,
      );
    });

    testWidgets('rejects an empty username', (tester) async {
      await _pump(tester, MockFirebaseAuth(), FakeFirebaseFirestore());

      await _fillValidForm(tester, username: '');
      await _tapSubmit(tester);
      await tester.pump();

      expect(find.text('Choose a username'), findsOneWidget);
    });

    testWidgets('rejects an empty email', (tester) async {
      await _pump(tester, MockFirebaseAuth(), FakeFirebaseFirestore());

      await _fillValidForm(tester, email: '');
      await _tapSubmit(tester);
      await tester.pump();

      expect(find.text('Enter your email'), findsOneWidget);
    });

    testWidgets('rejects an email with no @ sign', (tester) async {
      await _pump(tester, MockFirebaseAuth(), FakeFirebaseFirestore());

      // Has a dot and no @, isolating the @ check: an input like
      // 'not-an-email' fails both format checks at once and can't prove
      // either one individually — deleting either check alone would still
      // leave it invalid and the test would pass for the wrong reason.
      await _fillValidForm(tester, email: 'not.an.email');
      await _tapSubmit(tester);
      await tester.pump();

      expect(find.text('Enter a valid email'), findsOneWidget);
    });

    testWidgets('rejects an email with no dot', (tester) async {
      await _pump(tester, MockFirebaseAuth(), FakeFirebaseFirestore());

      // Has an @ and no dot, isolating the dot check.
      await _fillValidForm(tester, email: 'new@examplecom');
      await _tapSubmit(tester);
      await tester.pump();

      expect(find.text('Enter a valid email'), findsOneWidget);
    });
  });
}

/// Fails every registration the way Firebase does, so the controller's error
/// path can be exercised. Mirrors the fake in login_screen_test.dart — kept
/// local rather than shared, so a change to one screen's test cannot silently
/// alter the other's.
class _ThrowingAuthRepository implements AuthRepository {
  @override
  Future<UserCredential> register({
    required String email,
    required String password,
  }) {
    throw FirebaseAuthException(code: 'email-already-in-use');
  }

  @override
  Future<UserCredential> signIn({
    required String email,
    required String password,
  }) =>
      throw UnimplementedError();

  @override
  Stream<User?> authStateChanges() => const Stream<User?>.empty();

  @override
  User? get currentUser => null;

  @override
  Future<void> sendEmailVerification() async {}

  @override
  Future<void> sendPasswordResetEmail(String email) async {}

  @override
  Future<void> signOut() async {}

  @override
  Future<AccountType> accountType({bool forceRefresh = false}) async =>
      AccountType.regular;
}
