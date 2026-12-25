import 'package:cloud_firestore/cloud_firestore.dart';

import '../models/models.dart';

/// Everything the app reads. It never writes here: see HrApi.
class Repository {
  const Repository._();
  static final _db = FirebaseFirestore.instance;

  static Stream<List<Member>> myMemberships(String uid) => _db
      .collectionGroup('members')
      .where('uid', isEqualTo: uid)
      .snapshots()
      .map((s) => [for (final d in s.docs) Member.fromDoc(d)].where((m) => m.status == 'active').toList());

  static Stream<Tenant?> tenant(String t) => _db.doc('tenants/$t').snapshots().map((d) => d.exists ? Tenant(d.id, d.data()!) : null);

  /// eFundaHR staff only.
  static Stream<List<Tenant>> tenants() => _db.collection('tenants').orderBy('name').snapshots().map((s) => [for (final d in s.docs) Tenant(d.id, d.data())]);

  static Stream<List<Employee>> employees(String t) =>
      _db.collection('tenants/$t/employees').orderBy('lastName').snapshots().map((s) => [for (final d in s.docs) Employee(d.id, d.data())]);

  static Stream<Employee?> employee(String t, String e) =>
      _db.doc('tenants/$t/employees/$e').snapshots().map((d) => d.exists ? Employee(d.id, d.data()!) : null);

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
