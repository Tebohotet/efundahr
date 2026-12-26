import 'package:flutter/material.dart';

import '../chat/chat_setup.dart';
import '../jobs/my_applications.dart';
import '../jobs/public_jobs.dart';
import '../people/invite_link.dart';

/// The pages with an address of their own, for MaterialApp.onGenerateRoute. They also open without signing in.
Route<Object>? appRoute(RouteSettings settings) {
  final page = switch (Uri.tryParse(settings.name ?? '')?.pathSegments ?? const []) {
    ['join', final token] => JoinPage(token: token),
    ['jobs'] => const PublicJobsPage(),
    ['jobs', final id] => PublicJobPage(jobId: id),
    ['applications'] => const MyApplicationsPage(),
    _ => null,
  };
  return page == null ? HrChat.route(settings) : MaterialPageRoute<Object>(settings: settings, builder: (_) => page);
}
