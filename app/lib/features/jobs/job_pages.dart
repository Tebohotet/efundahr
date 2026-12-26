import 'dart:convert';

import 'package:efunda_docs/efunda_docs.dart';
import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../data/repository.dart';
import '../../models/hours.dart';
import '../../models/jobs.dart';
import '../../models/models.dart';
import '../../models/status_book.dart';
import '../../services/hr_api.dart';
import '../../widgets/common.dart';
import '../people/invite_link.dart';
import 'public_jobs.dart';

/// The jobs of a business. Somebody who is no administrator sees the jobs where they are on the panel.
class JobsPage extends StatelessWidget {
  const JobsPage({super.key, required this.me});
  final Member me;

  static Future<void> edit(BuildContext context, Member me, [JobData? j]) async {
    final people = (await Repository.members(me.tenantId).first).where((m) => m.status == 'active').toList();
    if (!context.mounted) return;
    final r = await FormDialog.show(
      context,
      FormDialog(
        title: j == null ? 'New job' : 'Change the job',
        intro: j == null
            ? 'Nobody sees it until you publish it. Ask only what the work needs: no age, race, religion, health, pregnancy or family situation.'
            : 'After publishing, the points and the papers stay the same, so that everybody is judged in the same way.',
        fields: [
          const FieldSpec('title', 'Title', required: true, hint: 'Like Teacher grade 7'),
          const FieldSpec('department', 'Department'),
          const FieldSpec('location', 'Place', required: true),
          const FieldSpec('contract', 'Contract', options: jobContracts, required: true),
          const FieldSpec('workerType', 'Worker type', options: workerTypes, required: true),
          const FieldSpec('description', 'The work', required: true, lines: 5),
          const FieldSpec('requirements', 'What you ask', required: true, lines: 4),
          const FieldSpec('pay', 'Pay', hint: 'Optional, but it brings better applications'),
          const FieldSpec('closes', 'Last day to apply', required: true, isDate: true),
          const FieldSpec('positions', 'How many people', required: true),
          const FieldSpec('papers', 'Documents to send', options: jobPapers, multi: true),
          const FieldSpec('criteria', 'What the panel scores, one point on each line', required: true, lines: 4, hint: '1 to 8 points. Everybody gets 1 to 5 for each.'),
          FieldSpec('panel', 'Panel', options: {for (final m in people) m.uid: m.displayName}, multi: true),
        ],
        function: 'saveJob',
        data: {'tenantId': me.tenantId, if (j != null) 'jobId': j.id},
        initial: j == null
            ? {'contract': 'permanent', 'workerType': 'employee', 'positions': '1', 'papers': const ['cv'], 'panel': [me.uid]}
            : {...j.data, 'positions': '${j.data['positions']}', 'criteria': j.list('criteria').join('\n')},
      ),
    );
    if (r != null && j == null && context.mounted) JobPage.open(context, me, r['jobId'] as String);
  }

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: jobsLabel(me),
        help: 'jobs',
        child: Loaded<List<JobData>>(
          source: 'JobsPage',
          stream: Repository.jobs(me),
          builder: (context, all) => ListView(padding: const EdgeInsets.all(20), children: [
            SectionLabel(
              numeral: 'I',
              title: me.isAdmin ? 'Jobs' : 'Where you are on the panel',
              trailing: me.isAdmin ? FilledButton.icon(onPressed: () => edit(context, me), icon: const Icon(Icons.add, size: 18), label: const Text('New')) : null,
            ),
            if (all.isEmpty) Text(me.isAdmin ? 'No jobs yet.' : 'You are on no panel now.'),
            for (final j in all)
              AdminMenuCard(
                icon: Icons.work_outline,
                title: '${j.text('number')} · ${j.text('title')}',
                subtitle: '${j.line} · until ${j.text('closes')}',
                trailing: StatusPill('job', j.status),
                onTap: () => JobPage.open(context, me, j.id),
              ),
          ]),
        ),
      );
}

/// One job: the buttons, and the applications.
class JobPage extends StatefulWidget {
  const JobPage({super.key, required this.me, required this.jobId});
  final Member me;
  final String jobId;

  static void open(BuildContext context, Member me, String jobId) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => JobPage(me: me, jobId: jobId)));

  @override
  State<JobPage> createState() => _JobPageState();
}

class _JobPageState extends State<JobPage> {
  late Future<Map<String, dynamic>> _load = _get();
  final _chosen = <String>{};

