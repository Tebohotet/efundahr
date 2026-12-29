import 'dart:convert';
import 'dart:io';

import 'package:efundahr/features/auth/login_screen.dart';
import 'package:efundahr/features/chat/chat_panel.dart';
import 'package:efundahr/features/chat/chat_setup.dart';
import 'package:efundahr/features/billing/plan_page.dart';
import 'package:efundahr/features/billing/start_business.dart';
import 'package:efundahr/features/demo/demo_view.dart';
import 'package:efundahr/features/home/places.dart';
import 'package:efundahr/features/home/routes.dart';
import 'package:efundahr/features/hours/hours_page.dart';
import 'package:efundahr/features/hours/my_hours_page.dart';
import 'package:efundahr/features/jobs/job_pages.dart';
import 'package:efundahr/features/jobs/my_applications.dart';
import 'package:efundahr/features/payroll/emp201_pages.dart';
import 'package:efundahr/features/payroll/pay_run_page.dart';
import 'package:efundahr/features/payroll/payslips.dart';
import 'package:efundahr/features/people/invite_link.dart';
import 'package:efundahr/features/people/next_steps.dart';
import 'package:efundahr/models/help_book.dart';
import 'package:efundahr/models/hours.dart';
import 'package:efundahr/features/payments/bank_details.dart';
import 'package:efundahr/features/payments/contract_pages.dart';
import 'package:efundahr/features/payments/my_money.dart';
import 'package:efundahr/features/payments/payment_pages.dart';
import 'package:efundahr/features/transport/trip_card.dart';
import 'package:efundahr/features/transport/trip_editor.dart';
import 'package:efundahr/features/tenders/my_bids.dart';
import 'package:efundahr/features/tenders/quote_link_page.dart';
import 'package:efundahr/features/tenders/quote_pages.dart';
import 'package:efundahr/features/tenders/tender_pages.dart';
import 'package:efundahr/models/billing.dart';
import 'package:efundahr/models/contracts.dart';
import 'package:efundahr/models/jobs.dart';
import 'package:efundahr/models/models.dart';
import 'package:efundahr/models/tenders.dart';
import 'package:efundahr/models/open_items.dart';
import 'package:efundahr/models/status_book.dart';
import 'package:efundahr/models/quotes.dart';
import 'package:efundahr/models/transport.dart';
import 'package:efundahr/services/partner_session.dart';
import 'package:efundahr/widgets/account_menu.dart';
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

  testWidgets('the front door of the demo: a warning, a business and who you want to be, also on a phone', (tester) async {
    tester.view.physicalSize = const Size(360, 1400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(theme: efundaTheme(), home: const Scaffold(body: DemoView())));
    expect(find.textContaining('never type real names'), findsOneWidget);
    for (final (_, _, title, _) in demoRoles) {
      expect(find.text(title), findsOneWidget, reason: title);
    }
    final server = File('../functions/src/demo/data.ts').readAsStringSync();
    for (final id in demoBusinesses.keys) {
      expect(server, contains("id: '$id'"), reason: id);
    }
    expect(tester.takeException(), isNull);
  });

  test('every person has places to go to, by role, and never one twice', () {
    Member me(List<String> roles, {String? employeeId}) => Member(uid: 'u1', tenantId: 't1', displayName: 'Zandi Demo', roles: roles, employeeId: employeeId);
    List<String> ids({required bool signedIn}) => [for (final p in HrPlaces.allFor(signedIn: signedIn)) p.id];
    addTearDown(() => HrPlaces.business = null);
    const all = ['hr', 'procurement', 'payments', 'transport'];

    HrPlaces.business = businessPlaces(me(const ['admin', 'employee'], employeeId: 'e1'), all);
    expect(ids(signedIn: true), containsAll(<String>['overview', 'jobs', 'tenders', 'quotes', 'payments', 'transport', 'myTrips', 'plan', 'chat']));
    expect(ids(signedIn: true).toSet().length, ids(signedIn: true).length);

    HrPlaces.business = businessPlaces(me(const ['employee'], employeeId: 'e1'), all);
    expect(ids(signedIn: true), contains('myRecord'));
    for (final closed in ['people', 'payRuns', 'plan', 'access', 'payments', 'quotes', 'staffBusinesses']) {
      expect(ids(signedIn: true), isNot(contains(closed)), reason: closed);
    }
    expect(ids(signedIn: false), ['signIn', 'publicJobs', 'publicTenders']);
  });

  test('every address of the chat has help, and other addresses are not of the chat', () {
    HelpBook.read(File('assets/help.json').readAsStringSync());
    for (final path in ['/chat', '/chat/abc', '/chat/help', '/chat/settings', '/chat/helpdesk/replies', '/chat/reports']) {
      expect(HelpBook.of(HrChat.helpKey(Uri.parse(path))), isNotNull, reason: path);
      expect(HrChat.route(RouteSettings(name: path)), isNotNull, reason: path);
    }
    expect(HrChat.route(const RouteSettings(name: '/')), isNull);
    for (final path in ['/join/abc', '/jobs', '/jobs/abc', '/applications', '/tenders', '/tenders/abc', '/bids', '/trips', '/quote/abc', '/bank/abc', '/start', '/chat']) {
      expect(appRoute(RouteSettings(name: path)), isNotNull, reason: path);
    }
    expect(appRoute(const RouteSettings(name: '/')), isNull);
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

  int at(String day, String time) => DateTime.parse('${day}T$time:00+02:00').millisecondsSinceEpoch;
  WorkTime worked(String day, String from, String? to, {String status = 'waiting'}) => WorkTime('$day$from', {
        'date': day, 'week': weekOf(day), 'from': at(day, from), 'to': to == null ? null : at(day, to), 'breakMinutes': 0, 'status': status,
        'minutes': to == null ? 0 : (at(day, to) - at(day, from)) ~/ 60000,
      });

  test('hours: South African time, weeks, and a streak that a day off does not break', () {
    expect(saTime(at('2026-11-02', '08:05')), '08:05');
    expect(saDate(at('2026-11-02', '00:30')), '2026-11-02');
    expect([weekOf('2026-11-08'), addDays('2026-12-31', 1), duration(450)], ['2026-11-02', '2027-01-01', '7 h 30']);
    final shifts = [for (final d in ['02', '03', '05', '06']) Shift({'date': '2026-11-$d', 'start': '08:00', 'end': '16:00'})];
    final times = [worked('2026-11-02', '09:00', '16:00'), worked('2026-11-03', '08:10', '16:00'), worked('2026-11-05', '07:55', '16:00')];
    expect(shiftStreak(shifts, times, '2026-11-06'), 2, reason: 'late on the 2nd, today is not over');
    expect(shiftStreak(shifts, times, '2026-11-07'), 0, reason: 'nothing on the 6th');
  });

  testWidgets('my hours on a phone: clock out, break, and the reason of a supervisor', (tester) async {
    tester.view.physicalSize = const Size(340, 700);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final refused = WorkTime('x', {...worked('2026-11-02', '08:00', '16:00', status: 'rejected').data, 'decisionNote': 'The shop was closed'});
    await tester.pumpWidget(MaterialApp(
      theme: efundaTheme(),
      home: Scaffold(body: MyHoursView(ids: const {'tenantId': 't'}, shifts: const [], times: [worked('2026-11-03', '08:00', null, status: 'running'), refused], now: at('2026-11-03', '10:00'))),
    ));
    expect(find.text('You are at work since 08:00'), findsOneWidget);
    expect(find.text('Take a break'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.ensureVisible(find.textContaining('The shop was closed'));
    await tester.pumpAndSettle();
    await tester.tap(find.textContaining('The shop was closed'));
    await tester.pumpAndSettle();
    expect(find.text('I do not agree'), findsOneWidget);
  });

  testWidgets('hours of a week: a question must be looked at, the rest is approved together', (tester) async {
    Map<String, dynamic> day(String id, List<String> questions) => {
          'date': '2026-11-02', 'shift': {'start': '08:00', 'end': '16:00'}, 'done': '9 trips', 'questions': questions,
          'times': [{'id': id, 'start': '08:00', 'end': '16:00', 'breakMinutes': 0, 'minutes': 480, 'status': 'waiting', 'paid': false}],
        };
    final data = {
      'week': '2026-11-02', 'older': ['2026-10-26'],
      'people': [
        {'name': 'Ann Demo', 'hours': 8, 'days': [day('a', const [])]},
        {'name': 'Ben Demo', 'hours': 8, 'days': [day('b', const ['Worked, but not clocked.'])]},
      ],
    };
    List<String>? approved;
    await tester.pumpWidget(MaterialApp(theme: efundaTheme(), home: Scaffold(body: HoursReviewView(data: data, onWeek: (_) {}, onChange: (_) {}, onDecide: (ids, _) => approved = ids))));
    expect(find.text('2026-10-26'), findsOneWidget);
    await tester.tap(find.text('Approve 1 without questions'));
    expect(approved, ['a']);
  });

  test('an invitation for WhatsApp: the number, the link, and no name', () {
    final u = whatsApp(inviteText('Sunrise & Co', 'https://x.test/#/join/abc'), '+27 82 123 4567');
    expect('$u', startsWith('https://wa.me/27821234567?text=Hello'));
    expect(u.queryParameters['text'], contains('https://x.test/#/join/abc'));
    expect(u.queryParameters['text'], contains('Sunrise & Co'));
  });

  testWidgets('an applicant on a phone: the interview, and the offer', (tester) async {
    tester.view.physicalSize = const Size(340, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    Future<void> show(Map<String, dynamic> d) => tester.pumpWidget(MaterialApp(
          theme: efundaTheme(),
          home: Scaffold(body: SingleChildScrollView(child: ApplicationCard(JobData('j_u', {'jobTitle': 'Teacher', 'business': 'Sunrise', ...d})))),
        ));
    await show({'status': 'interview', 'interview': {'at': at('2026-12-14', '14:30'), 'minutes': 45, 'how': 'online', 'where': 'https://meet.test/x', 'answer': 'asked', 'note': null}});
    expect(find.text('Mon 2026-12-14 at 14:30, about 45 minutes'), findsOneWidget);
    expect(find.text('I will be there'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await show({'status': 'offered', 'offer': {'startDate': '2027-01-11', 'pay': 'R 18 500 a month', 'contract': 'permanent', 'answerBy': '2026-12-18', 'note': null}});
    expect(find.text('Permanent'), findsOneWidget);
    expect(find.text('Refuse'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('scoring: every point needs a score, and knowing somebody is enough to stay out', (tester) async {
    await tester.pumpWidget(MaterialApp(theme: efundaTheme(), home: const Scaffold(body: ScoreDialog(ids: {}, name: 'Zandi', criteria: ['Experience', 'Languages']))));
    bool canSave() => tester.widget<FilledButton>(find.widgetWithText(FilledButton, 'Save')).onPressed != null;
    expect(canSave(), isFalse);
    await tester.tap(find.widgetWithText(ChoiceChip, '4').first);
    await tester.pump();
    expect(canSave(), isFalse);
    await tester.tap(find.text('I know this person'));
    await tester.pump();
    expect(canSave(), isTrue);
    expect(find.text('Languages'), findsNothing);
  });

  testWidgets('an applicant for the panel: no scores of others before your own, and nothing at all after a conflict', (tester) async {
    Future<void> show(Map<String, dynamic> a) => tester.pumpWidget(MaterialApp(
          theme: efundaTheme(),
          home: Scaffold(body: SingleChildScrollView(child: ApplicantCard(a: {'name': 'Zandi', 'status': 'submitted', ...a}, chosen: false, onPaper: (_) {}, onScore: () {}))),
        ));
    await show({'why': 'I love to teach.', 'papers': [{'kind': 'cv', 'name': 'cv.pdf'}], 'scored': 2, 'own': null, 'reviews': const [], 'mayWork': true});
    expect(find.textContaining('You see the scores after your own'), findsOneWidget);
    expect(find.text('CV'), findsOneWidget);
    await show({'conflict': true});
    expect(find.text('Score'), findsNothing);
  });

  testWidgets('a bid on a phone: before the closing time it can be taken back, after it not', (tester) async {
    tester.view.physicalSize = const Size(340, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    Future<void> show(int closesAt, String status) => tester.pumpWidget(MaterialApp(
          theme: efundaTheme(),
          home: Scaffold(
            body: SingleChildScrollView(
              child: BidCard(JobData('t_u', {'tenderId': 't', 'tenderTitle': 'Paint 12 classrooms', 'business': 'Sunrise', 'number': 'T0001', 'status': status, 'closesAt': closesAt, 'priceCents': 5850000})),
            ),
          ),
        ));
    await show(DateTime.now().millisecondsSinceEpoch + 3600000, 'submitted');
    expect(find.text('Your price: R 58 500.00'), findsOneWidget);
    expect(find.text('Take back'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await show(DateTime.now().millisecondsSinceEpoch - 1000, 'intent');
    expect(find.text('Take back'), findsNothing);
    expect(find.textContaining('nothing was sent'), findsOneWidget);
  });

  testWidgets('a bid for the panel on a phone: no price before scoring, then points, warnings and the winner', (tester) async {
    tester.view.physicalSize = const Size(340, 1200);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final company = {'name': 'Ben Painters', 'contact': 'Ben', 'regNo': null, 'vatNo': null, 'phone': '+27820000001', 'address': null};
    Future<void> show(Widget w) => tester.pumpWidget(MaterialApp(theme: efundaTheme(), home: Scaffold(body: SingleChildScrollView(child: w))));
    await show(BidderCard(
      b: {'company': company, 'email': 'ben@x.test', 'status': 'submitted', 'warnings': const [], 'papers': const [], 'reviews': const [], 'priceCents': null, 'points': null, 'own': null},
      criteria: const ['Experience'],
      onPaper: (_) {},
      onScore: () {},
    ));
    expect(find.textContaining('R '), findsNothing);
    expect(find.text('Score'), findsOneWidget);
    await show(BidderCard(
      b: {
        'company': company, 'email': 'ben@x.test', 'status': 'submitted', 'warnings': const ['Another bid has the same phone number.'], 'papers': const [{'kind': 'quote', 'name': 'q.pdf'}],
        'reviews': const [{'name': 'Boss', 'scores': [4], 'note': null}], 'priceCents': 6400000, 'points': const {'quality': 24, 'price': 60, 'total': 84}, 'own': null,
      },
      criteria: const ['Experience'],
      onPaper: (_) {},
      onPropose: () {},
      onAside: () {},
    ));
    expect(find.text('R 64 000.00'), findsOneWidget);
    expect(find.text('Boss: Experience 4'), findsOneWidget);
    expect(find.text('Another bid has the same phone number.'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await show(AwardCard(
      award: const {'company': 'Ben Painters', 'priceCents': 6400000, 'points': {'total': 84}, 'byName': 'Lerato', 'highest': false, 'reason': 'Best plan.'},
      mayDecide: true,
      onApprove: () {},
      onBack: () {},
    ));
    expect(find.text('This is not the bid with the most points.'), findsOneWidget);
    expect(find.text('Approve'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  test('parts of the platform: a business from before has people and pay', () {
    expect(Tenant('t', const {}).modules, ['hr']);
    expect(Tenant('t', const {'modules': ['procurement']}).modules, ['procurement']);
    expect(JobData('t', const {'criteria': [{'name': 'Experience', 'weight': 40}], 'priceWeight': 60}).points, ['Experience: 40', 'Price: 60']);
  });

  testWidgets('a bank file of payments on a phone: only an open one can be closed', (tester) async {
    tester.view.physicalSize = const Size(340, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    Future<void> show(String status, bool mayClose) => tester.pumpWidget(MaterialApp(
          theme: efundaTheme(),
          home: Scaffold(
            body: SingleChildScrollView(
              child: PaymentFileCard(f: JobData('F0001', {'status': status, 'count': 2, 'totalCents': 193500, 'paidOn': '2026-12-01'}), tenantId: 't', mayClose: mayClose, onAgain: () {}),
            ),
          ),
        ));
    await show('made', true);
    expect(find.text('F0001 · R 1 935.00'), findsOneWidget);
    expect(find.text('It is paid'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await show('made', false);
    expect(find.text('It is paid'), findsNothing);
    await show('paid', true);
    expect(find.text('It is paid'), findsNothing);
    expect(find.text('Paid 2026-12-01'), findsOneWidget);
  });

  test('the message with a link for bank details warns against fraud', () {
    final text = payLinkText('Sunrise', 'https://x.test/#/bank/abc');
    expect(text, contains('https://x.test/#/bank/abc'));
    expect(text, contains('never ask for your PIN'));
  });

  test('the line on top: the end of a trial, a late invoice, and read-only', () {
    Tenant t(String status, [Map<String, dynamic>? billing, String? why]) => Tenant('t', {'status': status, 'billing': billing, 'suspendedFor': why});
    String? line(Tenant t, {bool admin = true}) => t.notice('2026-12-26', admin: admin);
    expect(line(t('active')), isNull);
    expect(line(t('trial', {'trialEndsOn': '2027-01-20'})), isNull);
    expect(line(t('trial', {'trialEndsOn': '2026-12-27'})), 'Your trial ends in 1 day.');
    expect(line(t('trial', {'trialEndsOn': '2026-12-27'}), admin: false), isNull);
    expect(line(t('active', {'dueOn': '2026-12-26'})), isNull);
    expect(line(t('active', {'dueOn': '2026-12-25'})), contains('late'));
    expect(line(t('suspended', {'dueOn': '2026-12-01'}, 'billing')), contains('Pay it'));
    expect(line(t('suspended', {'dueOn': '2026-12-01'}, 'billing'), admin: false), isNot(contains('invoice')));
  });

  testWidgets('an invoice and the start form on a phone', (tester) async {
    tester.view.physicalSize = const Size(340, 1200);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    Future<void> show(Widget w) => tester.pumpWidget(MaterialApp(theme: efundaTheme(), home: Scaffold(body: SingleChildScrollView(child: Padding(padding: const EdgeInsets.all(20), child: w)))));
    Map<String, dynamic> invoice(String status) => {'number': 'EF00001', 'status': status, 'totalCents': 32000, 'from': '2026-12-31', 'to': '2027-01-30', 'dueOn': '2027-01-14', 'paidOn': status == 'paid' ? '2027-01-02' : null};
    await show(InvoiceCard(x: JobData('EF00001', invoice('open')), tenantId: 't', onPay: () {}));
    expect(find.text('Pay online'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await show(InvoiceCard(x: JobData('EF00001', invoice('paid')), tenantId: 't', onPay: () {}));
    expect(find.text('Pay online'), findsNothing);
    await show(const StartForm(name: 'Anna', termsUrl: 'https://x.test'));
    expect(find.text('Suppliers and refunds'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  test('contracts and prices in words', () {
    JobData w(String unit, num quantity) => JobData('w', {'unit': unit, 'quantity': quantity});
    expect([w('month', 1).quantityLine, w('month', 0.5).quantityLine, w('trip', 22).quantityLine, w('job', 40).quantityLine], ['1 month', '0.5 months', '22 trips', '40% of the job']);
    expect(JobData('c', const {'unit': 'trip', 'priceCents': 85000}).priceLine, 'R 850.00 a trip');
    expect(Prices.lines(const {'companyCents': 50000, 'modules': {'hr': 0}, 'perPersonCents': 0}), ['For each business: R 500.00 a month']);
    expect(Prices.lines(const {'modules': {'hr': 20000}, 'perPersonCents': 1000}), ['People and pay: R 200.00 a month', 'For each active person, with People and pay: R 10.00 a month']);
    expect(Prices.lines(const {}), ['Free']);
  });

  testWidgets('finished work on a phone: the business answers while it waits, the supplier sees what was paid', (tester) async {
    tester.view.physicalSize = const Size(340, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    Future<void> show(Widget w) => tester.pumpWidget(MaterialApp(theme: efundaTheme(), home: Scaffold(body: SingleChildScrollView(child: Padding(padding: const EdgeInsets.all(20), child: w)))));
    Map<String, dynamic> work(String status) => {
          'id': 'w1', 'contractId': 'c1', 'unit': 'month', 'quantity': 1, 'amountCents': 850000, 'from': '2026-11-01', 'to': '2026-11-30', 'invoiceNo': 'BEN-01', 'status': status,
          'reason': status == 'rejected' ? 'The hall was not cleaned' : null, 'files': [{'name': 'a photo with a very long name of the hall after cleaning.jpg'}],
        };
    await show(WorkCard(w: JobData('w1', work('waiting')), onOpenFile: (_) {}, onConfirm: () {}, onReject: () {}, onAddFile: () {}));
    expect(find.text('Yes, it was done'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await show(WorkCard(w: JobData('w1', work('rejected')), onOpenFile: (_) {}, onConfirm: () {}, onReject: () {}, onAddFile: () {}));
    expect(find.text('Yes, it was done'), findsNothing);
    expect(find.textContaining('The hall was not cleaned'), findsOneWidget);
    JobData? sent;
    await show(SupplierBusiness(
      numeral: '1',
      busy: false,
      b: {
        'business': 'Sunrise Academy',
        'contracts': [{'id': 'c1', 'number': 'C0001', 'title': 'Clean the school every day', 'what': 'All classrooms', 'startsOn': '2026-11-01', 'endsOn': '2027-10-31', 'unit': 'month', 'priceCents': 850000, 'status': 'active'}],
        'work': [work('waiting')],
        'payments': [
          {'id': 'p1', 'reference': 'BEN-00', 'amountCents': 850000, 'status': 'paid', 'paidOn': '2026-11-05', 'proofs': [{'name': 'bank.pdf'}]},
          {'id': 'p2', 'reference': 'BEN-02', 'amountCents': 850000, 'status': 'approved', 'proofs': <Object>[]},
        ],
      },
      onSend: (c) => sent = c,
      onAddFile: (_) {},
      onOpenFile: (_, _) {},
      onSlip: (_) {},
      onProof: (_, _) {},
    ));
    expect(find.text('Yes, it was done'), findsNothing);
    expect(find.text('Payment slip'), findsOneWidget);
    expect(find.text('Proof of the bank'), findsOneWidget);
    expect(find.text('Approved, not paid yet'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.tap(find.text('Work is done'));
    expect(sent?.id, 'c1');
  });

  testWidgets('signing in on a phone: only the details to sign in', (tester) async {
    tester.view.physicalSize = const Size(340, 700);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(theme: efundaTheme(), home: const Scaffold(body: LoginView())));
    await tester.tap(find.text('Use email and password instead'));
    await tester.pump();
    expect(find.text('Password'), findsOneWidget);
    for (final other in ['Look for a job', 'Tenders', 'Start with your business', 'Help']) {
      expect(find.text(other), findsNothing, reason: other);
    }
    expect(tester.takeException(), isNull);
  });

  testWidgets('the person icon: log out only when somebody is signed in', (tester) async {
    Future<void> open(String? name) async {
      await tester.pumpWidget(MaterialApp(theme: efundaTheme(), home: Scaffold(key: ValueKey(name), body: AccountMenu(name: name))));
      await tester.tap(find.byTooltip('Account menu'));
      await tester.pumpAndSettle();
    }

    await open(null);
    expect(find.text('You are not signed in'), findsOneWidget);
    expect(find.text('Log out'), findsNothing);
    await tester.tapAt(const Offset(700, 500));
    await tester.pumpAndSettle();
    await open('Zandi Demo');
    expect(find.text('Zandi Demo'), findsOneWidget);
    expect(find.text('Log out'), findsOneWidget);
  });

  test('papers of a bus: what is over on the day of the trip', () {
    Map<String, dynamic> p(String status, [String? expires]) => {'status': status, 'expires': expires};
    final bus = JobData('v', {'status': 'active', 'registration': 'CF1', 'papers': {'disc': p('verified', '2027-03-31'), 'insurance': p('pending'), 'operating': p('not_needed')}});
    expect(bus.problemsOn('vehicles', '2027-03-31'), ['Insurance for passengers is waiting for a check', 'Roadworthy certificate is missing']);
    expect(bus.problemsOn('vehicles', '2027-04-01').first, 'Licence disc is over');
  });

  testWidgets('a trip on a phone: accept first, then who rode, then finished', (tester) async {
    tester.view.physicalSize = const Size(340, 1400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    StatusBook.read(File('assets/statuses.json').readAsStringSync());
    final from = DateTime.utc(2027, 1, 6, 3).millisecondsSinceEpoch;
    final done = <String>[];
    Future<void> show(String status, List<String> states, int now) => tester.pumpWidget(MaterialApp(
          theme: efundaTheme(),
          home: Scaffold(
            body: ListView(children: [
              TripCard(
                now: now,
                title: 'Wed 2027-01-06',
                t: JobData('t', {
                  'date': '2027-01-06', 'start': '05:00', 'end': '06:00', 'from': from, 'direction': 'work', 'site': 'The Harbour Hotel with a very long name, Main Street', 'status': status,
                  'riders': [for (final (i, s) in states.indexed) {'employeeId': 'e$i', 'name': 'Person number $i with a long surname', 'place': 'A corner shop, Long Street, Vredenburg', 'time': '05:1$i', 'state': s}],
                }),
                onAccept: () => done.add('accept'),
                onDecline: () => done.add('decline'),
                onRider: (e, s) => done.add('$e $s'),
                onFinish: () => done.add('finish'),
              ),
            ]),
          ),
        ));
    await show('planned', ['planned', 'planned'], from - 86400000);
    expect(find.text('Rode'), findsNothing);
    await tester.tap(find.text('Accept'));
    await show('accepted', ['rode', 'planned'], from + 60000);
    await tester.tap(find.text('Did not come').last);
    await tester.tap(find.text('Finished (1 open)'));
    await show('accepted', ['rode', 'absent'], from + 60000);
    await tester.tap(find.text('Finished'));
    expect(done, ['accept', 'e1 absent', 'finish']);
    expect(tester.takeException(), isNull);
  });

  testWidgets('planning a trip on a phone: places, times, and only a ready driver', (tester) async {
    tester.view.physicalSize = const Size(340, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    Map<String, dynamic>? sent;
    const ok = {'status': 'verified', 'expires': '2030-01-01'};
    await tester.pumpWidget(MaterialApp(
      theme: efundaTheme(),
      home: Scaffold(
        body: TripForm(
          date: '2027-01-06',
          people: const [
            {'employeeId': 'ann', 'name': 'Ann', 'place': '1 First Street', 'shift': {'start': '06:00', 'end': '14:00'}},
            {'employeeId': 'bob', 'name': 'Bob', 'place': '', 'shift': null},
          ],
          drivers: [JobData('d1', const {'name': 'Dan', 'status': 'active', 'papers': {'licence': ok, 'pdp': ok}}), JobData('d2', const {'name': 'Eva', 'status': 'active'})],
          vehicles: [JobData('v1', const {'registration': 'CF1', 'seats': 3, 'status': 'active', 'papers': {'disc': ok, 'insurance': ok, 'roadworthy': ok, 'operating': ok}})],
          onSave: (d) async => sent = d,
        ),
      ),
    ));
    Future<void> type(String label, String text) => tester.enterText(find.widgetWithText(TextField, label), text);
    Future<void> choose(int list, String option) async {
      await tester.tap(find.byType(DropdownButton<String>).at(list));
      await tester.pumpAndSettle();
      await tester.tap(find.text(option).last);
      await tester.pumpAndSettle();
    }

    await type('Start', '05:00');
    await type('End', '06:00');
    await type('To which place of work', 'Harbour Hotel');
    await tester.tap(find.byType(DropdownButton<String>).first);
    await tester.pumpAndSettle();
    expect(find.text('Eva: Driving licence is missing'), findsWidgets);
    await tester.tap(find.text('Dan').last);
    await tester.pumpAndSettle();
    await choose(1, 'CF1, 3 seats');
    await tester.tap(find.text('Ann'));
    await tester.pump();
    await tester.tap(find.text('Save the trip'));
    await tester.pump();
    expect(find.text('Fill in the place and the time of Ann.'), findsOneWidget);
    await type('At what time', '05:10');
    await tester.tap(find.text('Save the trip'));
    await tester.pump();
    expect(sent!['riders'], [{'employeeId': 'ann', 'place': '1 First Street', 'time': '05:10'}]);
    expect([sent!['driverId'], sent!['vehicleId'], sent!['direction']], ['d1', 'v1', 'work']);
    expect(tester.takeException(), isNull);
  });

  testWidgets('quick quote on a phone: no price while it is open, then the lowest on top', (tester) async {
    tester.view.physicalSize = const Size(340, 1400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    Map<String, dynamic> s(String key, String name, String state) => {'key': key, 'name': name, 'phone': '+27820000000', 'state': state, 'typedBy': null};
    final asked = [s('a', 'A supplier with a very long name', 'answered'), s('b', 'Bay Gates', 'answered'), s('c', 'Coast', 'asked')];
    final done = <String>[];
    Future<void> show(Map<String, dynamic> q) => tester.pumpWidget(MaterialApp(
          theme: efundaTheme(),
          home: Scaffold(
            body: ListView(children: [
              QuoteAnswers(
                q: JobData('q', q),
                onLink: q['status'] == 'open' ? (x) => done.add('link ${x['key']}') : null,
                onChoose: q['status'] == 'comparing' ? (x) => done.add('choose ${x['key']}') : null,
              ),
            ]),
          ),
        ));
    await show({'status': 'open', 'suppliers': asked, 'answers': const []});
    expect(find.text('Gave a price'), findsNWidgets(2));
    await tester.tap(find.text('Send the link'));
    final compared = JobData('q', {
      'status': 'comparing', 'suppliers': asked,
      'answers': const [{'key': 'a', 'priceCents': 300000, 'ready': 'Friday', 'note': null}, {'key': 'b', 'priceCents': 250000, 'ready': 'Monday', 'note': 'With a guarantee'}],
    });
    await show(compared.data);
    expect(find.text('Lowest'), findsOneWidget);
    await tester.tap(find.text('Choose').first);
    expect(done, ['link c', 'choose b']);
    expect(compared.attention('a'), ['It is not the lowest price.', 'There are only 2 prices.']);
    expect(compared.attention('b'), ['There are only 2 prices.']);
    expect(tester.takeException(), isNull);
  });

  testWidgets('what a supplier sees with the link: answer, then only look', (tester) async {
    tester.view.physicalSize = const Size(340, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final done = <String>[];
    Future<void> show(Map<String, dynamic> more) => tester.pumpWidget(MaterialApp(
          theme: efundaTheme(),
          home: Scaffold(
            body: SingleChildScrollView(
              child: QuoteRequest(
                d: {'business': 'St Peter', 'name': 'Bay Gates', 'number': 'Q0001', 'title': 'Fix the front gate of the church', 'what': 'The motor does not work.', 'location': 'Vredenburg', 'answerBy': '2027-01-08', 'open': true, 'chosen': null, 'mine': null, ...more},
                onAnswer: () => done.add('price'),
                onNo: () => done.add('no'),
              ),
            ),
          ),
        ));
    await show(const {});
    await tester.tap(find.text('Give my price'));
    await tester.tap(find.text('No, thank you'));
    expect(done, ['price', 'no']);
    await show(const {'mine': {'priceCents': 250000, 'ready': 'Monday'}});
    expect(find.text('Change my answer'), findsOneWidget);
    expect(find.text('No, thank you'), findsNothing);
    await show(const {'open': false, 'chosen': false, 'mine': {'priceCents': 250000, 'ready': 'Monday'}});
    expect(find.text('Change my answer'), findsNothing);
    expect(find.text('Somebody else was chosen this time. Thank you.'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('somebody from a partner app sees its name, and our own again afterwards', (tester) async {
    expect(PartnerSession.read(null), isNull);
    expect(PartnerSession.read({'platformAdmin': true}), isNull);
    final s = PartnerSession.read({'partner': 'ilapha', 'only': 't1', 'until': 5, 'back': 'https://elapha-dev.web.app/#/pay'})!;
    expect((s.name, s.tenantId, s.until, s.back?.host), ('iLapha', 't1', 5, 'elapha-dev.web.app'));
    expect(PartnerSession.read({'partner': 'ilapha', 'only': 't1', 'until': 5, 'back': 'javascript:alert(1)'})!.back, isNull);
    PartnerSession.use(s);
    addTearDown(() => PartnerSession.use(null));
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: AppPageHeader(title: 'Overview'))));
    expect(find.text('iLapha'), findsOneWidget);
    expect(find.text('Payroll by eFundaHR'), findsOneWidget);
    PartnerSession.use(null);
    expect((AppBrand.name, AppBrand.by), ('eFundaHR', null));
  });
}
