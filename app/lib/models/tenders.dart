import 'hours.dart';
import 'jobs.dart';
import 'models.dart';

/// Same lists as functions/src/procurement/rules.ts.
const tenderKinds = {'goods': 'Goods', 'services': 'Services', 'works': 'Building and repairs'};
const bidPapers = {
  'quote': 'Quotation with the price',
  'forms': 'Filled-in tender forms',
  'technical': 'Technical proposal',
  'registration': 'Company registration (CIPC)',
  'tax': 'Tax compliance status',
  'bbbee': 'B-BBEE certificate or affidavit',
  'coida': 'Letter of good standing (COIDA)',
  'references': 'References',
  'other': 'Another document',
};

String moment(int ms) => '${dayName(saDate(ms))} at ${saTime(ms)}';

/// What tenders and bids add to the shared map class.
extension TenderFields on JobData {
  int get closesAt => (data['closesAt'] as num?)?.toInt() ?? 0;
  bool get over => closesAt <= DateTime.now().millisecondsSinceEpoch;
  String get closes => moment(closesAt);
  String get kindLine => [tenderKinds[data['kind']] ?? '', text('location')].where((x) => x.isNotEmpty).join(' · ');

  /// "Experience: 30", and the price with what is left.
  List<String> get points => [
        for (final c in data['criteria'] as List? ?? const []) '${(c as Map)['name']}: ${c['weight']}',
        if ((data['priceWeight'] as num? ?? 0) > 0) 'Price: ${data['priceWeight']}',
      ];
}

String tenderText(JobData t, String url) => 'Tender ${t.text('number')}: ${t.text('title')}\n${t.text('business')} · ${t.kindLine}\nBid until ${t.closes}:\n$url';

/// The people who run tenders. Everybody else sees only the tenders where they are on the panel.
bool runsTenders(Member me) => me.isAdmin || me.has(Roles.buyer);
