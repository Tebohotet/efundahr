/// Build-time switches, passed with --dart-define.
///
///   Emulators:  flutter run -d chrome --dart-define=USE_EMULATORS=true
///   Dev:        flutter run -d chrome
///   Live:       flutter build web --dart-define=APP_ENV=prod
///   Demo:       flutter build web --dart-define=APP_ENV=demo --output=build/web-demo
class Env {
  const Env._();

  static const bool useEmulators = bool.fromEnvironment('USE_EMULATORS');

  /// 'dev' (test data only), 'demo' (the public demo) or 'prod'. Defaults to dev, so a build never reaches real people's data by accident.
  static const String appEnv = String.fromEnvironment('APP_ENV', defaultValue: 'dev');
  static bool get isProd => appEnv == 'prod';

  /// Without an account, on made-up data that is wiped every night.
  static bool get isDemo => appEnv == 'demo';

  static const String emulatorProjectId = 'demo-efundahr';

  /// Must match functions/src/config.ts.
  static const String functionsRegion = 'africa-south1';

  /// The two documentation sites, for dev or live. Change these when the custom domains are connected.
  static const String docsUrl = appEnv == 'prod' ? 'https://efundahr-docs.web.app' : 'https://efundahr-dev-docs.web.app';
  static const String developerUrl = appEnv == 'prod' ? 'https://efundahr-developer.web.app' : 'https://efundahr-dev-developer.web.app';
}
