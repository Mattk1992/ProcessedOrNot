import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:processed_or_not/features/auth/application/auth_controller.dart';
import 'package:processed_or_not/features/auth/domain/password_strength.dart';
import 'package:processed_or_not/features/auth/presentation/widgets/password_strength_meter.dart';

class RegisterScreen extends ConsumerStatefulWidget {
  const RegisterScreen({super.key});

  @override
  ConsumerState<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends ConsumerState<RegisterScreen> {
  final _formKey = GlobalKey<FormState>();
  final _username = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _firstName = TextEditingController();
  final _lastName = TextEditingController();

  @override
  void initState() {
    super.initState();
    // Redraw the strength meter as the password is typed.
    _password.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _username.dispose();
    _email.dispose();
    _password.dispose();
    _firstName.dispose();
    _lastName.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    await ref.read(authControllerProvider.notifier).register(
          email: _email.text.trim(),
          password: _password.text,
          username: _username.text.trim(),
          firstName: _firstName.text.trim(),
          lastName: _lastName.text.trim(),
          // NOT DateTime.now().timeZoneName: that returns an OS-locale display
          // string ('West-Europa (zomertijd)' on a Dutch Windows box), which is
          // unparseable, varies by device language for the same real timezone,
          // and is written to the profile permanently. 'UTC' is the spec's
          // documented default for this field. Spec §4 says the register screen
          // should offer timezone SELECTION; until that exists, a known default
          // beats a value that is silently wrong in a different way per device.
          timezone: 'UTC',
          language: Localizations.localeOf(context).languageCode,
        );
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(authControllerProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Create Account')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Form(
          key: _formKey,
          child: Column(
            children: <Widget>[
              TextFormField(
                key: const Key('register-username'),
                controller: _username,
                decoration: const InputDecoration(labelText: 'Username'),
                validator: (value) => (value == null || value.trim().isEmpty)
                    ? 'Choose a username'
                    : null,
              ),
              TextFormField(
                key: const Key('register-email'),
                controller: _email,
                keyboardType: TextInputType.emailAddress,
                decoration: const InputDecoration(labelText: 'Email'),
                validator: (value) {
                  final email = value?.trim() ?? '';
                  if (email.isEmpty) return 'Enter your email';
                  if (!email.contains('@') || !email.contains('.')) {
                    return 'Enter a valid email';
                  }
                  return null;
                },
              ),
              TextFormField(
                key: const Key('register-password'),
                controller: _password,
                obscureText: true,
                decoration: const InputDecoration(labelText: 'Password'),
                validator: (value) =>
                    (value == null || value.length < kMinPasswordLength)
                        ? 'At least $kMinPasswordLength characters'
                        : null,
              ),
              const SizedBox(height: 8),
              PasswordStrengthMeter(password: _password.text),
              const SizedBox(height: 8),
              TextFormField(
                key: const Key('register-first-name'),
                controller: _firstName,
                decoration: const InputDecoration(labelText: 'First name'),
              ),
              TextFormField(
                key: const Key('register-last-name'),
                controller: _lastName,
                decoration: const InputDecoration(labelText: 'Last name'),
              ),
              const SizedBox(height: 24),
              if (state.hasError)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Text(
                    'Registration failed. That email or username may be taken.',
                    style: TextStyle(color: Theme.of(context).colorScheme.error),
                  ),
                ),
              FilledButton(
                key: const Key('register-submit'),
                onPressed: state.isLoading ? null : _submit,
                child: state.isLoading
                    ? const SizedBox(
                        height: 16,
                        width: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Text('Create Account'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
