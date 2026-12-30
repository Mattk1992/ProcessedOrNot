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

    test('accountType reads a Paid claim', () async {
      final repo = FirebaseAuthRepository(
        MockFirebaseAuth(
          signedIn: true,
          mockUser: MockUser(customClaim: <String, dynamic>{'accountType': 'Paid'}),
        ),
      );

      expect(await repo.accountType(), AccountType.paid);
    });

    test('accountType reads an Admin claim', () async {
      final repo = FirebaseAuthRepository(
        MockFirebaseAuth(
          signedIn: true,
          mockUser: MockUser(customClaim: <String, dynamic>{'accountType': 'Admin'}),
        ),
      );

      expect(await repo.accountType(), AccountType.admin);
    });
  });
}
