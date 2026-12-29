import 'package:efunda_core/efunda_core.dart';
import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config/env.dart';
import '../features/chat/chat_setup.dart';
import '../features/home/places.dart';
import '../services/partner_session.dart';

/// The person icon at the end of the header, with the same menu as CatholicSA: who you are, your things, Help and Log out.
/// Without somebody signed in: Sign in and Help.
class AccountMenu extends StatelessWidget {
  const AccountMenu({super.key, required this.name, this.items});

  /// Who is signed in; the first line of the menu. Null: nobody.
  final String? name;

  /// Shown above Help and Log out. Asked for when the menu opens.
  final List<ProfileMenuItem> Function()? items;

  @override
  Widget build(BuildContext context) {
    List<ProfileMenuItem> all() => [
      ...?items?.call(),
      ProfileMenuItem(label: 'Help', icon: Icons.help_outline, onTap: () => launchUrl(Uri.parse(Env.docsUrl))),
      if (name != null)
        ProfileMenuItem(
          label: Env.isDemo ? 'Log out, or start again as somebody else' : 'Log out',
          icon: Icons.logout,
          danger: true,
          onTap: () {
            Navigator.of(context).popUntil((r) => r.isFirst);
            // The next person on this computer signs in as usual.
            FirebaseAuth.instance.signOut().then((_) => PartnerSession.keep(inThisTabOnly: false));
          },
        ),
    ];
    return PopupMenuButton<ProfileMenuItem>(
      tooltip: 'Account menu',
      icon: Icon(name == null ? Icons.person_outline : Icons.person, color: Colors.white),
      onSelected: (i) => i.onTap(),
      itemBuilder: (_) => [
        PopupMenuItem(enabled: false, child: Text(name ?? 'You are not signed in', style: const TextStyle(fontFamily: appSerif, color: AppColors.stoneDark))),
        for (final i in all())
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

/// The menu of whoever is signed in, the same on every page: see places.dart for what is in it.
class PersonMenu extends StatelessWidget {
  const PersonMenu({super.key});

  @override
  Widget build(BuildContext context) => StreamBuilder<User?>(
        stream: FirebaseAuth.instance.authStateChanges(),
        initialData: FirebaseAuth.instance.currentUser,
        builder: (context, s) => AccountMenu(
          name: s.data == null ? null : HrChat.me?.displayName ?? s.data!.displayName ?? s.data!.email ?? 'Signed in',
          items: () => [
            if (PartnerSession.now case PartnerSession(:final name, :final back?))
              ProfileMenuItem(label: 'Back to $name', icon: Icons.arrow_back, onTap: () => launchUrl(back, webOnlyWindowName: '_self')),
            for (final p in HrPlaces.all())
              if (p.menu) ProfileMenuItem(label: p.label, icon: p.icon, onTap: () => p.open(context)),
          ],
        ),
      );
}

/// Changes when somebody must see the first tab of the first page: signing in, or the list of businesses.
final firstTab = ValueNotifier<int>(0);

/// A business that must be opened, one where this person has access.
final openBusiness = ValueNotifier<String?>(null);
void toFirstPage(BuildContext context) {
  Navigator.of(context).popUntil((r) => r.isFirst);
  firstTab.value++;
}
