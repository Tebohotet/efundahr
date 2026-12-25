import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/models.dart';
import '../../widgets/common.dart';

const _payTypes = {'salary': 'Salary', 'hourly': 'Per hour'};
const _taxMethods = {
  'tables': 'Normal (SARS tables)',
  'nonStandard': '25%: less than 22 hours a week, no declaration',
  'directive': 'Percentage on a SARS tax directive',
};
const _travelKinds = {'travel': 'Normal: 80% is taxed', 'travelMostlyWork': '80% or more of the driving is for work: 20% is taxed'};

const _fields = [
  FieldSpec('payType', 'Paid by', options: _payTypes, required: true),
  FieldSpec('frequency', 'How often', options: payFrequencies, required: true),
  FieldSpec('amount', 'Salary per pay period, or rate per hour', required: true, hint: 'Before tax, like 18 500 or 45.50'),
  FieldSpec('hoursPerWeek', 'Ordinary hours per week', required: true, hint: 'Decides the overtime rate. The law allows at most 45.'),
  FieldSpec('allowance', 'Fixed allowance per pay period'),
  FieldSpec('travel', 'Travel allowance per pay period'),
  FieldSpec('travelKind', 'Use of the car', options: _travelKinds),
  FieldSpec('taxMethod', 'Tax', options: _taxMethods, required: true),
  FieldSpec('directivePercent', 'Percentage on the directive', hint: 'Only with a tax directive'),
  FieldSpec('uifExempt', 'Works less than 24 hours a month', options: {'no': 'No', 'yes': 'Yes: no UIF'}, required: true),
  FieldSpec('retirementEmployee', 'Retirement fund: from the employee'),
  FieldSpec('retirementEmployer', 'Retirement fund: from the business'),
  FieldSpec('medicalPeople', 'People on the medical scheme', hint: 'The employee included'),
  FieldSpec('medicalEmployee', 'Medical scheme: from the employee'),
  FieldSpec('medicalEmployer', 'Medical scheme: from the business'),
];

/// Salary or hourly rate, tax and fixed deductions. Payroll looks; only an administrator changes it.
class PaySection extends StatelessWidget {
  const PaySection({super.key, required this.me, required this.employeeId});
  final Member me;
  final String employeeId;

  static Map<String, dynamic> _forForm(Map<String, dynamic>? d) => d == null
      ? const {'payType': 'salary', 'frequency': 'monthly', 'hoursPerWeek': '40', 'taxMethod': 'tables', 'uifExempt': 'no'}
      : {
          for (final k in ['payType', 'frequency', 'taxMethod', 'travelKind']) k: d[k],
          for (final k in ['amount', 'allowance', 'travel', 'retirementEmployee', 'retirementEmployer', 'medicalEmployee', 'medicalEmployer']) k: typed(d['${k}Cents']),
          'hoursPerWeek': plain(d['hoursPerWeek']),
          'directivePercent': d['directiveBps'] == null ? '' : plain((d['directiveBps'] as num) / 100),
          'medicalPeople': d['medicalPeople'] == 0 ? '' : plain(d['medicalPeople']),
          'uifExempt': d['uifExempt'] == true ? 'yes' : 'no',
        };

  static Map<String, String> _facts(Map<String, dynamic> d) {
    String both(String k) => '${rands(d['${k}EmployeeCents'])} from the employee, ${rands(d['${k}EmployerCents'])} from the business';
    bool has(String k) => (d[k] as num? ?? 0) > 0;
    return {
      if (d['payType'] == 'hourly') 'Rate per hour': rands(d['amountCents']) else 'Salary': rands(d['amountCents']),
      'How often': payFrequencies[d['frequency']] ?? '',
      'Hours per week': plain(d['hoursPerWeek']),
      if (has('allowanceCents')) 'Allowance': rands(d['allowanceCents']),
      if (has('travelCents')) 'Travel allowance': '${rands(d['travelCents'])} (${_travelKinds[d['travelKind']]})',
      'Tax': d['taxMethod'] == 'directive' ? 'Directive: ${plain((d['directiveBps'] as num) / 100)}%' : _taxMethods[d['taxMethod']] ?? '',
      if (d['uifExempt'] == true) 'UIF': 'No, works less than 24 hours a month',
      if (has('retirementEmployeeCents') || has('retirementEmployerCents')) 'Retirement fund': both('retirement'),
      if (has('medicalPeople')) 'Medical scheme': '${plain(d['medicalPeople'])} people, ${both('medical')}',
    };
  }

  @override
  Widget build(BuildContext context) => Loaded<Map<String, dynamic>?>(
        source: 'PaySection',
        stream: Repository.payDetails(me.tenantId, employeeId),
        builder: (context, d) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SectionLabel(
            numeral: 'V',
            title: 'Pay',
            trailing: me.isAdmin
                ? TextButton.icon(
                    icon: const Icon(Icons.edit_outlined, size: 18),
                    label: Text(d == null ? 'Add' : 'Change'),
                    onPressed: () => FormDialog.show(
                      context,
                      FormDialog(
                        title: 'Pay',
                        intro: 'A change counts from the next pay run, and in a draft after Refresh.',
                        fields: _fields,
                        function: 'savePayDetails',
                        data: {'tenantId': me.tenantId, 'employeeId': employeeId},
                        initial: _forForm(d),
                      ),
                    ),
                  )
                : null,
          ),
          if (d == null) const Text('No pay details yet. This person cannot be in a pay run.') else Facts(_facts(d)),
        ]),
      );
}
