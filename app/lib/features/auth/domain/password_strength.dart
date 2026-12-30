enum PasswordStrength { weak, fair, good, strong }

/// Minimum length Firebase Auth itself enforces. Below this we never report
/// better than [PasswordStrength.weak], however varied the characters are —
/// a short password with four character classes is still short.
const int kMinPasswordLength = 8;

/// Deterministic, dependency-free strength estimate for the register screen
/// meter (spec §4.1). Scores one point per character class present, plus one
/// for length >= 12.
PasswordStrength estimatePasswordStrength(String password) {
  if (password.length < kMinPasswordLength) return PasswordStrength.weak;

  var score = 0;
  if (password.contains(RegExp(r'[a-z]'))) score++;
  if (password.contains(RegExp(r'[A-Z]'))) score++;
  if (password.contains(RegExp(r'[0-9]'))) score++;
  if (password.contains(RegExp(r'[^A-Za-z0-9]'))) score++;
  if (password.length >= 12) score++;

  return switch (score) {
    <= 1 => PasswordStrength.fair,
    2 => PasswordStrength.fair,
    3 => PasswordStrength.good,
    _ => PasswordStrength.strong,
  };
}
