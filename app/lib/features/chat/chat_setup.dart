import 'package:efunda_chat/efunda_chat.dart';
import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../config/env.dart';
import '../../data/repository.dart';
import '../../models/help_book.dart';
import '../../models/models.dart';
import '../../models/payments.dart';
import '../../models/tenders.dart';
import '../../models/transport.dart';
import '../../widgets/account_menu.dart';
import '../../widgets/common.dart';
import '../billing/plan_page.dart';
import '../hours/hours_page.dart';
import '../home/places.dart';
import '../hours/my_hours_page.dart';
import '../jobs/job_pages.dart';
import '../payments/contract_pages.dart';
import '../payments/payee_pages.dart';
import '../payments/payment_pages.dart';
import '../payroll/pay_run_page.dart';
import '../people/employee_page.dart';
import '../tenders/quote_pages.dart';
import '../tenders/tender_pages.dart';
import '../transport/fleet_pages.dart';
import 'chat_panel.dart';

/// Everything eFundaHR adds to the shared chat (efunda_chat) and to the side panels (efunda_style). The rules about who
/// may write to whom are on the server: functions/src/chat/chat.ts.
class HrChat {
  const HrChat._();

  /// The person in the business that is open now. Null while somebody chooses a business.
  static Member? me;

  static const theme = ChatTheme(
    primary: AppColors.stone,
    onPrimary: Colors.white,
    background: AppColors.paper,
    text: AppColors.ink,
    headingFont: appSerif,
    header: ChatHeaderStyle(background: AppColors.stone, foreground: Colors.white),
    headerBuilder: _header,
    style: ChatStyle(accent: AppColors.brass, contextIcons: {'business': Icons.business, 'record': Icons.badge_outlined, 'payrun': Icons.payments_outlined, 'application': Icons.work_outline, 'tender': Icons.gavel, 'bid': Icons.request_quote_outlined, 'payee': Icons.storefront_outlined, 'payment': Icons.account_balance_outlined, 'contract': Icons.handshake_outlined, 'driver': Icons.airport_shuttle_outlined, 'vehicle': Icons.airport_shuttle_outlined, 'quote': Icons.request_quote_outlined, 'billing': Icons.receipt_long_outlined, 'support': Icons.support_agent}),
    maxContentWidth: 900,
  );

  /// Must match functions/src/chat/chat.ts: region, no location, kinds and the version of the notice.
  static const config = ChatConfig(
    app: 'efundahr',
    region: Env.functionsRegion,
    location: LocationRule.off,
    features: ChatFeatures(photos: true, files: true),
    consentText: 'This chat is for work. People in your business can write to you here, and you can ask for help.\n\n'
        'Your location is never read. The internet address and the kind of device of each message are kept locked away, for the case that the law asks for them.\n\n'
        'The administrators of your business can read a message that somebody reports. Messages are deleted after 90 days.\n\n'
        'Do not send ID numbers, bank details or papers here. Add those to the record of the person.',
    theme: theme,
    isStaff: isChatModerator,
    onNavigate: openChatPage,
    onNewChat: newMessage,
    onLink: openChatCard,
  );

  static void start() {
    EfundaChat.init(config);
    SidePanels.setup = SidePanelsSetup(
      help: help,
      chat: (_, {required inSheet}) => ChatPanel(inSheet: inSheet),
      // Strangers must not be able to write to each other in the demo.
      chatReady: () => !Env.isDemo && EfundaChat.service.uid != null,
      unread: () => EfundaChat.service.unreadTotal(),
    );
  }

  static Widget? help(BuildContext context, String key) {
    final topic = HelpBook.of(key);
    return topic == null ? null : HelpView(topic, links: HrPlaces.links(context, topic.go, not: key), onOpenLink: (link) => launchUrl(Uri.parse('${Env.docsUrl}$link')));
  }

  /// The pages of the chat, for MaterialApp.onGenerateRoute.
  static Route<Object>? route(RouteSettings settings) {
    final uri = Uri.tryParse(settings.name ?? '');
    if (uri == null || !ChatRoutes.owns(uri)) return null;
    return MaterialPageRoute<Object>(
      settings: settings,
      builder: (context) {
        final page = ChatRoutes.page(uri);
        // A photo or document fills the whole window.
        if (uri.pathSegments.contains('media')) return page;
        return WithFrameBar(child: SidePanels(help: helpKey(uri), chat: false, top: 124 + MediaQuery.paddingOf(context).top, child: page));
      },
    );
  }

