import 'dart:async';

import 'package:efunda_core/efunda_core.dart';
import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import '../../config/env.dart';
import '../../data/repository.dart';
import '../../models/models.dart';
import '../../models/status_book.dart';
import '../../services/partner_session.dart';
import '../../widgets/account_menu.dart';
import '../../widgets/common.dart';
import '../chat/chat_setup.dart';
import '../staff/staff_page.dart';
import 'home_shell.dart';
import 'places.dart';
import 'public_frame.dart';

/// Finds the businesses this person belongs to: one opens straight away, more than one shows a choice.
class SignedInRoot extends StatefulWidget {
  const SignedInRoot({super.key, required this.user});
  final User user;

  @override
  State<SignedInRoot> createState() => _SignedInRootState();
}

class _SignedInRootState extends State<SignedInRoot> {
  late final Future<bool> _isStaff = widget.user.getIdTokenResult().then((r) {
    _enter(PartnerSession.read(r.claims));
    return r.claims?['platformAdmin'] == true;
  }, onError: (_) => false);
  String? _chosen;
  Timer? _over;

  /// Somebody from a partner app sees only that business, and is signed out when the time is over.
  void _enter(PartnerSession? s) {
    PartnerSession.use(s);
    if (s != null && mounted) _over = Timer(Duration(milliseconds: s.until - DateTime.now().millisecondsSinceEpoch), FirebaseAuth.instance.signOut);
  }

  void _open() {
    if (mounted && openBusiness.value != null) setState(() => _chosen = openBusiness.value);
  }

  @override
  void dispose() {
    _over?.cancel();
    openBusiness.removeListener(_open);
    super.dispose();
  }

  @override
  void initState() {
    super.initState();
    AppLog.currentOrgId = () => _chosen;
    _chosen = openBusiness.value;
    openBusiness.addListener(_open);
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
                  builder: (context, all) {
                    final only = PartnerSession.now?.tenantId;
                    final mine = only == null ? all : all.where((m) => m.tenantId == only).toList();
                    if (mine.length == 1 && !staff.data!) _chosen = mine.first.tenantId;
                    final open = mine.where((m) => m.tenantId == _chosen).firstOrNull;
                    HrChat.me = open;
                    HrPlaces.staff = staff.data!;
                    if (open == null) HrPlaces.business = null;
                    if (open == null) return _choose(mine, staff.data!);
                    return HomeShell(
                      key: ValueKey('${open.tenantId} ${open.roles} ${open.employeeId}'),
                      me: open,
                      onSwitch: mine.length > 1 || staff.data! ? () {
                              openBusiness.value = null;
                              setState(() => _chosen = null);
                            } : null,
                    );
                  },
                ),
              ),
      );

  Widget _choose(List<Member> mine, bool staff) => PublicFrame(
        home: Env.isDemo && mine.isEmpty ? PublicFrame.demo : FrameTab(label: 'Home', help: 'businesses', title: 'Businesses', subtitle: 'Choose where you want to work.', icon: Icons.home_outlined, selectedIcon: Icons.home, page: _home(mine, staff)),
      );

  Widget _home(List<Member> mine, bool staff) => CenteredContent(
        child: ListView(padding: const EdgeInsets.all(20), children: [
          if (mine.isEmpty && !staff)
            Message('You are signed in as ${widget.user.email}. No business has given you access yet. Do you work somewhere? Then ask your administrator to add this email address.'),
          AdminMenuCard(icon: Icons.assignment_ind_outlined, title: 'My applications', subtitle: 'Answers, interviews and offers', onTap: () => Navigator.of(context).pushNamed('/applications')),
          AdminMenuCard(icon: Icons.request_quote_outlined, title: 'My bids', subtitle: 'What you sent, contracts and money', onTap: () => Navigator.of(context).pushNamed('/bids')),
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
