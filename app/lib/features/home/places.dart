import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import '../../config/env.dart';
import '../../models/jobs.dart';
import '../../models/models.dart';
import '../../models/payments.dart';
import '../../models/tenders.dart';
import '../../models/transport.dart';
import '../../widgets/account_menu.dart';
import '../billing/plan_page.dart';
import '../billing/staff_billing.dart';
import '../connections/connections_page.dart';
import '../hours/hours_page.dart';
import '../jobs/job_pages.dart';
import '../partners/partners_page.dart';
import '../payments/contract_pages.dart';
import '../payments/payee_pages.dart';
import '../payments/payment_pages.dart';
import '../payroll/emp201_pages.dart';
import '../staff/staff_page.dart';
import '../team/audit_page.dart';
import '../tenders/quote_pages.dart';
import '../tenders/tender_pages.dart';
import '../transport/fleet_pages.dart';
import '../transport/transport_page.dart';

/// A page that somebody can go to from anywhere. The [id] is the help of that page in help.json, and `go` there lists
/// the places that the help panel shows. The person icon shows the ones with [menu].
class Place {
  const Place(this.id, this.label, this.icon, {this.page, this.path, this.action, this.menu = true});

  /// A tab of the bar at the bottom.
  const Place.tab(this.id, this.label, this.icon)
      : page = null,
        path = null,
        action = null,
        menu = false;

  final String id, label;
  final IconData icon;
  final Widget Function()? page;
  final String? path;
  final void Function(BuildContext context)? action;
  final bool menu;

  void open(BuildContext context) {
    if (action != null) return action!(context);
    if (AppFrame.open(id)) return;
    if (path != null) {
      Navigator.of(context).pushNamed(path!);
    } else if (page != null) {
      Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => page!()));
    }
  }
}

/// Where this person may go in a business, by role and by the parts that are on.
List<Place> businessPlaces(Member me, List<String> modules, {VoidCallback? onSwitch}) {
  final hr = modules.contains('hr'), procurement = modules.contains('procurement'), moves = modules.contains('transport');
  final runs = procurement && runsTenders(me);
  final pays = modules.contains('payments') && seesPayments(me);
  final payroll = me.isAdmin || me.has(Roles.payroll);
  final works = me.has(Roles.employee);
  return [
    if (hr || !runs) const Place.tab('overview', 'Overview', Icons.dashboard_outlined),
    if (hr && payroll) const Place.tab('people', 'People', Icons.badge_outlined),
    if (hr && (payroll || me.has(Roles.approver))) ...[
      const Place.tab('payRuns', 'Pay runs', Icons.payments_outlined),
      Place('hours', 'Hours of your people', Icons.schedule_outlined, page: () => HoursPage(me: me), menu: false),
    ],
    if (hr && (payroll || me.has(Roles.viewer))) Place('emp201', 'Declarations to SARS', Icons.account_balance, page: () => Emp201ListPage(me: me), menu: false),
    if (works && me.employeeId != null) ...const [
      Place.tab('myRecord', 'My record', Icons.person_outline),
      Place.tab('myHours', 'My hours', Icons.schedule_outlined),
    ],
    if (me.isAdmin) ...[
      const Place.tab('access', 'Access', Icons.key_outlined),
      const Place.tab('company', 'Company', Icons.business_outlined),
      Place('plan', 'Plan and invoices', Icons.receipt_long_outlined, page: () => PlanPage(me: me)),
      Place('activityLog', 'Activity log', Icons.history, page: () => AuditPage(tenantId: me.tenantId)),
      Place('connectedApps', 'Connected apps', Icons.hub_outlined, page: () => ConnectionsPage(tenantId: me.tenantId)),
    ],
    if (hr) Place('jobs', jobsLabel(me), Icons.work_outline, page: () => JobsPage(me: me)),
    if (runs) ...[
      const Place.tab('tenders', 'Tenders', Icons.gavel_outlined),
      Place('quotes', 'Quick quotes', Icons.request_quote_outlined, page: () => QuotesPage(me: me), menu: false),
    ] else if (procurement)
      Place('tenders', 'Tender panels', Icons.gavel, page: () => TendersPage(me: me)),
    if (pays) ...[
      Place('payments', 'Payments', Icons.account_balance_outlined, page: () => PaymentsPage(me: me)),
      Place('contracts', 'Contracts', Icons.handshake_outlined, page: () => ContractsPage(me: me), menu: false),
      if (seesPayees(me)) Place('payees', 'Suppliers and other payees', Icons.storefront_outlined, page: () => PayeesPage(me: me), menu: false),
    ],
    if (moves && seesTransport(me)) ...[
      if (plansTrips(me)) Place('transport', 'Transport', Icons.airport_shuttle_outlined, page: () => TransportPage(me: me)),
      Place('fleet', 'Drivers and vehicles', Icons.airport_shuttle_outlined, page: () => FleetPage(me: me), menu: !plansTrips(me)),
    ],
    if (moves && works) const Place('myTrips', 'My trips as driver', Icons.airport_shuttle, path: '/trips'),
    if (onSwitch != null)
      Place('businesses', 'Switch business', Icons.swap_horiz, action: (context) {
        Navigator.of(context).popUntil((r) => r.isFirst);
        onSwitch();
      }),
  ];
}

