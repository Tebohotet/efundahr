import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/billing.dart';
import '../../models/hours.dart';
import '../../models/jobs.dart';
import '../../models/models.dart';
import '../../models/status_book.dart';
import '../../widgets/common.dart';
import 'plan_page.dart';

/// eFundaHR staff: what we charge, who we are on an invoice, and whether businesses can start by themselves.
class PricesPage extends StatelessWidget {
  const PricesPage({super.key});

  static String _typed(Object? cents) => (cents as num? ?? 0) == 0 ? '0' : typed(cents);

  Future<void> _edit(BuildContext context, Prices? p, Map<String, dynamic>? seller) {
    final now = p?.current ?? const {};
    return FormDialog.show(
      context,
      FormDialog(
        title: 'Prices',
        intro: 'In rand a month, with VAT when we are registered. When businesses have a plan already, new prices need a day at least 30 days ahead.',
        fields: [
          const FieldSpec('company', 'For each business', required: true, hint: 'One price, whatever they use'),
          for (final m in moduleNames.entries) FieldSpec(m.key, 'Extra for ${m.value}', required: true, hint: '0 when it is in the price for the business'),
          const FieldSpec('perPerson', 'Extra for each active person', required: true, hint: 'Only with People and pay'),
          const FieldSpec('from', 'New prices from', isDate: true, hint: 'Only when you change a price'),
          const FieldSpec('sellerName', 'Our name on the invoice', required: true),
          const FieldSpec('sellerAddress', 'Our address', required: true),
          const FieldSpec('sellerEmail', 'Our email for questions'),
          const FieldSpec('sellerPhone', 'Our phone'),
          const FieldSpec('sellerRegNo', 'Our registration number'),
          const FieldSpec('sellerVatNo', 'Our VAT number', hint: 'Leave empty when we are not registered. Then there is no VAT on an invoice.'),
          const FieldSpec('sellerBank', 'Our bank account, for EFT', required: true, hint: 'Bank, account number and branch code'),
          const FieldSpec('signup', 'Businesses can start by themselves', options: {'yes': 'Yes', 'no': 'No'}, required: true),
          const FieldSpec('termsUrl', 'Link to our terms', hint: 'Needed before businesses can start. Ask a lawyer first.'),
        ],
        function: 'savePrices',
        data: const {},
        initial: {
          for (final m in moduleNames.keys) m: _typed((now['modules'] as Map?)?[m]),
          'company': p == null ? '500' : _typed(now['companyCents']),
          'perPerson': _typed(now['perPersonCents']),
          'sellerName': seller?['name'], 'sellerAddress': seller?['address'], 'sellerEmail': seller?['email'], 'sellerPhone': seller?['phone'], 'sellerRegNo': seller?['regNo'], 'sellerVatNo': seller?['vatNo'], 'sellerBank': seller?['bank'],
          'signup': p?.signup == true ? 'yes' : 'no', 'termsUrl': p?.termsUrl,
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Prices',
        help: 'prices',
        child: Loaded<Prices?>(
          source: 'PricesPage',
          stream: Repository.prices(),
          builder: (context, p) => Loaded<Map<String, dynamic>?>(
            source: 'PricesPage',
            stream: Repository.seller(),
            builder: (context, seller) => ListView(padding: const EdgeInsets.all(20), children: [
              SectionLabel(numeral: 'I', title: 'What we charge', trailing: FilledButton(onPressed: () => _edit(context, p, seller), child: Text(p == null ? 'Fill in' : 'Change'))),
              if (p == null) const Text('No prices yet. Until you fill them in, nobody can start by themselves and nobody gets an invoice.') else ...[
                for (final l in Prices.lines(p.current)) Text(l),
                if (p.next != null) ...[
                  const SizedBox(height: 8),
                  Text('From ${p.next!['from']}:', style: const TextStyle(fontWeight: FontWeight.w600)),
                  for (final l in Prices.lines(p.next!)) Text(l),
                ],
                const SizedBox(height: 16),
                Pill(p.signup ? 'Businesses can start by themselves' : 'Sign-up is closed', tone: p.signup ? 'sage' : 'outline'),
              ],
              if (seller != null) ...[
                const SizedBox(height: 24),
                const SectionLabel(numeral: 'II', title: 'On our invoices'),
                Facts({'Name': '${seller['name']}', 'Address': '${seller['address']}', 'Email': '${seller['email'] ?? ''}', 'Phone': '${seller['phone'] ?? ''}', 'Registration': '${seller['regNo'] ?? ''}', 'VAT number': '${seller['vatNo'] ?? 'Not registered'}', 'Bank': '${seller['bank']}'}),
              ],
            ]),
          ),
        ),
      );
}

/// eFundaHR staff: the plan and invoices of one business.
class StaffPlanPage extends StatelessWidget {
  const StaffPlanPage({super.key, required this.tenantId});
  final String tenantId;

  Future<void> _close(BuildContext context, JobData x, bool paid) => FormDialog.show(
        context,
        FormDialog(
          title: paid ? '${x.id}: the EFT arrived' : 'Cancel ${x.id}?',
          fields: paid ? const [FieldSpec('paidOn', 'Day', required: true, isDate: true), FieldSpec('reference', 'Reference at the bank')] : const [FieldSpec('reason', 'Reason', required: true)],
          function: 'closeInvoice',
          data: {'tenantId': tenantId, 'invoiceId': x.id, 'what': paid ? 'paid' : 'void'},
          initial: paid ? {'paidOn': saDate(DateTime.now().millisecondsSinceEpoch)} : const {},
        ),
      );

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Plan of a business',
        help: 'staffPlan',
        child: Loaded<Tenant?>(
          source: 'StaffPlanPage',
          stream: Repository.tenant(tenantId),
          builder: (context, t) {
            if (t == null) return const Message('Business not found.');
            final b = t.billing;
            return ListView(padding: const EdgeInsets.all(20), children: [
              Text(t.name, style: Theme.of(context).textTheme.headlineMedium),
              Align(alignment: Alignment.centerLeft, child: StatusPill('tenant', t.status)),
              const SizedBox(height: 12),
              Text(b == null ? 'We charge nothing.' : 'Next invoice on ${b['nextOn']}${b['stop'] == true ? ', but the business stops then' : ''}.'),
              const SizedBox(height: 12),
              Wrap(spacing: 8, runSpacing: 8, children: [
                FilledButton(
                  onPressed: () => FormDialog.show(context, FormDialog(title: 'Charge ${t.name}', intro: 'Also for more time to try: choose a later day.', fields: const [FieldSpec('nextOn', 'First or next invoice on', required: true, isDate: true)], function: 'setBilling', data: {'tenantId': tenantId, 'charge': 'yes'}, initial: {'nextOn': b?['nextOn']})),
                  child: Text(b == null ? 'Start charging' : 'Move the next invoice'),
                ),
                if (b != null) OutlinedButton(onPressed: () => runChange(context, 'setBilling', {'tenantId': tenantId, 'charge': 'no'}, done: 'Saved.'), child: const Text('Charge nothing')),
              ]),
              const SizedBox(height: 24),
              SectionLabel(numeral: 'I', title: 'Invoices', trailing: OutlinedButton(onPressed: () => getStatement(context, tenantId), child: const Text('Statement'))),
              Loaded<List<JobData>>(
                source: 'StaffPlanPage',
                stream: Repository.invoices(tenantId),
                builder: (context, all) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  if (all.isEmpty) const Text('No invoices yet.'),
                  for (final x in all)
                    InvoiceCard(x: x, tenantId: tenantId, actions: [
                      if (x.status == 'open') ...[
                        FilledButton(onPressed: () => _close(context, x, true), child: const Text('The EFT arrived')),
                        TextButton(onPressed: () => _close(context, x, false), child: const Text('Cancel the invoice')),
                      ],
                    ]),
                ]),
              ),
            ]);
          },
        ),
      );
}
