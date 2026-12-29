import 'dart:convert';

import 'package:efunda_core/efunda_core.dart';
import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../config/env.dart';
import '../../data/repository.dart';
import '../../models/models.dart';
import '../../models/status_book.dart';
import '../../services/app_log_sink.dart';
import '../../widgets/common.dart';
import '../../widgets/account_menu.dart';
import '../billing/staff_billing.dart';
import '../partners/partners_page.dart';

/// eFundaHR's own staff, laid out like CatholicSA's Super Admin hub. Staff manage businesses, not their people.
class StaffMenu extends StatelessWidget {
  const StaffMenu({super.key});

  @override
  Widget build(BuildContext context) {
    void open(Widget page) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => page));
    return Column(children: [
      AdminMenuCard(icon: Icons.business, title: 'Businesses', subtitle: 'Add a business, change its status.', onTap: () => open(const BusinessesPage())),
      AdminMenuCard(icon: Icons.sell_outlined, title: 'Prices', subtitle: 'What we charge, and whether businesses can start by themselves.', onTap: () => open(const PricesPage())),
      AdminMenuCard(
        icon: Icons.handshake_outlined,
        title: 'Partner apps',
        subtitle: 'Apps that make businesses here and sign their people in.',
        onTap: () => open(const PartnersPage()),
      ),
      AdminMenuCard(
        icon: Icons.bug_report_outlined,
        title: 'Error logs',
        subtitle: 'Every crash and error the app caught.',
        onTap: () => open(const ErrorLogsPage()),
      ),
      AdminMenuCard(icon: Icons.checklist, title: 'Developer Hub', subtitle: 'What is built, what is being tested and what comes next.', onTap: () => open(const DeveloperHubPage())),
      AdminMenuCard(icon: Icons.code, title: 'Developer documentation', subtitle: 'Architecture, API and setup.', onTap: () => launchUrl(Uri.parse(Env.developerUrl))),
    ]);
  }
}

class ErrorLogsPage extends StatelessWidget {
  const ErrorLogsPage({super.key});

  @override
  Widget build(BuildContext context) =>
      const AdminSectionHost(title: 'Error logs', help: 'errorLogs', child: LogsView(load: FirestoreLogSink.recent, clear: FirestoreLogSink.clear));
}

class BusinessesPage extends StatelessWidget {
  const BusinessesPage({super.key});

  Future<void> _add(BuildContext context) async {
    final r = await FormDialog.show(
      context,
      const FormDialog(
        title: 'Add a business',
        fields: [
          FieldSpec('name', 'Business name', required: true),
          FieldSpec('adminName', 'First administrator', required: true),
          FieldSpec('adminEmail', 'Their email', required: true),
          FieldSpec('modules', 'Parts they use', options: moduleNames, multi: true),
        ],
        initial: {'modules': ['hr']},
        function: 'createTenant',
        data: {},
        action: 'Add',
      ),
    );
    if (r == null || !context.mounted) return;
    final isNew = r['needsPassword'] == true;
    if (isNew) await FirebaseAuth.instance.sendPasswordResetEmail(email: '${r['adminEmail']}');
    if (context.mounted) say(context, isNew ? 'Business added. An email to set a password was sent to ${r['adminEmail']}.' : 'Business added.');
  }

  Future<void> _status(BuildContext context, Tenant t) async {
    final mine = await Repository.myMemberships(FirebaseAuth.instance.currentUser!.uid).first;
    if (!context.mounted) return;
    final inside = mine.any((m) => m.tenantId == t.id);
    final to = await showDialog<String>(
      context: context,
      builder: (ctx) => SimpleDialog(title: Text(t.name), children: [
        if (inside)
          SimpleDialogOption(onPressed: () => Navigator.pop(ctx, 'open'), child: const Text('Open: people, pay, connected apps'))
        else
          const Padding(
            padding: EdgeInsets.fromLTRB(24, 0, 24, 12),
            child: Text('You cannot open this one: its administrator has not given you access.', style: TextStyle(fontSize: 13)),
          ),
        SimpleDialogOption(onPressed: () => Navigator.pop(ctx, 'plan'), child: const Text('Plan and invoices')),
        for (final s in StatusBook.of('tenant', t.status).next)
          SimpleDialogOption(onPressed: () => Navigator.pop(ctx, s), child: Text('Change to ${StatusBook.of('tenant', s).label}')),
      ]),
    );
    if (to == null || !context.mounted) return;
    if (to == 'open') {
      openBusiness.value = null;
      openBusiness.value = t.id;
      toFirstPage(context);
      return;
    }
    if (to == 'plan') {
      await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => StaffPlanPage(tenantId: t.id)));
      return;
    }
    await FormDialog.show(
      context,
      FormDialog(
        title: '${t.name}: ${StatusBook.of('tenant', to).label}',
        intro: StatusBook.of('tenant', to).help,
        fields: [FieldSpec('reason', 'Reason', required: to == 'suspended')],
        function: 'setTenantStatus',
        data: {'tenantId': t.id, 'status': to},
      ),
    );
  }

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Businesses',
        help: 'staffBusinesses',
        child: Loaded<List<Tenant>>(
          source: 'BusinessesPage',
          stream: Repository.tenants(),
          builder: (context, all) => ListView(padding: const EdgeInsets.all(20), children: [
            SectionLabel(numeral: 'I', title: '${all.length} businesses', trailing: FilledButton(onPressed: () => _add(context), child: const Text('Add'))),
            for (final t in all)
              AdminMenuCard(icon: Icons.business, title: t.name, subtitle: t.field('legalName'), trailing: StatusPill('tenant', t.status), onTap: () => _status(context, t)),
          ]),
        ),
      );
}

/// The progress log (assets/devlog.json), like CatholicSA's Developer Hub.
class DeveloperHubPage extends StatelessWidget {
  const DeveloperHubPage({super.key});

  static const _status = {'done': ('Done', 'sage'), 'testing': ('Needs testing', 'brass'), 'next': ('Next', 'outline')};

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Developer Hub',
        help: 'developerHub',
        child: FutureBuilder<String>(
          future: rootBundle.loadString('assets/devlog.json'),
          builder: (context, snap) {
            if (!snap.hasData) return const Center(child: CircularProgressIndicator());
            final entries = (jsonDecode(snap.data!) as List).cast<Map<String, dynamic>>();
            return ListView(padding: const EdgeInsets.all(20), children: [
              for (final e in entries)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: PaperCard(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        Expanded(child: Text('${e['title']}', style: Theme.of(context).textTheme.titleMedium)),
                        Pill(_status[e['status']]?.$1 ?? '${e['status']}', tone: _status[e['status']]?.$2 ?? 'outline'),
                      ]),
                      if (e['date'] != null) Text('${e['date']}', style: Theme.of(context).textTheme.bodySmall),
                      const SizedBox(height: 6),
                      Text('${e['summary']}'),
                      if (e['nextSteps'] != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text('Still open: ${e['nextSteps']}', style: const TextStyle(fontStyle: FontStyle.italic))),
                    ]),
                  ),
                ),
            ]);
          },
        ),
      );
}
