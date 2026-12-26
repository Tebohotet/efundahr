import 'dart:convert';

import 'package:efunda_core/efunda_core.dart';
import 'package:file_selector/file_selector.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart' show Share;

import '../widgets/common.dart';

/// Gives the person a file that a function made: `{name, type, data}` with the data in base64.
/// A browser downloads it, a computer asks where to save it, a phone opens the share menu.
Future<void> saveFile(BuildContext context, Map<String, dynamic> file) async {
  final name = file['name'] as String, type = file['type'] as String;
  final x = XFile.fromData(base64Decode(file['data'] as String), mimeType: type, name: name);
  try {
    if (!kIsWeb && (defaultTargetPlatform == TargetPlatform.android || defaultTargetPlatform == TargetPlatform.iOS)) {
      // Works on share_plus 10 to 13; its newer name only exists from 11.
      // ignore: deprecated_member_use
      await Share.shareXFiles([x]);
      return;
    }
    final place = await getSaveLocation(suggestedName: name);
    if (place == null) return;
    await x.saveTo(kIsWeb ? name : place.path);
    if (context.mounted) say(context, '$name is saved.');
  } catch (e, st) {
    AppLog.error('Could not save a file', source: 'saveFile', error: e, stack: st);
    if (context.mounted) say(context, 'The file could not be saved. Try again.');
  }
}
