import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/models.dart';
import '../../models/status_book.dart';
import '../../widgets/common.dart';
import '../payroll/payslips.dart';
import 'bank_section.dart';
import 'employees_page.dart';
import 'hours_section.dart';
import 'invite_link.dart';
import 'next_steps.dart';
import 'papers_section.dart';
import 'pay_section.dart';
import 'private_section.dart';

/// One person, on a page of its own.
class EmployeePage extends StatelessWidget {
  const EmployeePage({super.key, required this.me, required this.employeeId});
  final Member me;
  final String employeeId;

  static void open(BuildContext context, Member me, String employeeId) =>
      Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => EmployeePage(me: me, employeeId: employeeId)));

  @override
  Widget build(BuildContext context) => AdminSectionHost(title: 'Employee', help: 'employee', child: EmployeeView(me: me, employeeId: employeeId));
}

/// The record itself. Administrators may change it; the employee sees their own and adds the ID number, papers
/// and bank details; payroll only looks.
class EmployeeView extends StatelessWidget {
  const EmployeeView({super.key, required this.me, required this.employeeId});
  final Member me;
  final String employeeId;

  Map<String, dynamic> get _ids => {'tenantId': me.tenantId, 'employeeId': employeeId};

  Future<void> _changeStatus(BuildContext context, Employee e, String to) async {
    final next = StatusBook.of('employee', to);
    if (to == 'left' || to == 'suspended') {
      await FormDialog.show(
        context,
        FormDialog(
          title: '${next.label}: ${e.name}',
          intro: next.help,
          fields: [const FieldSpec('reason', 'Reason', required: true), if (to == 'left') const FieldSpec('endDate', 'Last day of work', required: true, isDate: true)],
          function: 'setEmployeeStatus',
          data: {..._ids, 'status': to},
        ),
      );
    } else if (await confirm(context, 'Change to ${next.label}?', next.help, 'Change') && context.mounted) {
      await runChange(context, 'setEmployeeStatus', {..._ids, 'status': to}, done: '${e.name} is now ${next.label}.');
    }
  }

  Widget _inviteButton(BuildContext context, Employee e, String label) =>
      OutlinedButton.icon(onPressed: () => _invite(context, e), icon: const Icon(Icons.person_add_alt, size: 18), label: Text(label));

  Future<void> _invite(BuildContext context, Employee e) async {
    final how = await showDialog<String>(
      context: context,
      builder: (ctx) => SimpleDialog(title: Text('Invite ${e.name}'), children: [
        SimpleDialogOption(
          onPressed: () => Navigator.pop(ctx, 'link'),
          child: const ListTile(leading: Icon(Icons.chat), title: Text('Send a link'), subtitle: Text('WhatsApp, or copy it for another app')),
        ),
        SimpleDialogOption(
          onPressed: () => Navigator.pop(ctx, 'email'),
          child: const ListTile(leading: Icon(Icons.mail_outline), title: Text('Send an email'), subtitle: Text('Safer: only that mailbox can open it')),
        ),
      ]),
    );
    if (how == null || !context.mounted) return;
    if (how == 'email') return e.hasLogin ? emailPassword(context, e.text('email')) : invitePerson(context, me, e);
    final tenant = await Repository.tenant(me.tenantId).first;
    if (context.mounted) await shareInvite(context, me, e, tenant?.name ?? 'Your employer');
  }

  @override
  Widget build(BuildContext context) => Loaded<Employee?>(
        source: 'EmployeeView',
        stream: Repository.employee(me.tenantId, employeeId),
        builder: (context, e) {
          if (e == null) return const Message('This record does not exist any more.');
          final own = me.employeeId == employeeId;
          return CenteredContent(
            maxWidth: 900,
            child: ListView(padding: const EdgeInsets.all(20), children: [
              Wrap(spacing: 12, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                Text(e.name, style: Theme.of(context).textTheme.headlineMedium),
                StatusPill('employee', e.status),
              ]),
              const SizedBox(height: 4),
              Text(StatusBook.of('employee', e.status).help),
              if (me.isAdmin && e.data['roleEnded'] is Map)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(
                    'The role "${(e.data['roleEnded'] as Map)['role']}" ended in ${sourceApps[(e.data['roleEnded'] as Map)['app']] ?? 'another app'} on ${(e.data['roleEnded'] as Map)['on']}. '
                    'Does the work stop too? Then change the status to Left. Does this person stay? Then choose Edit and Save, and this line goes away.',
                    style: const TextStyle(color: AppColors.red, fontWeight: FontWeight.w600),
                  ),
                ),
              if (me.isAdmin && StatusBook.of('employee', e.status).next.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: Wrap(spacing: 8, runSpacing: 8, children: [
                    for (final to in StatusBook.of('employee', e.status).next)
                      OutlinedButton(onPressed: () => _changeStatus(context, e, to), child: Text('Change to ${StatusBook.of('employee', to).label}')),
                  ]),
                ),
              if (me.isAdmin && !own && e.status != 'left' && e.status != 'archived')
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: e.hasLogin
                      ? e.status == 'onboarding' && e.text('email').isNotEmpty
                          ? _inviteButton(context, e, 'Invite again')
                          : null
                      : _inviteButton(context, e, 'Invite to fill in their details'),
                ),
              const SizedBox(height: 28),
              if (own || me.isAdmin) NextSteps(employee: e, own: own),
              SectionLabel(
                numeral: 'I',
                title: 'Details',
                trailing: me.isAdmin
                    ? TextButton.icon(
                        icon: const Icon(Icons.edit_outlined, size: 18),
                        label: const Text('Edit'),
                        onPressed: () => FormDialog.show(context, FormDialog(title: 'Edit details', fields: employeeFields, function: 'saveEmployee', data: _ids, initial: e.data)),
                      )
                    : null,
              ),
              Facts({
                'Employee number': e.number,
                'Worker type': e.workerType,
                'Occupation': e.text('occupation'),
                'Department': e.text('department'),
                'Start date': e.text('startDate'),
                if (e.text('endDate').isNotEmpty) 'Last day': e.text('endDate'),
                'Email': e.text('email'),
                'Phone': e.text('phone'),
                'Added from': sourceApps[e.sourceApp] ?? e.sourceApp,
                if (me.isAdmin) 'Own login': e.hasLogin ? 'Yes' : 'No',
              }),
              const SizedBox(height: 28),
              PapersSection(me: me, employee: e),
              const SizedBox(height: 28),
              BankSection(me: me, employee: e),
              const SizedBox(height: 28),
              PrivateSection(me: me, employee: e),
              if (me.isAdmin || me.has(Roles.payroll)) ...[const SizedBox(height: 28), PaySection(me: me, employeeId: employeeId)],
              if (own || me.isAdmin || me.has(Roles.payroll)) ...[
                const SizedBox(height: 28),
                PayslipsSection(me: me, employeeId: employeeId, numeral: me.isAdmin || me.has(Roles.payroll) ? 'VI' : 'V'),
              ],
              if (me.isAdmin || me.has(Roles.payroll)) ...[const SizedBox(height: 28), HoursSection(me: me, employee: e, numeral: 'VII')],
            ]),
          );
        },
      );
}
