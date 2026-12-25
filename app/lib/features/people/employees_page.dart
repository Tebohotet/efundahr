import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/models.dart';
import '../../models/status_book.dart';
import '../../widgets/common.dart';
import 'employee_page.dart';

const employeeFields = [
  FieldSpec('firstName', 'First name', required: true),
  FieldSpec('lastName', 'Surname', required: true),
  FieldSpec('workerType', 'Worker type', options: workerTypes, required: true, hint: 'Drivers paid commission through Ilapha are not employees by default.'),
  FieldSpec('occupation', 'Occupation', hint: 'Needed before the person can become active.'),
  FieldSpec('department', 'Department'),
  FieldSpec('startDate', 'Start date', isDate: true),
  FieldSpec('email', 'Email'),
  FieldSpec('phone', 'Phone'),
];

class EmployeesPage extends StatefulWidget {
  const EmployeesPage({super.key, required this.me});
  final Member me;

  @override
  State<EmployeesPage> createState() => _EmployeesPageState();
}

class _EmployeesPageState extends State<EmployeesPage> {
  String _query = '';
  String? _status;

  Future<void> _add() async {
    final r = await FormDialog.show(
      context,
      FormDialog(
        title: 'Add a person',
        intro: 'ID, tax and bank numbers are added on the next page, where every view is logged.',
        fields: employeeFields,
        function: 'saveEmployee',
        data: {'tenantId': widget.me.tenantId},
        initial: const {'workerType': 'employee'},
        action: 'Add',
      ),
    );
    if (r != null && mounted) EmployeePage.open(context, widget.me, r['employeeId'] as String);
  }

  @override
  Widget build(BuildContext context) => Loaded<List<Employee>>(
        source: 'EmployeesPage',
        stream: Repository.employees(widget.me.tenantId),
        builder: (context, all) {
          final shown = all.where((e) => e.matches(_query) && (_status == null ? e.status != 'archived' : e.status == _status)).toList();
          return CenteredContent(
            child: Column(children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 20, 20, 8),
                child: Row(children: [
                  Expanded(
                    child: TextField(
                      decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Name, number, occupation or department', isDense: true),
                      onChanged: (v) => setState(() => _query = v),
                    ),
                  ),
                  if (widget.me.isAdmin) ...[
                    const SizedBox(width: 12),
                    FilledButton.icon(onPressed: _add, icon: const Icon(Icons.person_add_alt, size: 18), label: const Text('Add')),
                  ],
                ]),
              ),
              SizedBox(
                height: 48,
                child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 20), children: [
                  for (final s in [null, ...StatusBook.keys('employee')])
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: Text(s == null ? 'All' : StatusBook.of('employee', s).label),
                        selected: _status == s,
                        onSelected: (_) => setState(() => _status = s),
                      ),
                    ),
                ]),
              ),
              Expanded(
                child: shown.isEmpty
                    ? Message(all.isEmpty ? 'No people yet.' : 'Nobody matches.')
                    : ListView.builder(
                        padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
                        itemCount: shown.length,
                        itemBuilder: (context, i) {
                          final e = shown[i];
                          return AdminMenuCard(
                            icon: e.waiting ? Icons.hourglass_top : Icons.person_outline,
                            title: e.name,
                            subtitle: [e.number, e.workerType, if (e.text('occupation').isNotEmpty) e.text('occupation'), if (e.sourceApp != 'manual') 'from ${sourceApps[e.sourceApp]}'].join(' · '),
                            trailing: StatusPill('employee', e.status),
                            onTap: () => EmployeePage.open(context, widget.me, e.id),
                          );
                        },
                      ),
              ),
            ]),
          );
        },
      );
}
