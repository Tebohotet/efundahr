import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../data/repository.dart';
import '../../models/jobs.dart';
import '../../models/tenders.dart';
import '../../services/hr_api.dart';
import '../../services/save_file.dart';
import '../../services/uploads.dart';
import '../../widgets/common.dart';
import '../jobs/public_jobs.dart';
import '../people/invite_link.dart';

/// /tenders: every open tender, for everybody, also without an account.
class PublicTendersPage extends StatefulWidget {
  const PublicTendersPage({super.key});

  @override
  State<PublicTendersPage> createState() => _PublicTendersPageState();
}

class _PublicTendersPageState extends State<PublicTendersPage> {
  final _user = FirebaseAuth.instance.currentUser;
  String _query = '';

  Widget _card(JobData t, [String? note]) => AdminMenuCard(
        icon: Icons.gavel,
        title: '${t.text('title')} · ${t.text('business')}',
        subtitle: [if (t.kindLine.isNotEmpty) t.kindLine, 'until ${t.closes}', ?note].join(' · '),
        onTap: () => Navigator.of(context).pushNamed('/tenders/${t.id}'),
      );

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Tenders',
        help: 'publicTenders',
        child: Loaded<List<JobData>>(
          source: 'PublicTendersPage',
          stream: Repository.publicTenders(),
          builder: (context, all) {
            final open = [for (final t in all) if (!t.over) t];
            final shown = [for (final t in open) if (t.matches(_query)) t];
            return ListView(padding: const EdgeInsets.all(20), children: [
              if (_user != null) ...[
                AdminMenuCard(icon: Icons.request_quote_outlined, title: 'My bids', subtitle: 'What you sent, and the answers', onTap: () => Navigator.of(context).pushNamed('/bids')),
                if (_user.emailVerified && _user.email != null)
                  Loaded<List<JobData>>(
                    source: 'PublicTendersPage',
                    stream: Repository.tenderInvites(_user.email!),
                    builder: (context, invited) => Column(children: [for (final t in invited) if (!t.over) _card(t, 'you are invited')]),
                  ),
                const SizedBox(height: 16),
              ],
              TextField(
                decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Work, business or town', isDense: true),
                onChanged: (v) => setState(() => _query = v),
              ),
              const SizedBox(height: 16),
              if (shown.isEmpty) Text(open.isEmpty ? 'There are no open tenders now. Look again later.' : 'Nothing matches.'),
              for (final t in shown) _card(t),
            ]);
          },
        ),
      );
}

/// /tenders/{id}: one tender.
class PublicTenderPage extends StatelessWidget {
  const PublicTenderPage({super.key, required this.tenderId});
  final String tenderId;

  static String url(String tenderId) => '$siteAddress/#/tenders/$tenderId';

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Tender',
        help: 'publicTender',
        child: Loaded<JobData?>(
          source: 'PublicTenderPage',
          stream: Repository.publicTender(tenderId),
          builder: (context, t) => t == null || t.over
              ? const Message('This tender is closed, or it is only for suppliers who were invited. Were you invited? Then sign in with the email address that got the invitation, and open the link again.')
              : ListView(padding: const EdgeInsets.all(20), children: [
                  Text(t.text('title'), style: Theme.of(context).textTheme.headlineMedium),
                  const SizedBox(height: 4),
                  Text('${t.text('business')} · ${t.kindLine}'),
                  const SizedBox(height: 4),
                  Text('Closes ${t.closes}', style: const TextStyle(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 16),
                  Wrap(spacing: 8, runSpacing: 8, children: [
                    FilledButton(onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => BidPage(tender: t))), child: const Text('Bid')),
                    OutlinedButton.icon(
                      onPressed: () => launchUrl(whatsApp(tenderText(t, url(t.id)), ''), mode: LaunchMode.externalApplication),
                      icon: const Icon(Icons.chat, size: 18),
                      label: const Text('Share on WhatsApp'),
                    ),
                  ]),
                  const SizedBox(height: 24),
                  const SectionLabel(numeral: 'I', title: 'The work'),
                  SelectableText(t.text('description')),
                  if (t.text('briefing').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text('Briefing: ${t.text('briefing')}', style: const TextStyle(fontWeight: FontWeight.w600))),
                  const SizedBox(height: 24),
                  const SectionLabel(numeral: 'II', title: 'What we ask'),
                  SelectableText(t.text('requirements')),
                  const SizedBox(height: 12),
                  Facts({
                    'Points': t.points.join('\n'),
                    if (t.list('papers').isNotEmpty) 'Send': [for (final p in t.list('papers')) bidPapers[p] ?? p].join('\n'),
                    'Number': t.text('number'),
                  }),
                  const SizedBox(height: 24),
                  const SectionLabel(numeral: 'III', title: 'Documents'),
                  if (t.list('files').isEmpty) const Text('There are no documents.'),
                  TenderFiles(tenderId: t.id, names: t.list('files')),
                  const SizedBox(height: 24),
                  const SectionLabel(numeral: 'IV', title: 'Questions'),
                  Loaded<List<JobData>>(
                    source: 'PublicTenderPage',
                    stream: Repository.tenderQuestions(t.id),
                    builder: (context, all) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      if (all.isEmpty) const Text('No questions were answered yet.'),
                      for (final q in all)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 12),
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(q.text('question'), style: const TextStyle(fontWeight: FontWeight.w600)),
                            SelectableText(q.text('answer')),
                          ]),
                        ),
                    ]),
                  ),
                  if (FirebaseAuth.instance.currentUser != null)
                    Align(
                      alignment: Alignment.centerLeft,
                      child: OutlinedButton(
                        onPressed: () async {
                          final r = await FormDialog.show(
                            context,
                            FormDialog(
                              title: 'Ask a question',
                              intro: 'The business does not see who asks. Everybody gets the answer, so do not write your name or your price.',
                              fields: const [FieldSpec('question', 'Question', required: true, lines: 3)],
                              function: 'askQuestion',
                              data: {'tenderId': t.id},
                              action: 'Send',
                            ),
                          );
                          if (r != null && context.mounted) say(context, 'Sent. You get a message when it is answered.');
                        },
                        child: const Text('Ask a question'),
                      ),
                    ),
                  const SizedBox(height: 20),
                  const Text('Bidding is free. Never pay anybody to win a tender. Somebody asks for money? Report it.', style: TextStyle(fontWeight: FontWeight.w600)),
                ]),
        ),
      );
}

