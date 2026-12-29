import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/models.dart';
import '../../widgets/common.dart';

/// What each action in the log means. New actions show their code until they are added here.
const auditLabels = {
  'tenant.create': 'Business added',
  'tenant.update': 'Company details changed',
  'tenant.status': 'Business status changed',
  'member.add': 'Access given',
  'member.update': 'Access changed',
  'employee.create': 'Employee added',
  'employee.update': 'Employee details changed',
  'employee.invite': 'Asked to fill in their own details',
  'employee.link.make': 'Invitation link made',
  'employee.link.use': 'Invitation link used',
  'employee.link': 'Another app connected to this record',
  'employee.status': 'Employee status changed',
  'employee.private.save': 'ID or tax number saved',
  'employee.private.view': 'ID and tax numbers viewed',
  'document.upload': 'Paper uploaded',
  'document.view': 'Paper viewed',
  'document.decide': 'Paper checked',
  'bank.save': 'Bank details saved',
  'bank.view': 'Bank details viewed',
  'bank.decide': 'Bank details checked',
  'pay.details': 'Pay details changed',
  'pay.earlier': 'Earlier pay of the tax year saved',
  'payslip.view': 'Payslip of someone else opened',
  'payrun.create': 'Pay run started',
  'payrun.line': 'Pay run figures changed',
  'payrun.submit': 'Pay run sent for approval',
  'payrun.decide': 'Pay run approved or sent back',
  'payrun.cancel': 'Pay run cancelled',
  'payrun.bankfile': 'Bank file made',
  'job.save': 'Job saved',
  'job.status': 'Job published or closed',
  'application.view': 'File of an applicant viewed',
  'application.score': 'Applicant scored',
  'application.decide': 'Applicant on the shortlist, or not successful',
  'application.interview': 'Interview planned',
  'application.offer': 'Offer made',
  'application.offer.answer': 'Offer answered',
  'tenant.modules': 'Parts of the platform switched on or off',
  'tender.save': 'Tender saved',
  'tender.status': 'Tender published or cancelled',
  'tender.file': 'Document of a tender added or removed',
  'tender.answer': 'Question of a supplier answered',
  'tender.open': 'Bids opened',
  'tender.view': 'File of a bid viewed',
  'tender.score': 'Bid scored, or a conflict of interest',
  'tender.setaside': 'Bid set aside, or back',
  'tender.propose': 'Winner proposed',
  'tender.award': 'Winner approved, or sent back',
  'payee.save': 'Supplier or person saved',
  'payee.status': 'Supplier blocked or allowed',
  'payee.link': 'Link for bank details made',
  'payee.bank.save': 'Bank details of a supplier changed',
  'payee.bank.view': 'Bank details of a supplier viewed',
  'payee.bank.decide': 'Bank details of a supplier checked',
  'contract.save': 'Contract saved',
  'contract.status': 'Contract approved, sent back, ended or stopped',
  'work.save': 'Finished work sent',
  'work.file': 'Document added to work',
  'work.view': 'Document of work viewed',
  'work.decide': 'Work confirmed, or not',
  'quote.save': 'Price asked, or more time given',
  'quote.link': 'Link for a price made',
  'quote.answer': 'Supplier answered',
  'quote.compare': 'Prices compared',
  'quote.choose': 'Price chosen',
  'quote.cancel': 'Quick quote cancelled',
  'quote.limit': 'Limit of quick quotes changed',
  'employee.role.ended': 'Role ended in another app',
  'driver.save': 'Driver saved',
  'vehicle.save': 'Vehicle saved',
  'fleet.status': 'Driver or vehicle blocked or allowed',
  'fleet.paper': 'Paper of a driver or vehicle added',
  'fleet.paper.view': 'Paper of a driver or vehicle viewed',
  'fleet.paper.decide': 'Paper of a driver or vehicle checked',
  'trip.save': 'Trip planned or changed',
  'trip.status': 'Trip accepted, declined, done or cancelled',
  'trip.pickup': 'Own pick-up place changed',
  'payment.slip': 'Payment slip or proof opened',
  'payment.proof': 'Proof of the bank added',
  'payment.save': 'Payment saved',
  'payment.file': 'Invoice or bank letter added',
  'payment.view': 'Invoice or bank letter viewed',
  'payment.submit': 'Payment sent for approval',
  'payment.decide': 'Payment approved or sent back',
  'payment.cancel': 'Payment cancelled',
  'payment.bankfile': 'Bank file of payments made',
  'payment.paid': 'Bank file paid, or not used',
  'payment.returned': 'Payment sent back by the bank',
  'tenant.start': 'Business started by itself',
  'tenant.billing': 'Charging started or stopped by eFundaHR',
  'tenant.subscription': 'Stopped using eFundaHR, or started again',
  'invoice.make': 'Invoice of eFundaHR made',
  'invoice.paid': 'Invoice of eFundaHR paid',
  'invoice.void': 'Invoice of eFundaHR cancelled',
  'time.settings': 'Hours switched on or off',
  'time.save': 'Time typed',
  'time.decide': 'Time approved or not accepted',
  'time.object': 'Objection about time',
  'time.shifts': 'Shifts planned',
  'emp201.declare': 'EMP201 sent to SARS',
  'emp201.pay': 'SARS paid',
  'bank.paying': 'Paying account changed',
  'apiKey.create': 'App connected',
  'apiKey.revoke': 'App key stopped',
  'partner.connect': 'Partner app connected',
  'partner.signin': 'Came in from a partner app',
  'partner.link': 'Account joined to a partner app',
};

