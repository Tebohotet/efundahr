import 'dart:convert';

import 'package:efunda_docs/efunda_docs.dart';
import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/jobs.dart';
import '../../models/models.dart';
import '../../models/payments.dart';
import '../../models/status_book.dart';
import '../../services/hr_api.dart';
import '../../services/uploads.dart';
import '../../widgets/common.dart';
import 'bank_details.dart';
import 'payment_pages.dart';

/// Suppliers, and people who get money back.
class PayeesPage extends StatefulWidget {
  const PayeesPage({super.key, required this.me});
  final Member me;

  static const _fields = [
    FieldSpec('name', 'Name', required: true),
    FieldSpec('regNo', 'Registration number', hint: 'Like 2019/123456/07'),
    FieldSpec('vatNo', 'VAT number'),
    FieldSpec('contact', 'Contact person'),
    FieldSpec('phone', 'Phone', hint: 'A number you know is right. You call it when bank details change.'),
    FieldSpec('email', 'Email'),
    FieldSpec('address', 'Address'),
  ];
  static Future<void> edit(BuildContext context, Member me, [JobData? s]) async {
    final r = await FormDialog.show(
      context,
      FormDialog(
        title: s == null ? 'Add a supplier or person' : 'Change the details',
        fields: [if (s == null) const FieldSpec('type', 'Who is it', options: payeeTypes, required: true), ..._fields],
        function: 'savePayee',
        data: {'tenantId': me.tenantId, if (s != null) 'payeeId': s.id},
        initial: s?.data ?? const {'type': 'supplier'},
      ),
    );
    if (r != null && s == null && context.mounted) PayeePage.open(context, me, r['payeeId'] as String);
  }

  @override
  State<PayeesPage> createState() => _PayeesPageState();
}

class _PayeesPageState extends State<PayeesPage> {
  String _query = '';

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Suppliers and people',
        help: 'payees',
        child: Loaded<List<JobData>>(
          source: 'PayeesPage',
          stream: Repository.payees(widget.me.tenantId),
          builder: (context, all) {
            final q = _query.trim().toLowerCase();
            final shown = [for (final s in all) if ('${s.text('name')} ${s.text('number')}'.toLowerCase().contains(q)) s];
            return ListView(padding: const EdgeInsets.all(20), children: [
              SectionLabel(
                numeral: 'I',
                title: 'Who gets money',
                trailing: preparesPayments(widget.me) ? FilledButton.icon(onPressed: () => PayeesPage.edit(context, widget.me), icon: const Icon(Icons.add, size: 18), label: const Text('Add')) : null,
              ),
              TextField(decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Name or number', isDense: true), onChanged: (v) => setState(() => _query = v)),
              const SizedBox(height: 16),
              if (shown.isEmpty) Text(all.isEmpty ? 'Nobody yet.' : 'Nothing matches.'),
              for (final s in shown) PayeeCard(me: widget.me, s: s),
            ]);
          },
        ),
      );
}

class PayeeCard extends StatelessWidget {
  const PayeeCard({super.key, required this.me, required this.s});
  final Member me;
  final JobData s;

  @override
  Widget build(BuildContext context) => AdminMenuCard(
        icon: s.text('type') == 'person' ? Icons.person_outline : Icons.storefront_outlined,
        title: s.text('name'),
        subtitle: '${s.text('number')} · bank details: ${StatusBook.of('bank', s.bankStatus).label.toLowerCase()}',
        trailing: s.status == 'blocked' ? StatusPill('payee', s.status) : null,
        onTap: () => PayeePage.open(context, me, s.id),
      );
}

class PayeePage extends StatefulWidget {
  const PayeePage({super.key, required this.me, required this.payeeId});
  final Member me;
  final String payeeId;

  static void open(BuildContext context, Member me, String payeeId) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => PayeePage(me: me, payeeId: payeeId)));

  @override
  State<PayeePage> createState() => _PayeePageState();
}

class _PayeePageState extends State<PayeePage> {
  bool _uploading = false;
  Member get me => widget.me;
  Map<String, dynamic> get _ids => {'tenantId': me.tenantId, 'payeeId': widget.payeeId};

  Future<void> _addFile() async {
    final f = await uploadFile(context, 'tenants/${me.tenantId}/payees/${widget.payeeId}', 'file', () => setState(() => _uploading = true));
    if (!mounted) return;
    setState(() => _uploading = false);
    if (f != null) await runChange(context, 'addMoneyFile', {'tenantId': me.tenantId, 'area': 'payees', 'id': widget.payeeId, ...f}, done: 'Added.');
  }

