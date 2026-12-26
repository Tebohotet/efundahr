import 'package:efunda_docs/efunda_docs.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/material.dart';

import '../widgets/common.dart';

/// Lets the person choose a file and puts it at [folder]/[kind]-{time}.{ext}. Returns {path, name} for the server, which
/// checks the file, or null. [started] is called when the upload begins.
Future<Map<String, String>?> uploadFile(BuildContext context, String folder, String kind, void Function() started) async {
  try {
    final f = await pickDocument();
    if (f == null) return null;
    started();
    final path = '$folder/$kind-${DateTime.now().millisecondsSinceEpoch}.${f.extension}';
    await FirebaseStorage.instance.ref(path).putData(f.bytes, SettableMetadata(contentType: f.contentType));
    return {'path': path, 'name': f.name};
  } on DocPickError catch (e) {
    if (context.mounted) say(context, e.message);
  } on FirebaseException {
    if (context.mounted) say(context, 'The upload did not go through. Try again.');
  }
  return null;
}
