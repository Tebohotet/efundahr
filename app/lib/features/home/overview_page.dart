import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/jobs.dart';
import '../../models/models.dart';
import '../../models/status_book.dart';
import '../../widgets/common.dart';
import '../payments/payment_pages.dart';
import '../payroll/emp201_pages.dart';
import '../payroll/payslips.dart';
import '../people/employee_page.dart';
import '../people/next_steps.dart';

/// How many people have each status, and what waits for a check.
class OverviewPage extends StatelessWidget {
  const OverviewPage({super.key, required this.me, this.hr = true, this.payments = false});
  final Member me;

  /// Which parts of the platform are on.
  final bool hr, payments;

  @override
  Widget build(BuildContext context) {
    // Without people and pay, payments are what is left here.
    if (payments && !hr) return CenteredContent(child: ListView(padding: const EdgeInsets.all(20), children: [PaymentsCard(me: me)]));
    if (!me.isAdmin && !me.has(Roles.payroll)) {
      final employee = me.has(Roles.employee) && me.employeeId != null;
      if (employee || me.has(Roles.viewer)) {
        return CenteredContent(
          maxWidth: 900,
          child: ListView(padding: const EdgeInsets.all(20), children: [
            if (payments) PaymentsCard(me: me),
            if (me.has(Roles.viewer)) Emp201Section(me: me, numeral: 'I'),
            if (employee)
              Loaded<Employee?>(
                source: 'OverviewPage',
                stream: Repository.employee(me.tenantId, me.employeeId!),
                builder: (context, e) => e == null ? const SizedBox.shrink() : NextSteps(employee: e, own: true, onOpen: () => EmployeePage.open(context, me, e.id)),
              ),
            if (employee) PayslipsSection(me: me, employeeId: me.employeeId!, numeral: me.has(Roles.viewer) ? 'II' : 'I'),
          ]),
        );
      }
      if (payments) {
        return CenteredContent(
          child: ListView(padding: const EdgeInsets.all(20), children: [
            PaymentsCard(me: me),
            if (me.has(Roles.approver)) const Text('Open "Pay runs" to see which pay runs wait for your approval.'),
          ]),
        );
      }
      if (me.has(Roles.buyer)) return const Message('Open "Tenders" to ask suppliers for a price.');
      return Message(me.has(Roles.approver)
          ? 'Open "Pay runs" to see what waits for your approval.'
          : 'There is nothing for you to do here yet. Ask an administrator which role you need.');
    }
    return Loaded<List<Employee>>(
      source: 'OverviewPage',
      stream: Repository.employees(me.tenantId),
      builder: (context, all) {
        final waiting = all.where((e) => e.waiting && e.status != 'archived').toList();
        return CenteredContent(
          child: ListView(padding: const EdgeInsets.all(20), children: [
            if (payments) PaymentsCard(me: me),
            const SectionLabel(numeral: 'I', title: 'People'),
            Wrap(spacing: 12, runSpacing: 12, children: [
              for (final s in StatusBook.keys('employee'))
                if (s != 'archived')
                  SizedBox(
                    width: 150,
                    child: PaperCard(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('${all.where((e) => e.status == s).length}', style: Theme.of(context).textTheme.headlineMedium),
                        const SizedBox(height: 6),
                        StatusPill('employee', s),
                      ]),
                    ),
                  ),
            ]),
            const SizedBox(height: 28),
            const SectionLabel(numeral: 'II', title: 'Waiting for a check'),
            if (waiting.isEmpty) const Text('Nothing is waiting.'),
            for (final e in waiting)
              AdminMenuCard(
                icon: Icons.hourglass_top,
                title: '${e.name} (${e.number})',
                subtitle: [
                  if (e.checks.containsValue('pending')) '${e.checks.values.where((v) => v == 'pending').length} paper(s)',
                  if (e.bankStatus == 'pending') 'bank details',
                ].join(' and '),
                onTap: () => EmployeePage.open(context, me, e.id),
              ),
            const SizedBox(height: 28),
            Emp201Section(me: me, numeral: 'III', todoOnly: true),
          ]),
        );
      },
    );
  }
}

/// How many payments wait, with the way to them.
class PaymentsCard extends StatelessWidget {
  const PaymentsCard({super.key, required this.me});
  final Member me;

  @override
  Widget build(BuildContext context) => Loaded<List<JobData>>(
        source: 'PaymentsCard',
        stream: Repository.payments(me.tenantId),
        builder: (context, all) {
          int n(String s) => all.where((x) => x.status == s).length;
          return Padding(
            padding: const EdgeInsets.only(bottom: 20),
            child: AdminMenuCard(
              icon: Icons.account_balance_outlined,
              title: 'Payments',
              subtitle: '${n('submitted')} to approve, ${n('approved')} to pay',
              onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => PaymentsPage(me: me))),
            ),
          );
        },
      );
}
