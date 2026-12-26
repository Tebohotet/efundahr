import 'jobs.dart';
import 'models.dart';

/// What the business sees about its plan (functions/src/billing/billing.ts, billingOverview).
extension PlanFields on Tenant {
  Map<String, dynamic>? get billing => data['billing'] is Map ? Map<String, dynamic>.from(data['billing'] as Map) : null;
  String? get suspendedFor => data['suspendedFor'] as String?;

  /// The line on top of the app, or null. Only about money for an administrator; that nothing can be changed is for everybody.
  String? notice(String today, {required bool admin}) {
    if (status == 'suspended') {
      return switch (suspendedFor) {
        'billing' => admin ? 'An invoice was not paid: you can look, but not change anything. Pay it under Plan and invoices.' : 'You can look, but not change anything now. Ask your administrator.',
        'stopped' => admin ? 'You stopped using eFundaHR: you can look, but not change anything. Start again under Plan and invoices.' : 'This business stopped using eFundaHR. You can still look.',
        _ => 'This business is suspended: you can look, but not change anything.',
      };
    }
    final b = billing;
    if (b == null || !admin) return null;
    final due = b['dueOn'] as String?;
    if (due != null && due.compareTo(today) < 0) return 'An invoice of eFundaHR is late. Pay it under Plan and invoices, before everything becomes read-only.';
    final ends = b['trialEndsOn'] as String?;
    if (status == 'trial' && due == null && ends != null) {
      final days = DateTime.parse(ends).difference(DateTime.parse(today)).inDays;
      if (days >= 0 && days <= 7) return days == 0 ? 'Your trial ends today.' : 'Your trial ends in $days ${days == 1 ? 'day' : 'days'}.';
    }
    return null;
  }
}

/// platform/prices.
class Prices {
  Prices(this.data);
  final Map<String, dynamic> data;
  bool get signup => data['signup'] == true;
  bool get vat => data['vat'] == true;
  String? get termsUrl => data['termsUrl'] as String?;
  Map<String, dynamic> get current => Map<String, dynamic>.from(data['current'] as Map? ?? const {});
  Map<String, dynamic>? get next => data['next'] is Map ? Map<String, dynamic>.from(data['next'] as Map) : null;

  /// "People and pay: R 200.00" for every part, and the price for each person.
  static List<String> lines(Map<String, dynamic> p) => [
        if ((p['companyCents'] as num? ?? 0) > 0) 'For each business: ${rands(p['companyCents'])} a month',
        for (final m in moduleNames.entries)
          if (((p['modules'] as Map?)?[m.key] as num? ?? 0) > 0) '${m.value}: ${rands((p['modules'] as Map)[m.key])} a month',
        if ((p['perPersonCents'] as num? ?? 0) > 0) 'For each active person, with People and pay: ${rands(p['perPersonCents'])} a month',
        if ((p['companyCents'] as num? ?? 0) + (p['perPersonCents'] as num? ?? 0) + moduleNames.keys.fold<num>(0, (n, m) => n + ((p['modules'] as Map?)?[m] as num? ?? 0)) == 0) 'Free',
      ];
}

String invoiceLine(JobData x) => '${x.text('number')} · ${x.text('from')} to ${x.text('to')}';
