import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';

import '../models/billing.dart';
import '../models/hours.dart';
import '../models/jobs.dart';
import '../models/models.dart';

/// Everything the app reads. It never writes here: see HrApi.
class Repository {
  const Repository._();
  static final _db = FirebaseFirestore.instance;

  static Stream<List<Member>> myMemberships(String uid) => _db
      .collectionGroup('members')
      .where('uid', isEqualTo: uid)
      .snapshots()
      // The chat keeps its own "members" records (chats/{id}/members). Those are not businesses.
      .map((s) => [for (final d in s.docs) if (d.reference.path.startsWith('tenants/')) Member.fromDoc(d)].where((m) => m.status == 'active').toList());

  static Stream<Tenant?> tenant(String t) => _db.doc('tenants/$t').snapshots().map((d) => d.exists ? Tenant(d.id, d.data()!) : null);

  /// eFundaHR staff only.
  static Stream<List<Tenant>> tenants() => _db.collection('tenants').orderBy('name').snapshots().map((s) => [for (final d in s.docs) Tenant(d.id, d.data())]);

  static Stream<List<Employee>> employees(String t) =>
      _db.collection('tenants/$t/employees').orderBy('lastName').snapshots().map((s) => [for (final d in s.docs) Employee(d.id, d.data())]);

  static Stream<Employee?> employee(String t, String e) =>
      _db.doc('tenants/$t/employees/$e').snapshots().map((d) => d.exists ? Employee(d.id, d.data()!) : null);

  static Stream<Map<String, dynamic>?> payDetails(String t, String e) => _db.doc('tenants/$t/payDetails/$e').snapshots().map((d) => d.data());

  static Stream<List<PayRun>> payRuns(String t) => _db
      .collection('tenants/$t/payRuns')
      .orderBy('periodEnd', descending: true)
      .limit(100)
      .snapshots()
      .map((s) => [for (final d in s.docs) PayRun(d.id, d.data())]);

  static Stream<PayRun?> payRun(String t, String r) => _db.doc('tenants/$t/payRuns/$r').snapshots().map((d) => d.exists ? PayRun(d.id, d.data()!) : null);

  static Stream<List<PayLine>> payLines(String t, String r) =>
      _db.collection('tenants/$t/payRuns/$r/lines').orderBy('name').snapshots().map((s) => [for (final d in s.docs) PayLine(d.id, d.data())]);

  static Stream<List<BankFile>> bankFiles(String t, String r) =>
      _db.collection('tenants/$t/payRuns/$r/bankFiles').orderBy('createdAt').snapshots().map((s) => [for (final d in s.docs) BankFile(d.id, d.data())]);

  static Stream<List<Emp201>> emp201(String t) =>
      _db.collection('tenants/$t/emp201').snapshots().map((s) => [for (final d in s.docs) Emp201(d.id, d.data())]);

  /// The newest first. Sorted here, so that Firestore needs no extra index.
  static Stream<List<Payslip>> payslips(String t, String e) => _db.collection('tenants/$t/payslips').where('employeeId', isEqualTo: e).snapshots().map(
      (s) => [for (final d in s.docs) Payslip(d.id, d.data())]..sort((a, b) => b.text('periodEnd').compareTo(a.text('periodEnd'))));

  static Stream<List<YearTotals>> yearTotals(String t, String e) => _db.collection('tenants/$t/yearTotals').where('employeeId', isEqualTo: e).snapshots().map(
      (s) => [for (final d in s.docs) YearTotals(d.data())]..sort((a, b) => b.taxYear.compareTo(a.taxYear)));

  /// The last 8 weeks, and for shifts also the next 4. The newest first.
  static List<String> _weeks(int back, int ahead) {
    final now = weekOf(saDate(DateTime.now().millisecondsSinceEpoch));
    return [for (var i = -back; i <= ahead; i++) addDays(now, i * 7)];
  }

