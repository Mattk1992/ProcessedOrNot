import 'package:flutter/material.dart';

/// Design tokens from `shared/design/tokens.json`.
abstract final class AppTheme {
  static const Color _lightPrimary = Color(0xFF0066FF);
  static const Color _lightAccent = Color(0xFF00D4AA);
  static const Color _darkPrimary = Color(0xFF3B82F6);
  static const Color _darkAccent = Color(0xFF34D399);

  static ThemeData get light => ThemeData(
        useMaterial3: true,
        brightness: Brightness.light,
        colorScheme: ColorScheme.fromSeed(
          seedColor: _lightPrimary,
          primary: _lightPrimary,
          secondary: _lightAccent,
          brightness: Brightness.light,
        ),
        scaffoldBackgroundColor: const Color(0xFFF5F7FA),
      );

  static ThemeData get dark => ThemeData(
        useMaterial3: true,
        brightness: Brightness.dark,
        colorScheme: ColorScheme.fromSeed(
          seedColor: _darkPrimary,
          primary: _darkPrimary,
          secondary: _darkAccent,
          brightness: Brightness.dark,
        ),
        scaffoldBackgroundColor: const Color(0xFF0F1419),
      );
}