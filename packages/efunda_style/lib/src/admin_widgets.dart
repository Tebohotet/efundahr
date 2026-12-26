import 'package:flutter/material.dart';

import 'frame.dart';
import 'side_panels.dart';
import 'theme.dart';
import 'widgets.dart';

/// One row of an admin menu: icon, title, one line of explanation.
class AdminMenuCard extends StatelessWidget {
  const AdminMenuCard({super.key, required this.icon, required this.title, required this.subtitle, required this.onTap, this.trailing});

  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  /// Shown instead of the arrow, e.g. a [Pill].
  final Widget? trailing;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: Material(
          color: AppColors.paperDark,
          child: InkWell(
            onTap: onTap,
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Row(children: [
                Icon(icon, color: AppColors.brass, size: 24),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(title, style: const TextStyle(fontFamily: appSerif, fontSize: 15)),
                    const SizedBox(height: 2),
                    Text(subtitle, style: const TextStyle(fontSize: 11, color: Colors.black54)),
                  ]),
                ),
                const SizedBox(width: 8),
                trailing ?? const Icon(Icons.chevron_right, color: Colors.black38),
              ]),
            ),
          ),
        ),
      );
}

/// A page of its own with the CatholicSA header and a back arrow. [child] scrolls by itself (a list) unless [scroll].
class AdminSectionHost extends StatelessWidget {
  const AdminSectionHost({super.key, required this.title, required this.child, this.subtitle, this.actions, this.scroll = false, this.help, this.chat = true});

  final String title;
  final String? subtitle;
  final Widget child;
  final List<Widget>? actions;
  final bool scroll;

  /// Which help the panel on the left shows, and whether the chat is on the right. See [SidePanels].
  final String? help;
  final bool chat;

  @override
  Widget build(BuildContext context) => WithFrameBar(
        child: Scaffold(
          backgroundColor: AppColors.paper,
          body: SafeArea(
            child: Column(children: [
              AppPageHeader(title: title, subtitle: subtitle, actions: [...?actions, if (AppBrand.account != null) AppBrand.account!()]),
              Expanded(
                child: SidePanels(
                  help: help,
                  chat: chat,
                  child: CenteredContent(child: scroll ? SingleChildScrollView(padding: const EdgeInsets.all(20), child: child) : child),
                ),
              ),
            ]),
          ),
        ),
      );
}