  static Stream<List<WorkTime>> myTimes(String t, String e) => _db
      .collection('tenants/$t/times')
      .where('employeeId', isEqualTo: e)
      .where('week', whereIn: _weeks(8, 0))
      .snapshots()
      .map((s) => [for (final d in s.docs) WorkTime(d.id, d.data())]..sort((a, b) => b.from.compareTo(a.from)));

  static Stream<List<Shift>> myShifts(String t, String e) =>
      _db.collection('tenants/$t/shifts').where('employeeId', isEqualTo: e).where('week', whereIn: _weeks(8, 4)).snapshots().map((s) => [for (final d in s.docs) Shift(d.data())]);

  /// Open jobs of every business. Also for somebody who is not signed in.
  static Stream<List<JobData>> publicJobs() => _db.collection('publicJobs').orderBy('closes').limit(500).snapshots().map((s) => [for (final d in s.docs) JobData(d.id, d.data())]);
  static Stream<JobData?> publicJob(String id) => _db.doc('publicJobs/$id').snapshots().map((d) => d.exists ? JobData(d.id, d.data()!) : null);

  static Stream<List<JobData>> myApplications(String uid) => _db.collection('applications').where('uid', isEqualTo: uid).snapshots().map((s) => [for (final d in s.docs) JobData(d.id, d.data())]);
  static Stream<JobData?> application(String id) => myApplications(id.substring(id.indexOf('_') + 1)).map((all) => all.where((a) => a.id == id).firstOrNull);
  /// Open tenders of every business, the first to close on top. Also for somebody who is not signed in.
  static Stream<List<JobData>> publicTenders() => _db
      .collection('publicTenders')
      .where('access', isEqualTo: 'open')
      .limit(500)
      .snapshots()
      .map((s) => [for (final d in s.docs) JobData(d.id, d.data())]..sort((a, b) => (a.data['closesAt'] as num).compareTo(b.data['closesAt'] as num)));

  /// Null when it is closed, or only for suppliers who were invited: then the rules refuse it.
  static Stream<JobData?> publicTender(String id) => _db
      .doc('publicTenders/$id')
      .snapshots()
      .map((d) => d.exists ? JobData(d.id, d.data()!) : null)
      .transform(StreamTransformer<JobData?, JobData?>.fromHandlers(handleError: (e, st, sink) => sink.add(null)));
  static Stream<List<JobData>> tenderQuestions(String id) => _db
      .collection('publicTenders/$id/questions')
      .snapshots()
      .map((s) => [for (final d in s.docs) JobData(d.id, d.data())]..sort((a, b) => (b.data['at'] as num).compareTo(a.data['at'] as num)));
  static Stream<List<JobData>> tenderInvites(String email) =>
      _db.collection('tenderInvites').where('email', isEqualTo: email.toLowerCase()).snapshots().map((s) => [for (final d in s.docs) JobData(d.data()['tenderId'] as String, d.data())]);
  static Stream<List<JobData>> myBids(String uid) => _db
      .collection('bids')
      .where('uid', isEqualTo: uid)
      .snapshots()
      .map((s) => [for (final d in s.docs) JobData(d.id, d.data())]..sort((a, b) => (b.data['closesAt'] as num).compareTo(a.data['closesAt'] as num)));

  static Stream<List<JobData>> _rows(String path, String key) =>
      _db.collection(path).snapshots().map((s) => [for (final d in s.docs) JobData(d.id, d.data())]..sort((a, b) => b.text(key).compareTo(a.text(key))));
  static Stream<JobData?> _row(String path) => _db.doc(path).snapshots().map((d) => d.exists ? JobData(d.id, d.data()!) : null);

