/// Access tier for a user. The authoritative value lives in the Firebase Auth
/// custom claim `accountType`; the copy on `users/{uid}` is for UI only and is
/// never trusted for access control (architecture doc ADR-002).
enum AccountType {
  regular('Regular'),
  paid('Paid'),
  admin('Admin');

  const AccountType(this.claimValue);

  /// Wire value used by the custom claim and by Firestore. Matches spec §1.1.
  final String claimValue;

  /// Anything unrecognized degrades to the least-privileged tier.
  static AccountType fromClaim(Object? value) {
    for (final type in AccountType.values) {
      if (type.claimValue == value) return type;
    }
    return AccountType.regular;
  }
}
