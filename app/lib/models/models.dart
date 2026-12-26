import 'package:cloud_firestore/cloud_firestore.dart';

Map<String, dynamic> _map(Object? v) => v is Map ? Map<String, dynamic>.from(v) : const {};

/// The roles inside a business (functions/src/lib/roles.ts).
class Roles {
  const Roles._();
  static const admin = 'admin', payroll = 'payroll', approver = 'approver', employee = 'employee', viewer = 'viewer';
  static const labels = {
    admin: 'Administrator',
    payroll: 'Payroll officer',
    approver: 'Approver',
    employee: 'Employee',
    viewer: 'Viewer (accountant)',
  };
  static String describe(List<String> roles) => roles.map((r) => labels[r] ?? r).join(', ');
}

const workerTypes = {
  'employee': 'Employee',
  'contractor': 'Contractor',
  'commission_driver': 'Commission driver',
  'clergy_volunteer': 'Clergy or volunteer',
};

const sourceApps = {'manual': 'eFundaHR', 'efundasa': 'eFundaSA LMS', 'catholicsa': 'CatholicSA', 'ilapha': 'Ilapha', 'other': 'Another app'};

const payFrequencies = {'monthly': 'Every month', 'fortnightly': 'Every 2 weeks', 'weekly': 'Every week'};

/// Cents as money: 1234567 → "R 12 345.67".
String rands(Object? cents) {
  final c = (cents as num?)?.round() ?? 0;
  final whole = (c.abs() ~/ 100).toString().replaceAllMapped(RegExp(r'(\d)(?=(\d{3})+$)'), (m) => '${m[1]} ');
  return '${c < 0 ? '-' : ''}R $whole.${(c.abs() % 100).toString().padLeft(2, '0')}';
}

/// Cents as someone types them in a form: 1234567 → "12345.67". Empty for nothing.
String typed(Object? cents) {
  final c = (cents as num?)?.round() ?? 0;
  return c == 0 ? '' : '${c ~/ 100}.${(c % 100).toString().padLeft(2, '0')}';
}

/// A number without needless decimals: 8.0 → "8", 7.5 → "7.5".
String plain(Object? n) => n == null ? '' : '$n'.replaceFirst(RegExp(r'\.0+$'), '');

/// A pay run (functions/src/payroll/payRuns.ts).
class PayRun {
  PayRun(this.id, this.data);
  final String id;
  final Map<String, dynamic> data;
  String text(String k) => data[k] as String? ?? '';
  String get status => data['status'] as String? ?? 'draft';
  bool get isDraft => status == 'draft';
  String get period => '${text('periodStart')} to ${text('periodEnd')}';
  Map<String, dynamic> get totals => _map(data['totals']);
  int total(String k) => (totals[k] as num?)?.round() ?? 0;
  List<Map<String, dynamic>> get missing => [for (final m in data['missing'] as List? ?? const []) _map(m)];
  bool preparedBy(String uid) => (data['preparedBy'] as List? ?? const []).contains(uid);
}

/// One person in a pay run (functions/src/payroll/line.ts).
class PayLine {
  PayLine(this.id, this.data);

  /// The id of the employee.
  final String id;
  final Map<String, dynamic> data;
  String get name => data['name'] as String? ?? '';
  String get number => data['employeeNumber'] as String? ?? '';
  bool get included => data['included'] != false;
  bool get hourly => data['payType'] == 'hourly';
  String? get problem => data['problem'] as String?;
  List<String> get warnings => [...(data['warnings'] as List? ?? const []).whereType<String>()];
  Map<String, dynamic>? get result => data['result'] == null ? null : _map(data['result']);
  Map<String, dynamic> get input => _map(data['input']);
  List<Map<String, dynamic>> get hours => [for (final h in data['hours'] as List? ?? const []) _map(h)];
  static List<Map<String, dynamic>> linesOf(Map<String, dynamic> result, String k) => [for (final l in result[k] as List? ?? const []) _map(l)];
}

