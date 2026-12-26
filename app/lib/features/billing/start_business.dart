import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../data/repository.dart';
import '../../models/billing.dart';
import '../../models/models.dart';
import '../../services/hr_api.dart';
import '../../widgets/common.dart';
import '../jobs/public_jobs.dart';

/// Shows [child] only while businesses can start by themselves.
class WhenOpen extends StatefulWidget {
  const WhenOpen({super.key, required this.child});
  final Widget child;

  @override
  State<WhenOpen> createState() => _WhenOpenState();
}

class _WhenOpenState extends State<WhenOpen> {
  late final Stream<Prices?> _prices = Repository.prices();

  @override
  Widget build(BuildContext context) => StreamBuilder<Prices?>(stream: _prices, builder: (_, s) => s.data?.signup == true ? widget.child : const SizedBox.shrink());
}

/// /start: the prices for everybody, and the form to begin.
class StartBusinessPage extends StatelessWidget {
  const StartBusinessPage({super.key});

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Start with your business',
        help: 'startBusiness',
        child: Loaded<Prices?>(
          source: 'StartBusinessPage',
          stream: Repository.prices(),
          builder: (context, p) {
            if (p == null || !p.signup) return const Message('Businesses cannot start by themselves yet. Contact eFundaHR.');
            return StreamBuilder<User?>(
              stream: FirebaseAuth.instance.authStateChanges(),
              builder: (context, s) {
                if (s.connectionState == ConnectionState.waiting) return const Center(child: CircularProgressIndicator());
                return ListView(padding: const EdgeInsets.all(20), children: [
                  Text('Try everything for 30 days', style: Theme.of(context).textTheme.headlineSmall),
                  const SizedBox(height: 8),
                  const Text('No card needed. After the trial you get an invoice every month, and you can stop at any time.'),
                  const SizedBox(height: 20),
                  SectionLabel(numeral: 'I', title: 'Prices a month${p.vat ? ', with VAT' : ''}'),
                  for (final l in Prices.lines(p.current)) Text(l),
                  if (p.next != null) ...[
                    const SizedBox(height: 8),
                    Text('From ${p.next!['from']}:', style: const TextStyle(fontWeight: FontWeight.w600)),
                    for (final l in Prices.lines(p.next!)) Text(l),
                  ],
                  const SizedBox(height: 24),
                  const SectionLabel(numeral: 'II', title: 'Begin'),
                  if (s.data == null)
                    const SizedBox(
                      height: 360,
                      child: AccountFirst(why: 'With an account you start your business, and later you invite the others. The same account works for jobs and tenders.', next: 'After signing in, choose "Start with your business" again.'),
                    )
                  else
                    StartForm(name: s.data!.displayName ?? '', termsUrl: p.termsUrl ?? ''),
                ]);
              },
            );
          },
        ),
      );
}

class StartForm extends StatefulWidget {
  const StartForm({super.key, required this.name, required this.termsUrl});
  final String name, termsUrl;

  @override
  State<StartForm> createState() => _StartFormState();
}

class _StartFormState extends State<StartForm> {
  final _business = TextEditingController();
  late final _name = TextEditingController(text: widget.name);
  final _modules = {'hr'};
  bool _agree = false, _busy = false;
  String? _error;

  @override
  void dispose() {
    _business.dispose();
    _name.dispose();
    super.dispose();
  }

  Future<void> _go() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      // The proof of the email address may be newer than the session.
      await FirebaseAuth.instance.currentUser?.getIdToken(true);
      await HrApi.call('startBusiness', {'name': _business.text, 'adminName': _name.text, 'modules': [..._modules], 'agree': _agree});
      if (!mounted) return;
      say(context, 'Welcome! Your business is ready.');
      Navigator.of(context).popUntil((r) => r.isFirst);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } on FirebaseAuthException {
      if (mounted) setState(() => _error = 'Check your connection and try again.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        TextField(controller: _business, decoration: const InputDecoration(labelText: 'Name of the business')),
        const SizedBox(height: 14),
        TextField(controller: _name, decoration: const InputDecoration(labelText: 'Your name', helperText: 'You become the first administrator.')),
        const SizedBox(height: 14),
        const Text('What do you want to use?', style: TextStyle(fontWeight: FontWeight.w600)),
        for (final m in moduleNames.entries)
          CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            title: Text(m.value),
            value: _modules.contains(m.key),
            onChanged: (on) => setState(() => on == true ? _modules.add(m.key) : _modules.remove(m.key)),
          ),
        CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          title: const Text('I may do this for the business, and I agree to the terms.'),
          value: _agree,
          onChanged: (v) => setState(() => _agree = v == true),
        ),
        TextButton(onPressed: () => launchUrl(Uri.parse(widget.termsUrl)), child: const Text('Read the terms')),
        if (_error != null) Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: Text(_error!, style: const TextStyle(color: AppColors.red, fontWeight: FontWeight.w600))),
        const SizedBox(height: 8),
        FilledButton(onPressed: _busy ? null : _go, child: Text(_busy ? 'One moment...' : 'Start my trial')),
      ]);
}
