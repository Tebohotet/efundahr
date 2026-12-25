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

class Tenant {
  Tenant(this.id, this.data);
  final String id;
  final Map<String, dynamic> data;
  String get name => data['name'] as String? ?? id;
  String get status => data['status'] as String? ?? 'trial';
  String field(String k) => data[k] as String? ?? '';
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
