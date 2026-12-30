import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:processed_or_not/features/auth/application/auth_providers.dart';
import 'package:processed_or_not/features/auth/data/auth_repository.dart';
import 'package:processed_or_not/features/auth/data/user_profile_repository.dart';
import 'package:processed_or_not/features/auth/presentation/verify_email_screen.dart';

Future<void> _pump(WidgetTester tester, MockFirebaseAuth auth) {
  return tester.pumpWidget(
    ProviderScope(
      overrides: [
        authRepositoryProvider.overrideWithValue(FirebaseAuthRepository(auth)),
        userProfileRepositoryProvider
            .overrideWithValue(UserProfileRepository(FakeFirebaseFirestore())),
      ],
      child: const MaterialApp(home: VerifyEmailScreen()),
    ),
  );
}

void main() {
  group('VerifyEmailScreen', () {
    // The two buttons are wired straight to controller methods as tear-offs.
    // A swap (resend <-> signOut) would compile and both taps would "succeed"
    // with no error, so these assert the actual side effect on the auth
    // instance rather than just the absence of an exception — that's what
    // catches a swap.
    testWidgets('signOut button clears the session', (tester) async {
      final auth = MockFirebaseAuth(
        signedIn: true,
        mockUser: MockUser(uid: 'uid-1', email: 'john@example.com'),
      );
      await _pump(tester, auth);
      expect(auth.currentUser, isNotNull, reason: 'precondition: signed in');

      await tester.ensureVisible(find.byKey(const Key('verify-signout')));
      await tester.tap(find.byKey(const Key('verify-signout')));
      await tester.pumpAndSettle();

      expect(auth.currentUser, isNull);
    });

    testWidgets('resend button does not sign the user out', (tester) async {
      final auth = MockFirebaseAuth(
        signedIn: true,
        mockUser: MockUser(uid: 'uid-1', email: 'john@example.com'),
      );
      await _pump(tester, auth);
      expect(auth.currentUser, isNotNull, reason: 'precondition: signed in');

      await tester.ensureVisible(find.byKey(const Key('verify-resend')));
      await tester.tap(find.byKey(const Key('verify-resend')));
      await tester.pumpAndSettle();

      expect(auth.currentUser, isNotNull);
    });
  });
}
