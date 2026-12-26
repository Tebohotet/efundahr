import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../models/models.dart';
import '../../services/hr_api.dart';
import '../../widgets/common.dart';

/// The text that somebody gets. No name of the person: a message can be forwarded.
String inviteText(String business, String url) =>
    'Hello! $business asks you to fill in your details on eFundaHR, so that you can be paid. Open this link within 7 days:\n$url\n\nThe link is only for you. Do not send it on.';

/// WhatsApp, with the chat of this number open when we know it (+27821234567).
Uri whatsApp(String text, String phone) {
  final digits = phone.replaceAll(RegExp(r'\D'), '');
  return Uri.parse('https://wa.me/$digits?text=${Uri.encodeComponent(text)}');
}

/// Makes a link that works once, and offers WhatsApp or copying.
Future<void> shareInvite(BuildContext context, Member me, Employee e, String business) async {
  final r = await runChange(context, 'createInviteLink', {'tenantId': me.tenantId, 'employeeId': e.id});
  if (r == null || !context.mounted) return;
  // On the web the address of this app itself, so that it also works on the emulators.
  final base = kIsWeb ? Uri.base.origin : r['base'] as String?;
  if (base == null) return say(context, 'On the emulators, make the link in the web app.');
  final url = '$base/#/join/${r['token']}';
  final text = inviteText(business, url);
  await showDialog<void>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text('Invite ${e.name}'),
      content: SizedBox(
        width: 440,
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Whoever opens this link first can fill in this record. Send it only to the person. It works once, for 7 days. A new link stops this one.'),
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
        FilledButton.icon(onPressed: () => launchUrl(whatsApp(text, e.text('phone')), mode: LaunchMode.externalApplication), icon: const Icon(Icons.chat, size: 18), label: const Text('WhatsApp')),
      ],
    ),
  );
}

/// What a link opens: /join/{token}. The person says which email address they use, and then signs in.
class JoinPage extends StatefulWidget {
  const JoinPage({super.key, required this.token});
  final String token;

  @override
  State<JoinPage> createState() => _JoinPageState();
}

class _JoinPageState extends State<JoinPage> {
  late final Future<Map<String, dynamic>> _invite = HrApi.call('openInviteLink', {'token': widget.token});
  final _email = TextEditingController();
  String? _error, _accepted;
  bool _busy = false;

  @override
  void dispose() {
    _email.dispose();
    super.dispose();
  }

  Future<void> _accept() async {
    setState(() => _busy = true);
    try {
      final r = await HrApi.call('acceptInviteLink', {'token': widget.token, 'email': _email.text});
      if (mounted) setState(() => _accepted = '${r['email']}');
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _signIn() => Navigator.of(context).popUntil((r) => r.isFirst);

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Invitation',
        help: 'join',
        chat: false,
        scroll: true,
        child: FutureBuilder<Map<String, dynamic>>(
          future: _invite,
          builder: (context, s) {
            if (s.hasError) return Message('${s.error}');
            if (!s.hasData) return const Center(child: CircularProgressIndicator());
            final title = Theme.of(context).textTheme.headlineSmall;
            return Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 440),
                child: _accepted != null
                    ? Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('Almost done', style: title),
                        const SizedBox(height: 8),
                        Text('Now sign in with $_accepted. Is it a Google address? Then choose Sign in with Google. If not, choose Use email and password instead, and then Set or forgot password?.'),
                        const SizedBox(height: 16),
                        FilledButton(onPressed: _signIn, child: const Text('Sign in')),
                      ])
                    : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('Hello ${s.data!['firstName']}', style: title),
                        const SizedBox(height: 8),
                        Text('${s.data!['business']} asks you to fill in your details, so that you can be paid. Which email address do you want to use?'),
                        const SizedBox(height: 12),
                        TextField(
                          controller: _email,
                          keyboardType: TextInputType.emailAddress,
                          autofillHints: const [AutofillHints.email],
                          decoration: const InputDecoration(labelText: 'Your email address', helperText: 'Check it well. You must be able to read this mailbox.'),
                        ),
                        if (_error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_error!, style: const TextStyle(color: AppColors.red, fontWeight: FontWeight.w600))),
                        const SizedBox(height: 16),
                        FilledButton(onPressed: _busy ? null : _accept, child: Text(_busy ? 'One moment...' : 'Continue')),
                        const SizedBox(height: 12),
                        const Text('Is this not you, or do you not know this business? Then close this page.', style: TextStyle(fontSize: 12)),
                      ]),
              ),
            );
          },
        ),
      );
}
