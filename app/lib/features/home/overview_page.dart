import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/models.dart';
import '../../models/status_book.dart';
import '../../widgets/common.dart';
import '../payroll/emp201_pages.dart';
import '../payroll/payslips.dart';
import '../people/employee_page.dart';
import '../people/next_steps.dart';

/// How many people have each status, and what waits for a check.
class OverviewPage extends StatelessWidget {
  const OverviewPage({super.key, required this.me});
  final Member me;

  @override
  Widget build(BuildContext context) {
    if (!me.isAdmin && !me.has(Roles.payroll)) {
      final employee = me.has(Roles.employee) && me.employeeId != null;
      if (employee || me.has(Roles.viewer)) {
        return CenteredContent(
          maxWidth: 900,
          child: ListView(padding: const EdgeInsets.all(20), children: [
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
