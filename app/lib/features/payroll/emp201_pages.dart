import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/models.dart';
import '../../models/status_book.dart';
import '../../widgets/common.dart';
import 'pay_run_page.dart';

String _today() => DateTime.now().toIso8601String().substring(0, 10);

/// The monthly declarations to SARS, the newest first. With [todoOnly], only what still needs work, and nothing when
/// everything is done.
class Emp201Section extends StatelessWidget {
  const Emp201Section({super.key, required this.me, required this.numeral, this.todoOnly = false});
  final Member me;
  final String numeral;
  final bool todoOnly;

  @override
  Widget build(BuildContext context) => Loaded<List<Emp201>>(
        source: 'Emp201Section',
        stream: Repository.emp201(me.tenantId),
        builder: (context, docs) {
          final today = _today();
          final months = [for (final d in emp201Months(docs, today)) if (!todoOnly || (d.status != 'paid' && d.month.compareTo(today.substring(0, 7)) < 0)) d];
          if (months.isEmpty && todoOnly) return const SizedBox.shrink();
          return Padding(
            padding: const EdgeInsets.only(bottom: 28),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              SectionLabel(numeral: numeral, title: todoOnly ? 'SARS: still to do' : 'Monthly declarations to SARS (EMP201)'),
              if (months.isEmpty) const Text('Nothing yet. A month appears here when its first pay run is approved.'),
              for (final d in months)
                AdminMenuCard(
                  icon: d.late(today) ? Icons.error_outline : Icons.account_balance_outlined,
                  title: d.title,
                  subtitle: [
                    d.runs.isEmpty ? 'No pay: declare zero' : '${rands(d.toPay)} to pay',
                    if (d.dueDate.isNotEmpty && d.status != 'paid') d.late(today) ? 'was due on ${d.dueDate}' : 'due on ${d.dueDate}',
                  ].join(' · '),
                  trailing: StatusPill('emp201', d.status),
                  onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => Emp201Page(me: me, month: d.month))),
                ),
            ]),
          );
        },
      );
}

/// All months on a page of their own.
class Emp201ListPage extends StatelessWidget {
  const Emp201ListPage({super.key, required this.me});
  final Member me;

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'SARS',
        help: 'sars',
        child: ListView(padding: const EdgeInsets.all(20), children: [Emp201Section(me: me, numeral: 'I')]),
      );
}

/// One month: the figures in the order of the form on eFiling, and the steps after it.
class Emp201Page extends StatelessWidget {
  const Emp201Page({super.key, required this.me, required this.month});
  final Member me;
  final String month;

  Future<void> _declare(BuildContext context, Emp201 d, {required bool knowsBefore}) async {
    final r = await FormDialog.show(
      context,
      FormDialog(
        title: 'Sent on eFiling',
        intro: 'First fill in and send the EMP201 on eFiling. Leave the incentive (ETI) empty when you do not claim it.',
        fields: [
          const FieldSpec('etiCalculated', 'ETI calculated for this month'),
          if (!knowsBefore) const FieldSpec('etiBroughtForward', 'ETI brought forward', hint: 'From the EMP201 of the month before'),
          const FieldSpec('etiUsed', 'ETI utilised', hint: 'Empty = as much as possible. Type 0 when the business still owes SARS returns or money.'),
          const FieldSpec('reference', 'Payment reference number (PRN)'),
        ],
        function: 'declareEmp201',
        data: {'tenantId': me.tenantId, 'month': month, 'version': d.version},
        initial: {'etiCalculated': typed(d.eti['calculatedCents']), 'etiBroughtForward': typed(d.eti['broughtForwardCents']), 'reference': d.text('reference')},
        action: 'It was sent',
      ),
    );
    if (r != null && context.mounted) {
      say(context, r['status'] == 'paid' ? 'Saved. There is nothing to pay.' : 'Saved. Pay ${rands(r['payableCents'])} to SARS, less what was paid before.');
    }
  }