/// The documents of a tender. They are downloaded, because suppliers fill them in.
class TenderFiles extends StatelessWidget {
  const TenderFiles({super.key, required this.tenderId, required this.names, this.tenantId, this.onRemove});
  final String tenderId;
  final List<String> names;

  /// Set for the people of the business.
  final String? tenantId;
  final void Function(int index)? onRemove;

  Future<void> _open(BuildContext context, int i) async {
    final f = await runChange(context, 'openTenderFile', {'tenderId': tenderId, 'index': i, if (tenantId != null) 'tenantId': tenantId});
    if (f != null && context.mounted) await saveFile(context, f);
  }

  @override
  Widget build(BuildContext context) => Column(children: [
        for (final (i, n) in names.indexed)
          AdminMenuCard(
            icon: Icons.download_outlined,
            title: n,
            subtitle: 'Download',
            onTap: () => _open(context, i),
            trailing: onRemove == null ? null : IconButton(tooltip: 'Remove', icon: const Icon(Icons.delete_outline), onPressed: () => onRemove!(i)),
          ),
      ]);
}

/// The form of a bid. Somebody without an account makes one here first.
class BidPage extends StatelessWidget {
  const BidPage({super.key, required this.tender});
  final JobData tender;

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Bid',
        subtitle: '${tender.text('title')} · ${tender.text('business')}',
        help: 'bid',
        child: StreamBuilder<User?>(
          stream: FirebaseAuth.instance.authStateChanges(),
          builder: (context, s) {
            if (s.connectionState == ConnectionState.waiting) return const Center(child: CircularProgressIndicator());
            final user = s.data;
            if (user == null) {
              return const AccountFirst(
                why: 'With an account you can change your bid, get answers and see the result. The same account works for jobs.',
                next: 'After signing in, choose "Tenders" and open the tender again.',
              );
            }
            return Loaded<List<JobData>>(
              source: 'BidPage',
              stream: Repository.myBids(user.uid),
              builder: (context, mine) => Loaded<Map<String, dynamic>?>(
                source: 'BidPage',
                stream: Repository.person(user.uid),
                builder: (context, person) => BidForm(tender: tender, uid: user.uid, own: mine.where((b) => b.text('tenderId') == tender.id).firstOrNull, company: Map<String, dynamic>.from(person?['company'] as Map? ?? const {})),
              ),
            );
          },
        ),
      );
}

class BidForm extends StatefulWidget {
  const BidForm({super.key, required this.tender, required this.uid, required this.own, required this.company});
  final JobData tender;
  final String uid;
  final JobData? own;
  final Map<String, dynamic> company;

  @override
  State<BidForm> createState() => _BidFormState();
}

