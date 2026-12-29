import 'package:efunda_docs/efunda_docs.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/material.dart';

import '../config/env.dart';
import '../widgets/common.dart';
import 'hr_api.dart';

/// Lets the person choose a file and puts it at [folder]/[kind]-{time}.{ext}. Returns {path, name} for the server, which
/// checks the file, or null. [started] is called when the upload begins.
Future<Map<String, String>?> uploadFile(BuildContext context, String folder, String kind, void Function() started) async {
  try {
    String pathOf(String extension) => '$folder/$kind-${DateTime.now().millisecondsSinceEpoch}.$extension';
    if (Env.isDemo) {
      // Nobody uploads a real paper to the demo: the server puts a made-up page there.
      started();
      final path = pathOf('pdf');
      final r = await HrApi.call('demoFile', {'path': path});
      return {'path': path, 'name': '${r['name']}'};
    }
    final f = await pickDocument();
    if (f == null) return null;
    started();
    final path = pathOf(f.extension);
    await FirebaseStorage.instance.ref(path).putData(f.bytes, SettableMetadata(contentType: f.contentType));
    return {'path': path, 'name': f.name};
  } on ApiException catch (e) {
    if (context.mounted) say(context, e.message);
  } on DocPickError catch (e) {
    if (context.mounted) say(context, e.message);
  } on FirebaseException {
    if (context.mounted) say(context, 'The upload did not go through. Try again.');
  }
  return null;
}
