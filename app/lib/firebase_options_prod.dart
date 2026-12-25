// PLACEHOLDER for the prod project (efundahr-prod). Replace it by running, in the app folder:
//
//   flutterfire configure --project=efundahr-prod --out=lib/firebase_options_prod.dart --platforms=android,web,windows
//
// (see FIREBASE_SETUP_CHECKLIST.md, step 2). That command overwrites this file with the real settings.

import 'package:firebase_core/firebase_core.dart';

class DefaultFirebaseOptions {
  static FirebaseOptions get currentPlatform {
    throw UnsupportedError(
      'Firebase is not configured for prod yet. See FIREBASE_SETUP_CHECKLIST.md, '
      'or start the app with --dart-define=USE_EMULATORS=true.',
    );
  }
}
