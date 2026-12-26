import 'jobs.dart';
import 'models.dart';

/// Quick quotes (functions/src/procurement/quotes.ts).
const quoteLimitCents = 3000000;
const enoughPrices = 3;
const askedStates = {'asked': 'No answer yet', 'answered': 'Gave a price', 'declined': 'Does not want to'};

extension QuoteFields on JobData {
  List<Map<String, dynamic>> _maps(String k) => [for (final x in data[k] as List? ?? const []) Map<String, dynamic>.from(x as Map)];
  List<Map<String, dynamic>> get asked => _maps('suppliers');
  int get answered => asked.where((s) => s['state'] != 'asked').length;

  /// The prices, the lowest first. Empty until they are compared.
  List<Map<String, dynamic>> get prices => [for (final a in _maps('answers')) if (a['priceCents'] != null) a]..sort((a, b) => (a['priceCents'] as num).compareTo(b['priceCents'] as num));

  Map<String, dynamic>? supplier(String key) => asked.where((s) => s['key'] == key).firstOrNull;

  /// What to say before choosing this price. The server decides whether a reason is needed.
  List<String> attention(String key) => [
        if (prices.isNotEmpty && prices.first['priceCents'] != prices.where((p) => p['key'] == key).firstOrNull?['priceCents']) 'It is not the lowest price.',
        if (prices.length < enoughPrices) prices.length == 1 ? 'There is only 1 price.' : 'There are only ${prices.length} prices.',
      ];
}

/// The messages for WhatsApp. No price of anybody else, ever.
String askText(JobData q, String business, String url) =>
    'Hello! $business asks you for a price.\n${q.text('title')}, ${q.text('location')}\nAnswer before the end of ${q.text('answerBy')}:\n$url\n\nYou need no account. The link is only for you.';
String chosenText(JobData q, String business) => 'Hello! $business chose your price for ${q.text('title')} (${q.text('number')}): ${rands((q.data['choice'] as Map)['priceCents'])}. Please wait for our order before you start.';
String thanksText(JobData q, String business) => 'Hello! Thank you for your price for ${q.text('title')} (${q.text('number')}). $business chose somebody else this time.';
