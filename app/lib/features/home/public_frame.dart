import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import '../../config/env.dart';
import '../../data/repository.dart';
import '../../models/billing.dart';
import '../../widgets/account_menu.dart';
import '../auth/login_screen.dart';
import '../demo/demo_view.dart';
import '../billing/start_business.dart';
import '../jobs/public_jobs.dart';
import '../tenders/public_tenders.dart';

enum PublicTab { first, jobs, tenders, business }

/// The app without an open business, like CatholicSA: a bottom bar with what everybody may see, and the person icon on top.
/// The first tab is signing in, or [home] for somebody who is signed in.
class PublicFrame extends StatefulWidget {
  const PublicFrame({super.key, this.home}) : open = PublicTab.first;

  /// /jobs, /tenders and /start, opened on top of the first page.
  const PublicFrame.at(this.open, {super.key}) : home = null;

  final FrameTab? home;
  final PublicTab open;

  static const signIn = FrameTab(label: 'Sign in', help: 'signIn', title: 'Account', subtitle: 'Sign in to see your business or your own record.', icon: Icons.login, selectedIcon: Icons.login, page: LoginView());

  /// The demo has no accounts: you choose who you want to be.
  static const demo = FrameTab(label: 'Demo', help: 'demo', title: 'Try eFundaHR', subtitle: 'Without an account, on made-up data.', icon: Icons.play_circle_outline, selectedIcon: Icons.play_circle, page: DemoView());

  @override
  State<PublicFrame> createState() => _PublicFrameState();
}

class _PublicFrameState extends State<PublicFrame> {
  late final Stream<Prices?> _prices = Repository.prices();

  @override
  Widget build(BuildContext context) => StreamBuilder<Prices?>(
        stream: _prices,
        builder: (context, prices) {
          final onTop = widget.open != PublicTab.first;
          final signedIn = FirebaseAuth.instance.currentUser != null;
          return AppFrame(
            initial: widget.open.index,
            toFirst: onTop ? null : firstTab,
            actions: const [PersonMenu()],
            tabs: [
              if (onTop)
                FrameTab(label: signedIn ? 'Home' : 'Sign in', help: 'signIn', icon: signedIn ? Icons.home_outlined : Icons.login, selectedIcon: Icons.home, page: const SizedBox.shrink(), onOpen: () => toFirstPage(context))
              else
                widget.home ?? (Env.isDemo ? PublicFrame.demo : PublicFrame.signIn),
              const FrameTab(label: 'Jobs', help: 'publicJobs', icon: Icons.work_outline, selectedIcon: Icons.work, page: CenteredContent(child: PublicJobsView())),
              const FrameTab(label: 'Tenders', help: 'publicTenders', icon: Icons.gavel_outlined, selectedIcon: Icons.gavel, page: CenteredContent(child: PublicTendersView())),
              // Last, because it comes and goes with the choice of staff whether businesses can start by themselves.
              if (prices.data?.signup == true || widget.open == PublicTab.business)
                const FrameTab(
                  label: 'Business', help: 'startBusiness', title: 'Start with your business', icon: Icons.add_business_outlined, selectedIcon: Icons.add_business, page: CenteredContent(child: StartBusinessView())),
            ],
          );
        },
      );
}
