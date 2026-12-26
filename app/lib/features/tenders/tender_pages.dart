import 'dart:convert';

import 'package:efunda_docs/efunda_docs.dart';
import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../data/repository.dart';
import '../../models/hours.dart';
import '../../models/jobs.dart';
import '../../models/models.dart';
import '../../models/payments.dart';
import '../../models/status_book.dart';
import '../../models/tenders.dart';
import '../../services/hr_api.dart';
import '../../services/uploads.dart';
import '../../widgets/common.dart';
import '../payments/contract_pages.dart';
import '../jobs/job_pages.dart';
import '../people/invite_link.dart';
import 'public_tenders.dart';
import 'quote_pages.dart';

/// The tenders of a business, as a page of its own for somebody who is only on a panel.
class TendersPage extends StatelessWidget {
  const TendersPage({super.key, required this.me});
  final Member me;

  @override
  Widget build(BuildContext context) => AdminSectionHost(title: 'Tender panels', help: 'tenders', child: TendersView(me: me));
}

class TendersView extends StatefulWidget {
  const TendersView({super.key, required this.me});
  final Member me;

  @override
  State<TendersView> createState() => _TendersViewState();
}

class _TendersViewState extends State<TendersView> {
  late Future<Map<String, dynamic>> _load = _get();
  Future<Map<String, dynamic>> _get() => HrApi.call('listTenders', {'tenantId': widget.me.tenantId});

  void _again() => setState(() => _load = _get());

  @override
  void initState() {
    super.initState();
    _saved.addListener(_again);
  }

  @override
  void dispose() {
    _saved.removeListener(_again);
    super.dispose();
  }

  Future<void> _open(String tenderId) async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => TenderPage(me: widget.me, tenderId: tenderId)));
    if (mounted) setState(() => _load = _get());
  }

  Future<void> _new() async {
    final r = await editTender(context, widget.me);
    if (r != null && mounted) await _open(r['tenderId'] as String);
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<Map<String, dynamic>>(
        future: _load,
        builder: (context, s) {
          if (s.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
          if (s.hasError) return Message('${s.error}');
          final all = [for (final t in s.data!['tenders'] as List) JobData('${(t as Map)['id']}', Map<String, dynamic>.from(t))];
          final runs = runsTenders(widget.me);
          return CenteredContent(
            child: ListView(padding: const EdgeInsets.all(20), children: [
              if (runs) ...[
                AdminMenuCard(
                  icon: Icons.request_quote_outlined,
                  title: 'Quick quotes',
                  subtitle: 'For something small: ask a few suppliers, on WhatsApp',
                  onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => QuotesPage(me: widget.me))),
                ),
                const SizedBox(height: 16),
              ],
              SectionLabel(
                numeral: 'I',
                title: runs ? 'Tenders' : 'Where you are on the panel',
                trailing: runs ? FilledButton.icon(onPressed: _new, icon: const Icon(Icons.add, size: 18), label: const Text('New')) : null,
              ),
              if (all.isEmpty) Text(runs ? 'No tenders yet.' : 'You are on no panel now.'),
              for (final t in all)
                AdminMenuCard(
                  icon: Icons.gavel,
                  title: '${t.text('number')} · ${t.text('title')}',
                  subtitle: '${t.kindLine} · ${t.closes}',
                  trailing: StatusPill('tender', t.status),
                  onTap: () => _open(t.id),
                ),
            ]),
          );
        },
      );
}

/// Changes when a tender was saved, also from another page, so that an open list loads again.
final _saved = ValueNotifier<int>(0);

