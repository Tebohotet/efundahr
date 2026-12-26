import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/hours.dart';
import '../../models/models.dart';
import '../../models/status_book.dart';
import '../../services/hr_api.dart';
import '../../widgets/common.dart';

const _weekdays = {'1': 'Monday', '2': 'Tuesday', '3': 'Wednesday', '4': 'Thursday', '5': 'Friday', '6': 'Saturday', '7': 'Sunday'};
List<Map<String, dynamic>> _list(Object? v) => [for (final x in v as List? ?? const []) Map<String, dynamic>.from(x as Map)];

/// The hours of everybody in one week: planned, clocked and done, with the questions a supervisor should ask.
class HoursPage extends StatefulWidget {
  const HoursPage({super.key, required this.me});
  final Member me;

  static void open(BuildContext context, Member me) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => HoursPage(me: me)));

  @override
  State<HoursPage> createState() => _HoursPageState();
}

class _HoursPageState extends State<HoursPage> {
  String _week = weekOf(saDate(DateTime.now().millisecondsSinceEpoch));
  late Future<Map<String, dynamic>> _load = _get();

  Map<String, dynamic> get _ids => {'tenantId': widget.me.tenantId};
  Future<Map<String, dynamic>> _get() => HrApi.call('hoursReview', {..._ids, 'week': _week});
  void _go(String week) => setState(() {
        _week = week;
        _load = _get();
      });
  void _again() => _go(_week);

  Future<void> _plan() async {
    final people = (await Repository.employees(widget.me.tenantId).first).where((e) => e.clocks && e.status != 'left' && e.status != 'archived').toList();
    if (!mounted) return;
    if (people.isEmpty) return say(context, 'Nobody clocks yet. Open a person under People, and switch on Hours.');
    final r = await FormDialog.show(
      context,
      FormDialog(
        title: 'Plan shifts',
        intro: 'One shift a day. Planning a day again replaces it.',
        fields: [
          FieldSpec('employeeId', 'Who', required: true, options: {for (final e in people) e.id: '${e.name} (${e.number})'}),
          const FieldSpec('from', 'First day', required: true, isDate: true),
          const FieldSpec('to', 'Last day', required: true, isDate: true),
          const FieldSpec('days', 'Days', options: _weekdays, multi: true),
          const FieldSpec('start', 'Start', hint: 'Like 08:00'),
          const FieldSpec('end', 'End', hint: 'Earlier than the start means the next morning'),
          const FieldSpec('breakMinutes', 'Break in minutes'),
          const FieldSpec('remove', 'What to do', options: {'no': 'Plan these shifts', 'yes': 'Remove the shifts on these days'}, required: true),
        ],
        function: 'saveShifts',
        data: _ids,
        initial: {'from': _week, 'to': addDays(_week, 6), 'days': const ['1', '2', '3', '4', '5'], 'start': '08:00', 'end': '16:30', 'breakMinutes': '30', 'remove': 'no'},
      ),
    );
    if (r != null && mounted) {
      say(context, '${r['count']} days changed.');
      _again();
    }
  }

  Future<void> _decide(List<String> ids, String status) async {
    if (status == 'rejected') {
      final r = await FormDialog.show(
        context,
        FormDialog(title: 'Not accepted', fields: const [FieldSpec('note', 'Reason', required: true, hint: 'The employee sees it, and can object.')], function: 'decideTime', data: {..._ids, 'entryIds': ids, 'status': status}),
      );
      if (r != null && mounted) _again();
      return;
    }
    final r = await runChange(context, 'decideTime', {..._ids, 'entryIds': ids, 'status': status}, done: ids.length == 1 ? 'Approved.' : '${ids.length} times approved.');
    if (r != null && mounted) _again();
  }

  Future<void> _change(Map<String, dynamic> t) async {
    final r = await FormDialog.show(
      context,
      FormDialog(
        title: 'Change and approve',
        intro: 'Ask the person first. They see the reason, and what it was before.',
        fields: const [
          FieldSpec('start', 'Start', required: true),
          FieldSpec('end', 'End', required: true),
          FieldSpec('breakMinutes', 'Break in minutes'),
          FieldSpec('note', 'Reason', required: true),
        ],
        function: 'decideTime',
        data: {..._ids, 'entryIds': [t['id']], 'status': 'approved'},
        initial: {'start': t['start'], 'end': t['end'], 'breakMinutes': '${t['breakMinutes']}'},
        action: 'Approve',
      ),
    );
    if (r != null && mounted) _again();
  }

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Hours',
        help: 'hours',
        child: FutureBuilder<Map<String, dynamic>>(
          future: _load,
          builder: (context, s) {
            if (s.hasError) return Message('${s.error}');
            if (!s.hasData || s.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
            return HoursReviewView(
              data: s.data!,
              onWeek: _go,
              onPlan: widget.me.isAdmin || widget.me.has(Roles.payroll) ? _plan : null,
              onDecide: widget.me.isAdmin || widget.me.has(Roles.approver) ? _decide : null,
              onChange: _change,
            );
          },
        ),
      );
}

