import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';

import '../models/models.dart';

/// Somebody who came from a partner app (iLapha) without signing in here. The server put this in the session, see
/// functions/src/partners/partners.ts: it opens one business, until a fixed time.
class PartnerSession {
  const PartnerSession({required this.name, required this.tenantId, required this.until, this.back});

  final String name, tenantId;

  /// Milliseconds. After this the server and the rules refuse everything.
  final int until;

  /// The page in the partner app where the person came from.
  final Uri? back;

  static PartnerSession? now;

  static PartnerSession? read(Map<String, dynamic>? claims) {
    final only = claims?['only'], until = claims?['until'];
    if (only is! String || until is! num) return null;
    final back = Uri.tryParse('${claims!['back'] ?? ''}');
    return PartnerSession(name: sourceApps[claims['partner']] ?? 'the other app', tenantId: only, until: until.toInt(), back: back?.scheme == 'https' ? back : null);
  }

  /// Shows the name of the partner in every header, or our own again.
  static void use(PartnerSession? s) {
    now = s;
    AppBrand.name = s?.name ?? 'eFundaHR';
    AppBrand.by = s == null ? null : 'Payroll by eFundaHR';
  }

  /// A session of a partner ends with its tab. Our own sign-in stays, as before.
  static Future<void> keep({required bool inThisTabOnly}) async {
    if (kIsWeb) await FirebaseAuth.instance.setPersistence(inThisTabOnly ? Persistence.SESSION : Persistence.LOCAL);
  }
}
