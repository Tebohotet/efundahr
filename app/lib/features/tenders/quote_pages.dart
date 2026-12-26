import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../data/repository.dart';
import '../../models/hours.dart';
import '../../models/jobs.dart';
import '../../models/models.dart';
import '../../models/payments.dart';
import '../../models/quotes.dart';
import '../../models/status_book.dart';
import '../../services/uploads.dart';
import '../../widgets/common.dart';
import '../payments/contract_pages.dart';
import '../payments/payee_pages.dart';
import '../people/invite_link.dart';

String _today() => saDate(DateTime.now().millisecondsSinceEpoch);
Future<Map<String, String>> _known(Member me, [List<Map<String, dynamic>> without = const []]) async => {
      for (final s in await Repository.payees(me.tenantId).first)
        if (s.status == 'active' && s.text('type') == 'supplier' && !without.any((x) => x['payeeId'] == s.id)) s.id: s.text('name'),
    };
const _others = FieldSpec('others', 'Other suppliers, one on each line', lines: 3, hint: 'Like: Coast Plumbers, 082 123 4567');

/// Small things that need no tender: the requests and the limit.
class QuotesPage extends StatelessWidget {
  const QuotesPage({super.key, required this.me});
  final Member me;

  Future<void> _new(BuildContext context) async {
    final known = await _known(me);
    if (!context.mounted) return;
    final r = await FormDialog.show(
      context,
      FormDialog(
        title: 'Ask for a price',
        intro: 'Ask at least three. On the next page you send each one a link.',
        fields: [
          const FieldSpec('title', 'What you need', required: true, hint: 'Like: Fix the front gate'),
          const FieldSpec('what', 'The details', required: true, lines: 4, hint: 'Sizes, numbers, and when. It cannot change later'),
          const FieldSpec('location', 'Place', required: true),
          const FieldSpec('answerBy', 'Last day to answer', required: true, isDate: true),
          if (known.isNotEmpty) FieldSpec('known', 'Your suppliers', options: known, multi: true),
          _others,
        ],
        function: 'saveQuote',
        data: {'tenantId': me.tenantId},
        initial: {'answerBy': addDays(_today(), 5)},
        action: 'Next',
      ),
    );
    if (r != null && context.mounted) QuotePage.open(context, me, r['quoteId'] as String);
  }

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Quick quotes',
        help: 'quotes',
        child: Loaded<Tenant?>(
          source: 'QuotesPage',
          stream: Repository.tenant(me.tenantId),
          builder: (context, t) {
            final limit = t?.data['quoteLimitCents'] ?? quoteLimitCents;
            return Loaded<List<JobData>>(
              source: 'QuotesPage',
              stream: Repository.quotes(me.tenantId),
              builder: (context, all) => ListView(padding: const EdgeInsets.all(20), children: [
                Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  FilledButton.icon(onPressed: () => _new(context), icon: const Icon(Icons.add, size: 18), label: const Text('Ask for a price')),
                  if (me.isAdmin)
                    TextButton(
                      onPressed: () => FormDialog.show(
                        context,
                        FormDialog(title: 'Limit of a quick quote', intro: 'Above this amount somebody must publish a tender.', fields: const [FieldSpec('limit', 'In rand, with VAT', required: true)], function: 'saveQuoteLimit', data: {'tenantId': me.tenantId}, initial: {'limit': typed(limit)}),
                      ),
                      child: const Text('Change the limit'),
                    ),
                ]),
                const SizedBox(height: 8),
                Text('For everything up to ${rands(limit)}. Above that you need a tender.'),
                const SizedBox(height: 20),
                if (all.isEmpty) const Text('You have not asked for a price yet.'),
                for (final q in all)
                  AdminMenuCard(
                    icon: Icons.request_quote_outlined,
                    title: '${q.text('number')} · ${q.text('title')}',
                    subtitle: q.status == 'chosen' ? '${(q.data['choice'] as Map)['name']} · ${rands((q.data['choice'] as Map)['priceCents'])}' : '${q.answered} of ${q.asked.length} answered · until ${q.text('answerBy')}',
                    trailing: StatusPill('quote', q.status),
                    onTap: () => QuotePage.open(context, me, q.id),
                  ),
              ]),
            );
          },
        ),
      );
}

