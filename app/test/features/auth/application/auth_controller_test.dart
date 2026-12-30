import 'dart:async';

import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show ProviderException;
import 'package:flutter_test/flutter_test.dart';
import 'package:processed_or_not/features/auth/application/auth_controller.dart';
import 'package:processed_or_not/features/auth/application/auth_providers.dart';
import 'package:processed_or_not/features/auth/data/auth_repository.dart';
import 'package:processed_or_not/features/auth/data/user_profile_repository.dart';
import 'package:processed_or_not/features/auth/domain/account_type.dart';
import 'package:processed_or_not/features/auth/domain/app_user.dart';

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

    test('signIn actually signs the user in, not just avoids an error',
        () async {
      final auth = MockFirebaseAuth();
      final container = _container(auth: auth);
      expect(auth.currentUser, isNull, reason: 'precondition: signed out');

      await container.read(authControllerProvider.notifier).signIn(
            email: 'john@example.com',
            password: 'Abcdefg1!',
          );

      // The controller's initial state is already AsyncData(null), so
      // `hasError == false` alone would pass for a no-op signIn. Assert the
      // side effect on the auth instance instead.
      expect(auth.currentUser, isNotNull);
      expect(container.read(authControllerProvider).hasError, isFalse);
    });

    test('signOut clears the session', () async {
      final auth = MockFirebaseAuth(signedIn: true);
      final container = _container(auth: auth);

      await container.read(authControllerProvider.notifier).signOut();

      expect(auth.currentUser, isNull);
    });

    test('a failing operation surfaces as an error state, not a throw', () async {
      final container = ProviderContainer(
        overrides: [
          authRepositoryProvider.overrideWithValue(_ThrowingAuthRepository()),
          userProfileRepositoryProvider
              .overrideWithValue(UserProfileRepository(FakeFirebaseFirestore())),
        ],
      );
      addTearDown(container.dispose);

      await container.read(authControllerProvider.notifier).signIn(
            email: 'john@example.com',
            password: 'wrong',
          );

      expect(container.read(authControllerProvider).hasError, isTrue);
    });

    test('currentProfileProvider resolves to null while signed out', () async {
      final container = _container();
      // A StreamProvider stays in AsyncLoading forever unless something is
      // actively listening — read() alone runs the body but never applies the
      // stream's events. Every provider test below must keep a subscription.
      container.listen(currentProfileProvider, (_, _) {});

      final profile = await container.read(currentProfileProvider.future);

      expect(profile, isNull);
    });

    test('currentProfileProvider does not leak a stale profile when the auth '
        'stream errors', () async {
      final auth = _ErroringAuthStreamRepository();
      final db = FakeFirebaseFirestore();
      await UserProfileRepository(db).createProfile(_stalePerson);
      final container = ProviderContainer(
        overrides: [
          authRepositoryProvider.overrideWithValue(auth),
          userProfileRepositoryProvider
              .overrideWithValue(UserProfileRepository(db)),
        ],
      );
      addTearDown(container.dispose);
      container.listen(authStateProvider, (_, _) {});
      container.listen(currentProfileProvider, (_, _) {});

      // The provider first holds a real profile for the signed-in user...
      expect(await container.read(currentProfileProvider.future), isNotNull);

      // ...then the auth stream errors. An indeterminate auth state must not
      // keep resolving to the last known user's profile: it fails closed.
      auth.fail();
      await Future<void>.delayed(const Duration(milliseconds: 50));

      expect(container.read(authStateProvider).hasError, isTrue,
          reason: 'precondition: the auth stream really did error');
      expect(container.read(currentProfileProvider).value, isNull);
    });

    test('currentProfileProvider rides through a reload without blanking',
        () async {
      final db = FakeFirebaseFirestore();
      await UserProfileRepository(db)
          .createProfile(_stalePerson.copyWith(username: 'reloader'));
      final container = ProviderContainer(
        overrides: [
          authRepositoryProvider.overrideWithValue(
            FirebaseAuthRepository(
              MockFirebaseAuth(
                signedIn: true,
                mockUser: MockUser(uid: 'stale-uid', email: 'a@b.c'),
              ),
            ),
          ),
          userProfileRepositoryProvider
              .overrideWithValue(UserProfileRepository(db)),
        ],
      );
      addTearDown(container.dispose);
      container.listen(authStateProvider, (_, _) {});
      container.listen(currentProfileProvider, (_, _) {});

      expect(await container.read(currentProfileProvider.future), isNotNull);

      // A refresh keeps the previous value while the new subscription settles.
      // That is NOT an errored auth state, so the signed-in user must survive
      // it — blanking here would flash the router back to the login screen.
      container.invalidate(authStateProvider, asReload: true);
      await Future<void>.delayed(const Duration(milliseconds: 50));

      expect(container.read(authStateProvider).hasError, isFalse,
          reason: 'precondition: a reload is not an error');
      expect(container.read(currentProfileProvider).value, isNotNull);
    });

    test('reading authRepositoryProvider without an override fails loudly',
        () {
      final bare = ProviderContainer();
      addTearDown(bare.dispose);

      expect(
        () => bare.read(authRepositoryProvider),
        throwsA(
          isA<ProviderException>().having(
            (e) => e.exception,
            'exception',
            isA<UnimplementedError>(),
          ),
        ),
      );
    });
  });
}

const _stalePerson = AppUser(
  uid: 'stale-uid',
  email: 'stale@example.com',
  username: 'stale',
  firstName: 'Stale',
  lastName: 'Person',
  accountType: AccountType.regular,
  timezone: 'UTC',
  language: 'en',
  onboardingCompleted: false,
  dailyCaloriesGoal: 2000,
);

/// Emits one signed-in user, then an error on the auth stream. Models the case
/// where auth state becomes indeterminate rather than resolving to signed-out.
class _ErroringAuthStreamRepository implements AuthRepository {
  final _user = MockUser(uid: 'stale-uid', email: 'stale@example.com');

  // Single-subscription with an onListen seed: a broadcast controller would drop
  // the initial user if it fired before Riverpod subscribed, hanging the test
  // instead of failing it.
  late final StreamController<User?> _controller = StreamController<User?>(
    onListen: () => _controller.add(_user),
  );

  void fail() => _controller.addError(
        FirebaseAuthException(code: 'network-request-failed'),
      );

  @override
  Stream<User?> authStateChanges() => _controller.stream;

  @override
  User? get currentUser => _user;

  @override
  Future<UserCredential> signIn({
    required String email,
    required String password,
  }) => throw UnimplementedError();

  @override
  Future<UserCredential> register({
    required String email,
    required String password,
  }) => throw UnimplementedError();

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

/// Fails every sign-in the way Firebase does, so the controller's error path can
/// be exercised without the mock package (which has no error-injection API).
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
