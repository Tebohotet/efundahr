import 'dart:io';

import 'package:efundahr/features/payroll/pay_run_page.dart';
import 'package:efundahr/models/models.dart';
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
}
