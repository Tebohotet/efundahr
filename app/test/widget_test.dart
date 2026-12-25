import 'dart:io';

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
