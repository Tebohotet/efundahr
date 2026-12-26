import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/hours.dart';
import '../../models/jobs.dart';
import '../../models/models.dart';
import '../../models/payments.dart';
import '../../models/status_book.dart';
import '../../services/save_file.dart';
import '../../services/uploads.dart';
import '../../widgets/common.dart';
import 'contract_pages.dart';
import 'payee_pages.dart';

/// Invoices of suppliers, and refunds. What waits is on top.
class PaymentsPage extends StatelessWidget {
  const PaymentsPage({super.key, required this.me});
  final Member me;

  static Future<void> edit(BuildContext context, Member me, {JobData? payment, String? payeeId}) async {
    final payees = (await Repository.payees(me.tenantId).first).where((s) => s.status == 'active' || s.id == payment?.text('payeeId')).toList();
    if (!context.mounted) return;
    if (payees.isEmpty) return say(context, 'First add who gets the money, under Suppliers and people.');
    final r = await FormDialog.show(
      context,
      FormDialog(
        title: payment == null ? 'New payment' : 'Change the payment',
        intro: 'This only asks for a payment. Somebody else must approve it.',
        fields: [
          FieldSpec('payeeId', 'Who gets it', options: {for (final s in payees) s.id: '${s.text('name')} (${s.text('number')})'}, required: true),
          const FieldSpec('kind', 'What it is', options: paymentKinds, required: true),
          const FieldSpec('amount', 'Amount in rand, with VAT', required: true, hint: 'Like 1850 or 1850.50'),
          const FieldSpec('reference', 'Invoice number or reference', required: true, hint: 'They see it on their bank statement'),
          const FieldSpec('reason', 'What it is for', required: true, lines: 2),
          const FieldSpec('dueDate', 'Pay before', isDate: true),
        ],
        function: 'savePayment',
        data: {'tenantId': me.tenantId, if (payment != null) 'paymentId': payment.id},
        initial: payment == null ? {'kind': 'supplier', 'payeeId': payeeId} : {...payment.data, 'amount': typed(payment.data['amountCents'])},
      ),
    );
    if (r != null && payment == null && context.mounted) PaymentPage.open(context, me, r['paymentId'] as String);
  }

  Future<void> _file(BuildContext context, [String? again]) async {
    final f = await runChange(context, 'makePaymentFile', {'tenantId': me.tenantId, 'fileId': ?again});
    if (f == null || !context.mounted) return;
    await saveFile(context, f);
    final waiting = f['waiting'] as List;
    if (context.mounted) say(context, '${f['count']} payment(s), ${rands(f['totalCents'])}.${waiting.isEmpty ? '' : ' Not in it, because the bank details are not checked: ${waiting.join(', ')}.'}');
  }

