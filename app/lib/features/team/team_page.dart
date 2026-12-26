import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/models.dart';
import '../../models/status_book.dart';
import '../../widgets/common.dart';

/// Who can sign in to this business and with which roles.
class TeamPage extends StatelessWidget {
  const TeamPage({super.key, required this.me});
  final Member me;

  Future<void> _add(BuildContext context) async {
    // Only people without a login can be linked.
    final employees = (await Repository.employees(me.tenantId).first).where((e) => !e.hasLogin && e.status != 'archived');
    if (!context.mounted) return;
    final r = await FormDialog.show(
      context,
      FormDialog(
        title: 'Give someone access',
        intro: 'They sign in with this email address. New people get an email to set a password.',
        fields: [
          const FieldSpec('displayName', 'Name', required: true),
          const FieldSpec('email', 'Email', required: true),
          const FieldSpec('roles', 'Roles', options: Roles.labels, multi: true),
          FieldSpec('employeeId', 'Employee record', options: {for (final e in employees) e.id: '${e.name} (${e.number})'}, hint: 'Needed for the Employee role. Easier: open the person under People and choose Invite.'),
        ],
        function: 'addMember',
        data: {'tenantId': me.tenantId},
        action: 'Give access',
      ),
    );
    if (r == null || !context.mounted) return;
    final isNew = r['needsPassword'] == true;
    if (isNew) await FirebaseAuth.instance.sendPasswordResetEmail(email: '${r['email']}');
    if (context.mounted) say(context, isNew ? 'Access given. An email to set a password was sent to ${r['email']}.' : 'Access given. They can sign in now.');
  }

  Future<void> _change(BuildContext context, Member m) async {
    final to = StatusBook.of('member', m.status).next.first;
    final choice = await showDialog<String>(
      context: context,
      builder: (ctx) => SimpleDialog(title: Text(m.displayName), children: [
        SimpleDialogOption(onPressed: () => Navigator.pop(ctx, 'roles'), child: const Text('Change roles')),
        SimpleDialogOption(onPressed: () => Navigator.pop(ctx, 'status'), child: Text(to == 'suspended' ? 'Suspend access' : 'Give access again')),
      ]),
    );
    if (choice == null || !context.mounted) return;
    final data = {'tenantId': me.tenantId, 'uid': m.uid};
    if (choice == 'roles') {
      await FormDialog.show(
        context,
        FormDialog(
          title: 'Roles of ${m.displayName}',
          fields: const [FieldSpec('roles', 'Roles', options: Roles.labels, multi: true)],
          function: 'updateMember',
          data: data,
          initial: {'roles': m.roles},
        ),
      );
    } else {
      await runChange(context, 'updateMember', {...data, 'status': to}, done: 'Saved.');
    }
  }

  @override
  Widget build(BuildContext context) => Loaded<List<Member>>(
        source: 'TeamPage',
        stream: Repository.members(me.tenantId),
        builder: (context, all) => CenteredContent(
          child: ListView(padding: const EdgeInsets.all(20), children: [
            SectionLabel(
              numeral: 'I',
              title: 'Who has access',
              trailing: FilledButton.icon(onPressed: () => _add(context), icon: const Icon(Icons.person_add_alt, size: 18), label: const Text('Add')),
            ),
            for (final m in all)
              AdminMenuCard(
                icon: m.isAdmin ? Icons.admin_panel_settings_outlined : Icons.person_outline,
                title: m.uid == me.uid ? '${m.displayName} (you)' : m.displayName,
                subtitle: '${m.email} · ${Roles.describe(m.roles)}',
                trailing: StatusPill('member', m.status),
                onTap: () => m.uid == me.uid ? say(context, 'Another administrator must change your access.') : _change(context, m),
              ),
          ]),
        ),
      );
}
