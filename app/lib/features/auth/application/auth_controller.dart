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
