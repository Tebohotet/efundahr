import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/jobs.dart';
import '../../models/models.dart';
import '../../models/status_book.dart';
import '../../widgets/common.dart';
import '../jobs/job_pages.dart';
import '../payments/payment_pages.dart';
import '../payroll/emp201_pages.dart';
import '../payroll/payslips.dart';
import '../people/employee_page.dart';
import '../people/next_steps.dart';
import '../tenders/quote_pages.dart';
import '../tenders/tender_pages.dart';

/// How many people have each status, and what waits for a check.
class OverviewPage extends StatelessWidget {
  const OverviewPage({super.key, required this.me, this.hr = true, this.payments = false, this.tenders = false});
  final Member me;

  /// Which parts of the platform are on.
  final bool hr, payments, tenders;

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
            if (me.isAdmin) ...[
              const SectionLabel(numeral: 'I', title: 'What do you want to do?'),
              StartCards(me: me, tenders: tenders),
              const SizedBox(height: 28),
            ],
            if (payments) PaymentsCard(me: me),
            SectionLabel(numeral: me.isAdmin ? 'II' : 'I', title: 'People'),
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
            SectionLabel(numeral: me.isAdmin ? 'III' : 'II', title: 'Waiting for a check'),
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
            Emp201Section(me: me, numeral: me.isAdmin ? 'IV' : 'III', todoOnly: true),
          ]),
        );
      },
    );
  }
}

/// What an administrator starts most often. Each card opens the form straight away.
class StartCards extends StatelessWidget {
  const StartCards({super.key, required this.me, required this.tenders});
  final Member me;

  /// Is the part Tenders on?
  final bool tenders;

  @override
  Widget build(BuildContext context) {
    void open(Widget page) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => page));
    return Column(children: [
      AdminMenuCard(icon: Icons.work_outline, title: 'Advertise a job', subtitle: 'Fill it in, read it again, then publish it', onTap: () => JobsPage.edit(context, me)),
      if (tenders) ...[
        AdminMenuCard(
          icon: Icons.gavel,
          title: 'Post a tender',
          subtitle: 'Something big: any supplier can send a price',
          onTap: () async {
            final r = await editTender(context, me);
            if (r != null && context.mounted) open(TenderPage(me: me, tenderId: r['tenderId'] as String));
          },
        ),
        AdminMenuCard(icon: Icons.request_quote_outlined, title: 'Ask for quick quotes', subtitle: 'Something small: ask a few suppliers, on WhatsApp', onTap: () => open(QuotesPage(me: me))),
      ] else
        AdminMenuCard(icon: Icons.gavel, title: 'Post a tender', subtitle: 'Tenders are off for your business. Switch them on under Company, Parts you use', onTap: () => AppFrame.open('company')),
    ]);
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
