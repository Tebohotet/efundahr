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

  testWidgets('nothing overflows on a narrow phone', (tester) async {
    await _show(tester, 320, const AppFrame(tabs: _tabs, subtitle: 'A business with a very long name that does not fit on one line · Administrator'));
    expect(tester.takeException(), isNull);
    await _show(tester, 320, const Scaffold(body: SectionLabel(numeral: 'IV', title: 'A very long section title that needs more than one line', trailing: Pill('Waiting for a check'))));
    expect(tester.takeException(), isNull);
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
}
