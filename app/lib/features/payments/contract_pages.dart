import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/contracts.dart';
import '../../models/hours.dart';
import '../../models/jobs.dart';
import '../../models/models.dart';
import '../../models/payments.dart';
import '../../models/status_book.dart';
import '../../services/hr_api.dart';
import '../../services/uploads.dart';
import '../../widgets/common.dart';
import 'payee_pages.dart';
import 'payment_pages.dart';

/// What was agreed with suppliers. Work that waits for a check is on top.
class ContractsPage extends StatelessWidget {
  const ContractsPage({super.key, required this.me});
  final Member me;

  /// [from]: values to begin with, for example of a tender or of the contract before.
  static Future<void> edit(BuildContext context, Member me, {JobData? contract, Map<String, dynamic> from = const {}}) async {
    final payees = (await Repository.payees(me.tenantId).first).where((s) => s.status == 'active' || s.id == contract?.text('payeeId')).toList();
    if (!context.mounted) return;
    if (payees.isEmpty) return say(context, 'First add the supplier, under Payments, Suppliers and people.');
    final r = await FormDialog.show(
      context,
      FormDialog(
        title: contract == null ? 'New contract' : 'Change the contract',
        intro: 'Write down what you agreed. Add the signed paper afterwards.',
        fields: [
          FieldSpec('payeeId', 'Supplier', options: {for (final s in payees) s.id: '${s.text('name')} (${s.text('number')})'}, required: true),
          const FieldSpec('title', 'What it is about', required: true, hint: 'Like: Cleaning the church'),
          const FieldSpec('what', 'What was agreed', required: true, lines: 4),
          const FieldSpec('startsOn', 'First day', required: true, isDate: true),
          const FieldSpec('endsOn', 'Last day', required: true, isDate: true),
          const FieldSpec('unit', 'The price is for', options: contractUnits, required: true),
          const FieldSpec('price', 'Price in rand, with VAT', required: true),
          const FieldSpec('limit', 'The most it may cost together', hint: 'Not needed for a whole job'),
          const FieldSpec('tender', 'Tender number'),
        ],
        function: 'saveContract',
        data: {'tenantId': me.tenantId, if (contract != null) 'contractId': contract.id},
        initial: contract == null
            ? from
            : {...contract.data, 'price': typed(contract.data['priceCents']), 'limit': contract.unit == 'job' || contract.data['limitCents'] == null ? null : typed(contract.data['limitCents'])},
      ),
    );
    if (r != null && contract == null && context.mounted) ContractPage.open(context, me, r['contractId'] as String);
  }

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Contracts and work',
        help: 'contracts',
        child: Loaded<List<JobData>>(
          source: 'ContractsPage',
          stream: Repository.contracts(me.tenantId),
          builder: (context, all) => ListView(padding: const EdgeInsets.all(20), children: [
            const SectionLabel(numeral: 'I', title: 'Finished work to check'),
            Loaded<List<JobData>>(
              source: 'ContractsPage',
              stream: Repository.work(me.tenantId),
              builder: (context, work) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                if (work.isEmpty) const Text('Nothing is waiting.'),
                for (final w in work)
                  AdminMenuCard(
                    icon: Icons.task_alt,
                    title: '${rands(w.amountCents)} · ${w.text('payeeName')}',
                    subtitle: '${w.text('contract')} · ${w.quantityLine} · until ${w.text('to')}',
                    onTap: () => ContractPage.open(context, me, w.text('contractId')),
                  ),
              ]),
            ),
            const SizedBox(height: 24),
            SectionLabel(
              numeral: 'II',
              title: 'Contracts',
              trailing: preparesPayments(me) ? FilledButton.icon(onPressed: () => edit(context, me), icon: const Icon(Icons.add, size: 18), label: const Text('New')) : null,
            ),
            if (all.isEmpty) const Text('No contracts yet.'),
            for (final c in all)
              AdminMenuCard(
                icon: Icons.handshake_outlined,
                title: '${c.text('title')} · ${c.text('payeeName')}',
                subtitle: '${c.text('number')} · ${c.priceLine} · until ${c.text('endsOn')}',
                trailing: StatusPill('contract', c.status),
                onTap: () => ContractPage.open(context, me, c.id),
              ),
          ]),
        ),
      );
}

