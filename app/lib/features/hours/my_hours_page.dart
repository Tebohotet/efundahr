import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/hours.dart';
import '../../models/models.dart';
import '../../models/status_book.dart';
import '../../widgets/common.dart';
import '../transport/my_transport.dart';

/// Clocking in and out, and the person's own hours.
class MyHoursPage extends StatelessWidget {
  const MyHoursPage({super.key, required this.me, this.transport = true});
  final Member me;

  /// Whether the business has staff transport.
  final bool transport;

  @override
  Widget build(BuildContext context) {
    final employeeId = me.employeeId!;
    return Loaded<Employee?>(
      source: 'MyHoursPage',
      stream: Repository.employee(me.tenantId, employeeId),
      builder: (context, e) => e == null || !e.clocks
          ? ListView(padding: const EdgeInsets.all(20), children: [
              if (transport) MyTransport(tenantId: me.tenantId),
              const Message('You do not have to clock in. Your administrator can switch this on when you should.'),
            ])
          : Loaded<List<Shift>>(
              source: 'MyHoursPage',
              stream: Repository.myShifts(me.tenantId, employeeId),
              builder: (context, shifts) => Loaded<List<WorkTime>>(
                source: 'MyHoursPage',
                stream: Repository.myTimes(me.tenantId, employeeId),
                builder: (context, times) => MyHoursView(top: transport ? MyTransport(tenantId: me.tenantId) : null, ids: {'tenantId': me.tenantId}, shifts: shifts, times: times, now: DateTime.now().millisecondsSinceEpoch),
              ),
            ),
    );
  }
}

class MyHoursView extends StatelessWidget {
  const MyHoursView({super.key, required this.ids, required this.shifts, required this.times, required this.now, this.top});

  /// Above the clock: the transport of this person.
  final Widget? top;
  final Map<String, dynamic> ids;
  final List<Shift> shifts;
  final List<WorkTime> times;
  final int now;

  Future<void> _clock(BuildContext context, String action, String done, WorkTime? running) async {
    if (action == 'out' && now - running!.from > 14 * 3600 * 1000) {
      await FormDialog.show(
        context,
        FormDialog(
          title: 'When did you stop?',
          intro: 'You clocked in on ${dayName(saDate(running.from))} at ${saTime(running.from)}, and not out. Your supervisor sees that you typed the time.',
          fields: const [FieldSpec('end', 'I stopped at', required: true, hint: 'Like 16:30'), FieldSpec('note', 'Note')],
          function: 'clock',
          data: {...ids, 'action': 'out'},
          action: 'Clock out',
        ),
      );
      return;
    }
    await runChange(context, 'clock', {...ids, 'action': action}, done: done);
  }

  Future<void> _add(BuildContext context, [WorkTime? t]) => FormDialog.show(
        context,
        FormDialog(
          title: t == null ? 'Add missing time' : 'Correct this time',
          intro: 'For work that you did not clock. Your supervisor must approve it.',
          fields: const [
            FieldSpec('date', 'Day', required: true, isDate: true),
            FieldSpec('start', 'Start', required: true, hint: 'Like 08:00'),
            FieldSpec('end', 'End', required: true, hint: 'Earlier than the start means the next morning'),
            FieldSpec('breakMinutes', 'Break in minutes'),
            FieldSpec('note', 'Why was it not clocked?', required: true),
          ],
          function: 'saveTime',
          data: {...ids, if (t != null) 'entryId': t.id},
          initial: t == null
              ? {'date': saDate(now)}
              : {'date': saDate(t.from), 'start': saTime(t.from), 'end': t.to == null ? '' : saTime(t.to!), 'breakMinutes': '${t.breakMinutes}', 'note': t.text('note')},
        ),
      );

