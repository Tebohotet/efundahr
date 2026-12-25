import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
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
                ]),
              ),
      );
}