  /// The newest first.
  static Stream<List<JobData>> payments(String t) => _rows('tenants/$t/payments', 'number');
  static Stream<JobData?> payment(String t, String id) => _row('tenants/$t/payments/$id');
  static Stream<List<JobData>> paymentFiles(String t) => _rows('tenants/$t/paymentFiles', 'number');
  static Stream<List<JobData>> contracts(String t) => _rows('tenants/$t/contracts', 'number');
  static Stream<JobData?> contract(String t, String id) => _row('tenants/$t/contracts/$id');

  /// Finished work, of the business or of one contract. The newest first.
  static Stream<List<JobData>> work(String t, [String? contractId]) => _db
      .collection('tenants/$t/work')
      .where(contractId == null ? 'status' : 'contractId', isEqualTo: contractId ?? 'waiting')
      .snapshots()
      .map((s) => [for (final d in s.docs) JobData(d.id, d.data())]..sort((a, b) => b.text('to').compareTo(a.text('to'))));
  static Stream<List<JobData>> payees(String t) => _rows('tenants/$t/payees', 'number').map((all) => all..sort((a, b) => a.text('name').toLowerCase().compareTo(b.text('name').toLowerCase())));
  static Stream<JobData?> payee(String t, String id) => _row('tenants/$t/payees/$id');

  /// Quick quotes, the newest first.
  static Stream<List<JobData>> quotes(String t) => _rows('tenants/$t/quotes', 'number');
  static Stream<JobData?> quote(String t, String id) => _row('tenants/$t/quotes/$id');

  /// Staff transport. [area] is drivers or vehicles.
  static Stream<List<JobData>> fleet(String t, String area) => _rows('tenants/$t/$area', area == 'drivers' ? 'name' : 'registration').map((all) => all.reversed.toList());
  static Stream<JobData?> fleetItem(String t, String area, String id) => _row('tenants/$t/$area/$id');
  static Stream<List<JobData>> trips(String t, String date) => _db
      .collection('tenants/$t/trips')
      .where('date', isEqualTo: date)
      .snapshots()
      .map((s) => [for (final d in s.docs) JobData(d.id, d.data())]..sort((a, b) => (a.data['from'] as num).compareTo(b.data['from'] as num)));

  /// Our own prices. Also for somebody who is not signed in.
  static Stream<Prices?> prices() => _db.doc('platform/prices').snapshots().map((d) => d.exists ? Prices(d.data()!) : null);
  static Stream<Map<String, dynamic>?> seller() => _db.doc('platform/seller').snapshots().map((d) => d.data());

  /// What the business owes eFundaHR. The newest first.
  static Stream<List<JobData>> invoices(String t) => _rows('tenants/$t/invoices', 'number');

  static Stream<Map<String, dynamic>?> person(String uid) => _db.doc('people/$uid').snapshots().map((d) => d.data());

  /// The jobs of a business: all for an administrator, otherwise where this person is on the panel. The newest first.
  static Stream<List<JobData>> jobs(Member me) {
    final all = _db.collection('tenants/${me.tenantId}/jobs');
    return (me.isAdmin ? all : all.where('panel', arrayContains: me.uid))
        .snapshots()
        .map((s) => [for (final d in s.docs) JobData(d.id, d.data())]..sort((a, b) => b.text('number').compareTo(a.text('number'))));
  }

  static Stream<List<Member>> members(String t) =>
      _db.collection('tenants/$t/members').orderBy('displayName').snapshots().map((s) => [for (final d in s.docs) Member.fromDoc(d)]);

  static Stream<List<Map<String, dynamic>>> apiKeys(String t) => _db
      .collection('tenants/$t/apiKeys')
      .orderBy('createdAt', descending: true)
      .snapshots()
      .map((s) => [for (final d in s.docs) {...d.data(), 'id': d.id}]);

  static Stream<List<Map<String, dynamic>>> auditLog(String t) => _db
      .collection('tenants/$t/auditLog')
      .orderBy('at', descending: true)
      .limit(200)
      .snapshots()
      .map((s) => [for (final d in s.docs) {...d.data(), 'id': d.id}]);
}