  Widget _row(BuildContext context, JobData x) => AdminMenuCard(
        icon: x.text('kind') == 'refund' ? Icons.undo : Icons.receipt_long_outlined,
        title: '${rands(x.amountCents)} · ${x.text('payeeName')}',
        subtitle: [x.text('number'), x.text('reference'), if (x.text('dueDate').isNotEmpty) 'before ${x.text('dueDate')}', if (x.text('fileId').isNotEmpty) 'in ${x.text('fileId')}'].join(' · '),
        trailing: StatusPill('payment', x.status),
        onTap: () => PaymentPage.open(context, me, x.id),
      );

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Payments',
        help: 'payments',
        child: Loaded<List<JobData>>(
          source: 'PaymentsPage',
          stream: Repository.payments(me.tenantId),
          builder: (context, all) {
            final approve = [for (final x in all) if (x.status == 'submitted') x];
            final toPay = [for (final x in all) if (x.status == 'approved') x];
            final rest = [for (final x in all) if (x.status != 'submitted' && x.status != 'approved') x];
            final free = [for (final x in toPay) if (x.text('fileId').isEmpty) x];
            return ListView(padding: const EdgeInsets.all(20), children: [
              Wrap(spacing: 8, runSpacing: 8, children: [
                if (preparesPayments(me)) FilledButton.icon(onPressed: () => edit(context, me), icon: const Icon(Icons.add, size: 18), label: const Text('New payment')),
                OutlinedButton.icon(
                  onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ContractsPage(me: me))),
                  icon: const Icon(Icons.handshake_outlined, size: 18),
                  label: const Text('Contracts and work'),
                ),
                if (seesPayees(me))
                  OutlinedButton.icon(
                    onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => PayeesPage(me: me))),
                    icon: const Icon(Icons.storefront_outlined, size: 18),
                    label: const Text('Suppliers and people'),
                  ),
              ]),
              const SizedBox(height: 24),
              SectionLabel(numeral: 'I', title: 'Waiting for approval (${approve.length})'),
              if (approve.isEmpty) const Text('Nothing is waiting.'),
              for (final x in approve) _row(context, x),
              const SizedBox(height: 24),
              SectionLabel(numeral: 'II', title: 'To pay (${toPay.length})'),
              if (toPay.isEmpty) const Text('Nothing to pay.'),
              for (final x in toPay) _row(context, x),
              if (makesFiles(me) && free.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: FilledButton.icon(onPressed: () => _file(context), icon: const Icon(Icons.download_outlined, size: 18), label: Text('Make a bank file (${free.length})')),
                  ),
                ),
              const SizedBox(height: 24),
              const SectionLabel(numeral: 'III', title: 'Bank files'),
              Loaded<List<JobData>>(
                source: 'PaymentsPage',
                stream: Repository.paymentFiles(me.tenantId),
                builder: (context, files) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  if (files.isEmpty) const Text('No bank file was made yet.'),
                  for (final f in files) PaymentFileCard(f: f, tenantId: me.tenantId, mayClose: makesFiles(me), onAgain: () => _file(context, f.id)),
                ]),
              ),
              const SizedBox(height: 24),
              const SectionLabel(numeral: 'IV', title: 'Drafts, paid and cancelled'),
              if (rest.isEmpty) const Text('Nothing yet.'),
              for (final x in rest) _row(context, x),
            ]);
          },
        ),
      );
}

/// Our own slip of a payment. For the business and for the supplier.
Future<void> saveSlip(BuildContext context, Map<String, dynamic> ids) async {
  final f = await runChange(context, 'openPaymentSlip', ids);
  if (f != null && context.mounted) await saveFile(context, f);
}

class PaymentFileCard extends StatelessWidget {
  const PaymentFileCard({super.key, required this.f, required this.tenantId, required this.mayClose, required this.onAgain});
  final JobData f;
  final String tenantId;
  final bool mayClose;
  final VoidCallback onAgain;

  Future<void> _close(BuildContext context, bool paid) => FormDialog.show(
        context,
        FormDialog(
          title: paid ? '${f.id} is paid' : '${f.id} was not used',
          intro: paid ? 'Do this after you released the file in your bank, and saw that the money left.' : 'Only when this file was never released in the bank. The payments then wait for a new file. If the bank did pay, people get their money twice.',
          fields: [paid ? const FieldSpec('paidOn', 'Paid on', required: true, isDate: true) : const FieldSpec('reason', 'Reason', required: true)],
          function: 'closePaymentFile',
          data: {'tenantId': tenantId, 'fileId': f.id, 'paid': paid},
          initial: paid ? {'paidOn': saDate(DateTime.now().millisecondsSinceEpoch)} : const {},
        ),
      );

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: PaperCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Wrap(spacing: 10, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
              Text('${f.id} · ${rands(f.data['totalCents'])}', style: Theme.of(context).textTheme.titleMedium),
              switch (f.status) { 'paid' => Pill('Paid ${f.text('paidOn')}', tone: 'sage'), 'unused' => const Pill('Not used'), _ => const Pill('Release it in your bank', tone: 'brass') },
            ]),
            Text('${f.data['count']} payment(s)'),
            if (f.status == 'made' && mayClose)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Wrap(spacing: 8, runSpacing: 8, children: [
                  FilledButton(onPressed: () => _close(context, true), child: const Text('It is paid')),
                  OutlinedButton(onPressed: onAgain, child: const Text('Download again')),
                  TextButton(onPressed: () => _close(context, false), child: const Text('Not used')),
                ]),
              ),
          ]),
        ),
      );
}

