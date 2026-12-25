import 'dart:convert';

import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// One status: its name, colour, meaning and what may come next.
class StatusInfo {
  StatusInfo(this.label, this.tone, this.help, this.next);
  final String label, tone, help;
  final List<String> next;
}

/// Every status in eFundaHR, from assets/statuses.json. That file is made from functions/src/status/statuses.ts
/// (npm run statuses), so the app and the server always agree.
class StatusBook {
  const StatusBook._();
  static Map<String, Map<String, StatusInfo>> _all = const {};

  static Future<void> load() async => read(await rootBundle.loadString('assets/statuses.json'));

  static void read(String json) {
    _all = {
      for (final g in (jsonDecode(json) as Map<String, dynamic>).entries)
        g.key: {
          for (final s in (g.value as Map<String, dynamic>).entries)
            s.key: StatusInfo(s.value['label'] as String, s.value['tone'] as String, s.value['help'] as String, [...(s.value['next'] as List).cast<String>()]),
        },
    };
  }

  static StatusInfo of(String group, String status) => _all[group]?[status] ?? StatusInfo(status, 'outline', '', const []);
  static Iterable<String> keys(String group) => _all[group]?.keys ?? const [];
}

/// A status as a [Pill]; hover or long-press explains it.
class StatusPill extends StatelessWidget {
  const StatusPill(this.group, this.status, {super.key});
  final String group;
  final String status;

  @override
  Widget build(BuildContext context) {
    final s = StatusBook.of(group, status);
    return Tooltip(message: s.help, child: Pill(s.label, tone: s.tone));
  }
}
