import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/hours.dart';
import '../../models/jobs.dart';
import '../../models/models.dart';
import '../../models/transport.dart';
import '../../services/hr_api.dart';
import '../../widgets/common.dart';

/// Plans one trip: times, driver, vehicle, and who is picked up where.
class TripEditor extends StatefulWidget {
  const TripEditor({super.key, required this.me, required this.date, this.trip});
  final Member me;
  final String date;
  final JobData? trip;

  @override
  State<TripEditor> createState() => _TripEditorState();
}

class _TripEditorState extends State<TripEditor> {
  late final Future<Map<String, dynamic>> _people = HrApi.call('transportPeople', {'tenantId': widget.me.tenantId, 'date': widget.date});

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: widget.trip == null ? 'Plan a trip' : 'Change the trip',
        subtitle: dayName(widget.date),
        help: 'trip',
        child: FutureBuilder<Map<String, dynamic>>(
          future: _people,
          builder: (context, s) {
            if (s.hasError) return Message('${s.error}');
            if (!s.hasData) return const Center(child: CircularProgressIndicator());
            return Loaded<List<JobData>>(
              source: 'TripEditor',
              stream: Repository.fleet(widget.me.tenantId, 'drivers'),
              builder: (context, drivers) => Loaded<List<JobData>>(
                source: 'TripEditor',
                stream: Repository.fleet(widget.me.tenantId, 'vehicles'),
                builder: (context, vehicles) => TripForm(
                  date: widget.date,
                  trip: widget.trip,
                  people: [for (final p in s.data!['people'] as List) Map<String, dynamic>.from(p as Map)],
                  drivers: drivers,
                  vehicles: vehicles,
                  onSave: (data) async {
                    final r = await runChange(context, 'saveTrip', {'tenantId': widget.me.tenantId, 'date': widget.date, if (widget.trip != null) 'tripId': widget.trip!.id, ...data}, done: 'Planned. The driver must accept it.');
                    if (r != null && context.mounted) Navigator.of(context).pop();
                  },
                ),
              ),
            );
          },
        ),
      );
}

class _Rider {
  _Rider(this.id, this.name, this.shift, String place, String time, {this.on = false}) : place = TextEditingController(text: place), time = TextEditingController(text: time);
  final String id, name;
  final Map<String, dynamic>? shift;
  final TextEditingController place, time;
  bool on;
}

class TripForm extends StatefulWidget {
  const TripForm({super.key, required this.date, required this.people, required this.drivers, required this.vehicles, required this.onSave, this.trip});
  final String date;
  final JobData? trip;
  final List<Map<String, dynamic>> people;
  final List<JobData> drivers, vehicles;
  final Future<void> Function(Map<String, dynamic> data) onSave;

  @override
  State<TripForm> createState() => _TripFormState();
}

class _TripFormState extends State<TripForm> {
  late String _direction = widget.trip?.text('direction') ?? 'work';
  late final _start = TextEditingController(text: widget.trip?.text('start') ?? ''), _end = TextEditingController(text: widget.trip?.text('end') ?? '');
  late final _site = TextEditingController(text: widget.trip?.text('site') ?? ''), _note = TextEditingController(text: widget.trip?.text('note') ?? '');
  late String? _driver = widget.trip?.text('driverId'), _vehicle = widget.trip?.text('vehicleId');
  late final List<_Rider> _riders = [
    for (final p in widget.people)
      () {
        final old = widget.trip?.riders.where((r) => r['employeeId'] == p['employeeId']).firstOrNull;
        return _Rider('${p['employeeId']}', '${p['name']}', p['shift'] == null ? null : Map<String, dynamic>.from(p['shift'] as Map), '${old?['place'] ?? p['place'] ?? ''}', '${old?['time'] ?? ''}', on: old != null);
      }(),
  ];
  String _query = '';
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    for (final c in [_start, _end, _site, _note, for (final r in _riders) ...[r.place, r.time]]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    final chosen = [for (final r in _riders) if (r.on) r];
    final missing = chosen.where((r) => r.place.text.trim().isEmpty || (_direction == 'work' && r.time.text.trim().isEmpty)).firstOrNull;
    setState(() => _error = _start.text.trim().isEmpty || _end.text.trim().isEmpty || _site.text.trim().isEmpty
        ? 'Fill in the start, the end and the place of work.'
        : _driver == null || _vehicle == null
            ? 'Choose a driver and a vehicle.'
            : chosen.isEmpty
                ? 'Choose at least one person.'
                : missing != null
                    ? 'Fill in the place${_direction == 'work' ? ' and the time' : ''} of ${missing.name}.'
                    : null);
    if (_error != null) return;
    setState(() => _busy = true);
    await widget.onSave({
      'direction': _direction, 'start': _start.text, 'end': _end.text, 'site': _site.text, 'note': _note.text, 'driverId': _driver, 'vehicleId': _vehicle,
      'riders': [for (final r in chosen) {'employeeId': r.id, 'place': r.place.text, if (_direction == 'work') 'time': r.time.text}]..sort((a, b) => '${a['time']}'.compareTo('${b['time']}')),
    });
    if (mounted) setState(() => _busy = false);
  }