/// Makes or changes a tender. Returns the answer of the server.
Future<Map<String, dynamic>?> editTender(BuildContext context, Member me, [JobData? t]) async {
  final Map<String, String> people;
  try {
    // A procurement officer cannot read the list of members, so the server gives the names.
    final r = await HrApi.call('chatPeople', {'tenantId': me.tenantId});
    people = {me.uid: '${me.displayName} (you)', for (final p in r['people'] as List) '${(p as Map)['uid']}': '${p['name']}'};
  } on ApiException catch (e) {
    if (context.mounted) say(context, e.message);
    return null;
  }
  if (!context.mounted) return null;
  final saved = await FormDialog.show(
    context,
    FormDialog(
      title: t == null ? 'New tender' : 'Change the tender',
      intro: t == null || t.status == 'draft'
          ? 'Nobody sees it until you publish it. You add documents on the next page.'
          : 'Everybody who takes part gets a message. The closing time can only move to later. The points, the documents to send and who can bid stay the same.',
      fields: [
        const FieldSpec('title', 'Title', required: true, hint: 'Like Paint 12 classrooms'),
        const FieldSpec('kind', 'What you need', options: tenderKinds, required: true),
        const FieldSpec('location', 'Place', required: true),
        const FieldSpec('description', 'The work, or the goods', required: true, lines: 5),
        const FieldSpec('requirements', 'What a supplier must have', required: true, lines: 4),
        const FieldSpec('briefing', 'Briefing or site visit', hint: 'Day, time and place'),
        const FieldSpec('closesDate', 'Closing day', required: true, isDate: true, hint: 'Give suppliers enough time, for example 2 or 3 weeks.'),
        const FieldSpec('closesTime', 'Closing time', required: true, hint: 'Like 11:00'),
        const FieldSpec('access', 'Who can bid', options: {'open': 'Everybody', 'invited': 'Only suppliers I invite'}, required: true),
        const FieldSpec('invited', 'Email addresses to invite', lines: 3, hint: 'Only for invited suppliers. One on each line. You send them the link yourself.'),
        const FieldSpec('papers', 'Documents to send', options: bidPapers, multi: true),
        const FieldSpec('criteria', 'Points for quality, one on each line', required: true, lines: 4, hint: 'Like "Experience: 30". Together at most 100. The price has what is left.'),
        FieldSpec('panel', 'Panel that scores', options: people, multi: true),
      ],
      function: 'saveTender',
      data: {'tenantId': me.tenantId, if (t != null) 'tenderId': t.id},
      initial: t == null
          ? {'access': 'open', 'closesTime': '11:00', 'papers': const ['quote'], 'criteria': 'Experience: 20\nPlan of work: 20', 'panel': const []}
          : {
              ...t.data,
              'closesDate': saDate(t.closesAt),
              'closesTime': saTime(t.closesAt),
              'invited': t.list('invited').join('\n'),
              'criteria': [for (final c in t.data['criteria'] as List) '${(c as Map)['name']}: ${c['weight']}'].join('\n'),
            },
    ),
  );
  if (saved != null) _saved.value++;
  return saved;
}

/// One tender, from the draft to the award. What somebody may see is decided by the server (tenderReview).
class TenderPage extends StatefulWidget {
  const TenderPage({super.key, required this.me, required this.tenderId});
  final Member me;
  final String tenderId;

  @override
  State<TenderPage> createState() => _TenderPageState();
}

class _TenderPageState extends State<TenderPage> {
  late Future<Map<String, dynamic>> _load = _get();
  bool _uploading = false;

  Map<String, dynamic> get _ids => {'tenantId': widget.me.tenantId, 'tenderId': widget.tenderId};
  Future<Map<String, dynamic>> _get() => HrApi.call('tenderReview', _ids);
  Future<void> _run(Future<Object?> action) async {
    if (await action != null && mounted) setState(() => _load = _get());
  }

  Future<void> _publish() async {
    if (await confirm(context, 'Publish?', 'Suppliers can see it at once. After this the points, the documents to send and who can bid stay the same.', 'Publish') && mounted) {
      await _run(runChange(context, 'setTenderStatus', {..._ids, 'status': 'open'}, done: 'Published.'));
    }
  }

  Future<void> _form(String title, String function, List<FieldSpec> fields, String action, {Map<String, dynamic> data = const {}, String? intro}) =>
      _run(FormDialog.show(context, FormDialog(title: title, intro: intro, fields: fields, function: function, data: {..._ids, ...data}, action: action)));

  Future<void> _openBids() async {
    if (!await confirm(context, 'Open the bids?', 'Two different people must do this. After the second one, the panel sees the bids.', 'Open') || !mounted) return;
    final r = await runChange(context, 'openBids', _ids);
    if (r == null || !mounted) return;
    say(context, r['opened'] == true ? 'The bids are open.' : 'Your half is done. A second person must open them too.');
    setState(() => _load = _get());
  }

  Future<void> _addFile() async {
    final f = await uploadFile(context, 'tenants/${widget.me.tenantId}/tenders/${widget.tenderId}', 'file', () => setState(() => _uploading = true));
    if (!mounted) return;
    setState(() => _uploading = false);
    if (f != null) await _run(runChange(context, 'addTenderFile', {..._ids, ...f}, done: 'Added.'));
  }

  Future<void> _share(JobData t) async {
    final b = await Repository.tenant(widget.me.tenantId).first;
    await launchUrl(whatsApp(tenderText(JobData(t.id, {...t.data, 'business': b?.name}), PublicTenderPage.url(t.id)), ''), mode: LaunchMode.externalApplication);
  }

