import 'package:efunda_core/efunda_core.dart';
import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import 'config/env.dart';
import 'features/chat/chat_setup.dart';
import 'features/home/public_frame.dart';
import 'features/home/routes.dart';
import 'features/home/signed_in_root.dart';
import 'models/help_book.dart';
import 'models/status_book.dart';
import 'services/app_log_sink.dart';
import 'services/firebase_bootstrap.dart';
import 'services/partner_session.dart';
import 'widgets/account_menu.dart';

/// Shown in error logs. Keep in step with pubspec.yaml.
const appVersion = '0.1.0';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  AppBrand.name = 'eFundaHR';
  AppBrand.icon = Icons.person;
  AppBrand.account = () => const PersonMenu();
  await StatusBook.load();
  await HelpBook.load();
  await initFirebase();
  AppLog.currentUserId = () => FirebaseAuth.instance.currentUser?.uid;
  AppLog.install(FirestoreLogSink(), version: appVersion);
  HrChat.start();
  runApp(const EFundaHrApp());
}

class EFundaHrApp extends StatelessWidget {
  const EFundaHrApp({super.key});

  @override
  Widget build(BuildContext context) => MaterialApp(
        title: 'eFundaHR',
        debugShowCheckedModeBanner: false,
        theme: efundaTheme(),
        onGenerateRoute: appRoute,
        home: StreamBuilder<User?>(
          stream: FirebaseAuth.instance.authStateChanges(),
          builder: (context, snap) {
            if (snap.connectionState == ConnectionState.waiting) return const Scaffold(body: Center(child: CircularProgressIndicator()));
            final user = snap.data;
            if (user == null) PartnerSession.use(null);
            return user == null ? const PublicFrame() : SignedInRoot(key: ValueKey(user.uid), user: user);
          },
        ),
        // A clear corner label on the test system, so nobody captures real people there by mistake.
        builder: (context, child) => Env.isProd ? child! : Banner(message: Env.isDemo ? 'DEMO' : 'TEST', location: BannerLocation.topEnd, child: child!),
      );
}
