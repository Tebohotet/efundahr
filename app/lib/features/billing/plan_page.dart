import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../data/repository.dart';
import '../../models/billing.dart';
import '../../models/hours.dart';
import '../../models/jobs.dart';
import '../../models/models.dart';
import '../../models/status_book.dart';
import '../../services/hr_api.dart';
import '../../services/save_file.dart';
import '../../widgets/common.dart';

/// What the business uses, what it costs, and its invoices.
class PlanPage extends StatefulWidget {
  const PlanPage({super.key, required this.me});
  final Member me;

  @override
  State<PlanPage> createState() => _PlanPageState();
}

class _PlanPageState extends State<PlanPage> {
  late Future<Map<String, dynamic>> _load = _get();
  Map<String, dynamic> get _ids => {'tenantId': widget.me.tenantId};
  Future<Map<String, dynamic>> _get() => HrApi.call('billingOverview', _ids);
  void _again() => setState(() => _load = _get());

  Future<void> _pay(String invoiceId) async {
    final r = await runChange(context, 'payInvoice', {..._ids, 'invoiceId': invoiceId});
    if (r == null || !mounted) return;
    if (r['url'] == null) {
      say(context, r['demo'] == true ? 'Test system: it is marked as paid.' : 'It was paid already. Thank you.');
      return _again();
    }
    await launchUrl(Uri.parse('${r['url']}'), mode: LaunchMode.externalApplication);
    if (!mounted) return;
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Pay in the other window'),
        content: const Text('Come back here when you are done. An EFT can take a few minutes.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Later')),
          FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('I have paid')),
        ],
      ),
    );
    if (!mounted) return;
    final now = await runChange(context, 'checkInvoice', {..._ids, 'invoiceId': invoiceId});
    if (!mounted || now == null) return;
    say(context, now['status'] == 'paid' ? 'Paid. Thank you!' : 'Not received yet. This page changes by itself when the payment arrives.');
    _again();
  }

  Future<void> _stop(bool stop) async {
    final ok = await confirm(
      context,
      stop ? 'Stop using eFundaHR?' : 'Go on with eFundaHR?',
      stop ? 'Everything works until the end of the month that you paid for. After that everybody can still read and download, and you get no new invoice. Nothing is deleted.' : 'After a pause, a new month starts today, with a new invoice.',
      stop ? 'Stop' : 'Go on',
    );
    if (ok && mounted && await runChange(context, 'setSubscription', {..._ids, 'stop': stop}, done: 'Saved.') != null && mounted) _again();
  }

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Plan and invoices',
        help: 'plan',
        child: FutureBuilder<Map<String, dynamic>>(
          future: _load,
          builder: (context, s) {
            if (s.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
            if (s.hasError) return Message('${s.error}');
            final d = s.data!, b = d['billing'] as Map?;
            final ended = d['suspendedFor'] == 'stopped', next = d['next'] as Map?;
            return ListView(padding: const EdgeInsets.all(20), children: [
              const SectionLabel(numeral: 'I', title: 'Your plan'),
              Align(alignment: Alignment.centerLeft, child: StatusPill('tenant', '${d['status']}')),
              const SizedBox(height: 8),
              if (b == null)
                const Text('Your business has no plan, so you get no invoices from us.')
              else ...[
                if (d['status'] == 'trial' && b['trialEndsOn'] != null) Text('You can try everything until ${b['trialEndsOn']}.'),
                if (ended)
                  const Text('You stopped. Everybody can still read and download.')
                else if (b['stop'] == true)
                  Text('You stop on ${b['nextOn']}. There is no new invoice.')
                else ...[
                  Text('Next invoice on ${b['nextOn']}, as it looks today:'),
                  const SizedBox(height: 8),
                  Facts({
                    for (final l in d['lines'] as List) '${(l as Map)['label']}': rands(l['cents']),
                    d['vat'] == true ? 'Total with VAT' : 'Total': rands(d['totalCents']),
                  }),
                ],
                if (next != null) ...[
                  const SizedBox(height: 8),
                  Text('New prices from ${next['from']}:', style: const TextStyle(fontWeight: FontWeight.w600)),
                  for (final l in Prices.lines(Map<String, dynamic>.from(next))) Text(l),
                ],
                const SizedBox(height: 8),
                const Text('You change which parts you use under Company. The next invoice follows.'),
                const SizedBox(height: 12),
                Align(
                  alignment: Alignment.centerLeft,
                  child: ended || b['stop'] == true
                      ? FilledButton(onPressed: () => _stop(false), child: Text(ended ? 'Start again' : 'Do not stop'))
                      : d['status'] == 'suspended'
                          ? const SizedBox.shrink()
                          : TextButton(onPressed: () => _stop(true), child: const Text('Stop using eFundaHR')),
                ),
              ],
              const SizedBox(height: 24),
              SectionLabel(numeral: 'II', title: 'Invoices', trailing: OutlinedButton(onPressed: () => getStatement(context, widget.me.tenantId), child: const Text('Statement'))),
              Loaded<List<JobData>>(
                source: 'PlanPage',
                stream: Repository.invoices(widget.me.tenantId),
                builder: (context, all) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  if (all.isEmpty) const Text('No invoices yet.'),
                  for (final x in all) InvoiceCard(x: x, tenantId: widget.me.tenantId, onPay: d['online'] == true ? () => _pay(x.id) : null),
                  if (all.any((x) => x.status == 'open') && d['eft'] != null) SelectableText('By EFT: ${d['eft']}. Use the invoice number as the reference. It can take a working day before we see it.'),
                ]),
              ),
            ]);
          },
        ),
      );
}