  Future<void> _paper(Map<String, dynamic> b, String kind) => openSecureDoc(
        context,
        title: bidPapers[kind] ?? kind,
        details: '${(b['company'] as Map)['name']}',
        watermark: '${widget.me.email} ${DateTime.now().toString().substring(0, 16)}',
        load: () async {
          final d = await HrApi.call('openBidPaper', {'bidId': b['bidId'], 'kind': kind});
          return DocBytes(base64Decode(d['data'] as String), '${d['type']}', '${d['name']}');
        },
      );

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Tender',
        help: 'tender',
        child: FutureBuilder<Map<String, dynamic>>(
          future: _load,
          builder: (context, s) {
            if (s.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
            if (s.hasError) return Message('${s.error}');
            final r = s.data!;
            final t = JobData(widget.tenderId, Map<String, dynamic>.from(r['tender'] as Map));
            final runs = runsTenders(widget.me), conflict = r['conflict'] == true;
            final status = t.status, comparing = status == 'evaluation';
            final bids = [for (final b in r['bids'] as List) Map<String, dynamic>.from(b as Map)];
            final questions = [for (final q in r['questions'] as List) Map<String, dynamic>.from(q as Map)];
            final award = r['award'] as Map?;
            return ListView(padding: const EdgeInsets.all(20), children: [
              Wrap(spacing: 12, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                Text(t.text('title'), style: Theme.of(context).textTheme.headlineMedium),
                StatusPill('tender', status),
              ]),
              Text('${t.text('number')} · ${t.kindLine} · ${t.over ? 'closed' : 'closes'} ${t.closes}'),
              const SizedBox(height: 4),
              Text(StatusBook.of('tender', status).help),
              const SizedBox(height: 12),
              Wrap(spacing: 8, runSpacing: 8, children: [
                if (runs && status == 'draft') FilledButton(onPressed: _publish, child: const Text('Publish')),
                if (runs && (status == 'draft' || status == 'open')) OutlinedButton(onPressed: () => _run(editTender(context, widget.me, t)), child: const Text('Change')),
                if (status == 'open') OutlinedButton.icon(onPressed: () => _share(t), icon: const Icon(Icons.chat, size: 18), label: const Text('Share on WhatsApp')),
                if (status == 'closed' && !conflict)
                  r['iOpened'] == true
                      ? const Pill('Waiting for a second person')
                      : FilledButton(onPressed: _openBids, child: const Text('Open the bids')),
                if (comparing && !conflict)
                  TextButton(
                    onPressed: () async {
                      if (await confirm(context, 'Do you know a bidder?', 'Family, a friend or a business partner. Then you take no part in this tender any more. You cannot undo it.', 'Yes, I step aside') && context.mounted) {
                        await _run(runChange(context, 'scoreBid', {..._ids, 'conflict': true}, done: 'Thank you. Somebody else goes on.'));
                      }
                    },
                    child: const Text('I know a bidder'),
                  ),
                if (runs && !conflict && ['draft', 'open', 'closed', 'evaluation'].contains(status))
                  TextButton(
                    onPressed: () => _form('Cancel this tender?', 'setTenderStatus', const [FieldSpec('reason', 'Reason', required: true, lines: 2, hint: 'Suppliers who take part see this.')], 'Cancel the tender', data: {'status': 'cancelled'}),
                    child: const Text('Cancel the tender'),
                  ),
              ]),
              if (conflict) const Padding(padding: EdgeInsets.only(top: 12), child: Text('You know a bidder, or you are one. So you take no part in this tender.', style: TextStyle(fontWeight: FontWeight.w600))),
              if (t.text('cancelReason').isNotEmpty) Text('Reason: ${t.text('cancelReason')}'),
              const SizedBox(height: 24),
              const SectionLabel(numeral: 'I', title: 'What was asked'),
              SelectableText(t.text('description')),
              const SizedBox(height: 8),
              Facts({
                'A supplier must': t.text('requirements'),
                if (t.text('briefing').isNotEmpty) 'Briefing': t.text('briefing'),
                'Who can bid': t.text('access') == 'open' ? 'Everybody' : t.list('invited').join('\n'),
                'To send': [for (final p in t.list('papers')) bidPapers[p] ?? p].join('\n'),
                'Points': t.points.join('\n'),
                'Panel': t.list('panelNames').join(', '),
                if (t.list('openedNames').isNotEmpty) 'Opened by': t.list('openedNames').join(', '),
              }),
              const SizedBox(height: 16),
              TenderFiles(
                tenderId: t.id,
                tenantId: widget.me.tenantId,
                names: t.list('files'),
                onRemove: runs && status == 'draft' ? (i) => _run(runChange(context, 'removeTenderFile', {..._ids, 'index': i}, done: 'Removed.')) : null,
              ),
              if (runs && (status == 'draft' || status == 'open'))
                Align(
                  alignment: Alignment.centerLeft,
                  child: OutlinedButton.icon(onPressed: _uploading ? null : _addFile, icon: const Icon(Icons.upload_file, size: 18), label: Text(_uploading ? 'Uploading...' : 'Add a document')),
                ),
              if (status != 'draft') ...[
                const SizedBox(height: 24),
                SectionLabel(numeral: 'II', title: 'Questions (${questions.length})'),
                if (questions.isEmpty) const Text('No questions.'),
                for (final q in questions)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('${q['question']}', style: const TextStyle(fontWeight: FontWeight.w600)),
                      if (q['answer'] != null)
                        Text('${q['answer']}')
                      else if (runs && status == 'open')
                        TextButton(
                          onPressed: () => _form('Answer', 'answerQuestion', const [FieldSpec('answer', 'Answer', required: true, lines: 4)], 'Send to everybody', data: {'questionId': q['id']}, intro: '${q['question']}'),
                          child: const Text('Answer'),
                        )
                      else
                        const Text('Not answered.'),
                    ]),
                  ),
                const SizedBox(height: 24),
                SectionLabel(numeral: 'III', title: r['interested'] == null ? 'Bids (${bids.length})' : 'Bids'),
              ],
              if (r['interested'] != null && status == 'open') Text('Interested suppliers: ${r['interested']}. Nobody sees who they are, or a price, before the bids are opened.'),
              if (r['hidden'] == true) const Text('Score all bids first. After that you see the prices and the scores of the others.', style: TextStyle(fontWeight: FontWeight.w600)),
              if (comparing && (r['waitingFor'] as List).isNotEmpty) Text('Still to score: ${(r['waitingFor'] as List).join(', ')}'),
              if (award != null) AwardCard(award: award, mayDecide: status == 'proposed' && widget.me.isAdmin && !conflict, onApprove: () async {
                if (await confirm(context, 'Approve ${award['company']}?', 'All bidders get their answer at once. This cannot be undone.', 'Approve') && context.mounted) {
                  await _run(runChange(context, 'decideAward', {..._ids, 'bidId': award['bidId'], 'approve': true}, done: 'Awarded.'));
                }
              }, onBack: () => _form('Send it back', 'decideAward', const [FieldSpec('note', 'What must change', required: true, lines: 2)], 'Send back', data: {'bidId': award['bidId'], 'approve': false})),
              if (status == 'awarded' && award != null && runs && preparesPayments(widget.me))
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: FilledButton.icon(
                      onPressed: () => ContractsPage.edit(context, widget.me, from: {
                        'payeeId': 'b_${'${award['bidId']}'.split('_').last}', 'tender': t.text('number'), 'title': t.text('title'), 'what': t.text('description'), 'price': typed(award['priceCents']), 'unit': 'job',
                      }),
                      icon: const Icon(Icons.handshake_outlined, size: 18),
                      label: const Text('Make the contract'),
                    ),
                  ),
                ),
              for (final b in bids)
                BidderCard(
                  b: b,
                  criteria: [for (final c in t.data['criteria'] as List) '${(c as Map)['name']}'],
                  onPaper: (kind) => _paper(b, kind),
                  onScore: comparing && r['onPanel'] == true && b['setAside'] == null
                      ? () => _run(showDialog<bool>(
                          context: context,
                          builder: (_) => ScoreDialog(
                              ids: {..._ids, 'bidId': b['bidId']}, name: '${(b['company'] as Map)['name']}', criteria: [for (final c in t.data['criteria'] as List) '${(c as Map)['name']}'], own: b['own'] as Map?, function: 'scoreBid', askConflict: false)))
                      : null,
                  onAside: comparing && runs
                      ? () => b['setAside'] != null
                          ? _run(runChange(context, 'setBidAside', {..._ids, 'bidId': b['bidId'], 'back': true}, done: 'It takes part again.'))
                          : _form('Does not meet the requirements', 'setBidAside', const [FieldSpec('reason', 'Reason', required: true, lines: 2, hint: 'The bidder sees this with the answer.')], 'Set aside', data: {'bidId': b['bidId']})
                      : null,
                  onPropose: comparing && runs && (r['waitingFor'] as List).isEmpty && b['points'] != null
                      ? () => _form('Propose ${(b['company'] as Map)['name']}', 'proposeAward', const [FieldSpec('reason', 'Why this bid', required: true, lines: 3, hint: 'Not the highest points? Then explain it well.')], 'Propose',
                          data: {'bidId': b['bidId']}, intro: 'Another administrator must approve it. Bidders hear nothing before that.')
                      : null,
                ),
            ]);
          },
        ),
      );
}

