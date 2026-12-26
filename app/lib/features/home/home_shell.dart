import 'package:efunda_core/efunda_core.dart';
import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/jobs.dart';
import '../../models/models.dart';
import '../../widgets/account_menu.dart';
import '../../widgets/common.dart';
import '../company/company_page.dart';
import '../connections/connections_page.dart';
import '../hours/my_hours_page.dart';
import '../jobs/job_pages.dart';
import '../payroll/pay_runs_page.dart';
import '../people/employee_page.dart';
import '../people/employees_page.dart';
import '../team/audit_page.dart';
import '../team/team_page.dart';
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
      builder: (context, tenant) => AppFrame(
        subtitle: '${tenant?.name ?? 'eFundaHR'} · ${Roles.describe(me.roles)}',
        banner: tenant?.status == 'suspended'
            ? Container(
                width: double.infinity,
                color: AppColors.red,
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                child: const Text(
                  'This business is suspended: you can look, but not change anything.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Colors.white),
                ),
              )
            : null,
        actions: [
          AccountMenu(name: me.displayName, items: [
            if (me.isAdmin) ...[
              ProfileMenuItem(label: 'Activity log', icon: Icons.history, onTap: () => open(AuditPage(tenantId: me.tenantId))),
              ProfileMenuItem(label: 'Connected apps', icon: Icons.hub_outlined, onTap: () => open(ConnectionsPage(tenantId: me.tenantId))),
            ],
            ProfileMenuItem(label: jobsLabel(me), icon: Icons.work_outline, onTap: () => open(JobsPage(me: me))),
            ProfileMenuItem(label: 'My applications', icon: Icons.assignment_ind_outlined, onTap: () => Navigator.of(context).pushNamed('/applications')),
            ProfileMenuItem(label: 'Chat', icon: Icons.chat_bubble_outline, onTap: () => Navigator.of(context).pushNamed('/chat')),
            if (onSwitch != null) ProfileMenuItem(label: 'Switch business', icon: Icons.swap_horiz, onTap: onSwitch!),
          ]),
        ],
        tabs: [
          FrameTab(label: 'Overview', help: 'overview', icon: Icons.dashboard_outlined, selectedIcon: Icons.dashboard, page: OverviewPage(me: me)),
          if (me.isAdmin || me.has(Roles.payroll)) FrameTab(label: 'People', help: 'people', icon: Icons.badge_outlined, selectedIcon: Icons.badge, page: EmployeesPage(me: me)),
          if (me.isAdmin || me.has(Roles.payroll) || me.has(Roles.approver))
            FrameTab(label: 'Pay runs', help: 'payRuns', icon: Icons.payments_outlined, selectedIcon: Icons.payments, page: PayRunsPage(me: me)),
          if (me.employeeId != null && me.has(Roles.employee))
            FrameTab(label: 'My record', help: 'myRecord', icon: Icons.person_outline, selectedIcon: Icons.person, page: EmployeeView(me: me, employeeId: me.employeeId!)),
          if (me.employeeId != null && me.has(Roles.employee))
            FrameTab(label: 'Hours', help: 'myHours', icon: Icons.schedule_outlined, selectedIcon: Icons.schedule, page: MyHoursPage(me: me)),
          if (me.isAdmin) ...[
            FrameTab(label: 'Access', help: 'access', icon: Icons.key_outlined, selectedIcon: Icons.key, page: TeamPage(me: me)),
            FrameTab(label: 'Company', help: 'company', icon: Icons.business_outlined, selectedIcon: Icons.business, page: CompanyPage(tenantId: me.tenantId)),
          ],
        ],
      ),
    );
  }
}
