import 'package:efunda_core/efunda_core.dart';
import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/models.dart';
import '../../models/status_book.dart';
import '../../widgets/account_menu.dart';
import '../../widgets/common.dart';
import '../billing/start_business.dart';
import '../chat/chat_setup.dart';
import '../staff/staff_page.dart';
import 'home_shell.dart';

/// Finds the businesses this person belongs to: one opens straight away, more than one shows a choice.
class SignedInRoot extends StatefulWidget {
  const SignedInRoot({super.key, required this.user});
  final User user;

  @override
  State<SignedInRoot> createState() => _SignedInRootState();
}

class _SignedInRootState extends State<SignedInRoot> {
  late final Future<bool> _isStaff = widget.user.getIdTokenResult().then((r) => r.claims?['platformAdmin'] == true, onError: (_) => false);
  String? _chosen;

  @override
  void initState() {
    super.initState();
    AppLog.currentOrgId = () => _chosen;
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<bool>(
        future: _isStaff,
        builder: (context, staff) => !staff.hasData
            ? const Scaffold(body: Center(child: CircularProgressIndicator()))
            : Scaffold(
                body: Loaded<List<Member>>(
                  source: 'SignedInRoot',
                  stream: Repository.myMemberships(widget.user.uid),
                  builder: (context, mine) {
                    if (mine.length == 1 && !staff.data!) _chosen = mine.first.tenantId;
                    final open = mine.where((m) => m.tenantId == _chosen).firstOrNull;
                    HrChat.me = open;
                    if (open == null) return _choose(mine, staff.data!);
                    return HomeShell(
                      key: ValueKey('${open.tenantId} ${open.roles} ${open.employeeId}'),
                      me: open,
                      onSwitch: mine.length > 1 || staff.data! ? () => setState(() => _chosen = null) : null,
                    );
                  },
                ),
              ),
      );

  Widget _choose(List<Member> mine, bool staff) => AdminSectionHost(
        title: 'Businesses',
        help: 'businesses',
        subtitle: 'Choose where you want to work.',
        scroll: true,
        actions: [
          AccountMenu(name: widget.user.displayName ?? widget.user.email ?? 'Signed in', items: [
            ProfileMenuItem(label: 'Chat', icon: Icons.chat_bubble_outline, onTap: () => Navigator.of(context).pushNamed('/chat')),
          ]),
        ],
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (mine.isEmpty && !staff)
            Message('You are signed in as ${widget.user.email}. No business has given you access yet. Do you work somewhere? Then ask your administrator to add this email address.'),
          WhenOpen(child: AdminMenuCard(icon: Icons.add_business_outlined, title: 'Start with your business', subtitle: 'Try it for 30 days', onTap: () => Navigator.of(context).pushNamed('/start'))),
          AdminMenuCard(icon: Icons.work_outline, title: 'Look for a job', subtitle: 'All open jobs', onTap: () => Navigator.of(context).pushNamed('/jobs')),
          AdminMenuCard(icon: Icons.assignment_ind_outlined, title: 'My applications', subtitle: 'Answers, interviews and offers', onTap: () => Navigator.of(context).pushNamed('/applications')),
          AdminMenuCard(icon: Icons.gavel, title: 'Tenders', subtitle: 'Work that businesses ask suppliers for, and your bids', onTap: () => Navigator.of(context).pushNamed('/tenders')),
          const SizedBox(height: 16),
          if (mine.isNotEmpty) const SectionLabel(numeral: 'I', title: 'Your businesses'),
          for (final m in mine)
            Loaded<Tenant?>(
              key: ValueKey(m.tenantId),
              source: 'SignedInRoot',
              stream: Repository.tenant(m.tenantId),
              builder: (context, t) => AdminMenuCard(
                icon: Icons.business,
                title: t?.name ?? m.tenantId,
                subtitle: Roles.describe(m.roles),
                trailing: t == null ? null : StatusPill('tenant', t.status),
                onTap: () => setState(() => _chosen = m.tenantId),
              ),
            ),
          if (staff) ...[
            const SizedBox(height: 16),
            const SectionLabel(numeral: 'II', title: 'eFundaHR staff'),
            const StaffMenu(),
          ],
        ]),
      );
}