  Widget _choose(String label, String area, List<JobData> all, String? value, void Function(String?) onChanged) {
    String line(JobData x) {
      final wrong = x.problemsOn(area, widget.date);
      final name = area == 'drivers' ? x.fleetName : '${x.fleetName}, ${x.data['seats']} seats';
      return wrong.isEmpty ? name : '$name: ${wrong.first}';
    }

    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: DropdownButtonFormField<String>(
        initialValue: all.any((x) => x.id == value) ? value : null,
        isExpanded: true,
        decoration: InputDecoration(labelText: label),
        items: [
          for (final x in all)
            DropdownMenuItem(
              value: x.id,
              enabled: x.problemsOn(area, widget.date).isEmpty,
              child: Text(line(x), overflow: TextOverflow.ellipsis, style: x.problemsOn(area, widget.date).isEmpty ? null : const TextStyle(color: Colors.black45)),
            ),
        ],
        onChanged: _busy ? null : onChanged,
      ),
    );
  }

  Widget _text(TextEditingController c, String label, {String? hint, double? width}) => SizedBox(
        width: width,
        child: Padding(padding: const EdgeInsets.only(bottom: 12), child: TextField(controller: c, enabled: !_busy, decoration: InputDecoration(labelText: label, hintText: hint))),
      );

  @override
  Widget build(BuildContext context) {
    final q = _query.trim().toLowerCase(), work = _direction == 'work', count = _riders.where((r) => r.on).length;
    final seats = widget.vehicles.where((v) => v.id == _vehicle).firstOrNull?.data['seats'];
    return ListView(padding: const EdgeInsets.all(20), children: [
      const SectionLabel(numeral: 'I', title: 'The trip'),
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final d in directions.entries) ChoiceChip(label: Text(d.value), selected: _direction == d.key, onSelected: _busy ? null : (_) => setState(() => _direction = d.key)),
      ]),
      const SizedBox(height: 12),
      Wrap(spacing: 12, children: [_text(_start, 'Start', hint: '05:00', width: 130), _text(_end, 'End', hint: '06:00', width: 130)]),
      _text(_site, work ? 'To which place of work' : 'From which place of work'),
      _choose('Driver', 'drivers', widget.drivers, _driver, (v) => setState(() => _driver = v)),
      _choose('Vehicle', 'vehicles', widget.vehicles, _vehicle, (v) => setState(() => _vehicle = v)),
      _text(_note, 'Note for the driver (optional)'),
      const SizedBox(height: 16),
      SectionLabel(numeral: 'II', title: seats == null ? 'People ($count)' : 'People ($count of $seats seats)'),
      const Text('Who has a shift on this day is on top.'),
      const SizedBox(height: 8),
      TextField(decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Name', isDense: true), onChanged: (v) => setState(() => _query = v)),
      if (_riders.isEmpty) const Padding(padding: EdgeInsets.only(top: 12), child: Text('First add people under People.')),
      for (final r in _riders)
        if (r.on || r.name.toLowerCase().contains(q))
          Column(key: ValueKey(r.id), crossAxisAlignment: CrossAxisAlignment.start, children: [
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              controlAffinity: ListTileControlAffinity.leading,
              title: Text(r.name),
              subtitle: r.shift == null ? null : Text('Works ${r.shift!['start']} to ${r.shift!['end']}'),
              value: r.on,
              onChanged: _busy ? null : (on) => setState(() => r.on = on == true),
            ),
            if (r.on)
              Padding(
                padding: const EdgeInsets.only(left: 16),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  _text(r.place, work ? 'Where to pick up' : 'Where to bring'),
                  if (work) _text(r.time, 'At what time', hint: '05:10', width: 160),
                ]),
              ),
          ]),
      const SizedBox(height: 16),
      if (_error != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(_error!, style: const TextStyle(color: AppColors.red, fontWeight: FontWeight.w600))),
      Align(alignment: Alignment.centerLeft, child: FilledButton(onPressed: _busy ? null : _save, child: Text(_busy ? 'Saving...' : 'Save the trip'))),
    ]);
  }
}
