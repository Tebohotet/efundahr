import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:efunda_core/efunda_core.dart';
import 'package:firebase_auth/firebase_auth.dart';

/// Where caught errors go: Firestore appLogs, read under eFundaHR staff → Error logs.
/// Only when someone is signed in (the rules require it). Never put names, ID or bank numbers in a message.
class FirestoreLogSink implements LogSink {
  static final _logs = FirebaseFirestore.instance.collection('appLogs');

  @override
  Future<void> write(LogEntry entry) async {
    if (FirebaseAuth.instance.currentUser == null) return;
    await _logs.add({...entry.toMap(), 'at': FieldValue.serverTimestamp()});
  }

  static Future<List<LogEntry>> recent() async {
    final snap = await _logs.orderBy('at', descending: true).limit(200).get();
    return [
      for (final d in snap.docs)
        LogEntry(
          id: d.id,
          level: d.data()['level'] as String? ?? 'info',
          message: d.data()['message'] as String? ?? '',
          source: d.data()['source'] as String?,
          stack: d.data()['stack'] as String?,
          userId: d.data()['userId'] as String?,
          orgId: d.data()['orgId'] as String?,
          appVersion: d.data()['appVersion'] as String?,
          platform: d.data()['platform'] as String?,
          time: (d.data()['at'] as Timestamp?)?.toDate(),
        ),
    ];
  }

  static Future<void> clear() async {
    final snap = await _logs.orderBy('at', descending: true).limit(200).get();
    final batch = FirebaseFirestore.instance.batch();
    for (final d in snap.docs) {
      batch.delete(d.reference);
    }
    await batch.commit();
  }
}
