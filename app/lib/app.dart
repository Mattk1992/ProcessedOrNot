import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:processed_or_not/app/router.dart';
import 'package:processed_or_not/core/theme/app_theme.dart';

class ProcessedOrNotApp extends ConsumerWidget {
  const ProcessedOrNotApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final router = ref.watch(goRouterProvider);

    return MaterialApp.router(
      title: 'ProcessedOrNot',
      theme: AppTheme.light,
      darkTheme: AppTheme.dark,
      themeMode: ThemeMode.system,
      routerConfig: router,
    );
  }
}