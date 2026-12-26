import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/hours.dart';
import '../../models/jobs.dart';
import '../../models/models.dart';
import '../../models/transport.dart';
import '../../widgets/common.dart';
import 'fleet_pages.dart';
import 'trip_card.dart';
import 'trip_editor.dart';

/// The transport of one day: who is picked up, by whom, and what is still open.
class TransportPage extends StatefulWidget {
  const TransportPage({super.key, required this.me});
  final Member me;

  @override
  State<TransportPage> createState() => _TransportPageState();
}

class _TransportPageState extends State<TransportPage> {
  String _date = saDate(DateTime.now().millisecondsSinceEpoch);
  Member get me => widget.me;
  String get _today => saDate(DateTime.now().millisecondsSinceEpoch);

  Future<void> _pick() async {
    final d = await showDatePicker(context: context, initialDate: DateTime.parse(_date), firstDate: DateTime.parse(addDays(_today, -365)), lastDate: DateTime.parse(addDays(_today, 92)));
    if (d != null) setState(() => _date = d.toIso8601String().substring(0, 10));
  }

  void _edit([JobData? t]) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => TripEditor(me: me, date: _date, trip: t)));
  Future<void> _step(JobData t, String action, [Map<String, dynamic> more = const {}, String? done]) =>
      runChange(context, 'stepTrip', {'tenantId': me.tenantId, 'tripId': t.id, 'action': action, 'from': t.data['from'], ...more}, done: done);

  Future<void> _repeat(JobData t) async {
    final r = await FormDialog.show(
      context,
      FormDialog(
        title: 'The same trip on more days',
        intro: 'The same driver, vehicle, people and times. A day that does not work is skipped.',
        fields: const [
          FieldSpec('until', 'Until and with', required: true, isDate: true, hint: 'At most 31 days'),
          FieldSpec('days', 'Days', multi: true, options: {'1': 'Monday', '2': 'Tuesday', '3': 'Wednesday', '4': 'Thursday', '5': 'Friday', '6': 'Saturday', '7': 'Sunday'}),
        ],
        function: 'repeatTrip',
        data: {'tenantId': me.tenantId, 'tripId': t.id},
        initial: const {'days': ['1', '2', '3', '4', '5']},
        action: 'Plan',
      ),
    );
    if (r == null || !mounted) return;
    final skipped = [...(r['skipped'] as List? ?? const [])];
    if (skipped.isEmpty) return say(context, '${r['made']} trips planned.');
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('${r['made']} trips planned, ${skipped.length} skipped'),
        content: SingleChildScrollView(child: Text(skipped.join('\n\n'))),
        actions: [FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('OK'))],
      ),
    );
  }

  Future<void> _cancel(JobData t) => FormDialog.show(
        context,
        FormDialog(title: 'Cancel this trip?', intro: 'The driver gets a message. When the trip is within two days, the passengers do too.', fields: const [FieldSpec('reason', 'Reason', required: true, hint: 'The driver and the passengers see this')], function: 'stepTrip', data: {'tenantId': me.tenantId, 'tripId': t.id, 'action': 'cancel'}, action: 'Cancel the trip'),
      );

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Transport',
        help: 'transport',
        child: ListView(padding: const EdgeInsets.all(20), children: [
          Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
            IconButton(tooltip: 'Day before', onPressed: () => setState(() => _date = addDays(_date, -1)), icon: const Icon(Icons.chevron_left)),
            TextButton(onPressed: _pick, child: Text(_date == _today ? 'Today, ${dayName(_date)}' : dayName(_date))),
            IconButton(tooltip: 'Next day', onPressed: () => setState(() => _date = addDays(_date, 1)), icon: const Icon(Icons.chevron_right)),
          ]),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: [
            if (_date.compareTo(_today) >= 0) FilledButton.icon(onPressed: _edit, icon: const Icon(Icons.add, size: 18), label: const Text('Plan a trip')),
            OutlinedButton.icon(
              onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => FleetPage(me: me))),
              icon: const Icon(Icons.airport_shuttle_outlined, size: 18),
              label: const Text('Drivers and vehicles'),
            ),
          ]),
          const SizedBox(height: 20),
          Loaded<List<JobData>>(
            source: 'TransportPage',
            stream: Repository.fleet(me.tenantId, 'drivers'),
            builder: (context, drivers) => Loaded<List<JobData>>(
              source: 'TransportPage',
              stream: Repository.fleet(me.tenantId, 'vehicles'),
              builder: (context, vehicles) => Loaded<List<JobData>>(
                key: ValueKey(_date),
                source: 'TransportPage',
                stream: Repository.trips(me.tenantId, _date),
                builder: (context, trips) => trips.isEmpty
                    ? const Text('No trips on this day.')
                    : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [for (final t in trips) _card(t, drivers, vehicles)]),
              ),
            ),
          ),
        ]),
      );

  Widget _card(JobData t, List<JobData> drivers, List<JobData> vehicles) {
    final now = DateTime.now().millisecondsSinceEpoch;
    final open = ['planned', 'accepted', 'declined'].contains(t.status), ahead = (t.data['to'] as num) > now;
    final last = saDate((t.data['to'] as num).toInt());
    return TripCard(
      t: t,
      now: now,
      title: '${t.text('driverName')} · ${t.text('vehicleName')}',
      problems: open && ahead
          ? [
              for (final (area, all, id) in [('drivers', drivers, t.text('driverId')), ('vehicles', vehicles, t.text('vehicleId'))])
                for (final x in all.where((x) => x.id == id))
                  for (final p in x.problemsOn(area, last)) '${x.fleetName}: $p',
            ]
          : const [],
      onAccept: () => _step(t, 'accept', const {}, 'Accepted for the driver.'),
      onRider: (e, state) => _step(t, state, {'employeeId': e}),
      onFinish: () => _step(t, 'finish', const {}, 'Done.'),
      actions: [
        if (open && ahead) OutlinedButton(onPressed: () => _edit(t), child: const Text('Change')),
        if (t.data['cleanOn'] != null) TextButton(onPressed: () => _repeat(t), child: const Text('Same on more days')),
        if (open) TextButton(onPressed: () => _cancel(t), child: const Text('Cancel')),
      ],
    );
  }
}