/// A payslip as it was approved (functions/src/payroll/payslip.ts). It never changes.
class Payslip {
  Payslip(this.id, this.data);
  final String id;
  final Map<String, dynamic> data;
  String text(String k) => data[k] as String? ?? '';
  int cents(String k) => (data[k] as num?)?.round() ?? 0;
  String get period => '${text('periodStart')} to ${text('periodEnd')}';
  String get employer => _map(data['employer'])['name'] as String? ?? '';
  List<Map<String, dynamic>> lines(String k) => [for (final l in data[k] as List? ?? const []) _map(l)];
  Map<String, dynamic>? get settlement => data['settlement'] == null ? null : _map(data['settlement']);
}

/// The totals of one person in one tax year (functions/src/payroll/year.ts).
class YearTotals {
  YearTotals(this.data);
  final Map<String, dynamic> data;
  String get taxYear => data['taxYear'] as String? ?? '';
  String? get settledIn => data['settledIn'] as String?;
  Map<String, dynamic> get total => _map(data['total']);
  Map<String, dynamic>? get opening => data['opening'] == null ? null : _map(data['opening']);
  static int taxable(Map<String, dynamic> sums) => ((sums['regularBalanceCents'] as num? ?? 0) + (sums['onceBalanceCents'] as num? ?? 0)).round();
}

/// A file with payments that was made from a pay run. It has no account numbers.
class BankFile {
  BankFile(this.id, this.data);
  final String id;
  final Map<String, dynamic> data;
  int get count => (data['count'] as num?)?.round() ?? 0;
}

class Tenant {
  Tenant(this.id, this.data);
  final String id;
  final Map<String, dynamic> data;
  String get name => data['name'] as String? ?? id;
  String get status => data['status'] as String? ?? 'trial';
  String field(String k) => data[k] as String? ?? '';

  /// {bank, last4, layout}. The full number stays on the server.
  Map<String, dynamic> get payingAccount => _map(data['payingAccount']);

  /// Does the business owe the skills levy? Null = not answered yet.
  bool? get sdlLiable => data['sdlLiable'] as bool?;
}

class Member {
  Member.fromDoc(DocumentSnapshot<Map<String, dynamic>> d)
      : uid = d.id,
        tenantId = d.reference.parent.parent!.id,
        displayName = d.data()?['displayName'] as String? ?? '',
        email = d.data()?['email'] as String? ?? '',
        roles = [...(d.data()?['roles'] as List? ?? const []).whereType<String>()],
        status = d.data()?['status'] as String? ?? 'suspended',
        employeeId = d.data()?['employeeId'] as String?;

  final String uid, tenantId, displayName, email, status;
  final List<String> roles;
  final String? employeeId;

  bool has(String role) => roles.contains(role);
  bool get isAdmin => has(Roles.admin);
}

class Employee {
  Employee(this.id, this.data);
  final String id;
  final Map<String, dynamic> data;

  String text(String k) => data[k] as String? ?? '';
  String get name => '${text('firstName')} ${text('lastName')}'.trim();
  String get number => text('employeeNumber');
  String get status => data['status'] as String? ?? 'draft';
  String get workerType => workerTypes[data['workerType']] ?? 'Employee';
  String get sourceApp => _map(data['source'])['app'] as String? ?? 'manual';
  bool get hasId => data['idType'] != null;
  bool get onPassport => data['idType'] == 'passport';
  bool get hasTaxNumber => data['hasTaxNumber'] == true;
  bool get hasLogin => data['loginUid'] != null;
  Map<String, dynamic> get bank => _map(data['bank']);
  String get bankStatus => bank['status'] as String? ?? 'missing';
  Map<String, dynamic> get checks => _map(data['checks']);
  Map<String, dynamic> get docs => _map(data['docs']);
  Map<String, dynamic> get checkExpires => _map(data['checkExpires']);
  Map<String, dynamic> get checkNotes => _map(data['checkNotes']);

  /// Something on this record is waiting for an administrator.
  bool get waiting => checks.containsValue('pending') || bankStatus == 'pending';

  bool matches(String query) {
    final q = query.trim().toLowerCase();
    return q.isEmpty || '$name $number ${text('occupation')} ${text('department')}'.toLowerCase().contains(q);
  }
}
