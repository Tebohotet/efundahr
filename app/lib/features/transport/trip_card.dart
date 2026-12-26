import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../models/hours.dart';
import '../../models/jobs.dart';
import '../../models/status_book.dart';
import '../../models/transport.dart';

/// One trip, for the driver and for who plans. Without the callbacks it only shows.
class TripCard extends StatelessWidget {
  const TripCard({super.key, required this.t, required this.now, this.title, this.problems = const [], this.onAccept, this.onDecline, this.onRider, this.onFinish, this.actions = const []});
  final JobData t;
  final int now;

  /// Above the times, like the day or the driver.
  final String? title;
  final List<String> problems;
  final VoidCallback? onAccept, onDecline, onFinish;
  final void Function(String employeeId, String state)? onRider;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) {
    final from = (t.data['from'] as num).toInt();
    final accepted = t.status == 'accepted', marks = accepted && onRider != null && now >= from - 3600 * 1000;
    final open = t.riders.where((r) => r['state'] == 'planned').length;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: PaperCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (title != null) Text(title!, style: const TextStyle(fontWeight: FontWeight.w600)),
          Wrap(spacing: 10, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
            Text('${t.tripTimes} · ${directions[t.text('direction')]}', style: Theme.of(context).textTheme.titleMedium),
            StatusPill('trip', t.status),
          ]),
          Text('${t.text('direction') == 'work' ? 'To' : 'From'} ${t.text('site')}'),
          if (t.text('vehicle').isNotEmpty) Text(t.text('vehicle')),
          if (t.text('note').isNotEmpty) Text('Note: ${t.text('note')}'),
          if (t.text('reason').isNotEmpty) Text('Reason: ${t.text('reason')}', style: const TextStyle(color: AppColors.red, fontWeight: FontWeight.w600)),
          for (final p in problems) Text(p, style: const TextStyle(color: AppColors.red, fontWeight: FontWeight.w600)),
          const Divider(height: 20),
          for (final r in t.riders)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text([if (r['time'] != null) '${r['time']}', '${r['name']}'].join('  '), style: const TextStyle(fontWeight: FontWeight.w600)),
                Text('${r['place'] ?? 'The place was erased after 90 days'}'),
                if (marks)
                  Wrap(spacing: 8, children: [
                    for (final s in const ['rode', 'absent'])
                      ChoiceChip(label: Text(riderStates[s]!), selected: r['state'] == s, onSelected: (_) => onRider!('${r['employeeId']}', s)),
                  ])
                else if (accepted || t.status == 'done')
                  Text(riderStates[r['state']] ?? '', style: TextStyle(color: r['state'] == 'absent' ? AppColors.red : AppColors.stone)),
              ]),
            ),
          Wrap(spacing: 8, runSpacing: 8, children: [
            if (t.status == 'planned' && onAccept != null) FilledButton(onPressed: onAccept, child: const Text('Accept')),
            if (accepted && onFinish != null && now >= from) FilledButton(onPressed: open == 0 ? onFinish : null, child: Text(open == 0 ? 'Finished' : 'Finished ($open open)')),
            if ((t.status == 'planned' || accepted) && onDecline != null && now < from) OutlinedButton(onPressed: onDecline, child: const Text('I cannot')),
            ...actions,
          ]),
        ]),
      ),
    );
  }
}

String tripDay(JobData t) => dayName(t.text('date'));
