import 'package:efunda_core/efunda_core.dart';
import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config/env.dart';

/// The person icon at the end of the header, with the same menu style as CatholicSA.
class AccountMenu extends StatelessWidget {
  const AccountMenu({super.key, required this.name, this.items = const []});

  /// Who is signed in; the first line of the menu.
  final String name;

  /// Shown above Help and Log out.
  final List<ProfileMenuItem> items;

  @override
  Widget build(BuildContext context) {
    final all = [
      ...items,
      ProfileMenuItem(label: 'Help', icon: Icons.help_outline, onTap: () => launchUrl(Uri.parse(Env.docsUrl))),
      ProfileMenuItem(label: 'Log out', icon: Icons.logout, danger: true, onTap: FirebaseAuth.instance.signOut),
    ];
    return PopupMenuButton<ProfileMenuItem>(
      tooltip: 'Account menu',
      icon: const Icon(Icons.person, color: Colors.white),
      onSelected: (i) => i.onTap(),
      itemBuilder: (_) => [
        PopupMenuItem(enabled: false, child: Text(name, style: const TextStyle(fontFamily: appSerif, color: AppColors.stoneDark))),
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
