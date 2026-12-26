import 'models.dart';

/// Same lists as functions/src/jobs/rules.ts.
const jobPapers = {'cv': 'CV', 'qualification': 'Qualifications', 'licence': 'Driving licence', 'other': 'Another document'};
const jobContracts = {'permanent': 'Permanent', 'fixed': 'Fixed term', 'parttime': 'Part time', 'casual': 'Casual'};
const interviewKinds = {'online': 'Video meeting', 'inPerson': 'In person', 'phone': 'Phone call'};

/// An advert, a full job or an application: a map from the server with an id.
class JobData {
  JobData(this.id, this.data);
  final String id;
  final Map<String, dynamic> data;
  String text(String k) => data[k] as String? ?? '';
  List<String> list(String k) => [...(data[k] as List? ?? const []).map((x) => '$x')];
  Map<String, dynamic>? map(String k) => data[k] is Map ? Map<String, dynamic>.from(data[k] as Map) : null;
  String get status => text('status');

  bool matches(String query) {
    final q = query.trim().toLowerCase();
    return q.isEmpty || '${text('title')} ${text('business')} ${text('location')} ${text('department')}'.toLowerCase().contains(q);
  }

  /// "Permanent · Vredenburg · R 18 500".
  String get line => [jobContracts[data['contract']] ?? '', text('location'), if (text('pay').isNotEmpty) text('pay')].where((x) => x.isNotEmpty).join(' · ');
}

/// The text to share an advert, for example on WhatsApp.
String advertText(JobData job, String url) => '${job.text('title')} at ${job.text('business')}\n${job.line}\nApply until ${job.text('closes')}:\n$url';

/// Who may see "Jobs" in the menu of a business.
String jobsLabel(Member me) => me.isAdmin ? 'Jobs' : 'Job panels';
