import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../data/repository.dart';
import '../../models/hours.dart';
import '../../models/jobs.dart';
import '../../models/models.dart';
import '../../models/payments.dart';
import '../../models/status_book.dart';
import '../../models/transport.dart';
import '../../services/uploads.dart';
import '../../widgets/common.dart';
import '../jobs/public_jobs.dart' show siteAddress;
import '../payments/payee_pages.dart';
import '../people/invite_link.dart';

String _today() => saDate(DateTime.now().millisecondsSinceEpoch);
const _one = {'drivers': 'driver', 'vehicles': 'vehicle'};

/// The drivers and vehicles, with what is wrong today.
class FleetPage extends StatelessWidget {
  const FleetPage({super.key, required this.me});
  final Member me;

  static Future<void> edit(BuildContext context, Member me, String area, [JobData? x]) async {
    final suppliers = (await Repository.payees(me.tenantId).first).where((s) => s.text('type') == 'supplier').toList();
    if (!context.mounted) return;
    final r = await FormDialog.show(
      context,
      FormDialog(
        title: x == null ? 'Add a ${_one[area]}' : 'Change the ${_one[area]}',
        fields: [
          if (area == 'drivers') ...const [
            FieldSpec('name', 'Name, as on the licence', required: true),
            FieldSpec('phone', 'Phone'),
            FieldSpec('email', 'Email', hint: 'With this address the driver signs in and sees the trips'),
          ] else ...const [
            FieldSpec('registration', 'Registration', required: true, hint: 'Like CF 123-456'),
            FieldSpec('what', 'What it looks like', required: true, hint: 'Like: White Toyota Quantum'),
            FieldSpec('seats', 'Seats for passengers', required: true, hint: 'Without the driver'),
          ],
          if (suppliers.isNotEmpty) FieldSpec('payeeId', 'Of which transport company', options: {for (final s in suppliers) s.id: s.text('name')}, hint: 'Empty: of your own business'),
        ],
        function: area == 'drivers' ? 'saveDriver' : 'saveVehicle',
        data: {'tenantId': me.tenantId, if (x != null) 'id': x.id},
        initial: x == null ? const {} : {...x.data, 'seats': '${x.data['seats'] ?? ''}'},
      ),
    );
    if (r != null && x == null && context.mounted) FleetItemPage.open(context, me, area, r['id'] as String);
  }

  Widget _list(BuildContext context, String numeral, String title, String area) => Loaded<List<JobData>>(
        source: 'FleetPage',
        stream: Repository.fleet(me.tenantId, area),
        builder: (context, all) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SectionLabel(numeral: numeral, title: '$title (${all.length})'),
          if (keepsFleet(me))
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: OutlinedButton.icon(onPressed: () => edit(context, me, area), icon: const Icon(Icons.add, size: 18), label: Text('Add a ${_one[area]}')),
            ),
          if (all.isEmpty) const Text('Nobody and nothing yet.'),
          for (final x in all)
            AdminMenuCard(
              icon: area == 'drivers' ? Icons.badge_outlined : Icons.airport_shuttle_outlined,
              title: area == 'drivers' ? x.fleetName : '${x.fleetName} · ${x.text('what')}',
              subtitle: x.problemsOn(area, _today()).isEmpty ? (x.text('payeeName').isEmpty ? 'Own business' : x.text('payeeName')) : '${x.problemsOn(area, _today()).join('. ')}.',
              trailing: Pill(x.problemsOn(area, _today()).isEmpty ? 'Ready' : 'Not ready', tone: x.problemsOn(area, _today()).isEmpty ? 'sage' : 'red'),
              onTap: () => FleetItemPage.open(context, me, area, x.id),
            ),
        ]),
      );

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Drivers and vehicles',
        help: 'fleet',
        child: ListView(padding: const EdgeInsets.all(20), children: [_list(context, 'I', 'Drivers', 'drivers'), const SizedBox(height: 24), _list(context, 'II', 'Vehicles', 'vehicles')]),
      );
}

/// One driver or vehicle, with the papers.
class FleetItemPage extends StatefulWidget {
  const FleetItemPage({super.key, required this.me, required this.area, required this.id});
  final Member me;
  final String area, id;