/// The last 200 entries. Nobody can change or delete them.
class AuditPage extends StatelessWidget {
  const AuditPage({super.key, required this.tenantId});
  final String tenantId;

  static String _details(Map<String, dynamic> d) => [
        for (final e in d.entries)
          if (e.value != null) '${e.key}: ${e.value is List ? (e.value as List).join(', ') : e.value}',
      ].join(' · ');

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Activity log',
        help: 'activityLog',
        child: Loaded<List<Member>>(
          source: 'AuditPage',
          stream: Repository.members(tenantId),
          builder: (context, members) {
            final names = {for (final m in members) m.uid: m.displayName};
            return Loaded<List<Employee>>(
              source: 'AuditPage',
              stream: Repository.employees(tenantId),
              builder: (context, employees) {
                final targets = {...names, for (final e in employees) e.id: e.name};
                return Loaded<List<Map<String, dynamic>>>(
                  source: 'AuditPage',
                  stream: Repository.auditLog(tenantId),
                  builder: (context, log) => log.isEmpty
                      ? const Message('Nothing yet.')
                      : ListView.separated(
                          itemCount: log.length,
                          separatorBuilder: (_, _) => const Divider(height: 1),
                          itemBuilder: (context, i) {
                            final l = log[i];
                            final actor = '${l['actorUid']}';
                            final who = names[actor] ?? (actor.startsWith('api:') || actor.startsWith('partner:')
                                    ? 'Connected app'
                                    : actor == 'link'
                                        ? 'With the link'
                                    : actor == 'system'
                                        ? 'eFundaHR, by itself'
                                        : (l['details'] as Map?)?['byDriver'] == true
                                            ? 'The driver'
                                            : (l['details'] as Map?)?['bySupplier'] == true
                                                ? 'The supplier'
                                                : 'eFundaHR staff');
                            final target = targets[l['targetId']];
                            final at = (l['at'] as Timestamp?)?.toDate().toString().substring(0, 16) ?? '';
                            final details = _details(Map<String, dynamic>.from(l['details'] as Map? ?? const {}));
                            return ListTile(
                              title: Text('${auditLabels[l['action']] ?? l['action']}${target == null ? '' : ': $target'}'),
                              subtitle: Text([at, who, if (details.isNotEmpty) details].join(' · ')),
                            );
                          },
                        ),
                );
              },
            );
          },
        ),
      );
}
