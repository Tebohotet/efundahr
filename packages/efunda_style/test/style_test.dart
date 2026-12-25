import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('a long section title wraps on a narrow phone instead of overflowing', (tester) async {
    tester.view.physicalSize = const Size(320, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      theme: efundaTheme(),
      home: const Scaffold(body: SectionLabel(numeral: 'IV', title: 'A very long section title that needs more than one line', trailing: Pill('Waiting for a check'))),
    ));
    expect(tester.takeException(), isNull);
  });
}