  static void open(BuildContext context, Member me, String area, String id) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => FleetItemPage(me: me, area: area, id: id)));

  @override
  State<FleetItemPage> createState() => _FleetItemPageState();
}

class _FleetItemPageState extends State<FleetItemPage> {
  String? _busy;
  Member get me => widget.me;
  Map<String, dynamic> get _ids => {'tenantId': me.tenantId, 'area': widget.area, 'id': widget.id};

  Future<void> _add(FleetPaperKind k) async {
    final f = await uploadFile(context, 'tenants/${me.tenantId}/${widget.area}/${widget.id}', 'file', () => setState(() => _busy = k.id));
    if (!mounted) return;
    setState(() => _busy = null);
    if (f != null) await runChange(context, 'addFleetPaper', {..._ids, 'kind': k.id, ...f}, done: 'Added. Somebody else must check it.');
  }

  Future<void> _accept(FleetPaperKind k) => FormDialog.show(
        context,
        FormDialog(
          title: 'Accept: ${k.label}',
          intro: 'Compare the name or the registration, and copy the last day from the paper.',
          fields: const [FieldSpec('expires', 'Last day', required: true, isDate: true)],
          function: 'decideFleetPaper',
          data: {..._ids, 'kind': k.id, 'status': 'verified'},
          action: 'Accept',
        ),
      );

  Future<void> _why(FleetPaperKind k, String status, String title, String label) =>
      FormDialog.show(context, FormDialog(title: title, fields: [FieldSpec('note', label, required: true, lines: 2)], function: 'decideFleetPaper', data: {..._ids, 'kind': k.id, 'status': status}));

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: widget.area == 'drivers' ? 'Driver' : 'Vehicle',
        help: 'fleetItem',
        child: Loaded<JobData?>(
          source: 'FleetItemPage',
          stream: Repository.fleetItem(me.tenantId, widget.area, widget.id),
          builder: (context, x) {
            if (x == null) return const Message('This does not exist.');
            final keeps = keepsFleet(me), blocked = x.status == 'blocked';
            final link = '$siteAddress/#/trips';
            final text = 'Hello ${x.fleetName}. You drive for us. Sign in here with ${x.text('email')} to see and accept your trips: $link';
            return ListView(padding: const EdgeInsets.all(20), children: [
              Wrap(spacing: 12, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                Text(x.fleetName, style: Theme.of(context).textTheme.headlineMedium),
                StatusPill('fleet', x.status),
              ]),
              if (x.text('note').isNotEmpty) Text('Blocked: ${x.text('note')}', style: const TextStyle(color: AppColors.red, fontWeight: FontWeight.w600)),
              const SizedBox(height: 12),
              if (keeps)
                Wrap(spacing: 8, runSpacing: 8, children: [
                  OutlinedButton(onPressed: () => FleetPage.edit(context, me, widget.area, x), child: const Text('Change')),
                  TextButton(
                    onPressed: () => FormDialog.show(
                      context,
                      FormDialog(title: blocked ? 'Allow again?' : 'Block?', intro: blocked ? null : 'No new trips. Give the planned trips to somebody or something else.', fields: const [FieldSpec('reason', 'Reason', required: true)], function: 'setFleetStatus', data: {..._ids, 'status': blocked ? 'active' : 'blocked'}),
                    ),
                    child: Text(blocked ? 'Allow again' : 'Block'),
                  ),
                ]),
              const SizedBox(height: 16),
              Facts(widget.area == 'drivers'
                  ? {'Phone': x.text('phone'), 'Email': x.text('email'), 'Company': x.text('payeeName').isEmpty ? 'Own business' : x.text('payeeName')}
                  : {'Looks like': x.text('what'), 'Seats': '${x.data['seats']} for passengers', 'Company': x.text('payeeName').isEmpty ? 'Own business' : x.text('payeeName')}),
              const SizedBox(height: 24),
              const SectionLabel(numeral: 'I', title: 'Papers'),
              for (final k in fleetPapers[widget.area]!)
                FleetPaperCard(
                  kind: k,
                  x: x,
                  today: _today(),
                  busy: _busy == k.id,
                  onOpen: keeps ? () => openFrom(context, me.email, k.label, 'openFleetPaper', {..._ids, 'kind': k.id}) : null,
                  onAdd: keeps && _busy == null ? () => _add(k) : null,
                  onAccept: keeps ? () => _accept(k) : null,
                  onReject: keeps ? () => _why(k, 'rejected', 'Do not accept: ${k.label}', 'What is wrong') : null,
                  onNotNeeded: me.isAdmin ? () => _why(k, 'not_needed', 'Not needed: ${k.label}', 'Why the law does not ask for it here') : null,
                ),
              if (widget.area == 'drivers') ...[
                const SizedBox(height: 24),
                const SectionLabel(numeral: 'II', title: 'Seeing the trips'),
                if (x.text('email').isEmpty)
                  const Text('Without an email address the driver cannot see trips. Then you say "Accept" and "Finished" for this driver.')
                else ...[
                  Text(x.text('uid').isEmpty ? 'This driver did not look yet. Send the link.' : 'This driver has looked at the trips.'),
                  const SizedBox(height: 8),
                  Wrap(spacing: 8, runSpacing: 8, children: [
                    FilledButton.icon(onPressed: () => launchUrl(whatsApp(text, x.text('phone')), mode: LaunchMode.externalApplication), icon: const Icon(Icons.chat, size: 18), label: const Text('Send on WhatsApp')),
                    OutlinedButton(
                      onPressed: () async {
                        await Clipboard.setData(ClipboardData(text: text));
                        if (context.mounted) say(context, 'Copied.');
                      },
                      child: const Text('Copy'),
                    ),
                  ]),
                ],
              ],
              if (x.text('payeeId').isNotEmpty && seesPayees(me)) ...[
                const SizedBox(height: 24),
                const SectionLabel(numeral: 'III', title: 'Company'),
                Loaded<JobData?>(
                  key: ValueKey(x.text('payeeId')),
                  source: 'FleetItemPage',
                  stream: Repository.payee(me.tenantId, x.text('payeeId')),
                  builder: (context, s) => s == null ? const SizedBox.shrink() : PayeeCard(me: me, s: s),
                ),
              ],
            ]);
          },
        ),
      );
}