class _BidFormState extends State<BidForm> {
  late final Map<String, dynamic> _start = {...widget.company, ...?widget.own?.map('company')};
  late final Map<String, TextEditingController> _text = {
    for (final k in ['name', 'regNo', 'vatNo', 'contact', 'phone', 'address']) k: TextEditingController(text: _start[k] as String? ?? ''),
    'price': TextEditingController(text: _typed(widget.own?.data['priceCents'])),
    'note': TextEditingController(text: widget.own?.text('note') ?? ''),
  };
  final _papers = <String, Map<String, String>>{};
  bool _declare = false;
  String? _busy, _error;

  static String _typed(Object? cents) {
    final c = (cents as num?)?.round() ?? 0;
    return c == 0 ? '' : '${c ~/ 100}.${(c % 100).toString().padLeft(2, '0')}';
  }

  bool get _sent => widget.own?.status == 'submitted';

  @override
  void dispose() {
    for (final c in _text.values) {
      c.dispose();
    }
    super.dispose();
  }

  String? _fileName(String kind) => _papers[kind]?['name'] ?? (widget.own?.map('papers')?[kind] as Map?)?['name'] as String?;

  Future<void> _upload(String kind) async {
    final f = await uploadFile(context, 'bids/${widget.tender.id}/${widget.uid}', kind, () => setState(() => _busy = kind));
    if (!mounted) return;
    setState(() {
      _busy = null;
      if (f != null) _papers[kind] = f;
    });
  }

  Future<void> _save(bool submit) async {
    setState(() {
      _busy = 'save';
      _error = null;
    });
    try {
      await HrApi.call('saveBid', {
        'tenderId': widget.tender.id,
        for (final t in _text.entries) t.key: t.value.text,
        'declare': _declare, 'submit': submit, 'newPapers': _papers,
      });
      if (!mounted) return;
      say(context, submit ? 'Your bid was received. You can change it until ${widget.tender.closes}.' : 'Saved, but not sent yet. You get a message about changes and answers.');
      Navigator.of(context).pushReplacementNamed('/bids');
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
        Text('Closes ${widget.tender.closes}. Do not wait for the last hour: a bid that arrives one second late is refused.', style: const TextStyle(fontWeight: FontWeight.w600)),
        const SizedBox(height: 20),
        const SectionLabel(numeral: 'I', title: 'Your business'),
        _field('name', 'Name of the business', hint: 'Work alone? Then your own name.'),
        _field('regNo', 'Registration number (optional)', hint: 'Like 2019/123456/07'),
        _field('vatNo', 'VAT number (optional)'),
        _field('contact', 'Contact person'),
        _field('phone', 'Phone (optional)', type: TextInputType.phone),
        _field('address', 'Address (optional)'),
        const SizedBox(height: 6),
        const SectionLabel(numeral: 'II', title: 'Your bid'),
        _field('price', 'Total price in rand, with VAT', type: TextInputType.text, hint: 'Like 58500 or 58500.00. The same total as in your quotation.'),
        _field('note', 'Note (optional)', lines: 3, hint: 'Do not write the price here: the panel reads this first.'),
        const SizedBox(height: 6),
        const SectionLabel(numeral: 'III', title: 'Documents'),
        const Text('PDF, JPG or PNG, one file for each, up to 10 MB. Put the price only in the quotation.'),
        const SizedBox(height: 8),
        for (final k in {...widget.tender.list('papers'), 'quote', 'technical', 'other'})
          AdminMenuCard(
            icon: _fileName(k) == null ? Icons.upload_file : Icons.check_circle_outline,
            title: bidPapers[k] ?? k,
            subtitle: _busy == k ? 'Uploading...' : _fileName(k) ?? (widget.tender.list('papers').contains(k) ? 'Needed' : 'Optional'),
            onTap: () => _busy == null ? _upload(k) : null,
          ),
        const SizedBox(height: 20),
        CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          title: const Text('This bid is honest and complete, and I may send it for this business.'),
          subtitle: Text('I did not agree on prices with other bidders. ${widget.tender.text('business')} may use these details to compare the bids.'),
          value: _declare,
          onChanged: (v) => setState(() => _declare = v == true),
        ),
        if (_error != null) Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: Text(_error!, style: const TextStyle(color: AppColors.red, fontWeight: FontWeight.w600))),
        const SizedBox(height: 8),
        Wrap(spacing: 8, runSpacing: 8, children: [
          FilledButton(onPressed: _busy == null ? () => _save(true) : null, child: Text(_busy == 'save' ? 'One moment...' : _sent ? 'Send the change' : 'Send bid')),
          if (!_sent) OutlinedButton(onPressed: _busy == null ? () => _save(false) : null, child: const Text('I plan to bid')),
        ]),
        const SizedBox(height: 8),
        const Text('"I plan to bid" saves what you have and sends nothing. You then get messages, and can ask questions.', style: TextStyle(fontSize: 12)),
      ]);
}