class AwardCard extends StatelessWidget {
  const AwardCard({super.key, required this.award, required this.mayDecide, required this.onApprove, required this.onBack});
  final Map award;
  final bool mayDecide;
  final VoidCallback onApprove, onBack;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 12, top: 8),
        child: PaperCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Proposed winner: ${award['company']}', style: Theme.of(context).textTheme.titleMedium),
            Text('${rands(award['priceCents'])} · ${(award['points'] as Map?)?['total']} points · by ${award['byName']}'),
            if (award['highest'] != true) const Text('This is not the bid with the most points.', style: TextStyle(color: AppColors.red, fontWeight: FontWeight.w600)),
            const SizedBox(height: 4),
            Text('${award['reason']}'),
            if (mayDecide)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Wrap(spacing: 8, runSpacing: 8, children: [
                  FilledButton(onPressed: onApprove, child: const Text('Approve')),
                  OutlinedButton(onPressed: onBack, child: const Text('Send back')),
                ]),
              ),
          ]),
        ),
      );
}

class BidderCard extends StatelessWidget {
  const BidderCard({super.key, required this.b, required this.criteria, required this.onPaper, this.onScore, this.onAside, this.onPropose});
  final Map<String, dynamic> b;
  final List<String> criteria;
  final void Function(String kind) onPaper;
  final VoidCallback? onScore, onAside, onPropose;

