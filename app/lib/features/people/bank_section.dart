import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../models/models.dart';
import '../../models/status_book.dart';
import '../../widgets/common.dart';

/// Same list as SA_BANKS in functions/src/rules/bank.ts.
const _banks = ['Absa', 'African Bank', 'Bidvest Bank', 'Capitec', 'Discovery Bank', 'FNB', 'Investec', 'Nedbank', 'Old Mutual', 'Standard Bank', 'TymeBank'];

/// Bank details. The person who saves them cannot be the one who approves them.
class BankSection extends StatelessWidget {
  const BankSection({super.key, required this.me, required this.employee});
  final Member me;
  final Employee employee;

  Map<String, dynamic> get _ids => {'tenantId': me.tenantId, 'employeeId': employee.id};

  Future<void> _edit(BuildContext context) => FormDialog.show(
        context,
        FormDialog(
          title: 'Bank details',
          intro: 'After saving, a second person compares them with the bank letter. Until then nobody can be paid into this account.',
          fields: [
            const FieldSpec('holder', 'Account holder', required: true),
            FieldSpec('bank', 'Bank', required: true, options: {for (final b in _banks) b: b}),
            const FieldSpec('branchCode', 'Branch code', required: true, hint: '6 digits'),
            const FieldSpec('account', 'Account number', required: true),
            const FieldSpec('type', 'Account type', required: true, options: {'cheque': 'Cheque or current', 'savings': 'Savings'}),
          ],
          function: 'saveBank',
          data: _ids,
          initial: {'holder': employee.name},
        ),
      );

  Future<void> _check(BuildContext context) async {
    final b = await runChange(context, 'openBank', _ids);
    if (b == null || b['saved'] != true || !context.mounted) return;
    final choice = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Compare with the bank letter'),
        content: SizedBox(
          width: 420,
          child: Facts({
            'Account holder': '${b['holder']}',
            'Bank': '${b['bank']}',
            'Branch code': '${b['branchCode']}',
            'Account number': '${b['account']}',
            'Account type': b['type'] == 'savings' ? 'Savings' : 'Cheque or current',
          }),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close')),
          if (b['status'] == 'pending') ...[
            OutlinedButton(onPressed: () => Navigator.pop(ctx, 'rejected'), child: const Text('Does not match')),
            FilledButton(onPressed: () => Navigator.pop(ctx, 'verified'), child: const Text('It matches')),
          ],
        ],
      ),
    );
    if (choice == null || !context.mounted) return;
    final data = {..._ids, 'status': choice, 'version': b['version']};
    if (choice == 'verified') {
      await runChange(context, 'decideBank', data, done: 'Bank details verified.');
    } else {
      await FormDialog.show(context, FormDialog(title: 'What does not match?', fields: const [FieldSpec('note', 'Reason', required: true)], function: 'decideBank', data: data));
    }
  }

  @override
  Widget build(BuildContext context) {
    final b = employee.bank;
    final saved = employee.bankStatus != 'missing';
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      SectionLabel(numeral: 'III', title: 'Bank details', trailing: StatusPill('bank', employee.bankStatus)),
      Text(saved ? '${b['name']} ****${b['last4']}' : 'No bank details yet.'),
      if (b['note'] != null) Text('Reason: ${b['note']}'),
      const SizedBox(height: 10),
      Wrap(spacing: 8, runSpacing: 8, children: [
        if (me.isAdmin || me.employeeId == employee.id) OutlinedButton(onPressed: () => _edit(context), child: Text(saved ? 'Change' : 'Add')),
        if (me.isAdmin && saved)
          FilledButton(onPressed: () => _check(context), child: Text(employee.bankStatus == 'pending' ? 'Check against the letter' : 'Show full details')),
      ]),
    ]);
  }
}
