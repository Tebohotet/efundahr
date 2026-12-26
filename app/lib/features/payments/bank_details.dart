import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../models/banks.dart';
import '../../models/jobs.dart';
import '../../models/models.dart';
import '../../models/payments.dart';
import '../../services/hr_api.dart';
import '../../widgets/common.dart';
import '../people/invite_link.dart';

List<FieldSpec> get _fields => [
      const FieldSpec('holder', 'Account holder', required: true),
      FieldSpec('bank', 'Bank', required: true, options: {for (final b in saBanks) b: b}),
      const FieldSpec('branchCode', 'Branch code', required: true, hint: '6 digits'),
      const FieldSpec('account', 'Account number', required: true),
      const FieldSpec('type', 'Account type', required: true, options: accountTypes),
    ];

/// Types bank details of a supplier: by the business, or by the supplier who won ({bidId}).
Future<Map<String, dynamic>?> editPayeeBank(BuildContext context, Map<String, dynamic> ids, String holder) => FormDialog.show(
      context,
      FormDialog(
        title: 'Bank details',
        intro: 'An administrator checks them before anything is paid. That can be a call.',
        fields: _fields,
        function: 'savePayeeBank',
        data: ids,
        initial: {'holder': holder, 'type': 'cheque'},
      ),
    );

/// Shows the full account to an administrator, with the question how it was checked.
Future<void> checkPayeeBank(BuildContext context, Member me, JobData payee) async {
  final ids = {'tenantId': me.tenantId, 'payeeId': payee.id};
  final b = await runChange(context, 'openPayeeBank', ids);
  if (b == null || b['saved'] != true || !context.mounted) return;
  final choice = await showDialog<String>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(payee.text('name')),
      content: SizedBox(
        width: 420,
        child: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            for (final w in b['warnings'] as List) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text('$w', style: const TextStyle(color: AppColors.red, fontWeight: FontWeight.w600))),
            Facts({
              'Account holder': '${b['holder']}',
              'Bank': '${b['bank']}',
              'Branch code': '${b['branchCode']}',
              'Account number': '${b['account']}',
              'Account type': accountTypes[b['type']] ?? '',
              if (b['byLink'] == true) 'Typed by': 'The person, with a link',
            }),
            if (b['status'] == 'pending')
              const Padding(
                padding: EdgeInsets.only(top: 12),
                child: Text('Fraud with invoices starts with "our bank details changed". Call the supplier on a number that you already had, never on one from the email or the letter.'),
              ),
          ]),
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close')),
        if (b['status'] == 'pending') ...[
          OutlinedButton(onPressed: () => Navigator.pop(ctx, 'rejected'), child: const Text('Not right')),
          FilledButton(onPressed: () => Navigator.pop(ctx, 'verified'), child: const Text('It is right')),
        ],
      ],
    ),
  );
  if (choice == null || !context.mounted) return;
  final data = {...ids, 'status': choice, 'version': b['version']};
  if (choice == 'rejected') {
    await FormDialog.show(context, FormDialog(title: 'What is not right?', fields: const [FieldSpec('note', 'Reason', required: true)], function: 'decidePayeeBank', data: data));
    return;
  }
  final how = await showDialog<String>(
    context: context,
    builder: (ctx) => SimpleDialog(title: const Text('How did you check it?'), children: [
      for (final h in bankChecks.entries)
        if (h.key != 'name' || payee.text('type') == 'person') SimpleDialogOption(onPressed: () => Navigator.pop(ctx, h.key), child: Text(h.value)),
    ]),
  );
  if (how != null && context.mounted) await runChange(context, 'decidePayeeBank', {...data, 'how': how}, done: 'The bank details are checked.');
}

