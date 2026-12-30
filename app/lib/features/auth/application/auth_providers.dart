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
///
/// Auth state is read error-first, deliberately. Plain `.value` returns the
/// *previous* value while loading or errored, so a failed auth stream would keep
/// resolving to the last signed-in user's profile — gating navigation on that
/// fails open. `unwrapPrevious()` overcorrects: its first arm matches any
/// `isLoading` state, including an `AsyncData` still carrying a good value
/// through a refresh, so it would blank a legitimately signed-in user mid-reload
/// and flash the router back to login. Checking `hasError` blanks on genuine
/// errors only, and rides through reloads.
final currentProfileProvider = StreamProvider<AppUser?>((ref) {
  final authState = ref.watch(authStateProvider);
  final user = authState.hasError ? null : authState.value;
  if (user == null) return Stream<AppUser?>.value(null);
  return ref.watch(userProfileRepositoryProvider).watchProfile(user.uid);
});