/// Sends finished work: by the supplier, or by the business for a supplier without a login.
Future<bool> sendWork(BuildContext context, String tenantId, JobData c) async {
  final today = saDate(DateTime.now().millisecondsSinceEpoch);
  final r = await FormDialog.show(
    context,
    FormDialog(
      title: 'Work is done',
      intro: '${c.text('title')}: ${c.priceLine}. Add photos or the invoice after saving.',
      fields: [
        const FieldSpec('from', 'First day of this work', required: true, isDate: true),
        const FieldSpec('to', 'Last day of this work', required: true, isDate: true),
        switch (c.unit) {
          'job' => const FieldSpec('quantity', 'How much of the job, in percent', required: true, hint: '100 for everything, 50 for half. Only what is new'),
          'trip' => const FieldSpec('quantity', 'How many trips', required: true),
          _ => const FieldSpec('quantity', 'How many months', required: true, hint: '0.5 for half a month'),
        },
        const FieldSpec('invoiceNo', 'Invoice number of the supplier', required: true, hint: 'It is the reference at the bank'),
        const FieldSpec('note', 'What was done', lines: 3),
      ],
      function: 'saveWork',
      data: {'tenantId': tenantId, 'contractId': c.id},
      initial: {'to': today, 'quantity': c.unit == 'month' ? '1' : null},
      action: 'Send',
    ),
  );
  return r != null;
}

/// Adds a photo, a job card or the invoice to work that nobody checked yet.
Future<bool> addWorkFile(BuildContext context, String tenantId, JobData w, void Function() started) async {
  final uid = FirebaseAuth.instance.currentUser?.uid;
  final f = await uploadFile(context, 'tenants/$tenantId/contracts/${w.text('contractId')}/$uid', 'file', started);
  if (f == null || !context.mounted) return false;
  return await runChange(context, 'addWorkFile', {'tenantId': tenantId, 'workId': w.id, ...f}, done: 'Added.') != null;
}

/// One piece of finished work. Without the callbacks it only shows.
class WorkCard extends StatelessWidget {
  const WorkCard({super.key, required this.w, required this.onOpenFile, this.onAddFile, this.onConfirm, this.onReject, this.onPayment});
  final JobData w;
  final void Function(int index) onOpenFile;
  final VoidCallback? onAddFile, onConfirm, onReject, onPayment;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: PaperCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Wrap(spacing: 10, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
              Text('${rands(w.amountCents)} · ${w.quantityLine}', style: Theme.of(context).textTheme.titleMedium),
              StatusPill('work', w.status),
            ]),
            Text('${w.text('from')} to ${w.text('to')} · invoice ${w.text('invoiceNo')}'),
            if (w.text('note').isNotEmpty) Text(w.text('note')),
            if (w.text('reason').isNotEmpty) Text('Reason: ${w.text('reason')}', style: const TextStyle(color: AppColors.red, fontWeight: FontWeight.w600)),
            const SizedBox(height: 6),
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final (i, n) in w.fileNames.indexed)
                ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 240),
                  child: OutlinedButton(onPressed: () => onOpenFile(i), child: Text(n, overflow: TextOverflow.ellipsis)),
                ),
              if (w.status == 'waiting') ...[
                if (onConfirm != null) FilledButton(onPressed: onConfirm, child: const Text('Yes, it was done')),
                if (onReject != null) OutlinedButton(onPressed: onReject, child: const Text('No')),
                if (onAddFile != null) TextButton(onPressed: onAddFile, child: const Text('Add a photo or invoice')),
              ],
              if (onPayment != null) TextButton(onPressed: onPayment, child: const Text('Open the payment')),
            ]),
          ]),
        ),
      );
}

/// One contract, with the work that was done for it.
class ContractPage extends StatefulWidget {
  const ContractPage({super.key, required this.me, required this.contractId});
  final Member me;
  final String contractId;

  static void open(BuildContext context, Member me, String contractId) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ContractPage(me: me, contractId: contractId)));

  @override
  State<ContractPage> createState() => _ContractPageState();
}

