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
