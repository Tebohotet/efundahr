import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../models/models.dart';
import '../../services/hr_api.dart';
import '../../widgets/common.dart';

/// What a supplier opens: /quote/{token}. Without an account.
class QuoteLinkPage extends StatefulWidget {
  const QuoteLinkPage({super.key, required this.token});
  final String token;

  @override
  State<QuoteLinkPage> createState() => _QuoteLinkPageState();
}

class _QuoteLinkPageState extends State<QuoteLinkPage> {
  late Future<Map<String, dynamic>> _load = _get();
  Future<Map<String, dynamic>> _get() => HrApi.call('openQuoteLink', {'token': widget.token});

  Future<void> _answer(Map? mine) async {
    final r = await FormDialog.show(
      context,
      FormDialog(
        title: 'Your price',
        intro: 'For everything together. Nobody sees your price before all prices are compared.',
        fields: const [
          FieldSpec('price', 'Price in rand, with VAT', required: true, hint: 'Like 1250 or 1250.50'),
          FieldSpec('ready', 'When you can do it', required: true, hint: 'Like: within 3 days'),
          FieldSpec('note', 'What is in it, and what is not', lines: 3),
        ],
        function: 'answerQuote',
        data: {'token': widget.token},
        initial: {if (mine?['priceCents'] != null) 'price': typed(mine!['priceCents']), 'ready': mine?['ready'], 'note': mine?['note']},
        action: 'Send',
      ),
    );
    if (r != null && mounted) setState(() => _load = _get());
  }

  Future<void> _no() async {
    if (await confirm(context, 'No price?', 'The business knows that it does not have to wait for you. Until the last day you can still send a price.', 'No, thank you') && mounted) {
      final r = await runChange(context, 'answerQuote', {'token': widget.token, 'decline': true});
      if (r != null && mounted) setState(() => _load = _get());
    }
  }

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Give a price',
        help: 'quoteLink',
        chat: false,
        scroll: true,
        child: FutureBuilder<Map<String, dynamic>>(
          future: _load,
          builder: (context, s) {
            if (s.hasError) return Message('${s.error}');
            if (!s.hasData) return const Center(child: CircularProgressIndicator());
            return QuoteRequest(d: s.data!, onAnswer: () => _answer(s.data!['mine'] as Map?), onNo: _no);
          },
        ),
      );
}

class QuoteRequest extends StatelessWidget {
  const QuoteRequest({super.key, required this.d, required this.onAnswer, required this.onNo});
  final Map<String, dynamic> d;
  final VoidCallback onAnswer, onNo;

  @override
  Widget build(BuildContext context) {
    final mine = d['mine'] as Map?, open = d['open'] == true;
    const bold = TextStyle(fontWeight: FontWeight.w600);
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 520),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Hello ${d['name']}', style: Theme.of(context).textTheme.headlineSmall),
          const SizedBox(height: 8),
          Text('${d['business']} asks you for a price.'),
          const SizedBox(height: 16),
          PaperCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${d['title']}', style: Theme.of(context).textTheme.titleLarge),
              Text('${d['number']} · ${d['location']}'),
              const SizedBox(height: 8),
              SelectableText('${d['what']}'),
            ]),
          ),
          const SizedBox(height: 16),
          if (mine != null) ...[
            Text(mine['priceCents'] == null ? 'You said: no price.' : 'Your price: ${rands(mine['priceCents'])}, ${mine['ready']}', style: bold),
            const SizedBox(height: 8),
          ],
          if (d['chosen'] == true)
            const Text('Your price was chosen. The business contacts you. Wait for the order before you start.', style: bold)
          else if (d['chosen'] == false)
            const Text('Somebody else was chosen this time. Thank you.', style: bold)
          else if (!open)
            const Text('Nobody can answer any more. The business compares the prices.', style: bold)
          else ...[
            Text('You can answer until the end of ${d['answerBy']}.'),
            const SizedBox(height: 12),
            Wrap(spacing: 8, runSpacing: 8, children: [
              FilledButton(onPressed: onAnswer, child: Text(mine == null ? 'Give my price' : 'Change my answer')),
              if (mine == null) OutlinedButton(onPressed: onNo, child: const Text('No, thank you')),
            ]),
          ],
          const SizedBox(height: 20),
          const Text('Answering is free. You never have to pay to get work. Does somebody ask for that? Then stop, and tell the business.', style: TextStyle(fontSize: 12)),
        ]),
      ),
    );
  }
}
