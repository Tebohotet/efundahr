import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/models.dart';
import '../../models/status_book.dart';
import '../../widgets/common.dart';
import '../hours/hours_page.dart';
import 'emp201_pages.dart';
import 'pay_run_page.dart';

/// All pay runs, the newest first.
class PayRunsPage extends StatelessWidget {
  const PayRunsPage({super.key, required this.me});
  final Member me;

  static String _day(DateTime d) => d.toIso8601String().substring(0, 10);

  Future<void> _add(BuildContext context) async {
    final now = DateTime.now();
    // Dates in UTC, so that no clock change can move them a day.
    final last = DateTime.utc(now.year, now.month + 1, 0);
    final r = await FormDialog.show(
      context,
      FormDialog(
        title: 'New pay run',
        intro: 'Everybody with this pay frequency is added. The dates are for this month; change them when needed.',
        fields: const [
          FieldSpec('frequency', 'How often', options: payFrequencies, required: true),
          FieldSpec('periodStart', 'First day', required: true, isDate: true),
          FieldSpec('periodEnd', 'Last day', required: true, isDate: true),
          FieldSpec('payDate', 'Pay date', required: true, isDate: true),
        ],
        function: 'createPayRun',
        data: {'tenantId': me.tenantId},
        initial: {'frequency': 'monthly', 'periodStart': _day(DateTime.utc(now.year, now.month)), 'periodEnd': _day(last), 'payDate': _day(last)},
        action: 'Start',
      ),
    );
    if (r != null && context.mounted) PayRunPage.open(context, me, r['runId'] as String);
  }

  @override
  Widget build(BuildContext context) => Loaded<List<PayRun>>(
        source: 'PayRunsPage',
        stream: Repository.payRuns(me.tenantId),
        builder: (context, runs) => CenteredContent(
          child: ListView(padding: const EdgeInsets.all(20), children: [
            AdminMenuCard(icon: Icons.schedule, title: 'Hours', subtitle: 'Shifts, clocked time and approval', onTap: () => HoursPage.open(context, me)),
            AdminMenuCard(
              icon: Icons.account_balance_outlined,
              title: 'SARS',
              subtitle: 'The monthly declaration of PAYE, SDL and UIF (EMP201)',
              onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => Emp201ListPage(me: me))),
            ),
            const SizedBox(height: 20),
            SectionLabel(
              numeral: 'I',
              title: 'Pay runs',
              trailing: me.isAdmin || me.has(Roles.payroll) ? FilledButton.icon(onPressed: () => _add(context), icon: const Icon(Icons.add, size: 18), label: const Text('New')) : null,
            ),
            if (runs.isEmpty) const Padding(padding: EdgeInsets.only(top: 12), child: Text('No pay runs yet.')),
            for (final r in runs)
              AdminMenuCard(
                icon: Icons.payments_outlined,
                title: '${r.text('number')} · ${r.period}',
                subtitle: '${payFrequencies[r.text('frequency')] ?? ''} · ${r.total('people')} people · ${rands(r.total('netCents'))} net',
                trailing: StatusPill('payRun', r.status),
                onTap: () => PayRunPage.open(context, me, r.id),
              ),
          ]),
        ),
      );
}
