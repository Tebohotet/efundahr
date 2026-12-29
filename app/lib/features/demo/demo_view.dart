import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import '../../services/hr_api.dart';
import '../../widgets/account_menu.dart';
import '../../widgets/common.dart';

/// The businesses of functions/src/demo/data.ts.
const demoBusinesses = {'demo-cabs': 'Demo Cabs, a transport business', 'demo-spaza': 'Corner Spaza, a small shop', 'demo-efundasa': 'eFundaSA, the platform of iLapha'};

const demoRoles = [
  ('employer', Icons.business_center_outlined, 'Employer', 'Add people, check papers and bank details, approve pay and payments'),
  ('payroll', Icons.payments_outlined, 'Payroll officer', 'Prepare a pay run and payments, and the declaration to SARS'),
  ('employee', Icons.receipt_long_outlined, 'Employee', 'See your payslips and your own record'),
  ('newcomer', Icons.person_add_alt, 'New colleague', 'Type in made-up details, and wait for somebody to check them'),
  ('accountant', Icons.account_balance_outlined, 'Accountant', 'See the monthly declarations to SARS'),
];

const demoNotice = 'Everything here is made up, and wiped every night at 03:15. Other visitors can see what you type, so never type real names, ID numbers or bank details. '
    'No money moves, nothing goes to SARS, and no message is sent.';

/// Starting in the demo. Static, because signing in replaces the page while the server is still busy.
class DemoStart {
  const DemoStart._();
  static final busy = ValueNotifier<bool>(false);
  static final message = ValueNotifier<String?>(null);

  static Future<void> go(Map<String, dynamic> data) async {
    if (busy.value) return;
    busy.value = true;
    message.value = null;
    try {
      if (FirebaseAuth.instance.currentUser == null) await FirebaseAuth.instance.signInAnonymously();
      await HrApi.call('demoStart', data);
    } on ApiException catch (e) {
      message.value = e.message;
    } on FirebaseAuthException {
      message.value = 'The demo could not start. Check your connection and try again.';
    } finally {
      busy.value = false;
    }
  }
}

/// The front door of the demo, instead of signing in.
class DemoView extends StatefulWidget {
  const DemoView({super.key});

  @override
  State<DemoView> createState() => _DemoViewState();
}

class _DemoViewState extends State<DemoView> {
  String _business = demoBusinesses.keys.first;

  @override
  Widget build(BuildContext context) => CenteredContent(
        maxWidth: 700,
        child: DemoProgress(
          child: ListView(padding: const EdgeInsets.all(20), children: [
            const PaperCard(child: Text(demoNotice)),
            const SizedBox(height: 24),
            const SectionLabel(numeral: 'I', title: 'Choose a business'),
            DropdownButtonFormField<String>(
              initialValue: _business,
              isExpanded: true,
              items: [for (final b in demoBusinesses.entries) DropdownMenuItem(value: b.key, child: Text(b.value, overflow: TextOverflow.ellipsis))],
              onChanged: (v) => setState(() => _business = v ?? _business),
            ),
            const SizedBox(height: 24),
            const SectionLabel(numeral: 'II', title: 'Try as'),
            for (final (id, icon, title, subtitle) in demoRoles) AdminMenuCard(icon: icon, title: title, subtitle: subtitle, onTap: () => DemoStart.go({'as': id, 'tenantId': _business})),
          ]),
        ),
      );
}

/// What went wrong above [child], or a circle while the demo starts.
class DemoProgress extends StatelessWidget {
  const DemoProgress({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: Listenable.merge([DemoStart.busy, DemoStart.message]),
        builder: (context, _) => DemoStart.busy.value
            ? const Center(child: CircularProgressIndicator())
            : Column(children: [
                if (DemoStart.message.value != null) Message(DemoStart.message.value!),
                Expanded(child: child),
              ]),
      );
}

/// /try/{business}/{employee}: the link that another app shows to a person it sent.
class DemoPersonPage extends StatelessWidget {
  const DemoPersonPage({super.key, required this.tenantId, required this.employeeId});
  final String tenantId, employeeId;

  Future<void> _open(BuildContext context) async {
    toFirstPage(context);
    await FirebaseAuth.instance.signOut();
    await DemoStart.go({'as': 'person', 'tenantId': tenantId, 'employeeId': employeeId});
  }

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Your details, in the demo',
        help: 'demo',
        child: ListView(padding: const EdgeInsets.all(20), children: [
          const PaperCard(child: Text(demoNotice)),
          const SizedBox(height: 20),
          const Text('On the real eFundaHR this person signs in with their own email address. In the demo you open their record straight away.'),
          const SizedBox(height: 20),
          Align(alignment: Alignment.centerLeft, child: FilledButton(onPressed: () => _open(context), child: const Text('Open as this person'))),
        ]),
      );
}