/// One paper of a driver or vehicle: until when, and what can be done with it.
class FleetPaperCard extends StatelessWidget {
  const FleetPaperCard({super.key, required this.kind, required this.x, required this.today, this.busy = false, this.onOpen, this.onAdd, this.onAccept, this.onReject, this.onNotNeeded});
  final FleetPaperKind kind;
  final JobData x;
  final String today;
  final bool busy;
  final VoidCallback? onOpen, onAdd, onAccept, onReject, onNotNeeded;

  @override
  Widget build(BuildContext context) {
    final p = x.paper(kind.id);
    final status = x.paperStatus(kind.id, today), waits = status == 'pending';
    final until = p?['expires'] as String?;
    final soon = status == 'verified' && until != null && until.compareTo(addDays(today, 30)) <= 0;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: PaperCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Wrap(spacing: 10, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
            Text(kind.label, style: Theme.of(context).textTheme.titleMedium),
            if (status == 'expired') const Pill('Over', tone: 'red') else StatusPill('document', status),
            if (soon) const Pill('Ends soon', tone: 'brass'),
          ]),
          if (until != null) Text('Until $until'),
          if (p?['note'] != null) Text('Reason: ${p!['note']}'),
          const SizedBox(height: 6),
          Wrap(spacing: 8, runSpacing: 8, children: [
            if (waits && onAccept != null) FilledButton(onPressed: onAccept, child: const Text('Accept')),
            if (waits && onReject != null) OutlinedButton(onPressed: onReject, child: const Text('Do not accept')),
            if (p?['path'] != null && onOpen != null) OutlinedButton(onPressed: onOpen, child: const Text('Open')),
            if (onAdd != null || busy) TextButton(onPressed: busy ? null : onAdd, child: Text(busy ? 'Uploading...' : p?['path'] == null ? 'Add' : 'Add a new one')),
            if (kind.optional && onNotNeeded != null && (status == 'missing' || status == 'rejected' || waits)) TextButton(onPressed: onNotNeeded, child: const Text('Not needed')),
          ]),
        ]),
      ),
    );
  }
}