class HrPlaces {
  const HrPlaces._();

  /// The places of the business that is open. Null while no business is open.
  static List<Place>? business;

  /// Is this person staff of eFundaHR?
  static bool staff = false;

  static const _personal = [
    Place('myApplications', 'My applications', Icons.assignment_ind_outlined, path: '/applications'),
    Place('myBids', 'My bids', Icons.request_quote_outlined, path: '/bids'),
    Place('myTrips', 'My trips', Icons.airport_shuttle_outlined, path: '/trips'),
    Place('myMoney', 'Contracts and money', Icons.handshake_outlined, path: '/money'),
    Place('publicJobs', 'Open jobs', Icons.travel_explore, path: '/jobs'),
    Place('publicTenders', 'Open tenders', Icons.travel_explore, path: '/tenders', menu: false),
    Place('chat', 'Chat', Icons.chat_bubble_outline, path: '/chat'),
    Place('getHelp', 'Ask for help', Icons.support_agent, path: '/chat/help', menu: false),
  ];

  static const _signedOut = [
    Place('signIn', 'Sign in', Icons.login, action: toFirstPage),
    Place('publicJobs', 'Open jobs', Icons.travel_explore, path: '/jobs', menu: false),
    Place('publicTenders', 'Open tenders', Icons.travel_explore, path: '/tenders', menu: false),
  ];

  static final _staff = [
    Place('staffBusinesses', 'All businesses', Icons.business, page: () => const BusinessesPage(), menu: false),
    Place('prices', 'Prices', Icons.sell_outlined, page: () => const PricesPage(), menu: false),
    Place('partners', 'Partner apps', Icons.handshake_outlined, page: () => const PartnersPage(), menu: false),
    Place('errorLogs', 'Error logs', Icons.bug_report_outlined, page: () => const ErrorLogsPage(), menu: false),
    Place('developerHub', 'Developer Hub', Icons.checklist, page: () => const DeveloperHubPage(), menu: false),
  ];

  static List<Place> all() => [
        for (final p in allFor(signedIn: FirebaseAuth.instance.currentUser != null))
          if (!Env.isDemo || !const ['chat', 'getHelp'].contains(p.id)) p,
      ];

  static List<Place> allFor({required bool signedIn}) {
    if (!signedIn) return _signedOut;
    final here = business ?? const [Place('businesses', 'Home', Icons.home_outlined, action: toFirstPage, menu: false)];
    final ids = {for (final p in here) p.id};
    return [...here, for (final p in _personal) if (!ids.contains(p.id)) p, if (staff) ..._staff];
  }

  /// The links in the help panel: the places of [go] that this person may see, and always the way to help or to sign in.
  static List<HelpLink> links(BuildContext context, List<String> go, {required String not}) {
    final all = {for (final p in HrPlaces.all()) p.id: p};
    return [
      for (final id in {...go, 'getHelp', 'signIn'})
        if (id != not && all[id] != null) HelpLink(label: all[id]!.label, icon: all[id]!.icon, onTap: () => all[id]!.open(context)),
    ];
  }
}
