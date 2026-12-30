import 'package:flutter_test/flutter_test.dart';
import 'package:processed_or_not/features/auth/domain/password_strength.dart';

void main() {
  group('estimatePasswordStrength', () {
    test('anything under 8 characters is weak regardless of variety', () {
      expect(estimatePasswordStrength(''), PasswordStrength.weak);
      expect(estimatePasswordStrength('Ab1!'), PasswordStrength.weak);
      expect(estimatePasswordStrength('Ab1!xy'), PasswordStrength.weak);
    });

    test('single character class at minimum length is fair', () {
      expect(estimatePasswordStrength('abcdefgh'), PasswordStrength.fair);
    });

    test('three character classes is good', () {
      expect(estimatePasswordStrength('Abcdefg1'), PasswordStrength.good);
    });

    test('four character classes is strong', () {
      expect(estimatePasswordStrength('Abcdefg1!'), PasswordStrength.strong);
    });

    test('length alone can reach strong at 12+ characters', () {
      expect(estimatePasswordStrength('abcdefghijkl1'), PasswordStrength.good);
      expect(estimatePasswordStrength('Abcdefghijkl1'), PasswordStrength.strong);
    });
  });
}