  Map<String, dynamic> get _ids => {'tenantId': widget.me.tenantId, 'jobId': widget.jobId};
  Future<Map<String, dynamic>> _get() => HrApi.call('jobReview', _ids);
  void _again() => setState(() {
        _chosen.clear();
        _load = _get();
      });

  Future<void> _run(Future<Object?> action) async {
    if (await action != null && mounted) _again();
  }

  Future<void> _status(JobData j, String to) async {
    final s = StatusBook.of('job', to);
    if (await confirm(context, '${s.label}?', s.help, to == 'open' ? 'Publish' : s.label) && mounted) await _run(runChange(context, 'setJobStatus', {..._ids, 'status': to}, done: 'Saved.'));
  }

  Future<void> _paper(Map<String, dynamic> a, String kind) => openSecureDoc(
        context,
        title: jobPapers[kind] ?? kind,
        details: '${a['name']}',
        watermark: '${widget.me.email} ${DateTime.now().toString().substring(0, 16)}',
        load: () async {
          final d = await HrApi.call('openApplicationPaper', {'applicationId': a['applicationId'], 'kind': kind});
          return DocBytes(base64Decode(d['data'] as String), '${d['type']}', '${d['name']}');
        },
      );

  Map<String, dynamic> _one(Map<String, dynamic> a) => {'tenantId': widget.me.tenantId, 'applicationId': a['applicationId']};

  Future<void> _score(JobData j, Map<String, dynamic> a) => _run(showDialog<bool>(context: context, builder: (_) => ScoreDialog(ids: _one(a), name: '${a['name']}', criteria: j.list('criteria'), own: a['own'] as Map?)));

  Future<void> _interview(Map<String, dynamic> a) => _run(FormDialog.show(
        context,
        FormDialog(
          title: 'Interview with ${a['name']}',
          intro: 'The applicant gets it in the chat, and can ask for another time.',
          fields: const [
            FieldSpec('date', 'Day', required: true, isDate: true),
            FieldSpec('time', 'Time', required: true, hint: 'Like 10:30'),
            FieldSpec('minutes', 'Minutes', required: true),
            FieldSpec('how', 'How', options: interviewKinds, required: true),
            FieldSpec('where', 'Address, or the link of the video meeting', hint: 'Make the meeting in Google Meet or Teams, and paste the link. Leave empty for a phone call.'),
            FieldSpec('note', 'What to bring or prepare'),
          ],
          function: 'planInterview',
          data: _one(a),
          initial: const {'minutes': '45', 'how': 'online'},
          action: 'Invite',
        ),
      ));

  Future<void> _offer(JobData j, Map<String, dynamic> a) async {
    final r = await FormDialog.show(
      context,
      FormDialog(
        title: 'Offer for ${a['name']}',
        intro: 'When the person accepts, their employee record is made. The signed contract follows there.',
        fields: const [
          FieldSpec('startDate', 'First day of work', required: true, isDate: true),
          FieldSpec('pay', 'Pay', required: true, hint: 'In words, like R 18 500 a month'),
          FieldSpec('contract', 'Contract', options: jobContracts, required: true),
          FieldSpec('answerBy', 'Answer until', required: true, isDate: true),
          FieldSpec('note', 'Note'),
          FieldSpec('override', 'Nobody else can score this applicant', options: {'no': 'No, somebody else scored', 'yes': 'Yes, I am the only one'}, required: true),
        ],
        function: 'makeOffer',
        data: _one(a),
        initial: {'contract': j.data['contract'], 'pay': j.text('pay'), 'override': 'no'},
        action: 'Send the offer',
      ),
    );
    if (r != null && mounted) _again();
  }

