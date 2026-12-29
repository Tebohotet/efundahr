import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/foundation.dart';

import '../config/env.dart';
import '../firebase_options_demo.dart' as demo;
import '../firebase_options_dev.dart' as dev;
import '../firebase_options_prod.dart' as prod;

/// Starts Firebase (from the eFundaSA LMS). One difference: nothing is cached on the device, because these are
/// people's work records and the computer may be shared.
Future<void> initFirebase() async {
  await Firebase.initializeApp(
    options: Env.useEmulators
        ? _emulatorOptions
        : Env.isProd
            ? prod.DefaultFirebaseOptions.currentPlatform
            : Env.isDemo
                ? demo.DefaultFirebaseOptions.currentPlatform
                : dev.DefaultFirebaseOptions.currentPlatform,
  );
  FirebaseFirestore.instance.settings = const Settings(persistenceEnabled: false);

  if (Env.useEmulators) {
    // The Android emulator reaches the PC through 10.0.2.2; everything else uses localhost.
    final host = !kIsWeb && defaultTargetPlatform == TargetPlatform.android ? '10.0.2.2' : '127.0.0.1';
    FirebaseFirestore.instance.useFirestoreEmulator(host, 8080);
    FirebaseFunctions.instanceFor(region: Env.functionsRegion).useFunctionsEmulator(host, 5001);
    await FirebaseStorage.instance.useStorageEmulator(host, 9199);
    await FirebaseAuth.instance.useAuthEmulator(host, 9099);
  }
}

/// The emulators accept any values as long as the project id is a demo id.
const _emulatorOptions = FirebaseOptions(
  apiKey: 'demo-api-key',
  appId: '1:000000000000:web:0000000000000000000000',
  messagingSenderId: '000000000000',
  projectId: Env.emulatorProjectId,
  storageBucket: '${Env.emulatorProjectId}.appspot.com',
);
