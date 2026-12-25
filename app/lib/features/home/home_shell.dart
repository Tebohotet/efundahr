import 'package:efunda_core/efunda_core.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../config/env.dart';
import '../../data/repository.dart';
import '../../models/models.dart';
import '../../widgets/common.dart';
import '../company/company_page.dart';
import '../connections/connections_page.dart';
import '../people/employee_page.dart';
import '../people/employees_page.dart';
import '../team/audit_page.dart';
import '../team/team_page.dart';
import 'overview_page.dart';

/// The frame of one business: the shared efunda_core shell with the pages this person's roles allow.
class HomeShell extends StatelessWidget {
  const HomeShell({super.key, required this.me, this.onSwitch});

  final Member me;
  final VoidCallback? onSwitch;

  @override
  Widget build(BuildContext context) {
    final page = Theme.of(context);
    // The shell writes its second title line with bodySmall; on the stone bar that must be light.
    final bar = page.copyWith(textTheme: page.textTheme.copyWith(bodySmall: page.textTheme.bodySmall?.copyWith(color: Colors.white70)));
    WidgetBuilder inPage(Widget child) => (_) => Theme(data: page, child: child);
    final people = me.isAdmin || me.has(Roles.payroll);

    return Loaded<Tenant?>(
      source: 'HomeShell',
      stream: Repository.tenant(me.tenantId),
      builder: (context, tenant) => Theme(
        data: bar,
        child: EfundaShell(
          title: tenant?.name ?? 'eFundaHR',
          subtitle: Roles.describe(me.roles),
          banner: tenant?.status == 'suspended'
              ? Container(
                  height: 32,
                  color: AppColors.red,
                  alignment: Alignment.center,
                  child: const Text('This business is suspended: you can look, but not change anything.', style: TextStyle(color: Colors.white)),
                )
              : null,
          destinations: [
            ShellDestination(label: 'Overview', icon: Icons.dashboard_outlined, selectedIcon: Icons.dashboard, builder: inPage(OverviewPage(me: me))),
            if (people) ShellDestination(label: 'People', icon: Icons.badge_outlined, selectedIcon: Icons.badge, builder: inPage(EmployeesPage(me: me))),
            if (me.employeeId != null && me.has(Roles.employee))
              ShellDestination(
                label: 'My record',
                icon: Icons.person_outline,
                selectedIcon: Icons.person,
                builder: inPage(EmployeeView(me: me, employeeId: me.employeeId!)),
              ),
            if (me.isAdmin) ...[
              ShellDestination(label: 'Access', icon: Icons.key_outlined, selectedIcon: Icons.key, builder: inPage(TeamPage(me: me))),
              ShellDestination(label: 'Company', icon: Icons.business_outlined, selectedIcon: Icons.business, builder: inPage(CompanyPage(tenantId: me.tenantId))),
            ],
          ],
          profileMenu: Theme(
            data: page,
            child: ProfileMenu(
              name: me.displayName,
              detail: me.email,
              items: [
                if (me.isAdmin) ...[
                  ProfileMenuItem(label: 'Activity log', icon: Icons.history, onTap: () => _open(context, page, AuditPage(tenantId: me.tenantId))),
                  ProfileMenuItem(label: 'Connected apps', icon: Icons.hub_outlined, onTap: () => _open(context, page, ConnectionsPage(tenantId: me.tenantId))),
                ],
                ProfileMenuItem(label: 'Help', icon: Icons.help_outline, onTap: () => launchUrl(Uri.parse(Env.docsUrl))),
                if (onSwitch != null) ProfileMenuItem(label: 'Switch business', icon: Icons.swap_horiz, onTap: onSwitch!),
                ProfileMenuItem(label: 'Sign out', icon: Icons.logout, danger: true, dividerBefore: true, onTap: FirebaseAuth.instance.signOut),
              ],
            ),
          ),
        ),
      ),
    );
  }

  static void _open(BuildContext context, ThemeData theme, Widget page) =>
      Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => Theme(data: theme, child: page)));
}
