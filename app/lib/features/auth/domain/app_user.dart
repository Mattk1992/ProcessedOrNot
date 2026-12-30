import 'package:processed_or_not/features/auth/domain/account_type.dart';

/// Profile half of a user. Credentials (email/password, verification state) are
/// owned by Firebase Auth; this is what lives at `users/{uid}` in Firestore.
class AppUser {
  const AppUser({
    required this.uid,
    required this.email,
    required this.username,
    required this.firstName,
    required this.lastName,
    required this.accountType,
    required this.timezone,
    required this.language,
    required this.onboardingCompleted,
    required this.dailyCaloriesGoal,
  });

  factory AppUser.fromFirestore(String uid, Map<String, dynamic> data) {
    return AppUser(
      uid: uid,
      email: data['email'] as String? ?? '',
      username: data['username'] as String? ?? '',
      firstName: data['firstName'] as String? ?? '',
      lastName: data['lastName'] as String? ?? '',
      accountType: AccountType.fromClaim(data['accountType']),
      timezone: data['timezone'] as String? ?? 'UTC',
      language: data['language'] as String? ?? 'en',
      onboardingCompleted: data['onboardingCompleted'] as bool? ?? false,
      dailyCaloriesGoal: data['dailyCaloriesGoal'] as int? ?? 2000,
    );
  }

  final String uid;
  final String email;
  final String username;
  final String firstName;
  final String lastName;
  final AccountType accountType;
  final String timezone;
  final String language;
  final bool onboardingCompleted;
  final int dailyCaloriesGoal;

  /// The uid is the document key, so it is deliberately absent from the body.
  Map<String, dynamic> toFirestore() => <String, dynamic>{
        'email': email,
        'username': username,
        'firstName': firstName,
        'lastName': lastName,
        'accountType': accountType.claimValue,
        'timezone': timezone,
        'language': language,
        'onboardingCompleted': onboardingCompleted,
        'dailyCaloriesGoal': dailyCaloriesGoal,
      };

  String get displayName {
    final full = '$firstName $lastName'.trim();
    return full.isEmpty ? username : full;
  }

  AppUser copyWith({
    String? email,
    String? username,
    String? firstName,
    String? lastName,
    AccountType? accountType,
    String? timezone,
    String? language,
    bool? onboardingCompleted,
    int? dailyCaloriesGoal,
  }) {
    return AppUser(
      uid: uid,
      email: email ?? this.email,
      username: username ?? this.username,
      firstName: firstName ?? this.firstName,
      lastName: lastName ?? this.lastName,
      accountType: accountType ?? this.accountType,
      timezone: timezone ?? this.timezone,
      language: language ?? this.language,
      onboardingCompleted: onboardingCompleted ?? this.onboardingCompleted,
      dailyCaloriesGoal: dailyCaloriesGoal ?? this.dailyCaloriesGoal,
    );
  }

  @override
  bool operator ==(Object other) =>
      other is AppUser &&
      other.uid == uid &&
      other.email == email &&
      other.username == username &&
      other.firstName == firstName &&
      other.lastName == lastName &&
      other.accountType == accountType &&
      other.timezone == timezone &&
      other.language == language &&
      other.onboardingCompleted == onboardingCompleted &&
      other.dailyCaloriesGoal == dailyCaloriesGoal;

  @override
  int get hashCode => Object.hash(uid, email, username, firstName, lastName,
      accountType, timezone, language, onboardingCompleted, dailyCaloriesGoal);
}