  Future<void> _link(JobData s) async {
    final b = await Repository.tenant(me.tenantId).first;
    if (mounted) await sharePayLink(context, me, s, b?.name ?? 'We');
  }

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Supplier or person',
        help: 'payee',
        child: Loaded<JobData?>(
          source: 'PayeePage',
          stream: Repository.payee(me.tenantId, widget.payeeId),
          builder: (context, s) {
            if (s == null) return const Message('This supplier does not exist.');
            final edits = preparesPayments(me), saved = s.bankStatus != 'missing';
            final awards = s.data['awards'] as List? ?? const [];
            return ListView(padding: const EdgeInsets.all(20), children: [
              Wrap(spacing: 12, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                Text(s.text('name'), style: Theme.of(context).textTheme.headlineMedium),
                StatusPill('payee', s.status),
              ]),
              Text('${s.text('number')} · ${payeeTypes[s.data['type']] ?? ''}'),
              if (s.status == 'blocked') Text('Reason: ${s.text('blockedReason')}'),
              const SizedBox(height: 12),
              Wrap(spacing: 8, runSpacing: 8, children: [
                if (edits && s.status == 'active') FilledButton(onPressed: () => PaymentsPage.edit(context, me, payeeId: s.id), child: const Text('New payment')),
                if (edits) OutlinedButton(onPressed: () => PayeesPage.edit(context, me, s), child: const Text('Change')),
                if (me.isAdmin)
                  TextButton(
                    onPressed: () => s.status == 'blocked'
                        ? runChange(context, 'setPayeeStatus', {..._ids, 'status': 'active'}, done: 'Saved.')
                        : FormDialog.show(context, FormDialog(title: 'Block ${s.text('name')}?', intro: 'Nothing is paid any more, also not what was approved.', fields: const [FieldSpec('reason', 'Reason', required: true)], function: 'setPayeeStatus', data: {..._ids, 'status': 'blocked'}, action: 'Block')),
                    child: Text(s.status == 'blocked' ? 'Allow again' : 'Block'),
                  ),
              ]),
              const SizedBox(height: 24),
              SectionLabel(numeral: 'I', title: 'Bank details', trailing: StatusPill('bank', s.bankStatus)),
              Text(saved ? '${s.bank['name']} ****${s.bank['last4']}' : 'No bank details yet.'),
              if (s.bank['note'] != null) Text('Reason: ${s.bank['note']}'),
              const SizedBox(height: 10),
              Wrap(spacing: 8, runSpacing: 8, children: [
                if (me.isAdmin && saved) FilledButton(onPressed: () => checkPayeeBank(context, me, s), child: Text(s.bankStatus == 'pending' ? 'Check' : 'Show full details')),
                if (edits && s.status == 'active' && (s.bankStatus == 'missing' || s.bankStatus == 'rejected')) FilledButton(onPressed: () => _link(s), child: const Text('Ask with a link')),
                if (edits) OutlinedButton(onPressed: () => editPayeeBank(context, _ids, s.text('name')), child: Text(saved ? 'Change' : 'Type them')),
              ]),
              const SizedBox(height: 24),
              const SectionLabel(numeral: 'II', title: 'Details'),
              Facts({
                'Contact': s.text('contact'), 'Phone': s.text('phone'), 'Email': s.text('email'), 'Address': s.text('address'),
                if (s.text('type') != 'person') ...{'Registration': s.text('regNo'), 'VAT number': s.text('vatNo')},
                if (awards.isNotEmpty) 'Tenders won': [for (final a in awards) '${(a as Map)['number']} ${a['title']}, ${rands(a['cents'])}'].join('\n'),
              }),
              if (edits) ...[
                const SizedBox(height: 24),
                const SectionLabel(numeral: 'III', title: 'Documents'),
                if (s.fileNames.isEmpty) const Text('Add a bank letter here.'),
                MoneyFiles(me: me, area: 'payees', id: s.id, names: s.fileNames),
                Align(
                  alignment: Alignment.centerLeft,
                  child: OutlinedButton.icon(onPressed: _uploading ? null : _addFile, icon: const Icon(Icons.upload_file, size: 18), label: Text(_uploading ? 'Uploading...' : 'Add a document')),
                ),
              ],
            ]);
          },
        ),
      );
}

/// Shows a file that a function gives, with the reader's address over it.
Future<void> openFrom(BuildContext context, String email, String name, String function, Map<String, dynamic> data) => openSecureDoc(
      context,
      title: name,
      details: '',
      watermark: '$email ${DateTime.now().toString().substring(0, 16)}',
      load: () async {
        final d = await HrApi.call(function, data);
        return DocBytes(base64Decode(d['data'] as String), '${d['type']}', '${d['name']}');
      },
    );

/// Invoices, bank letters and signed contracts. Opened inside the app, and logged.
class MoneyFiles extends StatelessWidget {
  const MoneyFiles({super.key, required this.me, required this.area, required this.id, required this.names});
  final Member me;
  final String area, id;
  final List<String> names;

  @override
  Widget build(BuildContext context) => Column(children: [
        for (final (i, n) in names.indexed)
          AdminMenuCard(
            icon: Icons.visibility_outlined,
            title: n,
            subtitle: 'Open',
            onTap: () => openFrom(context, me.email, n, 'openMoneyFile', {'tenantId': me.tenantId, 'area': area, 'id': id, 'index': i}),
          ),
      ]);
}