  Future<void> _paid(BuildContext context, Emp201 d) => FormDialog.show(
        context,
        FormDialog(
          title: 'SARS was paid',
          intro: '${rands(d.toPay)} for ${d.title}. eFundaHR does not send the money.',
          fields: const [FieldSpec('paidOn', 'Paid on', required: true, isDate: true)],
          function: 'payEmp201',
          data: {'tenantId': me.tenantId, 'month': month, 'version': d.version},
          initial: {'paidOn': _today()},
        ),
      );

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'EMP201',
        help: 'emp201',
        child: Loaded<Tenant?>(
          source: 'Emp201Page',
          stream: Repository.tenant(me.tenantId),
          builder: (context, tenant) => Loaded<List<Emp201>>(
            source: 'Emp201Page',
            stream: Repository.emp201(me.tenantId),
            builder: (context, docs) {
              final d = docs.where((x) => x.month == month).firstOrNull ?? Emp201.none(month);
              final knowsBefore = month.endsWith('-03') || month.endsWith('-09') || docs.any((x) => x.month == monthBefore(month));
              final works = me.isAdmin || me.has(Roles.payroll);
              return ListView(padding: const EdgeInsets.all(20), children: [
                Wrap(spacing: 12, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  Text(d.title, style: Theme.of(context).textTheme.headlineMedium),
                  StatusPill('emp201', d.status),
                ]),
                const SizedBox(height: 4),
                Text(StatusBook.of('emp201', d.status).help),
                const SizedBox(height: 12),
                if (works)
                  Wrap(spacing: 8, runSpacing: 8, children: [
                    if (d.status == 'declared') FilledButton(onPressed: () => _paid(context, d), child: const Text('SARS was paid')),
                    if (d.status == 'open' || d.status == 'changed')
                      FilledButton(onPressed: () => _declare(context, d, knowsBefore: knowsBefore), child: const Text('I sent it on eFiling'))
                    else
                      OutlinedButton(onPressed: () => _declare(context, d, knowsBefore: knowsBefore), child: const Text('Correct it')),
                  ]),
                const SizedBox(height: 28),
                Emp201View(d),
                const SizedBox(height: 28),
                const SectionLabel(numeral: 'II', title: 'Details'),
                Facts({
                  'Due on': d.dueDate.isEmpty ? 'The 7th of the next month, or the last business day before it' : d.dueDate,
                  'PAYE reference': tenant?.field('payeRef') ?? '',
                  'SDL reference': tenant?.sdlLiable == false ? 'The business does not pay it' : tenant?.field('sdlRef') ?? '',
                  'UIF reference': tenant?.field('uifRef') ?? '',
                  'Payment reference (PRN)': d.text('reference'),
                  if (d.text('paidOn').isNotEmpty) 'Last paid on': d.text('paidOn'),
                  'Pay runs': d.runs.isEmpty ? 'None' : d.runs.map((r) => '${r['number']}').join(', '),
                }),
              ]);
            },
          ),
        ),
      );
}

/// The three blocks of the EMP201, with the names SARS uses.
class Emp201View extends StatelessWidget {
  const Emp201View(this.d, {super.key});
  final Emp201 d;

  @override
  Widget build(BuildContext context) {
    Widget title(String t) => Padding(padding: const EdgeInsets.only(top: 12, bottom: 4), child: Text(t, style: Theme.of(context).textTheme.titleMedium));
    const row = PayLineFigures.row;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const SectionLabel(numeral: 'I', title: 'Type this on eFiling'),
      title('Payroll tax calculation'),
      row('PAYE Liability', d.cents('payeCents')),
      row('SDL Liability', d.cents('sdlCents')),
      row('UIF Liability', d.cents('uifCents')),
      row('Payroll Liability', d.cents('liabilityCents'), bold: true),
      title('ETI calculation'),
      row('ETI Brought Forward', d.eti['broughtForwardCents']),
      row('ETI Calculated', d.eti['calculatedCents']),
      row('ETI Utilised', d.eti['usedCents']),
      row('ETI Carry Forward', d.eti['carryForwardCents']),
      title('Total payable'),
      row('PAYE Payable', d.cents('payablePayeCents')),
      row('SDL Payable', d.cents('sdlCents')),
      row('UIF Payable', d.cents('uifCents')),
      row('Total Payable', d.cents('payableCents'), bold: true),
      if (d.cents('paidCents') > 0) ...[
        const Divider(),
        row('Paid to SARS so far', d.cents('paidCents')),
        row(d.toPay < 0 ? 'Paid too much' : 'Still to pay', d.toPay.abs(), bold: true),
      ],
    ]);
  }
}