  void _open(BuildContext context, WorkTime t) {
    final objects = !t.paid && (t.status == 'approved' || t.status == 'rejected');
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(dayName(t.text('date'))),
        content: SizedBox(
          width: 420,
          child: Facts({
            'Time': t.span,
            'Break': '${t.breakMinutes} minutes',
            'Worked': duration(t.minutes),
            'Status': StatusBook.of('time', t.status).label,
            if (t.text('note').isNotEmpty) 'Your note': t.text('note'),
            if (t.text('decisionNote').isNotEmpty) 'Reason of the supervisor': t.text('decisionNote'),
            if (t.data['original'] != null) 'Changed': 'It was ${saTime(((t.data['original'] as Map)['from'] as num).toInt())} to ${saTime(((t.data['original'] as Map)['to'] as num).toInt())}',
            if (t.text('objection').isNotEmpty) 'Your objection': t.text('objection'),
            if (t.paid) 'Pay': 'In a pay run',
          }),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close')),
          if (t.status == 'waiting' || t.status == 'rejected')
            OutlinedButton(
              onPressed: () {
                Navigator.pop(ctx);
                _add(context, t);
              },
              child: const Text('Correct it'),
            ),
          if (objects)
            OutlinedButton(
              onPressed: () {
                Navigator.pop(ctx);
                FormDialog.show(
                  context,
                  FormDialog(title: 'I do not agree', fields: const [FieldSpec('note', 'What is wrong?', required: true)], function: 'objectToTime', data: {...ids, 'entryId': t.id}, action: 'Send'),
                );
              },
              child: const Text('I do not agree'),
            ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final today = saDate(now);
    final running = times.where((t) => t.running).firstOrNull;
    final next = shifts.where((s) => s.date.compareTo(today) >= 0).toList()..sort((a, b) => a.date.compareTo(b.date));
    final streak = shiftStreak(shifts, times, today);
    final week = times.where((t) => t.text('week') == weekOf(today) && t.status != 'rejected').fold<int>(0, (s, t) => s + t.minutes);
    final big = FilledButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 18));
    return CenteredContent(
      maxWidth: 900,
      child: ListView(padding: const EdgeInsets.all(20), children: [
        ?top,
        PaperCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(
              running == null ? 'You are not clocked in' : running.onBreak ? 'You are on a break' : 'You are at work since ${saTime(running.from)}',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 12),
            Wrap(spacing: 10, runSpacing: 10, children: [
              if (running == null)
                FilledButton.icon(style: big, onPressed: () => _clock(context, 'in', 'You are clocked in.', null), icon: const Icon(Icons.login), label: const Text('Clock in'))
              else ...[
                if (running.onBreak)
                  OutlinedButton.icon(onPressed: () => _clock(context, 'back', 'Welcome back.', running), icon: const Icon(Icons.play_arrow), label: const Text('Back to work'))
                else
                  OutlinedButton.icon(onPressed: () => _clock(context, 'break', 'Enjoy your break.', running), icon: const Icon(Icons.free_breakfast_outlined), label: const Text('Take a break')),
                FilledButton.icon(style: big, onPressed: () => _clock(context, 'out', 'You are clocked out. Your supervisor approves the time.', running), icon: const Icon(Icons.logout), label: const Text('Clock out')),
              ],
            ]),
            const SizedBox(height: 12),
            Text('This week: ${duration(week)}'),
            if (next.isNotEmpty) Text('Next shift: ${dayName(next.first.date)}, ${next.first.start} to ${next.first.end}'),
            if (streak > 1) Text('Well done: $streak shifts in a row, on time.', style: const TextStyle(color: AppColors.sage, fontWeight: FontWeight.w600)),
          ]),
        ),
        const SizedBox(height: 28),
        const SectionLabel(numeral: 'I', title: 'My hours'),
        // On its own line: next to the title it is too wide for a narrow phone.
        Align(
          alignment: Alignment.centerLeft,
          child: OutlinedButton.icon(onPressed: () => _add(context), icon: const Icon(Icons.add, size: 18), label: const Text('Add missing time')),
        ),
        const SizedBox(height: 12),
        if (times.isEmpty) const Text('Nothing yet.'),
        for (final t in times)
          if (!t.running)
            AdminMenuCard(
              icon: Icons.schedule,
              title: '${dayName(t.text('date'))} · ${duration(t.minutes)}',
              subtitle: [t.span, if (t.text('source') == 'typed') 'typed', if (t.text('decisionNote').isNotEmpty) t.text('decisionNote')].join(' · '),
              trailing: StatusPill('time', t.status),
              onTap: () => _open(context, t),
            ),
      ]),
    );
  }
}