  static String helpKey(Uri uri) => switch (uri.pathSegments.length > 1 ? uri.pathSegments[1] : '') {
        'help' => 'getHelp',
        'helpdesk' => 'helpdesk',
        'reports' => 'chatReports',
        _ => 'chat',
      };

  static Widget _header(BuildContext context, ChatHeader h) => IconButtonTheme(
        data: IconButtonThemeData(style: IconButton.styleFrom(foregroundColor: Colors.white, minimumSize: const Size(44, 44))),
        child: AppPageHeader(title: h.title, subtitle: h.subtitle, actions: [...h.actions, const PersonMenu()]),
      );
}

/// Opens a chat page with an address of its own.
Future<Object?>? openChatPage(BuildContext context, String path, {bool replace = false}) =>
    replace ? Navigator.of(context).pushReplacementNamed<Object?, Object?>(path) : Navigator.of(context).pushNamed<Object?>(path);

/// Opens the page of a card in the chat: /open/{record|payrun|hours|application|tender|bid|payment|contract|payee|driver|vehicle|quote|billing}/{business}/{id} (functions/src/chat/notices.ts).
void openChatCard(BuildContext context, String link) {
  final p = Uri.parse(link).pathSegments;
  final me = HrChat.me;
  if (p.length < 3 || p.first != 'open') return;
  // The applicant has no business, or another one. The id is {job}_{uid of the applicant}.
  if (p[1] == 'application' && p.length > 3 && p[3].endsWith('_${FirebaseAuth.instance.currentUser?.uid}')) {
    Navigator.of(context).pushNamed('/applications');
    return;
  }
  // The bidder too: {tender}_{uid of the bidder}.
  if (p[1] == 'bid' && p.length > 3 && p[3].endsWith('_${FirebaseAuth.instance.currentUser?.uid}')) {
    Navigator.of(context).pushNamed('/bids');
    return;
  }
  // A driver is often of a transport company, and has no business here.
  if (p[1] == 'driver' && (me == null || me.tenantId != p[2] || !seesTransport(me))) {
    Navigator.of(context).pushNamed('/trips');
    return;
  }
  if (me == null || me.tenantId != p[2]) return say(context, 'This is about another business. Go back, open that business, and tap the card again.');
  void page(Widget w) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => w));
  final supervisor = me.isAdmin || me.has(Roles.payroll) || me.has(Roles.approver);
  if (p[1] == 'hours') return page(supervisor ? HoursPage(me: me) : AdminSectionHost(title: 'Hours', help: 'myHours', child: MyHoursPage(me: me)));
  if (p.length < 4) return;
  if (p[1] == 'payrun' && supervisor) return page(PayRunPage(me: me, runId: p[3]));
  if (p[1] == 'record' && (me.isAdmin || me.employeeId == p[3])) return page(EmployeePage(me: me, employeeId: p[3]));
  if (p[1] == 'application' && me.isAdmin) return page(JobPage(me: me, jobId: p[3].split('_').first));
  // Who is not on the panel gets the answer from the server.
  if (p[1] == 'tender' || p[1] == 'bid') return page(TenderPage(me: me, tenderId: p[3].split('_').first));
  if (p[1] == 'payment' && seesPayments(me)) return page(PaymentPage(me: me, paymentId: p[3]));
  if (p[1] == 'contract' && seesPayments(me)) return page(ContractPage(me: me, contractId: p[3]));
  if (p[1] == 'payee' && seesPayees(me)) return page(PayeePage(me: me, payeeId: p[3]));
  if ((p[1] == 'driver' || p[1] == 'vehicle') && seesTransport(me)) return page(FleetItemPage(me: me, area: '${p[1]}s', id: p[3]));
  if (p[1] == 'quote' && runsTenders(me)) return page(QuotePage(me: me, quoteId: p[3]));
  if (p[1] == 'billing' && me.isAdmin) return page(PlanPage(me: me));
  say(context, 'You cannot open this page.');
}

/// Whether to show "Chat reports": administrators of a business. The server checks it for every report.
Future<bool> isChatModerator() async {
  final uid = FirebaseAuth.instance.currentUser?.uid;
  return uid != null && (await Repository.myMemberships(uid).first).any((m) => m.isAdmin);
}
