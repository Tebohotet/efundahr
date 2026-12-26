import 'package:efunda_docs/efunda_docs.dart';
import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../config/env.dart';
import '../../data/repository.dart';
import '../../models/hours.dart';
import '../../models/jobs.dart';
import '../../services/hr_api.dart';
import '../../widgets/common.dart';
import '../people/invite_link.dart';

String _today() => saDate(DateTime.now().millisecondsSinceEpoch);

/// /jobs: every open job, for everybody, also without an account.
class PublicJobsPage extends StatefulWidget {
  const PublicJobsPage({super.key});

  @override
  State<PublicJobsPage> createState() => _PublicJobsPageState();
}

class _PublicJobsPageState extends State<PublicJobsPage> {
  String _query = '';

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Jobs',
        help: 'publicJobs',
        child: Loaded<List<JobData>>(
          source: 'PublicJobsPage',
          stream: Repository.publicJobs(),
          builder: (context, all) {
            final open = [for (final j in all) if (j.text('closes').compareTo(_today()) >= 0) j];
            final shown = [for (final j in open) if (j.matches(_query)) j];
            return ListView(padding: const EdgeInsets.all(20), children: [
              TextField(
                decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Job, business or town', isDense: true),
                onChanged: (v) => setState(() => _query = v),
              ),
              const SizedBox(height: 16),
              if (shown.isEmpty) Text(open.isEmpty ? 'There are no open jobs now. Look again later.' : 'Nothing matches.'),
              for (final j in shown)
                AdminMenuCard(
                  icon: Icons.work_outline,
                  title: '${j.text('title')} · ${j.text('business')}',
                  subtitle: '${j.line} · until ${j.text('closes')}',
                  onTap: () => Navigator.of(context).pushNamed('/jobs/${j.id}'),
                ),
            ]);
          },
        ),
      );
}

/// /jobs/{id}: one advert.
class PublicJobPage extends StatelessWidget {
  const PublicJobPage({super.key, required this.jobId});
  final String jobId;

  static String url(String jobId) => '${kIsWeb ? Uri.base.origin : Env.isProd ? 'https://efundahr-prod.web.app' : 'https://efundahr-dev.web.app'}/#/jobs/$jobId';

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Job',
        help: 'publicJobs',
        child: Loaded<JobData?>(
          source: 'PublicJobPage',
          stream: Repository.publicJob(jobId),
          builder: (context, j) => j == null || j.text('closes').compareTo(_today()) < 0
              ? const Message('This job is closed.')
              : ListView(padding: const EdgeInsets.all(20), children: [
                  Text(j.text('title'), style: Theme.of(context).textTheme.headlineMedium),
                  const SizedBox(height: 4),
                  Text('${j.text('business')} · ${j.line}'),
                  const SizedBox(height: 16),
                  Wrap(spacing: 8, runSpacing: 8, children: [
                    FilledButton(onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ApplyPage(job: j))), child: const Text('Apply')),
                    OutlinedButton.icon(
                      onPressed: () => launchUrl(whatsApp(advertText(j, url(j.id)), ''), mode: LaunchMode.externalApplication),
                      icon: const Icon(Icons.chat, size: 18),
                      label: const Text('Share on WhatsApp'),
                    ),
                  ]),
                  const SizedBox(height: 24),
                  const SectionLabel(numeral: 'I', title: 'The work'),
                  SelectableText(j.text('description')),
                  const SizedBox(height: 24),
                  const SectionLabel(numeral: 'II', title: 'What we ask'),
                  SelectableText(j.text('requirements')),
                  const SizedBox(height: 24),
                  const SectionLabel(numeral: 'III', title: 'To apply'),
                  Facts({
                    'Until': j.text('closes'),
                    'Send': [for (final p in j.list('papers')) jobPapers[p] ?? p].join(', '),
                    'Number': j.text('number'),
                  }),
                  const SizedBox(height: 12),
                  const Text('Applying is free. Never pay anybody for a job, and never send your bank PIN.', style: TextStyle(fontWeight: FontWeight.w600)),
                ]),
        ),
      );
}

