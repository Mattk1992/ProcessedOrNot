import 'package:flutter/material.dart';
import 'package:processed_or_not/features/auth/domain/password_strength.dart';

/// Bar + label under the password field on the register screen (spec §4.1).
class PasswordStrengthMeter extends StatelessWidget {
  const PasswordStrengthMeter({required this.password, super.key});

  final String password;

  @override
  Widget build(BuildContext context) {
    if (password.isEmpty) return const SizedBox.shrink();

    final strength = estimatePasswordStrength(password);
    final (value, color, label) = switch (strength) {
      PasswordStrength.weak => (0.25, Colors.red, 'Weak'),
      PasswordStrength.fair => (0.5, Colors.orange, 'Fair'),
      PasswordStrength.good => (0.75, Colors.lightGreen, 'Good'),
      PasswordStrength.strong => (1.0, Colors.green, 'Strong'),
    };

    // One label for the pair. Left to themselves the indicator announces a bare
    // percentage and the Text announces a disconnected word, so a screen-reader
    // user never learns the percentage is a password rating.
    return Semantics(
      label: 'Password strength: $label',
      excludeSemantics: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          LinearProgressIndicator(
            value: value,
            color: color,
            backgroundColor:
                Theme.of(context).colorScheme.surfaceContainerHighest,
          ),
          const SizedBox(height: 4),
          Text(label, style: Theme.of(context).textTheme.bodySmall),
        ],
      ),
    );
  }
}
