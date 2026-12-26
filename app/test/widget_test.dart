import 'dart:convert';
import 'dart:io';

import 'package:efundahr/features/chat/chat_panel.dart';
import 'package:efundahr/features/chat/chat_setup.dart';
import 'package:efundahr/features/payroll/emp201_pages.dart';
import 'package:efundahr/features/payroll/pay_run_page.dart';
import 'package:efundahr/features/payroll/payslips.dart';
import 'package:efundahr/features/people/next_steps.dart';
import 'package:efundahr/models/help_book.dart';
import 'package:efundahr/models/models.dart';
import 'package:efundahr/models/open_items.dart';
import 'package:efundahr/models/status_book.dart';
import 'package:efundahr/widgets/common.dart';
import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  setUpAll(() => StatusBook.read(File('assets/statuses.json').readAsStringSync()));

  test('statuses come from the generated file, and an unknown one does not crash', () {
    expect(StatusBook.of('employee', 'active').label, 'Active');
    expect(StatusBook.of('employee', 'draft').next, contains('onboarding'));
    expect(StatusBook.of('employee', 'new_one').label, 'new_one');
  });

  test('an employee record: search and "waiting for a check"', () {
    final e = Employee('e1', {
      'firstName': 'Limpho', 'lastName': 'Demo', 'employeeNumber': 'E0001', 'occupation': 'Teacher',
      'checks': {'id': 'verified'}, 'bank': {'status': 'pending'},
    });
    expect(e.matches('teach'), isTrue);
    expect(e.matches('driver'), isFalse);
    expect(e.waiting, isTrue);
  });

  test('money: cents to text and back into a form', () {
    expect(rands(123456789), 'R 1 234 567.89');
    expect(rands(5), 'R 0.05');
    expect(rands(-15000), '-R 150.00');
    expect(rands(null), 'R 0.00');
    expect(typed(1850050), '18500.50');
    expect(typed(0), '');
    expect(plain(40.0), '40');
    expect(plain(7.5), '7.5');
    expect(plain(100), '100');
  });

  testWidgets('a pay run line: pay, deductions and what the business adds', (tester) async {
    final line = PayLine('e1', {
      'name': 'Thandi Demo', 'employeeNumber': 'E0004', 'payType': 'salary', 'warnings': ['No tax number.'],
      'result': {
        'earnings': [{'label': 'Basic pay', 'cents': 2000000}],
        'deductions': [{'label': 'PAYE', 'cents': 211500}, {'label': 'UIF', 'cents': 17712}],
        'grossCents': 2000000, 'netCents': 1770788, 'uif': {'employerCents': 17712}, 'sdlCents': 20000, 'costToCompanyCents': 2037712,
      },
    });
    await tester.pumpWidget(MaterialApp(theme: efundaTheme(), home: Scaffold(body: SingleChildScrollView(child: PayLineFigures(line)))));
    expect(find.text('R 17 707.88'), findsOneWidget);
    expect(find.text('No tax number.'), findsOneWidget);
    expect(find.text('R 20 377.12'), findsOneWidget);
  });

  test('EMP201: months without pay are in the list, and the running month only when it has pay', () {
    List<String> months(List<String> stored, String today) => [for (final d in emp201Months([for (final m in stored) Emp201(m, const {})], today)) d.month];
    expect(months(['2026-11', '2027-01'], '2027-03-10'), ['2027-02', '2027-01', '2026-12', '2026-11']);
    expect(months(['2026-11'], '2026-11-20'), ['2026-11']);
    expect(months([], '2026-11-20'), isEmpty);
    expect(Emp201('2026-12', const {'dueDate': '2027-01-07'}).late('2027-01-08'), isTrue);
    expect(Emp201('2026-12', const {'dueDate': '2027-01-07'}).late('2027-01-07'), isFalse);
    expect(Emp201.none('2026-12').title, 'December 2026');
  });

  testWidgets('the EMP201 on a narrow phone: the fields of SARS and what is still to pay', (tester) async {
    tester.view.physicalSize = const Size(320, 1200);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final d = Emp201('2026-12', const {'payeCents': 500000, 'sdlCents': 40000, 'uifCents': 60000, 'liabilityCents': 600000, 'payablePayeCents': 450000, 'payableCents': 550000, 'paidCents': 520000, 'eti': {'usedCents': 50000}});
    await tester.pumpWidget(MaterialApp(theme: efundaTheme(), home: Scaffold(body: SingleChildScrollView(child: Padding(padding: const EdgeInsets.all(20), child: Emp201View(d))))));
    expect(find.text('R 6 000.00'), findsOneWidget);
    expect(find.text('Still to pay'), findsOneWidget);
    expect(find.text('R 300.00'), findsOneWidget);
  });

  testWidgets('a payslip on a narrow phone: rates, net pay, the year and the settled tax', (tester) async {
    tester.view.physicalSize = const Size(320, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final slip = Payslip('r1_e1', {
      'name': 'Thandi Demo', 'employer': {'name': 'Sunrise Academy NPC'}, 'periodStart': '2027-02-01', 'periodEnd': '2027-02-28', 'payType': 'salary', 'rateCents': 18462,
      'earnings': [{'label': 'Basic pay', 'cents': 3200000}], 'hours': [{'label': 'Overtime', 'hours': 7.5, 'rateCents': 27693}],
      'grossCents': 3200000, 'deductions': [{'label': 'PAYE', 'cents': 400000}], 'deductionsCents': 400000, 'netCents': 2800000, 'costsPaidBackCents': 0,
      'taxYear': '2026-2027', 'year': {'grossCents': 9600000}, 'settlement': {'yearTaxCents': 1200000, 'beforeCents': 1250000, 'tooMuchCents': 50000},
    });
    await tester.pumpWidget(MaterialApp(
      theme: efundaTheme(),
      home: Scaffold(body: SingleChildScrollView(child: Padding(padding: const EdgeInsets.all(20), child: PayslipView(slip)))),
    ));
    expect(find.text('Overtime: 7.5 hours at R 276.93'), findsOneWidget);
    expect(find.text('R 28 000.00'), findsOneWidget);
    expect(find.text('R 96 000.00'), findsOneWidget);
    expect(find.textContaining('R 500.00 too much was deducted. SARS pays it back'), findsOneWidget);
  });

  testWidgets('a form asks for required fields before it calls the server', (tester) async {
    await tester.pumpWidget(MaterialApp(
      theme: efundaTheme(),
      home: const Scaffold(
        body: FormDialog(title: 'Add', fields: [FieldSpec('name', 'Name', required: true)], function: 'none', data: {}),
      ),
    ));
    await tester.tap(find.text('Save'));
    await tester.pump();
    expect(find.text('Fill this in.'), findsOneWidget);
  });

  testWidgets('every help text fits in the panel', (tester) async {
    final json = File('assets/help.json').readAsStringSync();
    HelpBook.read(json);
    for (final key in ((jsonDecode(json) as Map<String, dynamic>)['topics'] as Map<String, dynamic>).keys) {
      final topic = HelpBook.of(key)!;
      await tester.pumpWidget(MaterialApp(theme: efundaTheme(), home: Scaffold(body: Center(child: SizedBox(width: 300, child: HelpView(topic, key: ValueKey(key)))))));
      expect(find.text(topic.title), findsWidgets, reason: key);
      expect(tester.takeException(), isNull, reason: key);
    }
  });

  test('every address of the chat has help, and other addresses are not of the chat', () {
    HelpBook.read(File('assets/help.json').readAsStringSync());
    for (final path in ['/chat', '/chat/abc', '/chat/help', '/chat/settings', '/chat/helpdesk/replies', '/chat/reports']) {
      expect(HelpBook.of(HrChat.helpKey(Uri.parse(path))), isNotNull, reason: path);
      expect(HrChat.route(RouteSettings(name: path)), isNotNull, reason: path);
    }
    expect(HrChat.route(const RouteSettings(name: '/')), isNull);
  });

  testWidgets('new message: search a person and choose', (tester) async {
    String? chosen;
    final people = Future.value(const [ChatPerson('u1', 'Hanna HR', ['admin']), ChatPerson('u2', 'Peter Pay', ['payroll'])]);
    await tester.pumpWidget(MaterialApp(
      theme: efundaTheme(),
      home: Builder(
        builder: (context) => TextButton(onPressed: () async => chosen = await showDialog<String>(context: context, builder: (_) => PeopleDialog(people: people)), child: const Text('open')),
      ),
    ));
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    expect(find.text('Payroll officer'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'hanna');
    await tester.pumpAndSettle();
    expect(find.text('Peter Pay'), findsNothing);
    await tester.tap(find.text('Hanna HR'));
    await tester.pumpAndSettle();
    expect(chosen, 'u1');
  });

  test('what is still open: the same cases as the server (test-vectors/open-items.json)', () {
    for (final v in (jsonDecode(File('../test-vectors/open-items.json').readAsStringSync()) as List).cast<Map<String, dynamic>>()) {
      final open = openItems(Employee('e1', v['employee'] as Map<String, dynamic>), v['today'] as String);
      expect([for (final o in open) [o.forPerson ? 'person' : 'business', o.text]], v['open'], reason: '${v['name']}');
    }
  });

  testWidgets('before you can be paid: what you do, what your administrator does, and nothing once active', (tester) async {
    var opened = false;
    Future<void> show(Map<String, dynamic> data) => tester.pumpWidget(MaterialApp(
          theme: efundaTheme(),
          home: Scaffold(body: SingleChildScrollView(child: NextSteps(employee: Employee('e1', data), own: true, today: '2026-12-26', onOpen: () => opened = true))),
        ));
    await show({'status': 'onboarding', 'occupation': 'Teacher', 'startDate': '2027-01-04', 'bank': {'status': 'pending'}});
    expect(find.text('You still have to do'), findsOneWidget);
    expect(find.text('Bank details are waiting for a check.'), findsOneWidget);
    await tester.tap(find.text('Fill in my details'));
    expect(opened, isTrue);
    await show({'status': 'active'});
    expect(find.text('Before you can be paid'), findsNothing);
  });
}
