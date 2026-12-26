import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../data/repository.dart';
import '../../models/hours.dart';
import '../../models/jobs.dart';
import '../../models/status_book.dart';
import '../../widgets/account_menu.dart';
import '../../widgets/common.dart';

/// /applications: everything somebody applied for, at every business.
class MyApplicationsPage extends StatelessWidget {
  const MyApplicationsPage({super.key});

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'My applications',
        actions: const [PersonMenu()],
        help: 'myApplications',
        child: StreamBuilder<User?>(
          stream: FirebaseAuth.instance.authStateChanges(),
          builder: (context, s) {
            if (s.connectionState == ConnectionState.waiting) return const Center(child: CircularProgressIndicator());
            if (s.data == null) return const Message('Sign in to see your applications.');
            return Loaded<List<JobData>>(
              source: 'MyApplicationsPage',
              stream: Repository.myApplications(s.data!.uid),
              builder: (context, all) => ListView(padding: const EdgeInsets.all(20), children: [
                AdminMenuCard(icon: Icons.search, title: 'Look for a job', subtitle: 'All open jobs', onTap: () => Navigator.of(context).pushNamed('/jobs')),
                const SizedBox(height: 16),
                if (all.isEmpty) const Text('You have not applied for anything yet.'),
                for (final a in all) Padding(padding: const EdgeInsets.only(bottom: 12), child: ApplicationCard(a)),
              ]),
            );
          },
        ),
      );
}

class ApplicationCard extends StatelessWidget {
  const ApplicationCard(this.a, {super.key});
  final JobData a;

  Map<String, dynamic> get _id => {'applicationId': a.id};

  Future<void> _stop(BuildContext context) async {
    if (await confirm(context, 'Stop this application?', 'Your files and answers are deleted at once. You cannot apply for this job again.', 'Stop') && context.mounted) {
      await runChange(context, 'withdrawApplication', _id, done: 'Stopped. Your files are deleted.');
    }
  }

  Future<void> _offer(BuildContext context, bool yes) async {
    final ok = await confirm(
      context,
      yes ? 'Accept the offer?' : 'Refuse the offer?',
      yes ? 'After this you can add your ID number, papers and bank details. The contract that you both sign follows.' : 'The business can then offer the job to somebody else.',
      yes ? 'Accept' : 'Refuse',
    );
    if (ok && context.mounted) {
      await runChange(context, 'answerOffer', {..._id, 'answer': yes ? 'accepted' : 'refused'}, done: yes ? 'Congratulations! Go back to the first page, and choose Fill in my details.' : 'Your answer was sent.');
    }
  }

  @override
  Widget build(BuildContext context) {
    final i = a.map('interview'), o = a.map('offer');
    final at = (i?['at'] as num?)?.toInt() ?? 0;
    final link = '${i?['where']}'.startsWith('https://');
    return PaperCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Wrap(spacing: 10, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
          Text('${a.text('jobTitle')} · ${a.text('business')}', style: Theme.of(context).textTheme.titleMedium),
          StatusPill('application', a.status),
        ]),
        const SizedBox(height: 4),
        Text(StatusBook.of('application', a.status).help),
        if (a.text('message').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(a.text('message'))),
        if (a.status == 'interview' && i != null) ...[
          const SizedBox(height: 10),
          Text('${dayName(saDate(at))} at ${saTime(at)}, about ${i['minutes']} minutes', style: const TextStyle(fontWeight: FontWeight.w600)),
          SelectableText('${interviewKinds[i['how']]}: ${i['where']}'),
          if (i['note'] != null && i['answer'] == 'asked') Text('${i['note']}'),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: [
            if (link) FilledButton.icon(onPressed: () => launchUrl(Uri.parse('${i['where']}'), mode: LaunchMode.externalApplication), icon: const Icon(Icons.videocam_outlined, size: 18), label: const Text('Open the meeting')),
            if (i['answer'] == 'accepted')
              const Pill('You said yes', tone: 'sage')
            else if (i['answer'] == 'other')
              const Pill('You asked for another time')
            else ...[
              FilledButton(onPressed: () => runChange(context, 'answerInterview', {..._id, 'answer': 'accepted'}, done: 'The business knows that you come.'), child: const Text('I will be there')),
              OutlinedButton(
                onPressed: () => FormDialog.show(
                  context,
                  FormDialog(title: 'Another time', fields: const [FieldSpec('note', 'When can you?', required: true)], function: 'answerInterview', data: {..._id, 'answer': 'other'}, action: 'Send'),
                ),
                child: const Text('Another time'),
              ),
            ],
          ]),
        ],
        if (a.status == 'offered' && o != null) ...[
          const SizedBox(height: 10),
          Facts({
            'First day': '${o['startDate']}',
            'Pay': '${o['pay']}',
            'Contract': jobContracts[o['contract']] ?? '',
            'Answer until': '${o['answerBy']}',
            if (o['note'] != null) 'Note': '${o['note']}',
          }),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: [
            FilledButton(onPressed: () => _offer(context, true), child: const Text('Accept')),
            OutlinedButton(onPressed: () => _offer(context, false), child: const Text('Refuse')),
          ]),
        ],
        const SizedBox(height: 8),
        Wrap(spacing: 8, children: [
          if (a.status == 'draft') TextButton(onPressed: () => Navigator.of(context).pushNamed('/jobs/${a.text('jobId')}'), child: const Text('Go on')),
          if (StatusBook.of('application', a.status).next.contains('withdrawn')) TextButton(onPressed: () => _stop(context), child: const Text('Stop this application')),
        ]),
      ]),
    );
  }
}