/// The form. Somebody without an account makes one here first.
class ApplyPage extends StatelessWidget {
  const ApplyPage({super.key, required this.job});
  final JobData job;

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Apply',
        subtitle: '${job.text('title')} · ${job.text('business')}',
        help: 'apply',
        child: StreamBuilder<User?>(
          stream: FirebaseAuth.instance.authStateChanges(),
          builder: (context, s) {
            if (s.connectionState == ConnectionState.waiting) return const Center(child: CircularProgressIndicator());
            final user = s.data;
            if (user == null) return const _AccountFirst();
            return Loaded<JobData?>(
              source: 'ApplyPage',
              stream: Repository.application('${job.id}_${user.uid}'),
              builder: (context, a) => a != null && a.status != 'draft'
                  ? const Message('Your application for this job was sent. Look under My applications for the answer.')
                  : Loaded<Map<String, dynamic>?>(
                      source: 'ApplyPage',
                      stream: Repository.person(user.uid),
                      builder: (context, me) => ApplyForm(key: const ValueKey('form'), job: job, uid: user.uid, draft: a, person: me ?? const {}),
                    ),
            );
          },
        ),
      );
}

class _AccountFirst extends StatefulWidget {
  const _AccountFirst();

  @override
  State<_AccountFirst> createState() => _AccountFirstState();
}

class _AccountFirstState extends State<_AccountFirst> {
  String? _email;

  Future<void> _make() async {
    final email = await showDialog<String>(context: context, builder: (_) => const _EmailDialog());
    if (email == null || !mounted) return;
    try {
      await FirebaseAuth.instance.sendPasswordResetEmail(email: email);
    } on FirebaseAuthException {
      if (mounted) say(context, 'The email could not be sent. You can still sign in with Google.');
    }
    if (mounted) setState(() => _email = email);
  }

  @override
  Widget build(BuildContext context) => Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 440),
          child: ListView(padding: const EdgeInsets.all(20), children: [
            Text(_email == null ? 'First, your account' : 'Look in your mailbox', style: Theme.of(context).textTheme.headlineSmall),
            const SizedBox(height: 8),
            Text(_email == null
                ? 'With an account you see the answer to your application, and you can use it again for other jobs. It is yours, not of a business.'
                : 'We sent an email to $_email. Open it, set a password, and then sign in. Is it a Google address? Then you can sign in with Google straight away.'),
            const SizedBox(height: 16),
            if (_email == null) FilledButton(onPressed: _make, child: const Text('Make an account')),
            const SizedBox(height: 8),
            OutlinedButton(onPressed: () => Navigator.of(context).popUntil((r) => r.isFirst), child: Text(_email == null ? 'I have an account: sign in' : 'Sign in')),
            const SizedBox(height: 12),
            const Text('After signing in, choose "My applications" and open the job again.', style: TextStyle(fontSize: 12)),
          ]),
        ),
      );
}

class _EmailDialog extends StatefulWidget {
  const _EmailDialog();

  @override
  State<_EmailDialog> createState() => _EmailDialogState();
}

class _EmailDialogState extends State<_EmailDialog> {
  String _email = '';
  String? _error;
  bool _busy = false;

  Future<void> _go() async {
    setState(() => _busy = true);
    try {
      await HrApi.call('makeAccount', {'email': _email});
      if (mounted) Navigator.pop(context, _email.trim().toLowerCase());
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = e.message;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const Text('Your email address'),
        content: TextField(
          autofocus: true,
          keyboardType: TextInputType.emailAddress,
          onChanged: (v) => _email = v,
          decoration: InputDecoration(labelText: 'Email', helperText: 'You must be able to read this mailbox.', errorText: _error, errorMaxLines: 3),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
          FilledButton(onPressed: _busy ? null : _go, child: const Text('Continue')),
        ],
      );
}

class ApplyForm extends StatefulWidget {
  const ApplyForm({super.key, required this.job, required this.uid, required this.draft, required this.person});
  final JobData job;
  final String uid;
  final JobData? draft;
  final Map<String, dynamic> person;

  @override
  State<ApplyForm> createState() => _ApplyFormState();
}

class _ApplyFormState extends State<ApplyForm> {
  late final Map<String, TextEditingController> _text = {
    for (final k in ['firstName', 'lastName', 'phone', 'city', 'why']) k: TextEditingController(text: widget.draft?.text(k) ?? widget.person[k] as String? ?? ''),
  };
  late bool _mayWork = widget.draft?.data['mayWork'] == true;
  bool _consent = false;
  String? _busy, _error;
  final _papers = <String, Map<String, String>>{};

