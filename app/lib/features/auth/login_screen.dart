import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../config/env.dart';

/// Email and password, or Google. There is no "create account": an administrator adds people first.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  String? _message;

  /// FlutterFire has no Google sign-in on Windows and Linux desktop.
  static bool get _googleWorks =>
      kIsWeb || defaultTargetPlatform == TargetPlatform.android || defaultTargetPlatform == TargetPlatform.iOS || defaultTargetPlatform == TargetPlatform.macOS;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() action) async {
    setState(() {
      _busy = true;
      _message = null;
    });
    String? message;
    try {
      await action();
    } on FirebaseAuthException catch (e) {
      message = _friendly(e.code);
    }
    // After signing in this screen is already gone.
    if (mounted) {
      setState(() {
        _busy = false;
        _message = message ?? _message;
      });
    }
  }

  /// Wrong email or password stays vague on purpose (from the LMS AuthService).
  static String _friendly(String code) => switch (code) {
        'invalid-email' => 'That email address does not look right.',
        'user-disabled' => 'This account has been disabled. Contact your administrator.',
        'too-many-requests' => 'Too many attempts. Wait a few minutes and try again.',
        'network-request-failed' => 'No internet connection.',
        'account-exists-with-different-credential' => 'You already have an account with this email. Sign in the way you did before.',
        'popup-closed-by-user' || 'web-context-canceled' || 'canceled' => 'Sign-in was cancelled.',
        'operation-not-allowed' => 'This sign-in method is not switched on yet.',
        _ => 'Sign-in details are incorrect.',
      };

  void _signIn() => _run(() => FirebaseAuth.instance.signInWithEmailAndPassword(email: _email.text.trim(), password: _password.text));

  void _google() => _run(() async {
        final p = GoogleAuthProvider()..setCustomParameters({'prompt': 'select_account'});
        kIsWeb ? await FirebaseAuth.instance.signInWithPopup(p) : await FirebaseAuth.instance.signInWithProvider(p);
      });

  void _reset() => _run(() async {
        final email = _email.text.trim();
        if (email.isEmpty) {
          _message = 'Type your email first.';
          return;
        }
        try {
          await FirebaseAuth.instance.sendPasswordResetEmail(email: email);
        } on FirebaseAuthException catch (e) {
          if (e.code != 'user-not-found') rethrow; // do not reveal who has an account
        }
        _message = 'If $email has access, a link to set a password is on its way.';
      });

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: AppColors.stone,
        body: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: Container(
              width: 400,
              padding: const EdgeInsets.all(28),
              decoration: BoxDecoration(color: AppColors.paper, borderRadius: BorderRadius.circular(4)),
              child: AutofillGroup(
                child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  const Text('eFundaHR', style: TextStyle(fontFamily: appSerif, fontSize: 34, color: AppColors.stoneDark)),
                  const Text('People, papers and payroll'),
                  const SizedBox(height: 24),
                  TextField(
                    controller: _email,
                    keyboardType: TextInputType.emailAddress,
                    autofillHints: const [AutofillHints.username],
                    textInputAction: TextInputAction.next,
                    decoration: const InputDecoration(labelText: 'Email'),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _password,
                    obscureText: true,
                    autofillHints: const [AutofillHints.password],
                    onSubmitted: _busy ? null : (_) => _signIn(),
                    decoration: const InputDecoration(labelText: 'Password'),
                  ),
                  if (_message != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_message!, style: const TextStyle(fontWeight: FontWeight.w600))),
                  const SizedBox(height: 16),
                  FilledButton(onPressed: _busy ? null : _signIn, child: Text(_busy ? 'One moment...' : 'Sign in')),
                  if (_googleWorks) ...[
                    const SizedBox(height: 8),
                    OutlinedButton(onPressed: _busy ? null : _google, child: const Text('Sign in with Google')),
                  ],
                  const SizedBox(height: 8),
                  Wrap(alignment: WrapAlignment.spaceBetween, children: [
                    TextButton(onPressed: _busy ? null : _reset, child: const Text('Set or forgot password')),
                    TextButton(onPressed: () => launchUrl(Uri.parse(Env.docsUrl)), child: const Text('Help')),
                  ]),
                ]),
              ),
            ),
          ),
        ),
      );
}
