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
    const user = AppUser(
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