class _ContractPageState extends State<ContractPage> {
  bool _uploading = false;
  Member get me => widget.me;
  Map<String, dynamic> get _ids => {'tenantId': me.tenantId, 'contractId': widget.contractId};

  Future<void> _addFile() async {
    final f = await uploadFile(context, 'tenants/${me.tenantId}/contracts/${widget.contractId}', 'file', () => setState(() => _uploading = true));
    if (!mounted) return;
    setState(() => _uploading = false);
    if (f != null) await runChange(context, 'addMoneyFile', {'tenantId': me.tenantId, 'area': 'contracts', 'id': widget.contractId, ...f}, done: 'Added.');
  }

  Future<void> _why(String title, String intro, String to, String label, String action) =>
      FormDialog.show(context, FormDialog(title: title, intro: intro, fields: [FieldSpec('note', label, required: true, lines: 2)], function: 'setContract', data: {..._ids, 'to': to}, action: action));

  Future<void> _approve(JobData c) async {
    if (await confirm(context, 'Approve this contract?', '${c.text('payeeName')}: ${c.priceLine}, ${c.dates}. The supplier gets a message, and work can be sent.', 'Approve') && mounted) {
      await runChange(context, 'setContract', {..._ids, 'to': 'active', 'priceCents': c.data['priceCents'], 'endsOn': c.text('endsOn')}, done: 'Approved.');
    }
  }

  Future<void> _confirm(JobData c, JobData w) async {
    var roster = '';
    if (c.unit == 'trip') {
      // Compare with the transport roster, when the business has one.
      final n = await HrApi.call('countTrips', {'tenantId': me.tenantId, 'payeeId': c.text('payeeId'), 'from': w.text('from'), 'to': w.text('to')}).catchError((_) => const <String, dynamic>{});
      if ((n['planned'] as num? ?? 0) > 0) roster = ' The transport roster has ${n['done']} finished of ${n['planned']} planned trips of this supplier in these days.';
      if (!mounted) return;
    }
    if (await confirm(context, 'Was this work done?', '${w.quantityLine}, ${w.text('from')} to ${w.text('to')}. ${rands(w.amountCents)} then goes to somebody else for approval.$roster', 'Yes, it was done') && mounted) {
      await runChange(context, 'decideWork', {'tenantId': me.tenantId, 'workId': w.id, 'confirm': true, 'files': w.fileNames.length}, done: 'Confirmed. The payment waits for approval.');
    }
  }

