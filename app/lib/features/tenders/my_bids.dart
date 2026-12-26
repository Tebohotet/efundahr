import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/jobs.dart';
import '../../models/models.dart';
import '../../models/status_book.dart';
import '../../models/tenders.dart';
import '../../widgets/account_menu.dart';
import '../../widgets/common.dart';
import '../payments/bank_details.dart';

/// /bids: everything somebody bids for, at every business.
class MyBidsPage extends StatelessWidget {
  const MyBidsPage({super.key});

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'My bids',
        actions: const [PersonMenu()],
        help: 'myBids',
        child: StreamBuilder<User?>(
          stream: FirebaseAuth.instance.authStateChanges(),
          builder: (context, s) {
            if (s.connectionState == ConnectionState.waiting) return const Center(child: CircularProgressIndicator());
            if (s.data == null) return const Message('Sign in to see your bids.');
            return Loaded<List<JobData>>(
              source: 'MyBidsPage',
              stream: Repository.myBids(s.data!.uid),
              builder: (context, all) => ListView(padding: const EdgeInsets.all(20), children: [
                AdminMenuCard(icon: Icons.search, title: 'Look for a tender', subtitle: 'All open tenders', onTap: () => Navigator.of(context).pushNamed('/tenders')),
                const SizedBox(height: 16),
                if (all.isEmpty) const Text('You have no bids yet.'),
                for (final b in all) Padding(padding: const EdgeInsets.only(bottom: 12), child: BidCard(b)),
              ]),
            );
          },
        ),
      );
}

class BidCard extends StatelessWidget {
  const BidCard(this.b, {super.key});
  final JobData b;

  Future<void> _back(BuildContext context) async {
    if (await confirm(context, 'Take your bid back?', 'Your price and files are deleted at once. You can bid again until the closing time.', 'Take back') && context.mounted) {
      await runChange(context, 'withdrawBid', {'tenderId': b.text('tenderId')}, done: 'Taken back. Your files are deleted.');
    }
  }

  @override
  Widget build(BuildContext context) {
    final can = !b.over && ['intent', 'submitted', 'withdrawn'].contains(b.status);
    return PaperCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Wrap(spacing: 10, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
          Text('${b.text('tenderTitle')} · ${b.text('business')}', style: Theme.of(context).textTheme.titleMedium),
          StatusPill('bid', b.status),
        ]),
        const SizedBox(height: 4),
        Text(b.over && b.status == 'intent' ? 'The closing time is over, and nothing was sent.' : StatusBook.of('bid', b.status).help),
        Text('${b.text('number')} · ${b.over ? 'closed' : 'closes'} ${b.closes}'),
        if (b.data['priceCents'] != null) Text('Your price: ${rands(b.data['priceCents'])}'),
        if (b.text('message').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(b.text('message'))),
        if (b.status == 'awarded')
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Wrap(spacing: 8, runSpacing: 8, children: [
              FilledButton(onPressed: () => Navigator.of(context).pushNamed('/money'), child: const Text('Contracts and money')),
              OutlinedButton(
                onPressed: () async {
                  final r = await editPayeeBank(context, {'bidId': b.id}, '${b.map('company')?['name'] ?? ''}');
                  if (r != null && context.mounted) say(context, 'Sent. The business checks them before it pays.');
                },
                child: const Text('Add or change my bank details'),
              ),
            ]),
          ),
        if (can)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Wrap(spacing: 8, runSpacing: 8, children: [
              FilledButton(onPressed: () => Navigator.of(context).pushNamed('/tenders/${b.text('tenderId')}'), child: const Text('Open the tender')),
              if (b.status != 'withdrawn') TextButton(onPressed: () => _back(context), child: const Text('Take back')),
            ]),
          ),
      ]),
    );
  }
}
