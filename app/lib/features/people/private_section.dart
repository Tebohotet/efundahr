import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../models/models.dart';
import '../../widgets/common.dart';

/// ID and tax numbers. The page only knows whether they are saved; showing them is a separate, logged step.
class PrivateSection extends StatelessWidget {
  const PrivateSection({super.key, required this.me, required this.employee});
  final Member me;
  final Employee employee;

  Map<String, dynamic> get _ids => {'tenantId': me.tenantId, 'employeeId': employee.id};

  /// The person themselves, until an administrator compared the number with the ID. A missing tax number can be added later.
  bool get _mayAdd => me.employeeId == employee.id && (employee.checks['id'] != 'verified' || !employee.hasTaxNumber);

  Future<void> _edit(BuildContext context) async {
    var now = const <String, dynamic>{};
    // Only an administrator can look at saved numbers. The person types them again.
    if (employee.hasId && me.isAdmin) {
      final r = await runChange(context, 'openEmployeePrivate', _ids);
      if (r == null || !context.mounted) return;
      now = r;
    }
    await FormDialog.show(
      context,
      FormDialog(
        title: 'ID and tax numbers',
        intro: me.isAdmin
            ? null
            : employee.hasId
                ? 'For your safety the saved numbers are not shown. Type the ID or passport number again. An empty tax number keeps the saved one.'
                : 'Only the administrators of your business can look at these numbers, and every look is written down.',
        fields: const [
          FieldSpec('idType', 'Kind of ID', required: true, options: {'sa_id': 'South African ID', 'passport': 'Passport'}),
          FieldSpec('idNumber', 'ID or passport number', required: true),
          FieldSpec('idCountry', 'Passport country', hint: '2 letters, e.g. ZW. Leave empty for a South African ID.'),
          FieldSpec('birthDate', 'Date of birth', isDate: true, hint: 'For a passport. A South African ID number already contains it.'),
          FieldSpec('taxNumber', 'Tax number', hint: '10 digits. Can be added later.'),
        ],
        function: 'saveEmployeePrivate',
        data: _ids,
        initial: now,
      ),
    );
  }

  Future<void> _show(BuildContext context) async {
    final r = await runChange(context, 'openEmployeePrivate', _ids);
    if (r == null || !context.mounted) return;
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(employee.name),
        content: SizedBox(
          width: 420,
          child: Facts({
            r['idType'] == 'passport' ? 'Passport (${r['idCountry']})' : 'South African ID': '${r['idNumber'] ?? ''}',
            'Date of birth': '${r['birthDate'] ?? ''}',
            'Tax number': '${r['taxNumber'] ?? ''}',
          }),
        ),
        actions: [FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close'))],
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const SectionLabel(numeral: 'IV', title: 'ID and tax numbers'),
        Wrap(spacing: 8, runSpacing: 8, children: [
          Pill(employee.hasId ? 'ID saved' : 'ID missing', tone: employee.hasId ? 'sage' : 'brass'),
          Pill(employee.hasTaxNumber ? 'Tax number saved' : 'No tax number', tone: employee.hasTaxNumber ? 'sage' : 'brass'),
        ]),
        if (!employee.hasTaxNumber)
          const Padding(
            padding: EdgeInsets.only(top: 8),
            child: Text('A person can start work without a tax number. Register them with SARS before the next EMP501.'),
          ),
        if (me.isAdmin || _mayAdd)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Wrap(spacing: 8, runSpacing: 8, children: [
              OutlinedButton(onPressed: () => _edit(context), child: Text(employee.hasId ? 'Change' : 'Add')),
              if (employee.hasId && me.isAdmin) OutlinedButton(onPressed: () => _show(context), child: const Text('Show (logged)')),
            ]),
          ),
      ]);
}
