import 'package:cloud_functions/cloud_functions.dart';
import 'package:efunda_core/efunda_core.dart';

import '../config/env.dart';

/// A problem the person can read. [details] is what the server added, e.g. {needsOverride: true}.
class ApiException implements Exception {
  const ApiException(this.message, {this.details});
  final String message;
  final Map<String, dynamic>? details;

  bool get needsOverride => details?['needsOverride'] == true;

  @override
  String toString() => message;
}

/// The only way the app changes anything: every change is a Cloud Function (functions/src/index.ts).
class HrApi {
  const HrApi._();

  static Future<Map<String, dynamic>> call(String name, Map<String, dynamic> data) async {
    try {
      final r = await FirebaseFunctions.instanceFor(region: Env.functionsRegion).httpsCallable(name).call<Object?>(data);
      return r.data is Map ? Map<String, dynamic>.from(r.data! as Map) : const {};
    } on FirebaseFunctionsException catch (e) {
      final server = e.code == 'internal' || e.code == 'unavailable' || e.code == 'unknown' || e.code == 'deadline-exceeded';
      if (server) AppLog.error('$name failed (${e.code})', source: 'HrApi');
      throw ApiException(
        server ? 'Could not reach the server. Check your connection and try again.' : e.message ?? 'That did not work.',
        details: e.details is Map ? Map<String, dynamic>.from(e.details as Map) : null,
      );
    }
  }
}
