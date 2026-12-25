// PLACEHOLDER for the dev project (efundahr-dev). Replace it by running, in the app folder:
//
//   flutterfire configure --project=efundahr-dev --out=lib/firebase_options_dev.dart --platforms=android,web,windows
//
// (see FIREBASE_SETUP_CHECKLIST.md, step 2). That command overwrites this file with the real settings.

import 'package:firebase_core/firebase_core.dart';

class DefaultFirebaseOptions {
  static FirebaseOptions get currentPlatform {
    throw UnsupportedError(
      'Firebase is not configured for dev yet. See FIREBASE_SETUP_CHECKLIST.md, '
      'or start the app with --dart-define=USE_EMULATORS=true.',
    );
  }
}
