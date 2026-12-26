import 'jobs.dart';
import 'models.dart';

/// Staff transport: drivers, vehicles and trips (functions/src/transport).
class FleetPaperKind {
  const FleetPaperKind(this.id, this.label, {required this.optional});
  final String id, label;

  /// An administrator may say that it is not needed. The others are always needed.
  final bool optional;
}

/// Same lists as FLEET_PAPERS in functions/src/transport/rules.ts (a test there compares them).
const fleetPapers = {
  'drivers': [
    FleetPaperKind('licence', 'Driving licence', optional: false),
    FleetPaperKind('pdp', 'Professional driving permit (PrDP)', optional: true),
  ],
  'vehicles': [
    FleetPaperKind('disc', 'Licence disc', optional: false),
    FleetPaperKind('insurance', 'Insurance for passengers', optional: false),
    FleetPaperKind('roadworthy', 'Roadworthy certificate', optional: true),
    FleetPaperKind('operating', 'Operating licence', optional: true),
  ],
};

/// Who plans trips, and who keeps the drivers and vehicles. The server decides.
bool plansTrips(Member me) => me.isAdmin || me.has(Roles.approver);
bool keepsFleet(Member me) => me.isAdmin || me.has(Roles.buyer);
bool seesTransport(Member me) => plansTrips(me) || keepsFleet(me);

const directions = {'work': 'To work', 'home': 'Home'};
const riderStates = {'planned': 'Not yet', 'rode': 'Rode', 'absent': 'Did not come'};

extension Fleet on JobData {
  /// The name of a driver, or the registration of a vehicle.
  String get fleetName => text('name').isEmpty ? text('registration') : text('name');
  Map<String, dynamic>? paper(String kind) => (data['papers'] as Map?)?[kind] is Map ? Map<String, dynamic>.from((data['papers'] as Map)[kind] as Map) : null;

  /// The status of a paper on a day. "expired" is a verified paper after its last day.
  String paperStatus(String kind, String date) {
    final p = paper(kind);
    if (p == null) return 'missing';
    final expires = p['expires'] as String?;
    return p['status'] == 'verified' && expires != null && expires.compareTo(date) < 0 ? 'expired' : p['status'] as String;
  }

  /// Why this driver or vehicle cannot be used on that day. Empty: it can.
  List<String> problemsOn(String area, String date) => [
        if (status == 'blocked') 'Blocked',
        for (final k in fleetPapers[area]!)
          if (!const ['verified', 'not_needed'].contains(paperStatus(k.id, date)))
            '${k.label} ${const {'missing': 'is missing', 'pending': 'is waiting for a check', 'expired': 'is over', 'rejected': 'was not accepted'}[paperStatus(k.id, date)]}',
      ];

  List<Map<String, dynamic>> get riders => [for (final r in data['riders'] as List? ?? const []) Map<String, dynamic>.from(r as Map)];
  String get tripTimes => '${text('start')} to ${text('end')}';
}
