import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../models/hours.dart';
import '../../models/models.dart';
import '../../widgets/common.dart';

/// Whether this person clocks in and out. Whether the hours are paid follows from "Paid by" under Pay.
class HoursSection extends StatelessWidget {
  const HoursSection({super.key, required this.me, required this.employee, required this.numeral});
  final Member me;
  final Employee employee;
  final String numeral;

  static const _yesNo = {'no': 'No', 'yes': 'Yes'};

  @override
  Widget build(BuildContext context) {
    final t = employee.time;
    String word(String k) => t[k] == true ? 'yes' : 'no';
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      SectionLabel(
        numeral: numeral,
        title: 'Hours',
        trailing: me.isAdmin
            ? TextButton.icon(
                icon: const Icon(Icons.edit_outlined, size: 18),
                label: const Text('Change'),
                onPressed: () => FormDialog.show(
                  context,
                  FormDialog(
                    title: 'Hours',
                    intro: 'With pay per hour, approved hours go into the pay run. With a salary they are only a check, and change nothing.',
                    fields: const [
                      FieldSpec('clock', 'Clocks in and out', options: _yesNo, required: true),
                      FieldSpec('proof', 'The work can be counted', options: _yesNo, required: true, hint: 'Yes for the helpdesk or for trips: then you are asked about a day without any.'),
                      FieldSpec('sundays', 'Normally works on Sundays', options: _yesNo, required: true, hint: 'Yes: 1.5 times on Sundays. No: double.'),
                    ],
                    function: 'saveTimeSettings',
                    data: {'tenantId': me.tenantId, 'employeeId': employee.id},
                    initial: {for (final k in ['clock', 'proof', 'sundays']) k: word(k)},
                  ),
                ),
              )
            : null,
      ),
      Text(employee.clocks ? 'Clocks in and out${t['proof'] == true ? ', and the work is counted' : ''}.' : 'Does not clock.'),
    ]);
  }
}
