import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../models/models.dart';
import '../../services/hr_api.dart';
import '../../widgets/common.dart';

/// eFundaHR staff: apps that make businesses here and sign their people in (iLapha). Only after a signed agreement on live.
class PartnersPage extends StatefulWidget {
  const PartnersPage({super.key});

  @override
  State<PartnersPage> createState() => _PartnersPageState();
}

class _PartnersPageState extends State<PartnersPage> {
  late Future<Map<String, dynamic>> _all = HrApi.call('listPartners', const {});

  void _again() => setState(() => _all = HrApi.call('listPartners', const {}));

  Future<void> _edit(BuildContext context, Map<String, dynamic>? p) async {
    final r = await FormDialog.show(
      context,
      FormDialog(
        title: p == null ? 'Add a partner' : '${p['name']}',
        intro: 'A partner can make businesses here and sign its own people in. Ask its developer for the two addresses.',
        fields: [
          if (p == null) FieldSpec('app', 'App', required: true, options: {...sourceApps}..remove('manual')..remove('other')),
          const FieldSpec('keysUrl', 'Address of the public keys', required: true, hint: 'https://.../.well-known/jwks.json'),
          const FieldSpec('origins', 'Addresses of the app', required: true, lines: 2, hint: 'Where "Back" may go. One on each line'),
          const FieldSpec('active', 'Working', required: true, options: {'yes': 'Yes', 'no': 'No, stop it now'}),
        ],
        initial: {'keysUrl': p?['keysUrl'], 'origins': (p?['origins'] as List?)?.join('\n'), 'active': p?['active'] == false ? 'no' : 'yes'},
        function: 'savePartner',
        data: {if (p != null) 'app': p['app']},
      ),
    );
    if (r != null && mounted) _again();
  }

  Future<void> _key(BuildContext context, Map<String, dynamic> p) async {
    if (!await confirm(context, 'Make a new key for ${p['name']}?', 'The key before it stops at once.', 'Make a key') || !context.mounted) return;
    try {
      final r = await HrApi.call('makePartnerKey', {'app': p['app']});
      if (context.mounted) await showKeyOnce(context, '${r['key']}');
    } on ApiException catch (e) {
      if (context.mounted) say(context, e.message);
    }
    if (mounted) _again();
  }

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Partner apps',
        help: 'partners',
        child: FutureBuilder<Map<String, dynamic>>(
          future: _all,
          builder: (context, s) {
            if (s.hasError) return Message('${s.error}');
            if (!s.hasData || s.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
            final all = [for (final p in s.data!['partners'] as List) Map<String, dynamic>.from(p as Map)];
            return ListView(padding: const EdgeInsets.all(20), children: [
              Text('Tickets for this system are made for "${s.data!['aud']}".'),
              const SizedBox(height: 16),
              SectionLabel(numeral: 'I', title: 'Partners', trailing: FilledButton(onPressed: () => _edit(context, null), child: const Text('Add'))),
              if (all.isEmpty) const Text('No partner yet.'),
              for (final p in all) ...[
                AdminMenuCard(
                  icon: Icons.handshake_outlined,
                  title: '${p['name']}',
                  subtitle: '${(p['origins'] as List).join(', ')}\n${p['last4'] == null ? 'No key yet' : 'Key ends in ${p['last4']}'}',
                  trailing: Pill(p['active'] == true ? 'Working' : 'Stopped', tone: p['active'] == true ? 'sage' : 'outline'),
                  onTap: () => _edit(context, p),
                ),
                Align(alignment: Alignment.centerLeft, child: TextButton(onPressed: () => _key(context, p), child: Text(p['last4'] == null ? 'Make its key' : 'Make a new key'))),
              ],
            ]);
          },
        ),
      );
}
