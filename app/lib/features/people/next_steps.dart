import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import '../../models/models.dart';
import '../../models/open_items.dart';
import '../../widgets/common.dart';

/// What is still open before somebody can be paid, and who has to do it. Shown until the person is active.
class NextSteps extends StatelessWidget {
  const NextSteps({super.key, required this.employee, required this.own, this.onOpen, this.today});
  final Employee employee;

  /// The person looks at their own record.
  final bool own;

  /// On the first page: opens the record.
  final VoidCallback? onOpen;

  /// For tests.
  final String? today;

  @override
  Widget build(BuildContext context) {
    if (employee.status != 'draft' && employee.status != 'onboarding') return const SizedBox.shrink();
    final open = openItems(employee, today ?? DateTime.now().toIso8601String().substring(0, 10));
    final person = open.where((o) => o.forPerson).toList();
    final business = open.where((o) => !o.forPerson).toList();
    Widget part(String title, List<OpenItem> items, IconData icon, Color color) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(padding: const EdgeInsets.only(top: 10, bottom: 4), child: Text(title, style: const TextStyle(fontWeight: FontWeight.w600))),
          for (final o in items)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 3),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Icon(icon, size: 18, color: color), const SizedBox(width: 8), Expanded(child: Text(o.text))]),
            ),
        ]);
    return Padding(
      padding: const EdgeInsets.only(bottom: 28),
      child: PaperCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(own ? 'Before you can be paid' : 'Before this person can be paid', style: Theme.of(context).textTheme.titleMedium),
          if (open.isEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(own ? 'Everything is in order. Your administrator now makes you active.' : 'Everything is in order. Choose "Change to Active", and fill in the pay.'),
            ),
          if (person.isNotEmpty) part(own ? 'You still have to do' : 'The person still has to do', person, Icons.radio_button_unchecked, AppColors.brass),
          if (business.isNotEmpty) part(own ? 'Your administrator still has to do' : 'You still have to do', business, Icons.hourglass_top, AppColors.stone),
          if (onOpen != null && person.isNotEmpty)
            Padding(padding: const EdgeInsets.only(top: 12), child: FilledButton(onPressed: onOpen, child: const Text('Fill in my details'))),
        ]),
      ),
    );
  }
}

/// Asks somebody to fill in their own details. A new login gets an email to set a password.
Future<void> invitePerson(BuildContext context, Member me, Employee e) async {
  final email = e.text('email');
  if (email.isEmpty) return say(context, 'Add the email address of this person first, under Details.');
  final yes = await confirm(
    context,
    'Invite ${e.name}?',
    '$email gets a login that shows only this record, and adds the ID number, papers and bank details. Check the address: whoever reads that mailbox can sign in.',
    'Invite',
  );
  if (!yes || !context.mounted) return;
  final r = await runChange(context, 'inviteEmployee', {'tenantId': me.tenantId, 'employeeId': e.id});
  if (r == null || !context.mounted) return;
  if (r['needsPassword'] != true) return say(context, 'Done. $email already has a login: tell them to sign in and open My record.');
  await emailPassword(context, email);
}

Future<void> emailPassword(BuildContext context, String email) async {
  try {
    await FirebaseAuth.instance.sendPasswordResetEmail(email: email);
    if (context.mounted) say(context, 'An email to set a password was sent to $email.');
  } on FirebaseAuthException {
    if (context.mounted) say(context, 'The login is ready, but the email could not be sent. Choose "Send the email again".');
  }
}
