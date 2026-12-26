import 'package:efunda_core/efunda_core.dart';
import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config/env.dart';

/// The person icon at the end of the header, with the same menu as CatholicSA: who you are, your things, Help and Log out.
/// Without somebody signed in: Sign in and Help.
class AccountMenu extends StatelessWidget {
  const AccountMenu({super.key, required this.name, this.items = const []});

  /// Who is signed in; the first line of the menu. Null: nobody.
  final String? name;

  /// Shown above Help and Log out.
  final List<ProfileMenuItem> items;

  @override
  Widget build(BuildContext context) {
    final all = [
      ...items,
      ProfileMenuItem(label: 'Help', icon: Icons.help_outline, onTap: () => launchUrl(Uri.parse(Env.docsUrl))),
      if (name != null)
        ProfileMenuItem(
          label: 'Log out',
          icon: Icons.logout,
          danger: true,
          onTap: () {
            Navigator.of(context).popUntil((r) => r.isFirst);
            FirebaseAuth.instance.signOut();
          },
        ),
    ];
    return PopupMenuButton<ProfileMenuItem>(
      tooltip: 'Account menu',
      icon: Icon(name == null ? Icons.person_outline : Icons.person, color: Colors.white),
      onSelected: (i) => i.onTap(),
      itemBuilder: (_) => [
        PopupMenuItem(enabled: false, child: Text(name ?? 'You are not signed in', style: const TextStyle(fontFamily: appSerif, color: AppColors.stoneDark))),
        for (final i in all)
          PopupMenuItem(
            value: i,
            child: ListTile(
              contentPadding: EdgeInsets.zero,
              leading: Icon(i.icon, color: i.danger ? Colors.redAccent : null),
              title: Text(i.label, style: i.danger ? const TextStyle(color: Colors.redAccent) : null),
            ),
          ),
      ],
    );
  }
}

/// The same menu on the pages that belong to the person and not to a business: jobs, tenders, applications and bids.
class PersonMenu extends StatelessWidget {
  const PersonMenu({super.key});

  @override
  Widget build(BuildContext context) => StreamBuilder<User?>(
        stream: FirebaseAuth.instance.authStateChanges(),
        builder: (context, s) {
          final user = s.data;
          void go(String path) => Navigator.of(context).pushNamed(path);
          if (user == null) return AccountMenu(name: null, items: [ProfileMenuItem(label: 'Sign in', icon: Icons.login, onTap: () => toFirstPage(context))]);
          return AccountMenu(name: user.displayName ?? user.email ?? 'Signed in', items: [
            ProfileMenuItem(label: 'My applications', icon: Icons.assignment_ind_outlined, onTap: () => go('/applications')),
            ProfileMenuItem(label: 'My bids', icon: Icons.request_quote_outlined, onTap: () => go('/bids')),
            ProfileMenuItem(label: 'My trips', icon: Icons.airport_shuttle_outlined, onTap: () => go('/trips')),
            ProfileMenuItem(label: 'Contracts and money', icon: Icons.handshake_outlined, onTap: () => go('/money')),
            ProfileMenuItem(label: 'Chat', icon: Icons.chat_bubble_outline, onTap: () => go('/chat')),
          ]);
        },
      );
}

/// Changes when somebody must see the first tab of the first page: signing in, or the list of businesses.
final firstTab = ValueNotifier<int>(0);
void toFirstPage(BuildContext context) {
  Navigator.of(context).popUntil((r) => r.isFirst);
  firstTab.value++;
}