  Future<void> _reject(JobData w) => FormDialog.show(
        context,
        FormDialog(title: 'This was not done', fields: const [FieldSpec('reason', 'What is missing or wrong', required: true, lines: 2, hint: 'The supplier sees this')], function: 'decideWork', data: {'tenantId': me.tenantId, 'workId': w.id, 'confirm': false}),
      );

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Contract',
        help: 'contract',
        child: Loaded<JobData?>(
          source: 'ContractPage',
          stream: Repository.contract(me.tenantId, widget.contractId),
          builder: (context, c) {
            if (c == null) return const Message('This contract does not exist.');
            final prepares = preparesPayments(me), draft = c.status == 'draft';
            return ListView(padding: const EdgeInsets.all(20), children: [
              Wrap(spacing: 12, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                Text(c.text('title'), style: Theme.of(context).textTheme.headlineMedium),
                StatusPill('contract', c.status),
              ]),
              Text('${c.text('number')} · ${c.text('payeeName')}'),
              const SizedBox(height: 4),
              Text(StatusBook.of('contract', c.status).help),
              if (c.text('note').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(c.text('note'), style: const TextStyle(fontWeight: FontWeight.w600))),
              const SizedBox(height: 16),
              Wrap(spacing: 8, runSpacing: 8, children: [
                if (draft && prepares) ...[
                  FilledButton(onPressed: () => runChange(context, 'setContract', {..._ids, 'to': 'submitted'}, done: 'Sent for approval.'), child: const Text('Send for approval')),
                  OutlinedButton(onPressed: () => ContractsPage.edit(context, me, contract: c), child: const Text('Change')),
                ],
                if (c.status == 'submitted' && me.isAdmin) ...[
                  FilledButton(onPressed: () => _approve(c), child: const Text('Approve')),
                  OutlinedButton(onPressed: () => _why('Send it back', 'The person who made it can change it again.', 'draft', 'What must change', 'Send back'), child: const Text('Send back')),
                ],
                if (takesWork(c) && prepares) OutlinedButton(onPressed: () => sendWork(context, me.tenantId, c), child: const Text('Write down work')),
                if (takesWork(c) && prepares)
                  TextButton(
                    onPressed: () => ContractsPage.edit(context, me, from: {
                      for (final k in ['payeeId', 'title', 'what', 'unit', 'tender']) k: c.data[k],
                      'price': typed(c.data['priceCents']),
                      'startsOn': addDays(c.text('endsOn'), 1),
                    }),
                    child: const Text('New contract from this one'),
                  ),
                if (['draft', 'submitted', 'active'].contains(c.status) && me.isAdmin)
                  TextButton(onPressed: () => _why('Stop this contract?', 'Work from before today can still be sent and paid. Look at what you agreed about ending early.', 'stopped', 'Reason', 'Stop'), child: const Text('Stop')),
              ]),
              const SizedBox(height: 24),
              const SectionLabel(numeral: 'I', title: 'Finished work'),
              Loaded<List<JobData>>(
                source: 'ContractPage',
                stream: Repository.work(me.tenantId, widget.contractId),
                builder: (context, work) {
                  final paid = work.where((w) => w.status == 'confirmed').fold<int>(0, (n, w) => n + w.amountCents);
                  return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    if (work.isEmpty) Text(takesWork(c) ? 'No work was sent yet. A supplier who won a tender sends it. For others you write it down.' : 'After the approval, work can be sent.'),
                    if (paid > 0) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text('Confirmed together: ${rands(paid)}${c.data['limitCents'] == null ? '' : ' of at most ${rands(c.data['limitCents'])}'}')),
                    for (final w in work)
                      WorkCard(
                        w: w,
                        onOpenFile: (i) => openFrom(context, me.email, w.fileNames[i], 'openWorkFile', {'tenantId': me.tenantId, 'workId': w.id, 'index': i}),
                        onConfirm: confirmsWork(me) ? () => _confirm(c, w) : null,
                        onReject: confirmsWork(me) ? () => _reject(w) : null,
                        onAddFile: prepares && !_uploading
                            ? () async {
                                await addWorkFile(context, me.tenantId, w, () => setState(() => _uploading = true));
                                if (mounted) setState(() => _uploading = false);
                              }
                            : null,
                        onPayment: w.text('paymentId').isEmpty ? null : () => PaymentPage.open(context, me, w.text('paymentId')),
                      ),
                  ]);
                },
              ),
              const SizedBox(height: 24),
              const SectionLabel(numeral: 'II', title: 'What was agreed'),
              Facts({
                'Price': c.priceLine,
                'From and until': c.dates,
                if (c.data['limitCents'] != null && c.unit != 'job') 'At most': rands(c.data['limitCents']),
                if (c.text('tender').isNotEmpty) 'Tender': c.text('tender'),
              }),
              const SizedBox(height: 8),
              SelectableText(c.text('what')),
              const SizedBox(height: 24),
              const SectionLabel(numeral: 'III', title: 'Signed contract'),
              if (c.fileNames.isEmpty) const Text('Nothing was added yet.'),
              MoneyFiles(me: me, area: 'contracts', id: c.id, names: c.fileNames),
              if (prepares && c.status != 'stopped')
                Align(
                  alignment: Alignment.centerLeft,
                  child: OutlinedButton.icon(onPressed: _uploading ? null : _addFile, icon: const Icon(Icons.upload_file, size: 18), label: Text(_uploading ? 'Uploading...' : 'Add a document')),
                ),
              if (seesPayees(me)) ...[
                const SizedBox(height: 24),
                const SectionLabel(numeral: 'IV', title: 'Supplier'),
                Loaded<JobData?>(
                  source: 'ContractPage',
                  stream: Repository.payee(me.tenantId, c.text('payeeId')),
                  builder: (context, s) => s == null ? const SizedBox.shrink() : PayeeCard(me: me, s: s),
                ),
              ],
            ]);
          },
        ),
      );
}
