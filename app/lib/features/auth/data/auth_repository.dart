import 'package:firebase_auth/firebase_auth.dart';
import 'package:processed_or_not/features/auth/domain/account_type.dart';

/// Everything the app is allowed to do with credentials. Kept abstract so the
/// application layer can be tested against fakes without a Firebase binding.
abstract class AuthRepository {
  Stream<User?> authStateChanges();
  User? get currentUser;
  Future<UserCredential> signIn({required String email, required String password});
  Future<UserCredential> register({required String email, required String password});
  Future<void> sendEmailVerification();
  Future<void> sendPasswordResetEmail(String email);
  Future<void> signOut();

  /// Reads the `accountType` custom claim. Pass [forceRefresh] after an upgrade,
  /// otherwise the cached ID token keeps reporting the old tier until it expires
  /// (architecture doc ADR-002).
  Future<AccountType> accountType({bool forceRefresh = false});
}

class FirebaseAuthRepository implements AuthRepository {
  FirebaseAuthRepository(this._auth);

  final FirebaseAuth _auth;

  @override
  Stream<User?> authStateChanges() => _auth.authStateChanges();

  @override
  User? get currentUser => _auth.currentUser;

  @override
  Future<UserCredential> signIn({
    required String email,
    required String password,
  }) {
    return _auth.signInWithEmailAndPassword(email: email, password: password);
  }

  @override
  Future<UserCredential> register({
    required String email,
    required String password,
  }) {
    return _auth.createUserWithEmailAndPassword(
      email: email,
      password: password,
    );
  }

  @override
  Future<void> sendEmailVerification() async {
    await _auth.currentUser?.sendEmailVerification();
  }

  @override
  Future<void> sendPasswordResetEmail(String email) {
    return _auth.sendPasswordResetEmail(email: email);
  }

  @override
  Future<void> signOut() => _auth.signOut();

  @override
  Future<AccountType> accountType({bool forceRefresh = false}) async {
    final user = _auth.currentUser;
    if (user == null) return AccountType.regular;
    final token = await user.getIdTokenResult(forceRefresh);
    return AccountType.fromClaim(token.claims?['accountType']);
  }
}