/// Every invoice and payment in a period, as a PDF. For the business and for eFundaHR staff.
Future<void> getStatement(BuildContext context, String tenantId) async {
  final today = saDate(DateTime.now().millisecondsSinceEpoch);
  final f = await FormDialog.show(
    context,
    FormDialog(
      title: 'Statement',
      intro: 'All invoices and payments in this time, and what is still to pay.',
      fields: const [FieldSpec('from', 'From', required: true, isDate: true), FieldSpec('to', 'Until', required: true, isDate: true)],
      function: 'openStatement',
      data: {'tenantId': tenantId},
      initial: {'from': '${int.parse(today.substring(0, 4)) - 1}-${today.substring(5, 7)}-01', 'to': today},
      action: 'Download',
    ),
  );
  if (f != null && context.mounted) await saveFile(context, f);
}

class InvoiceCard extends StatelessWidget {
  const InvoiceCard({super.key, required this.x, required this.tenantId, this.onPay, this.actions = const []});
  final JobData x;
  final String tenantId;
  final VoidCallback? onPay;

  /// For eFundaHR staff.
  final List<Widget> actions;

  Future<void> _pdf(BuildContext context) async {
    final f = await runChange(context, 'openInvoice', {'tenantId': tenantId, 'invoiceId': x.id});
    if (f != null && context.mounted) await saveFile(context, f);
  }

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: PaperCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Wrap(spacing: 10, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
              Text(rands(x.data['totalCents']), style: Theme.of(context).textTheme.titleMedium),
              StatusPill('invoice', x.status),
            ]),
            Text(invoiceLine(x)),
            Text(x.status == 'open' ? 'Pay before ${x.text('dueOn')}' : x.text('paidOn').isEmpty ? '' : 'Paid on ${x.text('paidOn')}'),
            const SizedBox(height: 8),
            Wrap(spacing: 8, runSpacing: 8, children: [
              if (x.status == 'open' && onPay != null) FilledButton(onPressed: onPay, child: const Text('Pay online')),
              OutlinedButton(onPressed: () => _pdf(context), child: const Text('Download')),
              ...actions,
            ]),
          ]),
        ),
      );
}
