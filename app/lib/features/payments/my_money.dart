import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import '../../models/contracts.dart';
import '../../models/jobs.dart';
import '../../models/models.dart';
import '../../models/payments.dart';
import '../../models/status_book.dart';
import '../../services/hr_api.dart';
import '../../widgets/account_menu.dart';
import '../../widgets/common.dart';
import 'contract_pages.dart';
import 'payee_pages.dart';
import 'payment_pages.dart';

/// /money: for a supplier who won a tender. The contracts, the work that was sent, and what was paid, at every business.
class MyMoneyPage extends StatefulWidget {
  const MyMoneyPage({super.key});

  @override
  State<MyMoneyPage> createState() => _MyMoneyPageState();
}

class _MyMoneyPageState extends State<MyMoneyPage> {
  late Future<Map<String, dynamic>> _load = _get();
  bool _uploading = false;
  Future<Map<String, dynamic>> _get() => HrApi.call('myContracts', const {});
  void _again() => setState(() {
        _uploading = false;
        _load = _get();
      });

  Future<void> _file(String tenantId, JobData w) async {
    await addWorkFile(context, tenantId, w, () => setState(() => _uploading = true));
    if (mounted) _again();
  }

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Contracts and money',
        actions: const [PersonMenu()],
        help: 'myMoney',
        child: FutureBuilder<Map<String, dynamic>>(
          future: _load,
          builder: (context, s) {
            if (s.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
            if (s.hasError) return Message('${s.error}');
            final all = [for (final b in s.data!['businesses'] as List) Map<String, dynamic>.from(b as Map)];
            if (all.isEmpty) return const Message('Nothing here yet. When a business chooses your bid, you see the contract here.');
            final email = FirebaseAuth.instance.currentUser?.email ?? '';
            return ListView(padding: const EdgeInsets.all(20), children: [
              Align(alignment: Alignment.centerLeft, child: OutlinedButton.icon(onPressed: _again, icon: const Icon(Icons.refresh, size: 18), label: const Text('Look again'))),
              const SizedBox(height: 16),
              for (final (i, b) in all.indexed)
                SupplierBusiness(
                  numeral: '${i + 1}',
                  b: b,
                  busy: _uploading,
                  onSend: (c) async {
                    if (await sendWork(context, '${b['tenantId']}', c) && mounted) _again();
                  },
                  onAddFile: (w) => _file('${b['tenantId']}', w),
                  onOpenFile: (w, i) => openFrom(context, email, w.fileNames[i], 'openWorkFile', {'tenantId': b['tenantId'], 'workId': w.id, 'index': i}),
                  onSlip: (x) => saveSlip(context, {'tenantId': b['tenantId'], 'paymentId': x.id}),
                  onProof: (x, i) => openFrom(context, email, x.proofNames[i], 'openPaymentSlip', {'tenantId': b['tenantId'], 'paymentId': x.id, 'proof': i}),
                ),
            ]);
          },
        ),
      );
}

/// Everything of one business, for its supplier.
class SupplierBusiness extends StatelessWidget {
  const SupplierBusiness({super.key, required this.numeral, required this.b, required this.busy, required this.onSend, required this.onAddFile, required this.onOpenFile, required this.onSlip, required this.onProof});
  final String numeral;
  final Map<String, dynamic> b;
  final bool busy;
  final void Function(JobData contract) onSend;
  final void Function(JobData work) onAddFile;
  final void Function(JobData work, int index) onOpenFile;
  final void Function(JobData payment) onSlip;
  final void Function(JobData payment, int index) onProof;

  List<JobData> _of(String key) => [for (final x in b[key] as List) JobData('${(x as Map)['id']}', Map<String, dynamic>.from(x))];

  @override
  Widget build(BuildContext context) {
    final contracts = _of('contracts'), work = _of('work'), payments = _of('payments');
    final title = Theme.of(context).textTheme.titleMedium;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      SectionLabel(numeral: numeral, title: '${b['business']}'),
      if (contracts.isEmpty) const Text('No contract yet. Wait for it before you start working.'),
      for (final c in contracts) ...[
        PaperCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Wrap(spacing: 10, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [Text(c.text('title'), style: title), StatusPill('contract', c.status)]),
            Text('${c.text('number')} · ${c.priceLine}'),
            Text(c.dates),
            const SizedBox(height: 6),
            Text(c.text('what')),
            const SizedBox(height: 8),
            if (takesWork(c)) FilledButton(onPressed: busy ? null : () => onSend(c), child: const Text('Work is done')),
          ]),
        ),
        const SizedBox(height: 10),
        for (final w in work)
          if (w.text('contractId') == c.id) WorkCard(w: w, onOpenFile: (i) => onOpenFile(w, i), onAddFile: busy ? null : () => onAddFile(w)),
      ],
      const SizedBox(height: 12),
      Text('Money', style: title),
      const SizedBox(height: 6),
      if (payments.isEmpty) const Text('Nothing was approved or paid yet.'),
      for (final x in payments)
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: PaperCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Wrap(spacing: 10, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                Text('${rands(x.amountCents)} · ${x.text('reference')}', style: title),
                Pill(x.status == 'paid' ? 'Paid ${x.text('paidOn')}' : 'Approved, not paid yet', tone: x.status == 'paid' ? 'sage' : 'brass'),
              ]),
              if (x.status == 'paid') ...[
                const SizedBox(height: 8),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  FilledButton(onPressed: () => onSlip(x), child: const Text('Payment slip')),
                  for (final (i, _) in x.proofNames.indexed) OutlinedButton(onPressed: () => onProof(x, i), child: Text(i == 0 ? 'Proof of the bank' : 'Proof ${i + 1}')),
                ]),
              ],
            ]),
          ),
        ),
      const SizedBox(height: 24),
    ]);
  }
}
