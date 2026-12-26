import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/models.dart';
import '../../services/save_file.dart';
import '../../widgets/common.dart';
import 'pay_run_page.dart';

/// What happened when the tax of the year was settled, in words.
String settlementText(Map<String, dynamic> s) {
  final tooMuch = (s['tooMuchCents'] as num? ?? 0) > 0;
  return 'The tax of the year was settled: ${rands(s['yearTaxCents'])} for the time worked here, of which ${rands(s['beforeCents'])} was already deducted.'
      '${tooMuch ? ' ${rands(s['tooMuchCents'])} too much was deducted. SARS pays it back after the tax return.' : ''}';
}

/// The payslips of one person and the totals per tax year. For the person, administrators and payroll.
class PayslipsSection extends StatelessWidget {
  const PayslipsSection({super.key, required this.me, required this.employeeId, required this.numeral});
  final Member me;
  final String employeeId;
  final String numeral;

  Future<void> _earlier(BuildContext context, YearTotals? y) {
    final o = y?.opening;
    return FormDialog.show(
      context,
      FormDialog(
        title: 'Earlier pay this tax year',
        intro: 'Pay since 1 March from before you used eFundaHR. Take it from the last payslip. Without it, the tax cannot be settled in February or when someone leaves. Empty everything to remove it.',
        fields: const [
          FieldSpec('months', 'Number of months', hint: 'Like 9 or 4.5. Count unpaid months too.'),
          FieldSpec('gross', 'Gross pay'),
          FieldSpec('taxable', 'Taxable pay', hint: 'After retirement contributions, bonus included'),
          FieldSpec('once', 'Of which bonus or leave paid out'),
          FieldSpec('paye', 'PAYE deducted'),
          FieldSpec('uif', 'UIF deducted'),
          FieldSpec('medicalCredit', 'Medical tax credit used', hint: 'All months together'),
        ],
        function: 'saveEarlierPay',
        data: {'tenantId': me.tenantId, 'employeeId': employeeId},
        initial: o == null
            ? const {}
            : {
                // YEAR_UNITS in functions/src/payroll/tax.ts
                'months': plain(((o['units'] as num) / 74412000 * 1200).round() / 100),
                'gross': typed(o['grossCents']), 'taxable': typed(YearTotals.taxable(o)), 'once': typed(o['onceBalanceCents']),
                'paye': typed(o['payeCents']), 'uif': typed(o['uifCents']), 'medicalCredit': typed(o['medicalCreditCents']),
              },
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        SectionLabel(numeral: numeral, title: 'Payslips'),
        Loaded<List<Payslip>>(
          source: 'PayslipsSection',
          stream: Repository.payslips(me.tenantId, employeeId),
          builder: (context, slips) => slips.isEmpty
              ? const Text('No payslips yet. They appear here when a pay run is approved.')
              : Column(children: [
                  for (final s in slips)
                    AdminMenuCard(
                      icon: Icons.receipt_long_outlined,
                      title: s.period,
                      subtitle: 'Pay date ${s.text('payDate')} · ${s.text('runNumber')}',
                      trailing: Text(rands(s.cents('netCents')), style: const TextStyle(fontWeight: FontWeight.w600)),
                      onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => PayslipPage(me: me, slip: s))),
                    ),
                ]),
        ),
        Loaded<List<YearTotals>>(
          source: 'PayslipsSection',
          stream: Repository.yearTotals(me.tenantId, employeeId),
          builder: (context, years) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            for (final y in years) ...[
              const SizedBox(height: 20),
              Text('Tax year ${y.taxYear}', style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: 6),
              Facts({
                'Gross pay': rands(y.total['grossCents']),
                'Taxable pay': rands(YearTotals.taxable(y.total)),
                'PAYE': rands(y.total['payeCents']),
                'UIF': rands(y.total['uifCents']),
                if (y.opening != null) 'Earlier pay': 'Included: ${rands(y.opening!['grossCents'])}',
                if (y.settledIn != null) 'Tax settled': 'Yes, in ${y.settledIn}',
              }),
            ],
            if (me.isAdmin && years.firstOrNull?.settledIn == null)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: OutlinedButton(onPressed: () => _earlier(context, years.firstOrNull), child: const Text('Earlier pay this tax year')),
              ),
          ]),
        ),
      ]);
}