  @override
  Widget build(BuildContext context) {
    final c = b['company'] as Map, p = b['points'] as Map?;
    final small = Theme.of(context).textTheme.bodySmall;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10, top: 4),
      child: PaperCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Wrap(spacing: 10, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
            Text('${c['name']}', style: Theme.of(context).textTheme.titleMedium),
            if (b['priceCents'] != null) Text(rands(b['priceCents']), style: const TextStyle(fontWeight: FontWeight.w600)),
            if (p != null) Pill('${p['total']} points', tone: 'sage'),
            if (b['status'] == 'awarded') const Pill('Chosen', tone: 'sage'),
            if (b['setAside'] != null) const Pill('Set aside', tone: 'red'),
          ]),
          Text([c['regNo'], c['vatNo'] == null ? null : 'VAT ${c['vatNo']}', c['contact'], c['phone'], b['email'], c['address']].where((x) => x != null).join(' · ')),
          for (final w in b['warnings'] as List) Text('$w', style: const TextStyle(color: AppColors.red, fontWeight: FontWeight.w600)),
          if (b['note'] != null) Padding(padding: const EdgeInsets.only(top: 6), child: SelectableText('${b['note']}')),
          if (b['setAside'] != null) Text('Reason: ${b['setAside']}'),
          const SizedBox(height: 6),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final f in b['papers'] as List)
              OutlinedButton.icon(onPressed: () => onPaper('${(f as Map)['kind']}'), icon: const Icon(Icons.visibility_outlined, size: 18), label: Text(bidPapers[f['kind']] ?? 'File')),
          ]),
          if (p != null) Text('Quality ${p['quality']}, price ${p['price']}', style: small),
          for (final r in b['reviews'] as List)
            Text('${(r as Map)['name']}: ${[for (final (i, s) in (r['scores'] as List).indexed) '${criteria[i]} $s'].join(', ')}${r['note'] == null ? '' : ' · ${r['note']}'}', style: small),
          if (onScore != null || onAside != null || onPropose != null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Wrap(spacing: 8, runSpacing: 8, children: [
                if (onScore != null) FilledButton(onPressed: onScore, child: Text(b['own'] == null ? 'Score' : 'Change my score')),
                if (onPropose != null) FilledButton(onPressed: onPropose, child: const Text('Propose')),
                if (onAside != null) OutlinedButton(onPressed: onAside, child: Text(b['setAside'] == null ? 'Set aside' : 'Take part again')),
              ]),
            ),
        ]),
      ),
    );
  }
}
