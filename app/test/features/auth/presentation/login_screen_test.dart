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

/// Fails every sign-in the way Firebase does, so the screen's error banner can
/// be exercised without the mock package (which has no error-injection API).
/// Mirrors `_ThrowingAuthRepository` in auth_controller_test.dart.
class _ThrowingAuthRepository implements AuthRepository {
  @override
  Future<UserCredential> signIn({
    required String email,
    required String password,
  }) {
    throw FirebaseAuthException(code: 'wrong-password');
  }

  @override
  Stream<User?> authStateChanges() => const Stream<User?>.empty();

  @override
  User? get currentUser => null;

  @override
  Future<UserCredential> register({
    required String email,
    required String password,
  }) {
    throw UnimplementedError();
  }

  @override
  Future<void> sendEmailVerification() async {}

  @override
  Future<void> sendPasswordResetEmail(String email) async {}

  @override
  Future<void> signOut() async {}

  @override
  Future<AccountType> accountType({bool forceRefresh = false}) async {
    return AccountType.regular;
  }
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

    testWidgets('rejects an email with no @ sign', (tester) async {
      await _pump(tester, MockFirebaseAuth());

      // 'not-an-email' fails BOTH format checks at once, so it cannot prove
      // either one individually. This input has a dot and no @, isolating the
      // @ check — without it, deleting that check passes the suite.
      await tester.enterText(
          find.byKey(const Key('login-email')), 'not.an.email');
      await tester.enterText(
          find.byKey(const Key('login-password')), 'Abcdefg1!');
      await tester.tap(find.byKey(const Key('login-submit')));
      await tester.pump();

      expect(find.text('Enter a valid email'), findsOneWidget);
    });

    testWidgets('rejects an email with no dot', (tester) async {
      await _pump(tester, MockFirebaseAuth());

      // Mirror of the test above for the third condition: an @ and no dot, so
      // only the dot check can reject it. Without this, deleting the dot check
      // leaves every other email test green.
      await tester.enterText(
          find.byKey(const Key('login-email')), 'not@anemail');
      await tester.enterText(
          find.byKey(const Key('login-password')), 'Abcdefg1!');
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

    testWidgets('renders the error banner when sign-in fails', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authRepositoryProvider.overrideWithValue(_ThrowingAuthRepository()),
            userProfileRepositoryProvider
                .overrideWithValue(UserProfileRepository(FakeFirebaseFirestore())),
          ],
          child: const MaterialApp(home: LoginScreen()),
        ),
      );

      await tester.enterText(
          find.byKey(const Key('login-email')), 'john@example.com');
      await tester.enterText(
          find.byKey(const Key('login-password')), 'Abcdefg1!');
      await tester.tap(find.byKey(const Key('login-submit')));
      await tester.pump();

      expect(
        find.text('Sign in failed. Check your details and try again.'),
        findsOneWidget,
      );
    });
  });
}
