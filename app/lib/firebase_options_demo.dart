// PLACEHOLDER for the demo project (efundahr-demo). Replace it by running, in the app folder:
//
//   flutterfire configure --project=efundahr-demo --out=lib/firebase_options_demo.dart --platforms=web
//
// (see the page "The demo" of the developer documentation). That command overwrites this file with the real settings.

import 'package:firebase_core/firebase_core.dart';

class DefaultFirebaseOptions {
  static FirebaseOptions get currentPlatform {
    throw UnsupportedError(
      'Firebase is not configured for the demo yet. See the page "The demo" of the developer documentation, '
      'or start the app with --dart-define=USE_EMULATORS=true.',
    );
  }
}