class HoursReviewView extends StatelessWidget {
  const HoursReviewView({super.key, required this.data, required this.onWeek, required this.onChange, this.onPlan, this.onDecide});
  final Map<String, dynamic> data;
  final void Function(String week) onWeek;
  final VoidCallback? onPlan;
  final void Function(List<String> ids, String status)? onDecide;
  final void Function(Map<String, dynamic> time) onChange;

  static bool _open(Map<String, dynamic> t) => t['status'] == 'waiting' || t['status'] == 'disputed';

  /// Everything that waits, on days without a question. The rest needs somebody who looks at it.
  static List<String> withoutQuestions(Map<String, dynamic> data) => [
        for (final p in _list(data['people']))
          for (final d in _list(p['days']))
            if ((d['questions'] as List).isEmpty)
              for (final t in _list(d['times']))
                if (t['status'] == 'waiting') '${t['id']}',
      ];

  @override
  Widget build(BuildContext context) {
    final week = '${data['week']}';
    final people = _list(data['people']);
    final easy = withoutQuestions(data);
    final older = [...(data['older'] as List? ?? const []).cast<String>()];
    return ListView(padding: const EdgeInsets.all(20), children: [
      Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
        IconButton(tooltip: 'Week before', onPressed: () => onWeek(addDays(week, -7)), icon: const Icon(Icons.chevron_left)),
        Text('Week of $week', style: Theme.of(context).textTheme.titleMedium),
        IconButton(tooltip: 'Next week', onPressed: () => onWeek(addDays(week, 7)), icon: const Icon(Icons.chevron_right)),
        if (onPlan != null) OutlinedButton.icon(onPressed: onPlan, icon: const Icon(Icons.calendar_month, size: 18), label: const Text('Plan shifts')),
        if (onDecide != null && easy.isNotEmpty) FilledButton(onPressed: () => onDecide!(easy.take(50).toList(), 'approved'), child: Text('Approve ${easy.length > 50 ? 50 : easy.length} without questions')),
      ]),
      if (older.isNotEmpty)
        Padding(
          padding: const EdgeInsets.only(top: 12),
          child: Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
            const Text('Still waiting in older weeks:', style: TextStyle(color: AppColors.red, fontWeight: FontWeight.w600)),
            for (final w in older) ActionChip(label: Text(w), onPressed: () => onWeek(w)),
          ]),
        ),
      if (people.isEmpty) const Padding(padding: EdgeInsets.only(top: 24), child: Text('Nothing planned, clocked or done in this week.')),
      for (final p in people) ...[
        const SizedBox(height: 24),
        Text('${p['name']} · ${plain(p['hours'])} hours', style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 6),
        for (final d in _list(p['days'])) _day(context, d),
      ],
    ]);
  }

  Widget _day(BuildContext context, Map<String, dynamic> d) {
    final shift = d['shift'] as Map?;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: PaperCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(dayName('${d['date']}'), style: const TextStyle(fontWeight: FontWeight.w600)),
          Text([
            shift == null ? 'Not planned' : 'Planned ${shift['start']} to ${shift['end']}',
            if (d['done'] != null) 'Done: ${d['done']}',
          ].join(' · ')),
          for (final q in d['questions'] as List)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Icon(Icons.help_outline, size: 18, color: AppColors.brass),
                const SizedBox(width: 6),
                Expanded(child: Text('$q', style: const TextStyle(fontWeight: FontWeight.w600))),
              ]),
            ),
          for (final t in _list(d['times']))
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Wrap(spacing: 8, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                Text('${t['start']} to ${t['end'] ?? 'now'}${t['breakMinutes'] == 0 ? '' : ', break ${t['breakMinutes']} min'} · ${duration(t['minutes'] as num)}'),
                StatusPill('time', '${t['status']}'),
                if (t['paid'] == true) const Pill('Paid', tone: 'outline'),
                for (final k in const {'note': 'Note', 'decisionNote': 'Reason', 'objection': 'Objection'}.entries)
                  if (t[k.key] != null) Text('${k.value}: ${t[k.key]}', style: Theme.of(context).textTheme.bodySmall),
                if (onDecide != null && _open(t)) ...[
                  FilledButton(onPressed: () => onDecide!(['${t['id']}'], 'approved'), child: const Text('Approve')),
                  OutlinedButton(onPressed: () => onChange(t), child: const Text('Change')),
                  OutlinedButton(onPressed: () => onDecide!(['${t['id']}'], 'rejected'), child: const Text('Not accepted')),
                ],
              ]),
            ),
        ]),
      ),
    );
  }
}
