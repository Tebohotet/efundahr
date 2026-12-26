import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/banks.dart';
import '../../models/models.dart';
import '../../models/status_book.dart';
import '../../widgets/common.dart';

/// The legal details that payslips and pay runs need.
class CompanyPage extends StatelessWidget {
  const CompanyPage({super.key, required this.tenantId});
  final String tenantId;

  static const _sdl = {'yes': 'Yes', 'no': 'No'};
  static const _fields = [
    FieldSpec('name', 'Name shown in the app', required: true),
    FieldSpec('legalName', 'Legal name', required: true, hint: 'As registered. It is printed on payslips.'),
    FieldSpec('address', 'Address', hint: 'Payslips must show the employer\'s address.'),
    FieldSpec('regNo', 'Company registration number', hint: 'Like 2019/123456/07'),
    FieldSpec('vatNo', 'VAT number', hint: '4 followed by 9 digits. Printed on our invoice to you.'),
    FieldSpec('payeRef', 'PAYE reference', hint: '7 followed by 9 digits'),
    FieldSpec('uifRef', 'UIF reference'),
    FieldSpec('sdlRef', 'SDL reference', hint: 'L followed by 9 digits'),
    FieldSpec('sdl', 'Pays the skills levy (SDL)', options: _sdl, hint: 'Yes when the business pays more than R500 000 in wages in 12 months. Needed for pay runs.'),
  ];

  @override
  Widget build(BuildContext context) => Loaded<Tenant?>(
        source: 'CompanyPage',
        stream: Repository.tenant(tenantId),
        builder: (context, t) => t == null
            ? const Message('Business not found.')
            : CenteredContent(
                maxWidth: 900,
                child: ListView(padding: const EdgeInsets.all(20), children: [
                  SectionLabel(
                    numeral: 'I',
                    title: 'Company details',
                    trailing: TextButton.icon(
                      icon: const Icon(Icons.edit_outlined, size: 18),
                      label: const Text('Edit'),
                      onPressed: () => FormDialog.show(context, FormDialog(title: 'Company details', fields: _fields, function: 'updateTenant', data: {'tenantId': tenantId}, initial: {...t.data, if (t.sdlLiable != null) 'sdl': t.sdlLiable! ? 'yes' : 'no'})),
                    ),
                  ),
                  Align(alignment: Alignment.centerLeft, child: StatusPill('tenant', t.status)),
                  const SizedBox(height: 12),
                  Facts({for (final f in _fields) f.label: f.key != 'sdl' ? t.field(f.key) : t.sdlLiable == null ? '' : t.sdlLiable! ? 'Yes' : 'No'}),
                  const SizedBox(height: 28),
                  _PayingAccount(tenant: t),
                  const SizedBox(height: 28),
                  SectionLabel(
                    numeral: 'III',
                    title: 'Parts you use',
                    trailing: TextButton.icon(
                      icon: const Icon(Icons.edit_outlined, size: 18),
                      label: const Text('Change'),
                      onPressed: () => FormDialog.show(
                        context,
                        FormDialog(
                          title: 'Parts you use',
                          intro: 'Switching a part off hides it, and nothing new can be started. Nothing is deleted, and you can switch it on again.',
                          fields: const [FieldSpec('modules', 'Parts', options: moduleNames, multi: true)],
                          function: 'setModules',
                          data: {'tenantId': tenantId},
                          initial: {'modules': t.modules},
                        ),
                      ),
                    ),
                  ),
                  for (final m in moduleNames.entries) Text('${t.modules.contains(m.key) ? 'On' : 'Off'}: ${m.value}'),
                ]),
              ),
      );
}

/// The account the business pays from, and the file its bank reads.
class _PayingAccount extends StatelessWidget {
  const _PayingAccount({required this.tenant});
  final Tenant tenant;

  static const _own = 'Only for "Another bank". Your bank shows the order on its import screen.';
  static final _fields = [
    const FieldSpec('holder', 'Account holder', required: true),
    FieldSpec('bank', 'Bank', required: true, options: {for (final b in saBanks) b: b}),
    const FieldSpec('branchCode', 'Branch code', required: true, hint: '6 digits'),
    const FieldSpec('account', 'Account number', required: true),
    const FieldSpec('type', 'Account type', required: true, options: accountTypes),
    const FieldSpec('layout', 'Bank file for', required: true, options: bankLayouts),
    for (var i = 1; i <= 9; i++) FieldSpec('col$i', 'Column $i', options: bankColumns, hint: i == 1 ? _own : null),
    const FieldSpec('fileType', 'Kind of file', options: {'csv': 'CSV', 'xlsx': 'Excel'}),
    const FieldSpec('headings', 'First row has headings', options: {'no': 'No', 'yes': 'Yes'}),
    const FieldSpec('separator', 'Between the columns', options: {'comma': 'Comma', 'semicolon': 'Semicolon'}),
    const FieldSpec('dateFormat', 'Dates look like', options: bankDateFormats),
  ];

  @override
  Widget build(BuildContext context) {
    final a = tenant.payingAccount;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      SectionLabel(
        numeral: 'II',
        title: 'Account you pay from',
        trailing: TextButton.icon(
          icon: const Icon(Icons.edit_outlined, size: 18),
          label: Text(a.isEmpty ? 'Add' : 'Change'),
          onPressed: () => FormDialog.show(
            context,
            FormDialog(
              title: 'Account you pay from',
              intro: 'For the file with payments that you load into your bank. eFundaHR never sends money.',
              fields: _fields,
              function: 'savePayingAccount',
              data: {'tenantId': tenant.id},
              initial: {'holder': tenant.field('legalName'), 'bank': a['bank'], 'layout': a['layout'], 'type': 'cheque'},
            ),
          ),
        ),
      ),
      if (a.isEmpty) const Text('Not filled in yet. A bank file needs it.') else Facts({'Bank': '${a['bank']} ****${a['last4']}', 'Bank file for': bankLayouts[a['layout']] ?? ''}),
    ]);
  }
}
