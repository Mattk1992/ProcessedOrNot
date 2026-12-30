import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:processed_or_not/features/auth/presentation/widgets/password_strength_meter.dart';

Future<void> _pump(WidgetTester tester, String password) {
  return tester.pumpWidget(
    MaterialApp(
      home: Scaffold(body: PasswordStrengthMeter(password: password)),
    ),
  );
}

void main() {
  group('PasswordStrengthMeter', () {
    testWidgets('renders nothing for an empty password', (tester) async {
      await _pump(tester, '');

      expect(find.byType(LinearProgressIndicator), findsNothing);
    });

    testWidgets('shows a filled bar and label for a strong password',
        (tester) async {
      await _pump(tester, 'Abcdefg1!');

      final bar = tester.widget<LinearProgressIndicator>(
        find.byType(LinearProgressIndicator),
      );
      expect(bar.value, 1.0);
      expect(find.text('Strong'), findsOneWidget);
    });

    testWidgets('shows a quarter-filled bar for a weak password',
        (tester) async {
      await _pump(tester, 'abc');

      final bar = tester.widget<LinearProgressIndicator>(
        find.byType(LinearProgressIndicator),
      );
      expect(bar.value, 0.25);
      expect(find.text('Weak'), findsOneWidget);
    });

    // F16: the two middle branches had no coverage, so a transposed 0.5/0.75 or
    // a swapped Fair/Good label passed the whole suite silently.
    testWidgets('shows a half-filled bar for a fair password', (tester) async {
      await _pump(tester, 'abcdefgh');

      final bar = tester.widget<LinearProgressIndicator>(
        find.byType(LinearProgressIndicator),
      );
      expect(bar.value, 0.5);
      expect(find.text('Fair'), findsOneWidget);
    });

    testWidgets('shows a three-quarter-filled bar for a good password',
        (tester) async {
      await _pump(tester, 'Abcdefgh1');

      final bar = tester.widget<LinearProgressIndicator>(
        find.byType(LinearProgressIndicator),
      );
      expect(bar.value, 0.75);
      expect(find.text('Good'), findsOneWidget);
    });

    testWidgets('exposes the bar and its rating as one screen-reader label',
        (tester) async {
      final handle = tester.ensureSemantics();
      await _pump(tester, 'Abcdefg1!');

      // Without this the reader announces a bare percentage and a disconnected
      // word, never tying the rating to the field it describes.
      expect(
        find.bySemanticsLabel('Password strength: Strong'),
        findsOneWidget,
      );

      // Scope matters, not just presence: bySemanticsLabel finds a node
      // anywhere, so wrapping only the bar would leave the Text as an orphan
      // node labelled 'Strong' and still satisfy the assertion above. That is
      // the exact bug this wrapper exists to prevent.
      expect(find.bySemanticsLabel('Strong'), findsNothing);

      handle.dispose();
    });
  });
}
