import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';

import '../../models/hours.dart';
import '../../models/jobs.dart';
import '../../models/status_book.dart';
import '../../services/hr_api.dart';
import '../../widgets/account_menu.dart';
import '../../widgets/common.dart';
import '../jobs/public_jobs.dart';
import 'trip_card.dart';

List<Map<String, dynamic>> _list(Object? v) => [for (final x in v as List? ?? const []) Map<String, dynamic>.from(x as Map)];

/// On the page with the hours: when and where somebody is picked up, and by which car.
class MyTransport extends StatefulWidget {
  const MyTransport({super.key, required this.tenantId});
  final String tenantId;

  @override
  State<MyTransport> createState() => _MyTransportState();
}

class _MyTransportState extends State<MyTransport> {
  late Future<Map<String, dynamic>> _load = _get();
  Future<Map<String, dynamic>> _get() => HrApi.call('myTransport', {'tenantId': widget.tenantId});

  Future<void> _place(String? now) async {
    final r = await FormDialog.show(
      context,
      FormDialog(
        title: 'Where to pick you up',
        intro: 'Only who plans the transport and your driver see this. It counts from the next trip that is planned.',
        fields: const [FieldSpec('place', 'Place', required: true, hint: 'Street and number, or a corner that everybody knows')],
        function: 'savePickup',
        data: {'tenantId': widget.tenantId},
        initial: {'place': now},
      ),
    );
    if (r != null && mounted) setState(() => _load = _get());
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<Map<String, dynamic>>(
        future: _load,
        // An error here must not hide the clock below it.
        builder: (context, s) => s.data?['on'] != true
            ? const SizedBox.shrink()
            : Padding(padding: const EdgeInsets.only(bottom: 28), child: MyTransportView(data: s.data!, onPlace: () => _place(s.data!['place'] as String?), onAgain: () => setState(() => _load = _get()))),
      );
}

class MyTransportView extends StatelessWidget {
  const MyTransportView({super.key, required this.data, required this.onPlace, required this.onAgain});
  final Map<String, dynamic> data;
  final VoidCallback onPlace, onAgain;

  @override
  Widget build(BuildContext context) {
    final trips = _list(data['trips']);
    return PaperCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('My transport', style: Theme.of(context).textTheme.titleMedium),
        if (trips.isEmpty) const Padding(padding: EdgeInsets.only(top: 4), child: Text('No transport is planned for you.')),
        for (final t in trips)
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Wrap(spacing: 10, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                Text('${dayName('${t['date']}')}, ${t['time']}', style: const TextStyle(fontWeight: FontWeight.w600)),
                // The passenger does not have to know who said no.
                if (t['status'] == 'planned' || t['status'] == 'declined') const Pill('Not sure yet', tone: 'brass') else StatusPill('trip', '${t['status']}'),
              ]),
              Text(t['direction'] == 'work' ? 'Pick-up: ${t['place']}' : 'Home from ${t['site']} to ${t['place']}'),
              if (t['status'] == 'cancelled') Text('${t['reason']}', style: const TextStyle(color: AppColors.red)) else Text('Look for ${t['vehicle']}. Driver: ${t['driver']}'),
            ]),
          ),
        const SizedBox(height: 12),
        Wrap(spacing: 8, runSpacing: 8, children: [
          OutlinedButton(onPressed: onPlace, child: Text(data['place'] == null ? 'Say where to pick me up' : 'My pick-up place')),
          TextButton(onPressed: onAgain, child: const Text('Look again')),
        ]),
      ]),
    );
  }
}

/// /trips: for a driver, at every business.
class MyTripsPage extends StatelessWidget {
  const MyTripsPage({super.key});

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'My trips',
        actions: const [PersonMenu()],
        help: 'myTrips',
        child: StreamBuilder<User?>(
          stream: FirebaseAuth.instance.authStateChanges(),
          builder: (context, s) {
            if (s.connectionState == ConnectionState.waiting) return const Center(child: CircularProgressIndicator());
            if (s.data == null) {
              return const AccountFirst(why: 'Use the email address that the business has for you. Then you see your trips.', next: 'After signing in, choose "My trips" in the menu of the person icon.');
            }
            return _Trips(key: ValueKey(s.data!.uid), email: s.data!.email ?? '');
          },
        ),
      );
}

class _Trips extends StatefulWidget {
  const _Trips({super.key, required this.email});
  final String email;

  @override
  State<_Trips> createState() => _TripsState();
}

class _TripsState extends State<_Trips> {
  late Future<Map<String, dynamic>> _load = HrApi.call('myTrips', const {});
  void _again() => setState(() => _load = HrApi.call('myTrips', const {}));

  Future<void> _do(String tenantId, JobData t, String action, [Map<String, dynamic> more = const {}, String? done]) async {
    final r = await runChange(context, 'stepTrip', {'tenantId': tenantId, 'tripId': t.id, 'action': action, 'from': t.data['from'], ...more}, done: done);
    if (r != null && mounted) _again();
  }

  Future<void> _cannot(String tenantId, JobData t) async {
    final r = await FormDialog.show(
      context,
      FormDialog(title: 'You cannot drive?', intro: 'The business gets a message, and looks for somebody else. Is it very soon? Call them too.', fields: const [FieldSpec('reason', 'Why', required: true)], function: 'stepTrip', data: {'tenantId': tenantId, 'tripId': t.id, 'action': 'decline'}, action: 'Send'),
    );
    if (r != null && mounted) _again();
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<Map<String, dynamic>>(
        future: _load,
        builder: (context, s) {
          if (s.hasError) return Message('${s.error}');
          // The list stays while a change loads, so that the page does not jump.
          if (!s.hasData) return const Center(child: CircularProgressIndicator());
          final businesses = _list(s.data!['businesses']), now = DateTime.now().millisecondsSinceEpoch;
          return ListView(padding: const EdgeInsets.all(20), children: [
            Align(alignment: Alignment.centerLeft, child: OutlinedButton.icon(onPressed: _again, icon: const Icon(Icons.refresh, size: 18), label: const Text('Look again'))),
            if (s.data!['verified'] != true)
              const Message('Your email address was not proven yet. Sign out, choose "Set or forgot password?", and open the link in the email.')
            else if (businesses.isEmpty)
              Message('You are signed in as ${widget.email}. No business has this address for a driver. Ask them which address they have.'),
            for (final b in businesses) ...[
              const SizedBox(height: 20),
              Text('${b['business']}', style: Theme.of(context).textTheme.titleLarge),
              for (final p in b['problems'] as List) Text('$p Give the new one to the business.', style: const TextStyle(color: AppColors.red, fontWeight: FontWeight.w600)),
              const SizedBox(height: 8),
              if (_list(b['trips']).isEmpty) const Text('No trips in the next two weeks.'),
              for (final t in [for (final x in _list(b['trips'])) JobData('${x['id']}', x)])
                TripCard(
                  t: t,
                  now: now,
                  title: tripDay(t),
                  onAccept: () => _do('${b['tenantId']}', t, 'accept', const {}, 'Accepted.'),
                  onDecline: () => _cannot('${b['tenantId']}', t),
                  onRider: (e, state) => _do('${b['tenantId']}', t, state, {'employeeId': e}),
                  onFinish: () => _do('${b['tenantId']}', t, 'finish', const {}, 'Thank you. The trip is done.'),
                ),
            ],
          ]);
        },
      );
}