  Future<void> _decide(List<String> ids, String to) => _run(FormDialog.show(
        context,
        FormDialog(
          title: '${StatusBook.of('application', to).label} (${ids.length})',
          fields: [
            FieldSpec('reason', 'Reason, only for the business', required: to == 'unsuccessful', lines: 2, hint: 'About the points of this job. The applicant may ask why.'),
            const FieldSpec('message', 'Message for the applicant', lines: 3, hint: 'Added to a friendly standard text'),
          ],
          function: 'decideApplications',
          data: {'tenantId': widget.me.tenantId, 'applicationIds': ids, 'status': to},
          action: 'Send',
        ),
      ));

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Job',
        help: 'job',
        child: FutureBuilder<Map<String, dynamic>>(
          future: _load,
          builder: (context, s) {
            if (s.hasError) return Message('${s.error}');
            if (!s.hasData || s.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
            final j = JobData(widget.jobId, Map<String, dynamic>.from(s.data!['job'] as Map));
            final apps = [for (final a in s.data!['applications'] as List) Map<String, dynamic>.from(a as Map)];
            final admin = widget.me.isAdmin;
            return ListView(padding: const EdgeInsets.all(20), children: [
              Wrap(spacing: 12, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                Text(j.text('title'), style: Theme.of(context).textTheme.headlineMedium),
                StatusPill('job', j.status),
              ]),
              Text('${j.text('number')} · ${j.line} · until ${j.text('closes')}'),
              const SizedBox(height: 12),
              Wrap(spacing: 8, runSpacing: 8, children: [
                if (admin)
                  for (final to in StatusBook.of('job', j.status).next)
                    to == 'open'
                        ? FilledButton(onPressed: () => _status(j, to), child: const Text('Publish'))
                        : OutlinedButton(onPressed: () => _status(j, to), child: Text('Change to ${StatusBook.of('job', to).label}')),
                if (admin && ['draft', 'open', 'closed'].contains(j.status))
                  OutlinedButton(
                    onPressed: () async {
                      await JobsPage.edit(context, widget.me, j);
                      if (mounted) _again();
                    },
                    child: const Text('Change'),
                  ),
                if (j.status == 'open')
                  OutlinedButton.icon(
                    onPressed: () async {
                      final t = await Repository.tenant(widget.me.tenantId).first;
                      await launchUrl(whatsApp(advertText(JobData(j.id, {...j.data, 'business': t?.name}), PublicJobPage.url(j.id)), ''), mode: LaunchMode.externalApplication);
                    },
                    icon: const Icon(Icons.chat, size: 18),
                    label: const Text('Share on WhatsApp'),
                  ),
              ]),
              const SizedBox(height: 24),
              const SectionLabel(numeral: 'I', title: 'Panel and points'),
              Facts({'Panel': j.list('panelNames').join(', '), 'Points': j.list('criteria').join('\n'), 'Needed': '${j.data['positions']}, found ${j.data['hired']}'}),
              const SizedBox(height: 24),
              SectionLabel(numeral: 'II', title: 'Applications (${apps.length})'),
              if (apps.isEmpty) const Text('Nobody applied yet.'),
              if (admin && _chosen.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Wrap(spacing: 8, runSpacing: 8, children: [
                    FilledButton(onPressed: () => _decide([..._chosen], 'shortlisted'), child: Text('Shortlist ${_chosen.length}')),
                    OutlinedButton(onPressed: () => _decide([..._chosen], 'unsuccessful'), child: Text('Not successful: ${_chosen.length}')),
                  ]),
                ),
              for (final a in apps)
                ApplicantCard(
                  a: a,
                  chosen: _chosen.contains(a['applicationId']),
                  onChoose: admin && a['conflict'] != true && StatusBook.of('application', '${a['status']}').next.contains('unsuccessful')
                      ? (v) => setState(() => v ? _chosen.add('${a['applicationId']}') : _chosen.remove(a['applicationId']))
                      : null,
                  onPaper: (kind) => _paper(a, kind),
                  onScore: s.data!['onPanel'] == true ? () => _score(j, a) : null,
                  onInterview: admin ? () => _interview(a) : null,
                  onOffer: admin ? () => _offer(j, a) : null,
                ),
            ]);
          },
        ),
      );
}

class ApplicantCard extends StatelessWidget {
  const ApplicantCard({super.key, required this.a, required this.chosen, required this.onPaper, this.onChoose, this.onScore, this.onInterview, this.onOffer});
  final Map<String, dynamic> a;
  final bool chosen;
  final void Function(String kind) onPaper;
  final void Function(bool chosen)? onChoose;
  final VoidCallback? onScore, onInterview, onOffer;