/// A link for somebody without a login, for WhatsApp.
Future<void> sharePayLink(BuildContext context, Member me, JobData payee, String business) async {
  final r = await runChange(context, 'createPayLink', {'tenantId': me.tenantId, 'payeeId': payee.id});
  if (r == null || !context.mounted) return;
  final base = kIsWeb ? Uri.base.origin : r['base'] as String?;
  if (base == null) return say(context, 'On the emulators, make the link in the web app.');
  final url = '$base/#/bank/${r['token']}';
  final text = payLinkText(business, url);
  await showDialog<void>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text('Ask ${payee.text('name')}'),
      content: SizedBox(
        width: 440,
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Whoever opens this link can type where the money goes. Send it only to the person. It works once, for 14 days. A new link stops this one.'),
          const SizedBox(height: 12),
          SelectableText(url, style: const TextStyle(color: AppColors.stone)),
        ]),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close')),
        OutlinedButton.icon(
          onPressed: () async {
            await Clipboard.setData(ClipboardData(text: text));
            if (ctx.mounted) say(ctx, 'Copied. Paste it in any app.');
          },
          icon: const Icon(Icons.copy, size: 18),
          label: const Text('Copy'),
        ),
        FilledButton.icon(onPressed: () => launchUrl(whatsApp(text, payee.text('phone')), mode: LaunchMode.externalApplication), icon: const Icon(Icons.chat, size: 18), label: const Text('WhatsApp')),
      ],
    ),
  );
}

String payLinkText(String business, String url) =>
    'Hello! $business wants to pay you. Open this link within 14 days and fill in your bank account:\n$url\n\nThe link is only for you. We never ask for your PIN, password, card number or a payment.';

/// What that link opens: /bank/{token}.
class PayLinkPage extends StatefulWidget {
  const PayLinkPage({super.key, required this.token});
  final String token;

  @override
  State<PayLinkPage> createState() => _PayLinkPageState();
}

class _PayLinkPageState extends State<PayLinkPage> {
  late final Future<Map<String, dynamic>> _load = HrApi.call('openPayLink', {'token': widget.token});
  bool _done = false;

  Future<void> _fill(String name) async {
    final r = await FormDialog.show(
      context,
      FormDialog(title: 'Your bank account', intro: 'Check the number well. The money goes to this account.', fields: _fields, function: 'savePayLinkBank', data: {'token': widget.token}, initial: {'holder': name}, action: 'Send'),
    );
    if (r != null && mounted) setState(() => _done = true);
  }

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Money for you',
        help: 'bankLink',
        chat: false,
        scroll: true,
        child: FutureBuilder<Map<String, dynamic>>(
          future: _load,
          builder: (context, s) {
            if (s.hasError) return Message('${s.error}');
            if (!s.hasData) return const Center(child: CircularProgressIndicator());
            final d = s.data!, title = Theme.of(context).textTheme.headlineSmall;
            return Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 440),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: _done
                    ? [
                        Text('Thank you', style: title),
                        const SizedBox(height: 8),
                        Text('${d['business']} checks your details and then pays. You can close this page.'),
                      ]
                    : [
                        Text('Hello ${d['name']}', style: title),
                        const SizedBox(height: 8),
                        Text('${d['business']} wants to pay you. Fill in where the money must go.'),
                        const SizedBox(height: 12),
                        for (final x in d['payments'] as List) Text('${rands((x as Map)['amountCents'])} · ${x['reference']}', style: const TextStyle(fontWeight: FontWeight.w600)),
                        const SizedBox(height: 16),
                        FilledButton(onPressed: () => _fill('${d['name']}'), child: const Text('Fill in my bank account')),
                        const SizedBox(height: 16),
                        const Text('We never ask for your PIN, password, one-time PIN or card number, and you never pay to get your money. Does somebody ask for that? Then stop.', style: TextStyle(fontWeight: FontWeight.w600)),
                        const SizedBox(height: 8),
                        const Text('Is this not you, or do you not expect money from this business? Then close this page.', style: TextStyle(fontSize: 12)),
                      ]),
              ),
            );
          },
        ),
      );
}