/// One payment.
class PaymentPage extends StatefulWidget {
  const PaymentPage({super.key, required this.me, required this.paymentId});
  final Member me;
  final String paymentId;

  static void open(BuildContext context, Member me, String paymentId) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => PaymentPage(me: me, paymentId: paymentId)));

  @override
  State<PaymentPage> createState() => _PaymentPageState();
}

class _PaymentPageState extends State<PaymentPage> {
  bool _uploading = false;
  Member get me => widget.me;
  Map<String, dynamic> get _ids => {'tenantId': me.tenantId, 'paymentId': widget.paymentId};

  Future<void> _addFile() async {
    final f = await uploadFile(context, 'tenants/${me.tenantId}/payments/${widget.paymentId}', 'file', () => setState(() => _uploading = true));
    if (!mounted) return;
    setState(() => _uploading = false);
    if (f != null) await runChange(context, 'addMoneyFile', {'tenantId': me.tenantId, 'area': 'payments', 'id': widget.paymentId, ...f}, done: 'Added.');
  }

  Future<void> _addProof() async {
    final f = await uploadFile(context, 'tenants/${me.tenantId}/payments/${widget.paymentId}', 'proof', () => setState(() => _uploading = true));
    if (!mounted) return;
    setState(() => _uploading = false);
    if (f != null) await runChange(context, 'addPaymentProof', {..._ids, ...f}, done: 'Added.');
  }

