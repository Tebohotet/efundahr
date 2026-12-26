import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../config/env.dart';
import '../billing/start_business.dart';

/// The same page as CatholicSA's sign-in: Google first, or email and password. There is no "create account": an administrator adds people first.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  late bool _useEmail = !_googleWorks;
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
  Widget build(BuildContext context) {
    final style = FilledButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 14));
    final icon = _busy
        ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
        : const Icon(Icons.login);
    return Scaffold(
      body: Column(children: [
        const ColoredBox(
          color: AppColors.stone,
          child: SafeArea(bottom: false, child: AppPageHeader(title: 'Account', subtitle: 'Sign in to see your business or your own record.')),
        ),
        Expanded(
          child: SidePanels(
            help: 'signIn',
            chat: false,
            child: Center(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(32),
                child: Column(children: [
                  Icon(AppBrand.icon, size: 48, color: AppColors.stone),
                  const SizedBox(height: 16),
                  Text('Sign in to ${AppBrand.name}', style: const TextStyle(fontFamily: appSerif, fontSize: 20)),
                  const SizedBox(height: 8),
                  const Text(
                    'Use the email address your administrator added.',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 13, color: Colors.black54),
                  ),
                  const SizedBox(height: 24),
                  if (_useEmail)
                    SizedBox(
                      width: 280,
                      child: AutofillGroup(
                        child: Column(children: [
                          TextField(
                            controller: _email,
                            keyboardType: TextInputType.emailAddress,
                            autofillHints: const [AutofillHints.username],
                            textInputAction: TextInputAction.next,
                            decoration: const InputDecoration(labelText: 'Email'),
                          ),
                          const SizedBox(height: 10),
                          TextField(
                            controller: _password,
                            obscureText: true,
                            autofillHints: const [AutofillHints.password],
                            onSubmitted: _busy ? null : (_) => _signIn(),
                            decoration: const InputDecoration(labelText: 'Password'),
                          ),
                          Align(
                            alignment: Alignment.centerRight,
                            child: TextButton(onPressed: _busy ? null : _reset, child: const Text('Set or forgot password?', style: TextStyle(fontSize: 12))),
                          ),
                          const SizedBox(height: 4),
                          FilledButton.icon(style: style, onPressed: _busy ? null : _signIn, icon: icon, label: const Text('Sign In')),
                        ]),
                      ),
                    )
                  else
                    FilledButton.icon(style: style, onPressed: _busy ? null : _google, icon: icon, label: const Text('Sign in with Google')),
                  if (_message != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 360),
                        child: Text(_message!, textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w600)),
                      ),
                    ),
                  const SizedBox(height: 12),
                  if (_googleWorks)
                    TextButton(
                      onPressed: _busy ? null : () => setState(() => _useEmail = !_useEmail),
                      child: Text(_useEmail ? 'Use Google Sign-In instead' : 'Use email and password instead'),
                    ),
                  WhenOpen(child: TextButton(onPressed: () => Navigator.of(context).pushNamed('/start'), child: const Text('Start with your business'))),
                  TextButton(onPressed: () => Navigator.of(context).pushNamed('/jobs'), child: const Text('Look for a job')),
                  TextButton(onPressed: () => Navigator.of(context).pushNamed('/tenders'), child: const Text('Tenders')),
                  TextButton(onPressed: () => launchUrl(Uri.parse(Env.docsUrl)), child: const Text('Help')),
                  const PoweredByBadge(),
                ]),
              ),
            ),
          ),
        ),
      ]),
    );
  }
}