  @override
  Widget build(BuildContext context) {
    final next = StatusBook.of('application', '${a['status']}').next;
    final running = next.isNotEmpty;
    final i = a['interview'] as Map?;
    final at = (i?['at'] as num?)?.toInt() ?? 0;
    final answers = const {'asked': 'no answer yet', 'accepted': 'confirmed', 'other': 'asks for another time'};
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: PaperCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Wrap(spacing: 10, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
            if (onChoose != null) Checkbox(value: chosen, onChanged: (v) => onChoose!(v == true)),
            Text('${a['name']}', style: Theme.of(context).textTheme.titleMedium),
            StatusPill('application', '${a['status']}'),
            if (a['average'] != null) Pill('${a['average']} of 5', tone: 'sage'),
          ]),
          if (a['conflict'] == true)
            const Text('You know this applicant, so you do not take part.')
          else ...[
            Text([a['city'], a['phone'], a['email'], if (a['mayWork'] != true) 'did not say that they may work in South Africa'].where((x) => x != null).join(' · ')),
            const SizedBox(height: 6),
            SelectableText('${a['why']}'),
            const SizedBox(height: 6),
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final p in a['papers'] as List)
                OutlinedButton.icon(onPressed: () => onPaper('${(p as Map)['kind']}'), icon: const Icon(Icons.visibility_outlined, size: 18), label: Text(jobPapers[p['kind']] ?? 'File')),
            ]),
            if (i != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text('Interview: ${dayName(saDate(at))} at ${saTime(at)}, ${answers[i['answer']]}${i['answer'] == 'other' ? ': ${i['note']}' : ''}')),
            const SizedBox(height: 6),
            Text('${a['scored']} scored${a['own'] == null && onScore != null ? '. You see the scores after your own' : ''}', style: Theme.of(context).textTheme.bodySmall),
            for (final r in a['reviews'] as List)
              Text(
                (r as Map)['conflict'] == true ? '${r['name']}: knows the applicant' : '${r['name']}: ${(r['scores'] as List).join(', ')}${r['note'] == null ? '' : ' · ${r['note']}'}',
                style: Theme.of(context).textTheme.bodySmall,
              ),
            if (a['reason'] != null) Text('Reason: ${a['reason']}', style: Theme.of(context).textTheme.bodySmall),
            if (running)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Wrap(spacing: 8, runSpacing: 8, children: [
                  if (onScore != null) FilledButton(onPressed: onScore, child: Text(a['own'] == null ? 'Score' : 'Change my score')),
                  if (onInterview != null && next.contains('interview')) OutlinedButton(onPressed: onInterview, child: Text(i == null ? 'Plan interview' : 'Change interview')),
                  if (onOffer != null && next.contains('offered')) OutlinedButton(onPressed: onOffer, child: const Text('Make an offer')),
                ]),
              ),
          ],
        ]),
      ),
    );
  }
}

/// 1 to 5 for every point, or "I know this person".
class ScoreDialog extends StatefulWidget {
  const ScoreDialog({super.key, required this.ids, required this.name, required this.criteria, this.own, this.function = 'saveReview', this.askConflict = true});
  final Map<String, dynamic> ids;
  final String function;

  /// For a tender the question is on the page, because the answer is about all bids.
  final bool askConflict;
  final String name;
  final List<String> criteria;
  final Map? own;

  @override
  State<ScoreDialog> createState() => _ScoreDialogState();
}

class _ScoreDialogState extends State<ScoreDialog> {
  late final List<int?> _scores = widget.own == null ? List.filled(widget.criteria.length, null) : [for (final s in widget.own!['scores'] as List) (s as num).toInt()];
  late final _note = TextEditingController(text: widget.own?['note'] as String? ?? '');
  bool _conflict = false;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final r = await runChange(context, widget.function, {...widget.ids, 'conflict': _conflict, 'scores': _scores, 'note': _note.text}, done: 'Saved.');
    if (r != null && mounted) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: Text(widget.name),
        content: SizedBox(
          width: 440,
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (widget.askConflict && widget.own == null)
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('I know this person'),
                  subtitle: const Text('Family, a friend or a business partner. Then you do not take part for this applicant. You cannot undo it.'),
                  value: _conflict,
                  onChanged: (v) => setState(() => _conflict = v == true),
                ),
              if (!_conflict) ...[
                const Text('1 is weak, 5 is very good.'),
                for (final (i, c) in widget.criteria.indexed) ...[
                  const SizedBox(height: 14),
                  Text(c, style: const TextStyle(fontWeight: FontWeight.w600)),
                  Wrap(spacing: 6, children: [
                    for (var n = 1; n <= 5; n++) ChoiceChip(label: Text('$n'), selected: _scores[i] == n, onSelected: (_) => setState(() => _scores[i] = n)),
                  ]),
                ],
                const SizedBox(height: 14),
                TextField(controller: _note, maxLines: 3, decoration: const InputDecoration(labelText: 'Note (optional)', helperText: 'Only about the work. The applicant may ask to see it.', helperMaxLines: 2)),
              ],
            ]),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
          FilledButton(onPressed: _conflict || !_scores.contains(null) ? _save : null, child: const Text('Save')),
        ],
      );
}