/// One payslip on a page of its own, with the PDF.
class PayslipPage extends StatefulWidget {
  const PayslipPage({super.key, required this.me, required this.slip});
  final Member me;
  final Payslip slip;

  @override
  State<PayslipPage> createState() => _PayslipPageState();
}

class _PayslipPageState extends State<PayslipPage> {
  bool _busy = false;

  Future<void> _pdf() async {
    setState(() => _busy = true);
    final f = await runChange(context, 'openPayslip', {'tenantId': widget.me.tenantId, 'payslipId': widget.slip.id});
    if (f != null && mounted) await saveFile(context, f);
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Payslip',
        help: 'payslip',
        child: CenteredContent(
          maxWidth: 640,
          child: ListView(padding: const EdgeInsets.all(20), children: [
            PayslipView(widget.slip),
            const SizedBox(height: 20),
            FilledButton.icon(onPressed: _busy ? null : _pdf, icon: const Icon(Icons.download_outlined, size: 18), label: Text(_busy ? 'Making the PDF...' : 'Download PDF')),
          ]),
        ),
      );
}

/// The figures, in the same order as on the PDF.
class PayslipView extends StatelessWidget {
  const PayslipView(this.slip, {super.key});
  final Payslip slip;

  @override
  Widget build(BuildContext context) {
    final s = slip;
    final year = Map<String, dynamic>.from(s.data['year'] as Map? ?? const {});
    Widget title(String t) => Padding(padding: const EdgeInsets.only(top: 20, bottom: 4), child: Text(t, style: Theme.of(context).textTheme.titleMedium));
    const row = PayLineFigures.row;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text(s.text('name'), style: Theme.of(context).textTheme.headlineSmall),
      const SizedBox(height: 8),
      Facts({
        'Employer': s.employer,
        'Employee number': s.text('employeeNumber'),
        'Occupation': s.text('occupation'),
        'Pay period': s.period,
        'Pay date': s.text('payDate'),
        s.data['payType'] == 'hourly' ? 'Rate per hour' : 'Value of an hour': rands(s.cents('rateCents')),
      }),
      title('Pay'),
      for (final e in s.lines('earnings')) row('${e['label']}', e['cents']),
      for (final h in s.lines('hours'))
        Text('${h['label']}: ${plain(h['hours'])} hours at ${rands(h['rateCents'])}', style: Theme.of(context).textTheme.bodySmall),
      const Divider(),
      row('Gross pay', s.cents('grossCents'), bold: true),
      title('Deductions'),
      for (final d in s.lines('deductions')) row('${d['label']}', d['cents']),
      const Divider(),
      row('Total deductions', s.cents('deductionsCents'), bold: true),
      if (s.cents('costsPaidBackCents') > 0) row('Costs paid back (not pay, not taxed)', s.cents('costsPaidBackCents')),
      const SizedBox(height: 12),
      Container(
        color: AppColors.stoneDark,
        padding: const EdgeInsets.all(14),
        child: DefaultTextStyle.merge(style: const TextStyle(color: Colors.white, fontSize: 17), child: row('Paid to you', s.cents('netCents'), bold: true)),
      ),
      if (s.lines('employerPays').isNotEmpty) title('Paid by your employer on top'),
      for (final e in s.lines('employerPays')) row('${e['label']}', e['cents']),
      title('Tax year ${s.text('taxYear')} so far'),
      row('Gross pay', year['grossCents']),
      row('Taxable pay', year['taxableCents']),
      row('PAYE', year['payeCents']),
      row('UIF', year['uifCents']),
      if (s.settlement != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(settlementText(s.settlement!))),
    ]);
  }
}
