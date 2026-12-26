import 'dart:convert';

import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/services.dart';

/// The help of every page, from assets/help.json. The training courses for the eFundaSA LMS are made from the same file
/// (training/build.mjs), so a page, its help and its lesson say the same.
class HelpBook {
  const HelpBook._();
  static Map<String, HelpTopic> _all = const {};

  static Future<void> load() async => read(await rootBundle.loadString('assets/help.json'));

  static void read(String json) {
    _all = {for (final t in ((jsonDecode(json) as Map<String, dynamic>)['topics'] as Map<String, dynamic>).entries) t.key: HelpTopic.fromJson(t.value as Map<String, dynamic>)};
  }

  static HelpTopic? of(String key) => _all[key];
}
