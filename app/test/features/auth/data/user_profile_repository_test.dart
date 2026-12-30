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