  Future<void> _why(String title, String function, String label, Map<String, dynamic> data, String action, [String key = 'reason']) =>
      FormDialog.show(context, FormDialog(title: title, fields: [FieldSpec(key, label, required: true, lines: 2)], function: function, data: {..._ids, ...data}, action: action));

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Payment',
        help: 'payment',
        child: Loaded<JobData?>(
          source: 'PaymentPage',
          stream: Repository.payment(me.tenantId, widget.paymentId),
          builder: (context, x) {
            if (x == null) return const Message('This payment does not exist.');
            final draft = x.status == 'draft', prepares = preparesPayments(me);
            return ListView(padding: const EdgeInsets.all(20), children: [
              Wrap(spacing: 12, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                Text(rands(x.amountCents), style: Theme.of(context).textTheme.headlineMedium),
                StatusPill('payment', x.status),
              ]),
              Text('${x.text('number')} · ${x.text('payeeName')}'),
              const SizedBox(height: 4),
              Text(StatusBook.of('payment', x.status).help),
              for (final w in x.list('warnings')) Padding(padding: const EdgeInsets.only(top: 8), child: Text(w, style: const TextStyle(color: AppColors.red, fontWeight: FontWeight.w600))),
              if (x.text('note').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(x.text('note'), style: const TextStyle(fontWeight: FontWeight.w600))),
              const SizedBox(height: 16),
              Wrap(spacing: 8, runSpacing: 8, children: [
                if (draft && prepares) ...[
                  FilledButton(onPressed: () => runChange(context, 'submitPayment', _ids, done: 'Sent for approval.'), child: const Text('Send for approval')),
                  if (x.text('workId').isEmpty) OutlinedButton(onPressed: () => PaymentsPage.edit(context, me, payment: x), child: const Text('Change')),
                ],
                if (x.status == 'submitted' && approvesPayments(me)) ...[
                  FilledButton(
                    onPressed: () async {
                      if (await confirm(context, 'Approve ${rands(x.amountCents)}?', 'For ${x.text('payeeName')}: ${x.text('reference')}. Did you look at the invoice and the reason?', 'Approve') && context.mounted) {
                        await runChange(context, 'decidePayment', {..._ids, 'approve': true, 'amountCents': x.amountCents}, done: 'Approved.');
                      }
                    },
                    child: const Text('Approve'),
                  ),
                  OutlinedButton(onPressed: () => _why('Send it back', 'decidePayment', 'What must change', {'approve': false, 'amountCents': x.amountCents}, 'Send back', 'note'), child: const Text('Send back')),
                ],
                if (prepares && x.text('fileId').isEmpty && ['draft', 'submitted', 'approved'].contains(x.status))
                  TextButton(onPressed: () => _why('Cancel this payment?', 'cancelPayment', 'Reason', const {}, 'Cancel the payment'), child: const Text('Cancel the payment')),
                if (x.status == 'paid') FilledButton.icon(onPressed: () => saveSlip(context, _ids), icon: const Icon(Icons.download_outlined, size: 18), label: const Text('Payment slip')),
                if (x.status == 'paid' && me.isAdmin)
                  TextButton(onPressed: () => _why('The bank sent it back', 'paymentReturned', 'What the bank wrote', const {}, 'Save'), child: const Text('The bank sent it back')),
              ]),
              const SizedBox(height: 24),
              const SectionLabel(numeral: 'I', title: 'What it is for'),
              Facts({
                'What': paymentKinds[x.data['kind']] ?? '',
                'Reference': x.text('reference'),
                'Reason': x.text('reason'),
                if (x.text('dueDate').isNotEmpty) 'Pay before': x.text('dueDate'),
                if (x.map('source') != null) 'Sent by': sourceApps[x.map('source')!['app']] ?? '',
                if (x.text('fileId').isNotEmpty) 'Bank file': x.text('fileId'),
                if (x.text('paidOn').isNotEmpty) 'Paid on': x.text('paidOn'),
              }),
              const SizedBox(height: 24),
              const SectionLabel(numeral: 'II', title: 'Documents'),
              if (x.fileNames.isEmpty) const Text('No invoice or proof yet.'),
              MoneyFiles(me: me, area: 'payments', id: x.id, names: x.fileNames),
              if (draft && prepares)
                Align(
                  alignment: Alignment.centerLeft,
                  child: OutlinedButton.icon(onPressed: _uploading ? null : _addFile, icon: const Icon(Icons.upload_file, size: 18), label: Text(_uploading ? 'Uploading...' : 'Add a document')),
                ),
              if (x.status == 'paid') ...[
                const SizedBox(height: 24),
                const SectionLabel(numeral: 'III', title: 'Proof of the bank'),
                const Text('Add the proof of payment that your bank gives. A supplier with a login can open it.'),
                const SizedBox(height: 8),
                for (final (i, n) in x.proofNames.indexed)
                  AdminMenuCard(icon: Icons.visibility_outlined, title: n, subtitle: 'Open', onTap: () => openFrom(context, me.email, n, 'openPaymentSlip', {..._ids, 'proof': i})),
                if (makesFiles(me))
                  Align(
                    alignment: Alignment.centerLeft,
                    child: OutlinedButton.icon(onPressed: _uploading ? null : _addProof, icon: const Icon(Icons.upload_file, size: 18), label: Text(_uploading ? 'Uploading...' : 'Add the proof')),
                  ),
              ],
              if (x.text('contractId').isNotEmpty) ...[
                const SizedBox(height: 24),
                SectionLabel(numeral: x.status == 'paid' ? 'IV' : 'III', title: 'Contract'),
                AdminMenuCard(icon: Icons.handshake_outlined, title: x.text('contract'), subtitle: 'What was agreed, and the work', onTap: () => ContractPage.open(context, me, x.text('contractId'))),
              ],
              if (seesPayees(me)) ...[
                const SizedBox(height: 24),
                SectionLabel(numeral: ['III', 'IV', 'V'][(x.status == 'paid' ? 1 : 0) + (x.text('contractId').isNotEmpty ? 1 : 0)], title: 'Who gets it'),
                Loaded<JobData?>(
                  source: 'PaymentPage',
                  stream: Repository.payee(me.tenantId, x.text('payeeId')),
                  builder: (context, s) => s == null ? const SizedBox.shrink() : PayeeCard(me: me, s: s),
                ),
              ],
            ]);
          },
        ),
      );
}