/// One request: send the links, compare, choose.
class QuotePage extends StatefulWidget {
  const QuotePage({super.key, required this.me, required this.quoteId});
  final Member me;
  final String quoteId;

  static void open(BuildContext context, Member me, String quoteId) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => QuotePage(me: me, quoteId: quoteId)));

  @override
  State<QuotePage> createState() => _QuotePageState();
}

class _QuotePageState extends State<QuotePage> {
  bool _uploading = false;
  Member get me => widget.me;
  Map<String, dynamic> get _ids => {'tenantId': me.tenantId, 'quoteId': widget.quoteId};

  Future<void> _link(JobData q, Map<String, dynamic> s, String business) async {
    final r = await runChange(context, 'createQuoteLink', {..._ids, 'key': s['key']});
    if (r == null || !mounted) return;
    final base = kIsWeb ? Uri.base.origin : r['base'] as String?;
    if (base == null) return say(context, 'On the emulators, make the link in the web app.');
    final text = askText(q, business, '$base/#/quote/${r['token']}');
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Ask ${s['name']}'),
        content: SizedBox(width: 440, child: SingleChildScrollView(child: SelectableText(text))),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close')),
          OutlinedButton(
            onPressed: () async {
              await Clipboard.setData(ClipboardData(text: text));
              if (ctx.mounted) say(ctx, 'Copied. Paste it in any app.');
            },
            child: const Text('Copy'),
          ),
          FilledButton(onPressed: () => _whatsApp(text, s), child: const Text('WhatsApp')),
        ],
      ),
    );
  }

  Future<void> _whatsApp(String text, Map<String, dynamic> s) => launchUrl(whatsApp(text, '${s['phone'] ?? ''}'), mode: LaunchMode.externalApplication);

  Future<void> _type(Map<String, dynamic> s) => FormDialog.show(
        context,
        FormDialog(
          title: 'Answer of ${s['name']}',
          intro: 'For a supplier who called or sent a message. The activity log shows that you typed it.',
          fields: const [
            FieldSpec('decline', 'Does the supplier want to?', options: {'no': 'Yes, this is the price', 'yes': 'No'}, required: true),
            FieldSpec('price', 'Price in rand, with VAT'),
            FieldSpec('ready', 'When', hint: 'Like: within 3 days'),
            FieldSpec('note', 'Note', lines: 2),
          ],
          function: 'typeQuote',
          data: {..._ids, 'key': s['key']},
          initial: const {'decline': 'no'},
        ),
      );

  Future<void> _more(JobData q) async {
    final known = await _known(me, q.asked);
    if (!mounted) return;
    await FormDialog.show(
      context,
      FormDialog(
        title: 'More time or suppliers',
        fields: [const FieldSpec('answerBy', 'Last day to answer', required: true, isDate: true), if (known.isNotEmpty) FieldSpec('known', 'Your suppliers', options: known, multi: true), _others],
        function: 'extendQuote',
        data: _ids,
        initial: {'answerBy': q.text('answerBy')},
      ),
    );
  }

  Future<void> _compare(JobData q) async {
    final open = q.asked.length - q.answered;
    if (await confirm(context, 'Compare the prices?', '${open == 0 ? 'Everybody answered.' : '$open did not answer yet, and cannot any more after this.'} The prices open, and stay as they are.', 'Compare') && mounted) {
      await runChange(context, 'compareQuote', _ids);
    }
  }

  Future<void> _choose(JobData q, Map<String, dynamic> a) async {
    final s = q.supplier('${a['key']}')!, attention = q.attention('${a['key']}');
    await FormDialog.show(
      context,
      FormDialog(
        title: 'Choose ${s['name']}?',
        intro: ['${rands(a['priceCents'])}, ${a['ready']}.', ...attention, 'You cannot approve the payment for it later.'].join(' '),
        fields: [FieldSpec('reason', 'Reason', required: attention.isNotEmpty, lines: 2)],
        function: 'chooseQuote',
        data: {..._ids, 'key': a['key']},
        action: 'Choose',
      ),
    );
  }

  Future<void> _addFile() async {
    final f = await uploadFile(context, 'tenants/${me.tenantId}/quotes/${widget.quoteId}', 'file', () => setState(() => _uploading = true));
    if (!mounted) return;
    setState(() => _uploading = false);
    if (f != null) await runChange(context, 'addMoneyFile', {'tenantId': me.tenantId, 'area': 'quotes', 'id': widget.quoteId, ...f}, done: 'Added.');
  }

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Quick quote',
        help: 'quote',
        child: Loaded<Tenant?>(
          source: 'QuotePage',
          stream: Repository.tenant(me.tenantId),
          builder: (context, tenant) => Loaded<JobData?>(
            source: 'QuotePage',
            stream: Repository.quote(me.tenantId, widget.quoteId),
            builder: (context, q) => q == null ? const Message('This request does not exist.') : _page(context, q, tenant),
          ),
        ),
      );

  Widget _page(BuildContext context, JobData q, Tenant? tenant) {
    final business = tenant?.name ?? '', open = q.status == 'open', late = q.text('answerBy').compareTo(_today()) < 0;
    final choice = q.map('choice');
    return ListView(padding: const EdgeInsets.all(20), children: [
      Wrap(spacing: 12, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
        Text(q.text('title'), style: Theme.of(context).textTheme.headlineMedium),
        StatusPill('quote', q.status),
      ]),
      Text('${q.text('number')} · ${q.text('location')} · answer until ${q.text('answerBy')}'),
      const SizedBox(height: 4),
      Text(StatusBook.of('quote', q.status).help),
      if (q.text('reason').isNotEmpty) Text('Reason: ${q.text('reason')}', style: const TextStyle(fontWeight: FontWeight.w600)),
      if (open && late) const Text('The last day is over, and nobody gave a price. Give more time.', style: TextStyle(color: AppColors.red, fontWeight: FontWeight.w600)),
      const SizedBox(height: 16),
      Wrap(spacing: 8, runSpacing: 8, children: [
        if (open && q.answered > 0) FilledButton(onPressed: () => _compare(q), child: const Text('Compare the prices')),
        if (open) OutlinedButton(onPressed: () => _more(q), child: const Text('More time or suppliers')),
        if (choice != null && tenant!.modules.contains('payments'))
          FilledButton.icon(
            onPressed: () => ContractsPage.edit(context, me, from: {'payeeId': choice['payeeId'], 'tender': q.text('number'), 'title': q.text('title'), 'what': q.text('what'), 'price': typed(choice['priceCents']), 'unit': 'job'}),
            icon: const Icon(Icons.handshake_outlined, size: 18),
            label: const Text('Make the contract'),
          ),
        if (choice != null) OutlinedButton(onPressed: () => PayeePage.open(context, me, '${choice['payeeId']}'), child: const Text('Open the supplier')),
        if (open || q.status == 'comparing')
          TextButton(
            onPressed: () => FormDialog.show(context, FormDialog(title: 'Cancel this request?', fields: const [FieldSpec('reason', 'Reason', required: true)], function: 'cancelQuote', data: _ids, action: 'Cancel the request')),
            child: const Text('Cancel it'),
          ),
      ]),
      const SizedBox(height: 24),
      SectionLabel(numeral: 'I', title: open ? 'Suppliers (${q.answered} of ${q.asked.length} answered)' : 'Answers'),
      if (choice != null) ...[
        Text('${choice['name']} was chosen on ${choice['on']}.${choice['reason'] == null ? '' : ' Reason: ${choice['reason']}'}', style: const TextStyle(fontWeight: FontWeight.w600)),
        const SizedBox(height: 8),
      ],
      QuoteAnswers(
        q: q,
        onLink: open && !late ? (s) => _link(q, s, business) : null,
        onType: open && !late ? _type : null,
        onChoose: q.status == 'comparing' ? (a) => _choose(q, a) : null,
        onTell: choice == null ? null : (s) => _whatsApp(s['key'] == choice['key'] ? chosenText(q, business) : thanksText(q, business), s),
      ),
      const SizedBox(height: 24),
      const SectionLabel(numeral: 'II', title: 'What you asked'),
      SelectableText(q.text('what')),
      if (!open && q.status != 'cancelled') ...[
        const SizedBox(height: 24),
        const SectionLabel(numeral: 'III', title: 'Quotations'),
        if (q.fileNames.isEmpty) const Text('Did a supplier send a quotation as a photo or PDF? Keep it here as proof.'),
        MoneyFiles(me: me, area: 'quotes', id: q.id, names: q.fileNames),
        Align(
          alignment: Alignment.centerLeft,
          child: OutlinedButton.icon(onPressed: _uploading ? null : _addFile, icon: const Icon(Icons.upload_file, size: 18), label: Text(_uploading ? 'Uploading...' : 'Add a quotation')),
        ),
      ],
    ]);
  }
}

