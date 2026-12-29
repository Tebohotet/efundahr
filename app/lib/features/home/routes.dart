import 'package:flutter/material.dart';

import '../../config/env.dart';
import '../chat/chat_setup.dart';
import '../demo/demo_view.dart';
import '../jobs/my_applications.dart';
import '../jobs/public_jobs.dart';
import '../payments/bank_details.dart';
import '../payments/my_money.dart';
import '../partners/sso_page.dart';
import '../people/invite_link.dart';
import '../tenders/my_bids.dart';
import '../tenders/public_tenders.dart';
import '../tenders/quote_link_page.dart';
import '../transport/my_transport.dart';
import 'public_frame.dart';

/// The pages with an address of their own, for MaterialApp.onGenerateRoute. They also open without signing in.
Route<Object>? appRoute(RouteSettings settings) {
  final page = switch (Uri.tryParse(settings.name ?? '')?.pathSegments ?? const []) {
    ['join', final token] => JoinPage(token: token),
    ['sso', final ticket] => SsoPage(ticket: ticket),
    ['jobs'] => const PublicFrame.at(PublicTab.jobs),
    ['jobs', final id] => PublicJobPage(jobId: id),
    ['tenders'] => const PublicFrame.at(PublicTab.tenders),
    ['tenders', final id] => PublicTenderPage(tenderId: id),
    ['quote', final token] => QuoteLinkPage(token: token),
    ['trips'] => const MyTripsPage(),
    ['bids'] => const MyBidsPage(),
    ['money'] => const MyMoneyPage(),
    ['bank', final token] => PayLinkPage(token: token),
    ['try', final business, final person] when Env.isDemo => DemoPersonPage(tenantId: business, employeeId: person),
    ['start'] => const PublicFrame.at(PublicTab.business),
    ['applications'] => const MyApplicationsPage(),
    _ => null,
  };
  return page == null ? HrChat.route(settings) : MaterialPageRoute<Object>(settings: settings, builder: (_) => page);
}
