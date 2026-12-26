import 'package:flutter/material.dart';

import '../billing/start_business.dart';
import '../chat/chat_setup.dart';
import '../jobs/my_applications.dart';
import '../jobs/public_jobs.dart';
import '../payments/bank_details.dart';
import '../payments/my_money.dart';
import '../people/invite_link.dart';
import '../tenders/my_bids.dart';
import '../tenders/public_tenders.dart';

/// The pages with an address of their own, for MaterialApp.onGenerateRoute. They also open without signing in.
Route<Object>? appRoute(RouteSettings settings) {
  final page = switch (Uri.tryParse(settings.name ?? '')?.pathSegments ?? const []) {
    ['join', final token] => JoinPage(token: token),
    ['jobs'] => const PublicJobsPage(),
    ['jobs', final id] => PublicJobPage(jobId: id),
    ['tenders'] => const PublicTendersPage(),
    ['tenders', final id] => PublicTenderPage(tenderId: id),
    ['bids'] => const MyBidsPage(),
    ['money'] => const MyMoneyPage(),
    ['bank', final token] => PayLinkPage(token: token),
    ['start'] => const StartBusinessPage(),
    ['applications'] => const MyApplicationsPage(),
    _ => null,
  };
  return page == null ? HrChat.route(settings) : MaterialPageRoute<Object>(settings: settings, builder: (_) => page);
}
