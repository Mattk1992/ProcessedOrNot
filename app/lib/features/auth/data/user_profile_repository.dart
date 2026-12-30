import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:processed_or_not/features/auth/domain/app_user.dart';

/// Reads and writes the profile half of a user at `users/{uid}`.
/// Credentials are Firebase Auth's job — nothing here touches them.
class UserProfileRepository {
  UserProfileRepository(this._db);

  final FirebaseFirestore _db;

  DocumentReference<Map<String, dynamic>> _doc(String uid) =>
      _db.collection('users').doc(uid);

  Future<void> createProfile(AppUser user) {
    return _doc(user.uid).set(user.toFirestore());
  }

  Future<AppUser?> fetchProfile(String uid) async {
    final snapshot = await _doc(uid).get();
    final data = snapshot.data();
    if (!snapshot.exists || data == null) return null;
    return AppUser.fromFirestore(uid, data);
  }

  Stream<AppUser?> watchProfile(String uid) {
    return _doc(uid).snapshots().map((snapshot) {
      final data = snapshot.data();
      if (!snapshot.exists || data == null) return null;
      return AppUser.fromFirestore(uid, data);
    });
  }

  /// Merge-updates so a partial write never erases fields it did not name.
  Future<void> updateProfile(String uid, Map<String, dynamic> changes) {
    return _doc(uid).set(changes, SetOptions(merge: true));
  }
}