/// Who was asked and, after the comparison, the prices with the lowest on top.
class QuoteAnswers extends StatelessWidget {
  const QuoteAnswers({super.key, required this.q, this.onLink, this.onType, this.onChoose, this.onTell});
  final JobData q;
  final void Function(Map<String, dynamic> supplier)? onLink, onType, onTell;
  final void Function(Map<String, dynamic> answer)? onChoose;

  Widget _card(BuildContext context, Map<String, dynamic> s, [Map<String, dynamic>? a]) {
    final state = '${s['state']}', chosen = q.map('choice')?['key'] == s['key'];
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: PaperCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Wrap(spacing: 10, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
            Text(a == null ? '${s['name']}' : '${rands(a['priceCents'])} · ${s['name']}', style: Theme.of(context).textTheme.titleMedium),
            if (chosen) const Pill('Chosen', tone: 'sage'),
            if (a == null) Pill(askedStates[state] ?? state, tone: state == 'answered' ? 'sage' : 'outline'),
            if (a != null && q.prices.first['priceCents'] == a['priceCents']) const Pill('Lowest', tone: 'outline'),
          ]),
          if (a?['ready'] != null) Text('When: ${a!['ready']}'),
          if (a?['note'] != null) Text('${a!['note']}'),
          if (s['typedBy'] != null) const Text('Typed by your business', style: TextStyle(fontStyle: FontStyle.italic)),
          const SizedBox(height: 6),
          Wrap(spacing: 8, runSpacing: 8, children: [
            if (onLink != null && s['typedBy'] == null) state == 'asked' ? FilledButton(onPressed: () => onLink!(s), child: const Text('Send the link')) : TextButton(onPressed: () => onLink!(s), child: const Text('New link')),
            if (onType != null && (state == 'asked' || s['typedBy'] != null)) TextButton(onPressed: () => onType!(s), child: const Text('Type the answer')),
            if (a != null && onChoose != null) OutlinedButton(onPressed: () => onChoose!(a), child: const Text('Choose')),
            if (a != null && onTell != null && '${s['phone'] ?? ''}'.isNotEmpty) TextButton(onPressed: () => onTell!(s), child: Text(chosen ? 'Tell them on WhatsApp' : 'Say thank you on WhatsApp')),
          ]),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        for (final a in q.prices) _card(context, q.supplier('${a['key']}')!, a),
        for (final s in q.asked)
          if (!q.prices.any((a) => a['key'] == s['key'])) _card(context, s),
      ]);
}
