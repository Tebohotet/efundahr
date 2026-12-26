import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/billing.dart';
import '../../models/hours.dart';
import '../../models/models.dart';
import '../../models/payments.dart';
import '../../models/tenders.dart';
import '../../widgets/account_menu.dart';
import '../../widgets/common.dart';
import '../company/company_page.dart';
import '../hours/my_hours_page.dart';
import '../payroll/pay_runs_page.dart';
import '../people/employee_page.dart';
import '../people/employees_page.dart';
import '../team/team_page.dart';
import '../tenders/tender_pages.dart';
import 'overview_page.dart';
import 'places.dart';

/// One business in the CatholicSA frame, with the pages this person's roles allow.
class HomeShell extends StatelessWidget {
  const HomeShell({super.key, required this.me, this.onSwitch});

  final Member me;
  final VoidCallback? onSwitch;

  @override
  Widget build(BuildContext context) {
    return Loaded<Tenant?>(
      source: 'HomeShell',
      stream: Repository.tenant(me.tenantId),
      builder: (context, tenant) {
        final modules = tenant?.modules ?? const ['hr'];
        final hr = modules.contains('hr'), tenders = modules.contains('procurement');
        final runs = tenders && runsTenders(me);
        final pays = modules.contains('payments') && seesPayments(me);
        HrPlaces.business = businessPlaces(me, modules, onSwitch: onSwitch);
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
        actions: const [PersonMenu()],
        tabs: [
          // Without people and pay, tenders are the first page.
          if (hr || !runs) FrameTab(label: 'Overview', help: 'overview', icon: Icons.dashboard_outlined, selectedIcon: Icons.dashboard, page: OverviewPage(me: me, hr: hr, payments: pays, tenders: tenders)),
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
