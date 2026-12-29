import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import '../../services/hr_api.dart';
import '../../services/partner_session.dart';
import '../../widgets/account_menu.dart';
import '../../widgets/common.dart';
import '../auth/login_screen.dart';

/// /sso/{ticket}: somebody comes from a partner app, and is signed in without typing anything. Who used eFundaHR before
/// on its own signs in here once, so that a partner can never open an account that it did not make.
class SsoPage extends StatefulWidget {
  const SsoPage({super.key, required this.ticket});
  final String ticket;

  @override
  State<SsoPage> createState() => _SsoPageState();
}

class _SsoPageState extends State<SsoPage> {
  String? _error, _code;
  String _email = '', _partner = '';
  bool _linking = false;

  @override
  void initState() {
    super.initState();
    _run(_start);
  }

  Future<void> _run(Future<void> Function() action) async {
    String? error;
    try {
      await action();
    } on ApiException catch (e) {
      error = e.message;
    } on FirebaseAuthException {
      error = 'The sign-in could not be finished. Go back and open it again.';
    }
    if (mounted && error != null) setState(() => _error = error);
  }

  Future<void> _start() async {
    final auth = FirebaseAuth.instance;
    final r = await HrApi.call('ssoStart', {'ticket': widget.ticket});
    if (r['token'] is String) {
      // Also when it is the same person: the session of the partner is a different one.
      if (auth.currentUser != null) await auth.signOut();
      await PartnerSession.keep(inThisTabOnly: true);
      await auth.signInWithCustomToken(r['token'] as String);
      if (mounted) toFirstPage(context);
      return;
    }
    final email = '${r['email']}';
    final mine = auth.currentUser?.email?.toLowerCase() == email && PartnerSession.now == null;
    if (!mine && auth.currentUser != null) await auth.signOut();
    if (!mounted) return;
    setState(() {
      _code = '${r['code']}';
      _email = email;
      _partner = '${r['partner']}';
    });
    if (mine) await _link();
  }

  Future<void> _link() async {
    if (_linking) return;
    _linking = true;
    try {
      final r = await HrApi.call('ssoLink', {'code': _code});
      if (!mounted) return;
      openBusiness.value = '${r['tenantId']}';
      toFirstPage(context);
    } finally {
      _linking = false;
    }
  }

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Opening eFundaHR',
        help: 'signIn',
        child: _error != null
            ? Message(_error!)
            : _code == null
                ? const Center(child: CircularProgressIndicator())
                : StreamBuilder<User?>(
                    stream: FirebaseAuth.instance.authStateChanges(),
                    builder: (context, user) {
                      if (user.data != null) {
                        WidgetsBinding.instance.addPostFrameCallback((_) => _run(_link));
                        return const Center(child: CircularProgressIndicator());
                      }
                      return Column(children: [
                        Padding(
                          padding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
                          child: PaperCard(child: Text('You used eFundaHR before with $_email. Sign in here once. After that, $_partner opens it without a password.')),
                        ),
                        const Expanded(child: LoginView()),
                      ]);
                    },
                  ),
      );
}
