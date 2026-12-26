import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../config/env.dart';
import '../../data/repository.dart';
import '../../models/models.dart';
import '../../widgets/common.dart';

/// Keys for other apps (Ilapha, eFundaSA, CatholicSA) that send people to eFundaHR.
class ConnectionsPage extends StatelessWidget {
  const ConnectionsPage({super.key, required this.tenantId});
  final String tenantId;

  Future<void> _create(BuildContext context) async {
    final r = await FormDialog.show(
      context,
      FormDialog(
        title: 'Connect an app',
        fields: [
          const FieldSpec('name', 'Name', required: true, hint: 'For example: Ilapha live'),
          FieldSpec('app', 'App', required: true, options: {...sourceApps}..remove('manual')),
        ],
        function: 'createApiKey',
        data: {'tenantId': tenantId},
        action: 'Create key',
      ),
    );
    if (r == null || !context.mounted) return;
    await showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => AlertDialog(
        title: const Text('Copy the key now'),
        content: SizedBox(
          width: 460,
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('It is shown only once. Store it as a server secret, never in an app or in a chat.'),
            const SizedBox(height: 12),
            SelectableText('${r['key']}', style: const TextStyle(fontFamily: 'monospace')),
          ]),
        ),
        actions: [
          OutlinedButton(onPressed: () => Clipboard.setData(ClipboardData(text: '${r['key']}')), child: const Text('Copy')),
          FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('I saved it')),
        ],
      ),
    );
  }

  Future<void> _revoke(BuildContext context, Map<String, dynamic> k) async {
    if (await confirm(context, 'Stop ${k['name']}?', 'The app cannot reach eFundaHR with this key any more. This cannot be undone.', 'Stop the key') && context.mounted) {
      await runChange(context, 'revokeApiKey', {'tenantId': tenantId, 'keyId': k['id']}, done: 'Key stopped.');
    }
  }

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Connected apps',
        help: 'connectedApps',
        child: Loaded<List<Map<String, dynamic>>>(
          source: 'ConnectionsPage',
          stream: Repository.apiKeys(tenantId),
          builder: (context, keys) => ListView(padding: const EdgeInsets.all(20), children: [
            const Text('Another app can send people to eFundaHR and see their status. It can never read ID, tax or bank numbers.'),
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton(onPressed: () => launchUrl(Uri.parse('${Env.developerUrl}/api/overview')), child: const Text('API documentation')),
            ),
            const SizedBox(height: 12),
            SectionLabel(numeral: 'I', title: 'Keys', trailing: FilledButton(onPressed: () => _create(context), child: const Text('Connect an app'))),
            if (keys.isEmpty) const Text('No app is connected.'),
            for (final k in keys)
              AdminMenuCard(
                icon: Icons.vpn_key_outlined,
                title: '${k['name']}',
                subtitle: '${sourceApps[k['app']] ?? k['app']} · ends in ${k['last4']}',
                trailing: Pill(k['active'] == true ? 'Working' : 'Stopped', tone: k['active'] == true ? 'sage' : 'outline'),
                onTap: () => k['active'] == true ? _revoke(context, k) : say(context, 'This key was stopped.'),
              ),
          ]),
        ),
      );
}
