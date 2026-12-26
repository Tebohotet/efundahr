import 'models.dart';

/// Moments are milliseconds, shown in South African time, which has no summer time (functions/src/hours/time.ts).
DateTime _sa(int ms) => DateTime.fromMillisecondsSinceEpoch(ms, isUtc: true).add(const Duration(hours: 2));
String saDate(int ms) => _sa(ms).toIso8601String().substring(0, 10);
String saTime(int ms) => _sa(ms).toIso8601String().substring(11, 16);

String addDays(String date, int n) => DateTime.parse('${date}T00:00:00Z').add(Duration(days: n)).toIso8601String().substring(0, 10);

/// The Monday of the week.
String weekOf(String date) => addDays(date, 1 - DateTime.parse('${date}T00:00:00Z').weekday);

/// 450 → "7 h 30".
String duration(num minutes) => '${minutes ~/ 60} h ${(minutes % 60).round().toString().padLeft(2, '0')}';

const _days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
String dayName(String date) => '${_days[DateTime.parse('${date}T00:00:00Z').weekday - 1]} $date';

/// Time that somebody worked (functions/src/hours/hours.ts).
class WorkTime {
  WorkTime(this.id, this.data);
  final String id;
  final Map<String, dynamic> data;
  String text(String k) => data[k] as String? ?? '';
  int get from => (data['from'] as num).toInt();
  int? get to => (data['to'] as num?)?.toInt();
  int get minutes => (data['minutes'] as num?)?.toInt() ?? 0;
  int get breakMinutes => (data['breakMinutes'] as num?)?.toInt() ?? 0;
  bool get onBreak => data['breakFrom'] != null;
  bool get running => status == 'running';
  bool get paid => data['runId'] != null;
  String get status => data['status'] as String? ?? 'waiting';
  String get span => '${saTime(from)} to ${to == null ? 'now' : saTime(to!)}';
}

class Shift {
  Shift(Map<String, dynamic> d) : date = d['date'] as String, start = d['start'] as String, end = d['end'] as String;
  final String date, start, end;
}

/// How many planned shifts in a row somebody clocked in for, at most 15 minutes late. Days without a shift do not break
/// it. It is a "well done" and never changes any pay.
int shiftStreak(List<Shift> shifts, List<WorkTime> times, String today) {
  final first = <String, String>{};
  for (final t in times.where((t) => t.status != 'rejected')) {
    final at = saTime(t.from), date = t.text('date');
    if (first[date] == null || at.compareTo(first[date]!) < 0) first[date] = at;
  }
  int minutes(String t) => int.parse(t.substring(0, 2)) * 60 + int.parse(t.substring(3));
  var streak = 0;
  for (final s in [...shifts]..sort((a, b) => b.date.compareTo(a.date))) {
    if (s.date.compareTo(today) > 0) continue;
    final at = first[s.date];
    if (at == null && s.date == today) continue; // the day is not over
    if (at == null || minutes(at) > minutes(s.start) + 15) break;
    streak++;
  }
  return streak;
}

/// How the hours of a person are kept, on the employee record.
extension EmployeeTime on Employee {
  Map<String, dynamic> get time => Map<String, dynamic>.from(data['time'] as Map? ?? const {});
  bool get clocks => time['clock'] == true;
}
