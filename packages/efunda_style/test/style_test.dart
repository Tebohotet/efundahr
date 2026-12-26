import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

const _tabs = [
  FrameTab(label: 'Overview', icon: Icons.dashboard_outlined, selectedIcon: Icons.dashboard, page: Text('Page one')),
  FrameTab(label: 'People', icon: Icons.badge_outlined, selectedIcon: Icons.badge, page: Text('Page two')),
  FrameTab(label: 'Access', icon: Icons.key_outlined, selectedIcon: Icons.key, page: Text('Page three')),
];

Future<void> _show(WidgetTester tester, double width, Widget home) async {
  tester.view.physicalSize = Size(width, 800);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  AppBrand.name = 'eFundaHR';
  await tester.pumpWidget(MaterialApp(theme: efundaTheme(), home: home));
}

void main() {
  testWidgets('the app name is in the middle and the menu is spread evenly over the full width', (tester) async {
    await _show(tester, 1440, const AppFrame(tabs: _tabs, subtitle: 'Sunrise Academy'));
    expect(tester.getCenter(find.byType(AppLogo)).dx, moreOrLessEquals(720, epsilon: 8));
    expect(tester.getSize(find.byType(NavigationBar)).width, 1440);
    final x = [for (final t in _tabs) tester.getCenter(find.descendant(of: find.byType(NavigationBar), matching: find.text(t.label))).dx];
    expect(x[1], moreOrLessEquals(720, epsilon: 1));
    expect(x[1] - x[0], moreOrLessEquals(x[2] - x[1], epsilon: 1));
  });

  testWidgets('the header shows the name of the open page', (tester) async {
    await _show(tester, 1000, const AppFrame(tabs: _tabs));
    await tester.tap(find.descendant(of: find.byType(NavigationBar), matching: find.text('People')));
    await tester.pumpAndSettle();
    expect(find.descendant(of: find.byType(AppPageHeader), matching: find.text('People')), findsOneWidget);
    expect(find.text('Page two'), findsOneWidget);
  });

  testWidgets('a frame can open on another tab, go back to the first, and send a tab somewhere else', (tester) async {
    final toFirst = ValueNotifier(0);
    var left = 0;
    await _show(tester, 800, AppFrame(initial: 1, toFirst: toFirst, tabs: [..._tabs, FrameTab(label: 'Out', icon: Icons.logout, selectedIcon: Icons.logout, page: const SizedBox(), onOpen: () => left++)]));
    expect(find.text('Page two'), findsOneWidget);
    await tester.tap(find.text('Out'));
    await tester.pumpAndSettle();
    expect([left, find.text('Page two').evaluate().length], [1, 1]);
    toFirst.value++;
    await tester.pumpAndSettle();
    expect(find.text('Page one'), findsOneWidget);
  });

  testWidgets('nothing overflows on a narrow phone', (tester) async {
    await _show(tester, 320, const AppFrame(tabs: _tabs, subtitle: 'A business with a very long name that does not fit on one line · Administrator'));
    expect(tester.takeException(), isNull);
    await _show(tester, 320, const Scaffold(body: SectionLabel(numeral: 'IV', title: 'A very long section title that needs more than one line', trailing: Pill('Waiting for a check'))));
    expect(tester.takeException(), isNull);
  });

  testWidgets('a page opened on top keeps the bar and the person icon, and the bar goes back to a tab', (tester) async {
    AppBrand.account = () => const Text('me');
    addTearDown(() => AppBrand.account = null);
    late BuildContext page;
    await _show(
      tester,
      800,
      AppFrame(tabs: [
        FrameTab(label: 'Overview', help: 'overview', icon: Icons.dashboard_outlined, selectedIcon: Icons.dashboard, page: Builder(builder: (c) {
          page = c;
          return const Text('Page one');
        })),
        const FrameTab(label: 'People', help: 'people', icon: Icons.badge_outlined, selectedIcon: Icons.badge, page: Text('Page two')),
      ]),
    );
    Future<void> open() async {
      Navigator.of(page).push(MaterialPageRoute<void>(builder: (_) => const AdminSectionHost(title: 'Money', child: Text('on top'))));
      await tester.pumpAndSettle();
      expect(find.text('on top'), findsOneWidget);
    }

    await open();
    expect(find.text('me'), findsOneWidget);
    await tester.tap(find.descendant(of: find.byType(NavigationBar), matching: find.text('People')));
    await tester.pumpAndSettle();
    expect([find.text('on top').evaluate().length, find.text('Page two').evaluate().length], [0, 1]);
    await open();
    expect([AppFrame.open('nothing'), AppFrame.open('overview')], [false, true]);
    await tester.pumpAndSettle();
    expect([find.text('on top').evaluate().length, find.text('Page one').evaluate().length], [0, 1]);
  });

  testWidgets('the links in the help have an icon and a name, and close the help on a phone', (tester) async {
    var went = 0;
    SidePanels.setup = SidePanelsSetup(
      help: (_, topic) => HelpView(const HelpTopic(title: 'Jobs', summary: 'All jobs.'), links: [HelpLink(label: 'My account', icon: Icons.person_outline, onTap: () => went++)]),
    );
    addTearDown(() => SidePanels.setup = null);
    await _show(tester, 320, const AdminSectionHost(title: 'Work', help: 'jobs', child: Text('the page')));
    await tester.tap(find.text('Help'));
    await tester.pumpAndSettle();
    expect(find.byIcon(Icons.person_outline), findsOneWidget);
    await tester.tap(find.text('My account'));
    await tester.pumpAndSettle();
    expect([went, find.text('All jobs.').evaluate().length], [1, 0]);
  });

  testWidgets('a page opened on top has a back arrow, the first page has none', (tester) async {
    await _show(
      tester,
      800,
      Builder(
        builder: (context) => Scaffold(
          body: TextButton(
            onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const AdminSectionHost(title: 'Activity log', child: SizedBox()))),
            child: const Text('Open'),
          ),
        ),
      ),
    );
    expect(find.byIcon(Icons.arrow_back), findsNothing);
    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();
    await tester.tap(find.byIcon(Icons.arrow_back));
    await tester.pumpAndSettle();
    expect(find.text('Activity log'), findsNothing);
  });

  group('help on the left, chat on the right', () {
    setUp(() => SidePanels.setup = SidePanelsSetup(
          help: (_, topic) => topic == 'people' ? HelpView(const HelpTopic(title: 'People', summary: 'Everybody who works here.', steps: ['Choose Add'], limits: ['No import'])) : null,
          chat: (_, {required inSheet}) => Text(inSheet ? 'chat in a sheet' : 'chat at the side'),
          unread: () => Stream.value(0),
        ));
    tearDown(() => SidePanels.setup = null);
    const page = AdminSectionHost(title: 'People', help: 'people', child: Text('the page'));

    testWidgets('a wide window: tabs at the sides, and the page does not move when a panel opens', (tester) async {
      await _show(tester, 1300, page);
      final before = tester.getCenter(find.text('the page'));
      expect(find.text('Everybody who works here.'), findsNothing);
      await tester.tap(find.byTooltip('Show Help'));
      await tester.tap(find.byTooltip('Show Chat'));
      await tester.pumpAndSettle();
      expect(tester.getCenter(find.text('Everybody who works here.')).dx, lessThan(350));
      expect(tester.getCenter(find.text('chat at the side')).dx, greaterThan(900));
      expect(tester.getCenter(find.text('the page')), before);
      await tester.tap(find.byTooltip('Hide Help'));
      await tester.pumpAndSettle();
      expect(find.text('Everybody who works here.'), findsNothing);
    });

    testWidgets('a phone: a bar at the bottom opens the same panels', (tester) async {
      await _show(tester, 320, page);
      expect(tester.getCenter(find.text('Help')).dx, lessThan(tester.getCenter(find.text('Chat')).dx));
      await tester.tap(find.text('Chat'));
      await tester.pumpAndSettle();
      expect(find.text('chat in a sheet'), findsOneWidget);
      await tester.tap(find.byTooltip('Close'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Help'));
      await tester.pumpAndSettle();
      expect(find.text('No import'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('unread messages open the chat, a page without help has no tab, and without a setup nothing changes', (tester) async {
      SidePanels.setup = SidePanelsSetup(help: (context, topic) => null, chat: (_, {required inSheet}) => const Text('chat'), unread: () => Stream.value(3));
      await _show(tester, 1300, page);
      await tester.pumpAndSettle();
      expect(find.text('chat'), findsOneWidget);
      expect(find.byTooltip('Show Help'), findsNothing);
      SidePanels.setup = null;
      await _show(tester, 1300, const AdminSectionHost(title: 'Again', child: Text('the page')));
      await tester.pumpAndSettle();
      expect(find.byTooltip('Show Chat'), findsNothing);
    });
  });
}
