import 'package:efunda_core/efunda_core.dart';
import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/billing.dart';
import '../../models/hours.dart';
import '../../models/jobs.dart';
import '../../models/models.dart';
import '../../models/payments.dart';
import '../../models/tenders.dart';
import '../../models/transport.dart';
import '../../widgets/account_menu.dart';
import '../../widgets/common.dart';
import '../billing/plan_page.dart';
import '../company/company_page.dart';
import '../connections/connections_page.dart';
import '../hours/my_hours_page.dart';
import '../jobs/job_pages.dart';
import '../payments/payment_pages.dart';
import '../payroll/pay_runs_page.dart';
import '../people/employee_page.dart';
import '../people/employees_page.dart';
import '../team/audit_page.dart';
import '../team/team_page.dart';
import '../tenders/tender_pages.dart';
import '../transport/fleet_pages.dart';
import '../transport/transport_page.dart';
import 'overview_page.dart';

/// One business in the CatholicSA frame, with the pages this person's roles allow.
class HomeShell extends StatelessWidget {
  const HomeShell({super.key, required this.me, this.onSwitch});

  final Member me;
  final VoidCallback? onSwitch;

  @override
  Widget build(BuildContext context) {
    void open(Widget page) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => page));
    return Loaded<Tenant?>(
      source: 'HomeShell',
      stream: Repository.tenant(me.tenantId),
      builder: (context, tenant) {
        final modules = tenant?.modules ?? const ['hr'];
        final hr = modules.contains('hr'), tenders = modules.contains('procurement');
        final runs = tenders && runsTenders(me);
        final pays = modules.contains('payments') && seesPayments(me);
        final notice = tenant?.notice(saDate(DateTime.now().millisecondsSinceEpoch), admin: me.isAdmin);
        return AppFrame(
        subtitle: '${tenant?.name ?? 'eFundaHR'} · ${Roles.describe(me.roles)}',
        banner: notice == null
            ? null
            : Container(
                width: double.infinity,
                color: AppColors.red,
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                child: Text(notice, textAlign: TextAlign.center, style: const TextStyle(color: Colors.white)),
              ),
        actions: [
          AccountMenu(name: me.displayName, items: [
            if (me.isAdmin) ...[
              ProfileMenuItem(label: 'Plan and invoices', icon: Icons.receipt_long_outlined, onTap: () => open(PlanPage(me: me))),
              ProfileMenuItem(label: 'Activity log', icon: Icons.history, onTap: () => open(AuditPage(tenantId: me.tenantId))),
              ProfileMenuItem(label: 'Connected apps', icon: Icons.hub_outlined, onTap: () => open(ConnectionsPage(tenantId: me.tenantId))),
            ],
            if (hr) ProfileMenuItem(label: jobsLabel(me), icon: Icons.work_outline, onTap: () => open(JobsPage(me: me))),
            if (tenders && !runs) ProfileMenuItem(label: 'Tender panels', icon: Icons.gavel, onTap: () => open(TendersPage(me: me))),
            if (pays) ProfileMenuItem(label: 'Payments', icon: Icons.account_balance_outlined, onTap: () => open(PaymentsPage(me: me))),
            if (modules.contains('transport') && seesTransport(me)) ProfileMenuItem(label: 'Transport', icon: Icons.airport_shuttle_outlined, onTap: () => open(plansTrips(me) ? TransportPage(me: me) : FleetPage(me: me))),
            if (modules.contains('transport') && me.has(Roles.employee)) ProfileMenuItem(label: 'My trips as driver', icon: Icons.airport_shuttle, onTap: () => Navigator.of(context).pushNamed('/trips')),
            ProfileMenuItem(label: 'My applications', icon: Icons.assignment_ind_outlined, onTap: () => Navigator.of(context).pushNamed('/applications')),
            ProfileMenuItem(label: 'My bids', icon: Icons.request_quote_outlined, onTap: () => Navigator.of(context).pushNamed('/bids')),
            ProfileMenuItem(label: 'Open jobs and tenders', icon: Icons.travel_explore, onTap: () => Navigator.of(context).pushNamed('/jobs')),
            ProfileMenuItem(label: 'Chat', icon: Icons.chat_bubble_outline, onTap: () => Navigator.of(context).pushNamed('/chat')),
            if (onSwitch != null) ProfileMenuItem(label: 'Switch business', icon: Icons.swap_horiz, onTap: onSwitch!),
          ]),
        ],
        tabs: [
          // Without people and pay, tenders are the first page.
          if (hr || !runs) FrameTab(label: 'Overview', help: 'overview', icon: Icons.dashboard_outlined, selectedIcon: Icons.dashboard, page: OverviewPage(me: me, hr: hr, payments: pays)),
          if (hr && (me.isAdmin || me.has(Roles.payroll))) FrameTab(label: 'People', help: 'people', icon: Icons.badge_outlined, selectedIcon: Icons.badge, page: EmployeesPage(me: me)),
          if (hr && (me.isAdmin || me.has(Roles.payroll) || me.has(Roles.approver)))
            FrameTab(label: 'Pay runs', help: 'payRuns', icon: Icons.payments_outlined, selectedIcon: Icons.payments, page: PayRunsPage(me: me)),
          if (runs) FrameTab(label: 'Tenders', help: 'tenders', icon: Icons.gavel_outlined, selectedIcon: Icons.gavel, page: TendersView(me: me)),
          if (me.employeeId != null && me.has(Roles.employee))
            FrameTab(label: 'My record', help: 'myRecord', icon: Icons.person_outline, selectedIcon: Icons.person, page: EmployeeView(me: me, employeeId: me.employeeId!)),
          if (me.employeeId != null && me.has(Roles.employee))
            FrameTab(label: 'Hours', help: 'myHours', icon: Icons.schedule_outlined, selectedIcon: Icons.schedule, page: MyHoursPage(me: me, transport: modules.contains('transport'))),
          if (me.isAdmin) ...[
            FrameTab(label: 'Access', help: 'access', icon: Icons.key_outlined, selectedIcon: Icons.key, page: TeamPage(me: me)),
            FrameTab(label: 'Company', help: 'company', icon: Icons.business_outlined, selectedIcon: Icons.business, page: CompanyPage(tenantId: me.tenantId)),
          ],
        ],
      );
      },
    );
  }
}