  @override
  void dispose() {
    for (final c in _text.values) {
      c.dispose();
    }
    super.dispose();
  }

  String? _fileName(String kind) => _papers[kind]?['name'] ?? (widget.draft?.map('papers')?[kind] as Map?)?['name'] as String?;

  Future<void> _upload(String kind) async {
    try {
      final f = await pickDocument();
      if (f == null || !mounted) return;
      setState(() => _busy = kind);
      final path = 'applications/${widget.job.id}/${widget.uid}/$kind-${DateTime.now().millisecondsSinceEpoch}.${f.extension}';
      await FirebaseStorage.instance.ref(path).putData(f.bytes, SettableMetadata(contentType: f.contentType));
      _papers[kind] = {'path': path, 'name': f.name};
    } on DocPickError catch (e) {
      if (mounted) say(context, e.message);
    } on FirebaseException {
      if (mounted) say(context, 'The upload did not go through. Try again.');
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Future<void> _save(bool submit) async {
    setState(() {
      _busy = 'save';
      _error = null;
    });
    try {
      await HrApi.call('saveApplication', {
        'jobId': widget.job.id,
        for (final t in _text.entries) t.key: t.value.text,
        'mayWork': _mayWork, 'consent': _consent, 'submit': submit, 'newPapers': _papers,
      });
      if (!mounted) return;
      say(context, submit ? 'Sent. You see the answer under My applications.' : 'Saved. You can send it until ${widget.job.text('closes')}.');
      Navigator.of(context).pushReplacementNamed('/applications');
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Widget _field(String key, String label, {int lines = 1, TextInputType? type, String? hint}) => Padding(
        padding: const EdgeInsets.only(bottom: 14),
        child: TextField(controller: _text[key], maxLines: lines, keyboardType: type, decoration: InputDecoration(labelText: label, helperText: hint, helperMaxLines: 3)),
      );

  @override
  Widget build(BuildContext context) => ListView(padding: const EdgeInsets.all(20), children: [
        const SectionLabel(numeral: 'I', title: 'About you'),
        _field('firstName', 'First name'),
        _field('lastName', 'Surname'),
        _field('phone', 'Phone (optional)', type: TextInputType.phone),
        _field('city', 'Town (optional)'),
        _field('why', 'Why do you fit this job?', lines: 5, hint: 'A few sentences. Do not write your ID number, health, religion or family situation: nobody may ask for that now.'),
        SwitchListTile(contentPadding: EdgeInsets.zero, title: const Text('I may work in South Africa'), value: _mayWork, onChanged: (v) => setState(() => _mayWork = v)),
        const SizedBox(height: 20),
        const SectionLabel(numeral: 'II', title: 'Documents'),
        const Text('PDF, JPG or PNG, up to 10 MB each.'),
        const SizedBox(height: 8),
        for (final k in {...widget.job.list('papers'), 'other'})
          AdminMenuCard(
            icon: _fileName(k) == null ? Icons.upload_file : Icons.check_circle_outline,
            title: jobPapers[k] ?? k,
            subtitle: _busy == k ? 'Uploading...' : _fileName(k) ?? (widget.job.list('papers').contains(k) ? 'Needed' : 'Optional'),
            onTap: () => _busy == null ? _upload(k) : null,
          ),
        const SizedBox(height: 20),
        CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          title: Text('${widget.job.text('business')} may use these details to judge this application.'),
          subtitle: const Text('Only the panel and the administrators see them. Everything is deleted one year after the answer. You can stop at any time, and then your files are deleted at once.'),
          value: _consent,
          onChanged: (v) => setState(() => _consent = v == true),
        ),
        if (_error != null) Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: Text(_error!, style: const TextStyle(color: AppColors.red, fontWeight: FontWeight.w600))),
        const SizedBox(height: 8),
        Wrap(spacing: 8, runSpacing: 8, children: [
          FilledButton(onPressed: _busy == null ? () => _save(true) : null, child: Text(_busy == 'save' ? 'One moment...' : 'Send application')),
          OutlinedButton(onPressed: _busy == null ? () => _save(false) : null, child: const Text('Save for later')),
        ]),
      ]);
}
