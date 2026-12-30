import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:processed_or_not/app.dart';
import 'package:processed_or_not/features/auth/application/auth_providers.dart';
import 'package:processed_or_not/features/auth/data/auth_repository.dart';
import 'package:processed_or_not/features/auth/data/user_profile_repository.dart';
import 'package:processed_or_not/firebase_options.dart';

Future<void> bootstrap() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp(
    options: DefaultFirebaseOptions.currentPlatform,
  );

  runApp(
    ProviderScope(
      overrides: [
        authRepositoryProvider.overrideWithValue(
          FirebaseAuthRepository(FirebaseAuth.instance),
        ),
        userProfileRepositoryProvider.overrideWithValue(
          UserProfileRepository(FirebaseFirestore.instance),
        ),
      ],
      child: const ProcessedOrNotApp(),
    ),
  );
}