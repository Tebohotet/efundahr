import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../data/repository.dart';
import '../../models/models.dart';
import '../../models/status_book.dart';
import '../../services/save_file.dart';
import '../../widgets/common.dart';
import 'payslips.dart';

/// One pay run: totals, people, and the steps from draft to approved.
class PayRunPage extends StatelessWidget {
  const PayRunPage({super.key, required this.me, required this.runId});
  final Member me;
  final String runId;

  static void open(BuildContext context, Member me, String runId) =>
      Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => PayRunPage(me: me, runId: runId)));

  Map<String, dynamic> get _ids => {'tenantId': me.tenantId, 'runId': runId};
  bool get _prepares => me.isAdmin || me.has(Roles.payroll);
  bool get _approves => me.isAdmin || me.has(Roles.approver);

  Future<void> _submit(BuildContext context, PayRun r) async {
    if (!await confirm(context, 'Send for approval?', '${r.total('people')} people, ${rands(r.total('netCents'))} net. You cannot change it while it waits for approval.', 'Send')) return;
    if (!context.mounted) return;
    final answer = await runChange(context, 'submitPayRun', _ids);
    if (answer == null || !context.mounted) return;
    say(context, answer['changed'] == true ? 'Something changed since you last looked. Check the new figures, then send it again.' : 'Sent for approval.');
  }

  Future<void> _approve(BuildContext context, PayRun r) async {
    if (!await confirm(context, 'Approve ${r.text('number')}?', '${r.total('people')} people, ${rands(r.total('netCents'))} net. After this, nothing in it can change. eFundaHR does not send the money.', 'Approve')) return;
    if (context.mounted) await runChange(context, 'decidePayRun', {..._ids, 'status': 'approved', 'version': r.data['version']}, done: '${r.text('number')} is approved.');
  }

  Future<void> _sendBack(BuildContext context, PayRun r) => FormDialog.show(
        context,
        FormDialog(
          title: 'Send back',
          fields: const [FieldSpec('note', 'What must be changed?', required: true)],
          function: 'decidePayRun',
          data: {..._ids, 'status': 'draft', 'version': r.data['version']},
          action: 'Send back',
        ),
      );

  Future<void> _cancel(BuildContext context, PayRun r) async {
    if (await confirm(context, 'Cancel ${r.text('number')}?', 'What was filled in is not used any more. You can start a new run for the same period.', 'Cancel the run') && context.mounted) {
      await runChange(context, 'cancelPayRun', _ids, done: '${r.text('number')} is cancelled.');
    }
  }

  /// A new file with everybody who is not in one yet, or an earlier file again.
  Future<void> _bankFile(BuildContext context, {BankFile? again}) async {
    if (again != null &&
        !await confirm(context, 'Download this file again?', 'Only when the first download got lost. If you load it into the bank twice, ${again.count} people are paid twice.', 'Download')) {
      return;
    }
    if (!context.mounted) return;
    final f = await runChange(context, 'makeBankFile', {..._ids, if (again != null) 'fileId': again.id});
    if (f == null || !context.mounted) return;
    await saveFile(context, f);
    if (!context.mounted) return;
    final waiting = [...(f['waiting'] as List? ?? const [])], same = [...(f['sameAccount'] as List? ?? const [])];
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Before you release it in the bank'),
        content: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 440),
          child: Text([
            'The bank must show ${f['count']} payments and ${rands(f['totalCents'])} together. If not, do not release it.',
            'Payment date: ${f['date']}.',
            if (waiting.isNotEmpty) 'Not in the file, because their bank details are not checked: ${waiting.join(', ')}.',
            for (final s in same) 'The same account is used for $s. Check that this is right.',
          ].join('\n\n')),
        ),
        actions: [FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('OK'))],
      ),
    );
  }

  @override
  Widget build(BuildContext context) => AdminSectionHost(
        title: 'Pay run',
        help: 'payRun',
        child: Loaded<PayRun?>(
          source: 'PayRunPage',
          stream: Repository.payRun(me.tenantId, runId),
          builder: (context, r) => r == null ? const Message('This pay run does not exist.') : _page(context, r),
        ),
      );

  Widget _page(BuildContext context, PayRun r) {
    final own = r.preparedBy(me.uid);
    return ListView(padding: const EdgeInsets.all(20), children: [
      Wrap(spacing: 12, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
        Text(r.text('number'), style: Theme.of(context).textTheme.headlineMedium),
        StatusPill('payRun', r.status),
      ]),
      const SizedBox(height: 4),
      Text(StatusBook.of('payRun', r.status).help),
      if (r.text('note').isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text('Sent back: ${r.text('note')}', style: const TextStyle(color: AppColors.red, fontWeight: FontWeight.w600))),
      const SizedBox(height: 12),
      Wrap(spacing: 8, runSpacing: 8, children: [
        if (r.isDraft && _prepares) ...[
          FilledButton(onPressed: () => _submit(context, r), child: const Text('Send for approval')),
          OutlinedButton(onPressed: () => runChange(context, 'refreshPayRun', _ids, done: 'Everything is up to date.'), child: const Text('Refresh')),
          OutlinedButton(onPressed: () => _cancel(context, r), child: const Text('Cancel run')),
        ],
        if (r.status == 'submitted' && _approves) ...[
          FilledButton(onPressed: () => _approve(context, r), child: const Text('Approve')),
          OutlinedButton(onPressed: () => _sendBack(context, r), child: const Text('Send back')),
        ],
        if (r.status == 'approved' && _prepares) FilledButton.icon(onPressed: () => _bankFile(context), icon: const Icon(Icons.download_outlined, size: 18), label: const Text('Bank file')),
      ]),
      if (r.status == 'submitted' && _approves && own) const Padding(padding: EdgeInsets.only(top: 8), child: Text('You worked on this run, so someone else should approve it.')),
      const SizedBox(height: 28),
      const SectionLabel(numeral: 'I', title: 'Totals'),
      Facts({
        'Period': '${r.period} (${payFrequencies[r.text('frequency')]?.toLowerCase() ?? ''})',
        'Pay date': r.text('payDate'),
        'People': '${r.total('people')}',
        'Gross pay': rands(r.total('grossCents')),
        'PAYE': rands(r.total('payeCents')),
        'UIF (both sides)': rands(r.total('uifCents')),
        'SDL': r.data['sdlLiable'] == false ? 'The business does not pay it' : rands(r.total('sdlCents')),
        'Net pay': rands(r.total('netCents')),
        'Cost to company': rands(r.total('costCents')),
      }),
      if (r.status == 'approved')
        Loaded<List<BankFile>>(
          source: 'PayRunPage',
          stream: Repository.bankFiles(me.tenantId, runId),
          builder: (context, files) => Column(children: [
            for (final f in files)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: AdminMenuCard(
                  icon: Icons.description_outlined,
                  title: 'Bank file ${f.id}',
                  subtitle: '${f.count} payments · ${rands(f.data['totalCents'])}',
                  onTap: () => _prepares ? _bankFile(context, again: f) : say(context, 'Administrators and payroll can download it.'),
                ),
              ),
          ]),
        ),
      if (r.missing.isNotEmpty && r.isDraft) ...[
        const SizedBox(height: 28),
        const SectionLabel(numeral: 'II', title: 'Not in this run'),
        for (final m in r.missing) Padding(padding: const EdgeInsets.only(bottom: 4), child: Text('${m['name']}: ${m['reason']}')),
      ],
      const SizedBox(height: 28),
      SectionLabel(numeral: r.missing.isNotEmpty && r.isDraft ? 'III' : 'II', title: 'People'),
      Loaded<List<PayLine>>(
        source: 'PayRunPage',
        stream: Repository.payLines(me.tenantId, runId),
        builder: (context, lines) => Column(children: [
          for (final l in lines)
            AdminMenuCard(
              icon: !l.included ? Icons.person_off_outlined : l.problem != null ? Icons.error_outline : l.warnings.isNotEmpty ? Icons.info_outline : Icons.person_outline,
              title: l.name,
              subtitle: [l.number, if (!l.included) 'left out' else if (l.problem != null) l.problem! else ...l.warnings].join(' · '),
              trailing: l.included && l.result != null ? Text(rands(l.result!['netCents']), style: const TextStyle(fontWeight: FontWeight.w600)) : null,
              onTap: () => showDialog<void>(context: context, builder: (_) => _LineDialog(ids: {..._ids, 'employeeId': l.id}, line: l, canChange: r.isDraft && _prepares)),
            ),
        ]),
      ),
    ]);
  }
}

/// The figures of one person, with the buttons to change them in a draft.
class _LineDialog extends StatelessWidget {
  const _LineDialog({required this.ids, required this.line, required this.canChange});
  final Map<String, dynamic> ids;
  final PayLine line;
  final bool canChange;

  Future<void> _change(BuildContext context) async {
    final i = line.input;
    final hours = Map<String, dynamic>.from(i['hours'] as Map? ?? const {});
    final extras = Map<String, dynamic>.from(i['extras'] as Map? ?? const {});
    final saved = await FormDialog.show(
      context,
      FormDialog(
        title: line.name,
        intro: 'Only for this pay period. Leave empty what does not apply.',
        fields: [
          if (line.hourly)
            const FieldSpec('ordinary', 'Ordinary hours')
          else
            const FieldSpec('basic', 'Basic pay for this period', hint: 'Only to replace the normal salary, for example after unpaid leave.'),
          const FieldSpec('overtime', 'Overtime hours', hint: 'Paid at 1.5 times the hourly rate'),
          const FieldSpec('sunday', 'Sunday hours', hint: 'Double pay, for someone who normally does not work on Sundays'),
          const FieldSpec('sundayOrdinary', 'Sunday hours, normal work day', hint: '1.5 times'),
          const FieldSpec('publicHoliday', 'Public holiday hours', hint: 'Double pay'),
          const FieldSpec('commission', 'Commission'),
          const FieldSpec('bonus', 'Bonus'),
          const FieldSpec('leavePaidOut', 'Leave paid out'),
          const FieldSpec('costsPaidBack', 'Costs paid back', hint: 'Not taxed. Keep the slips.'),
          const FieldSpec('loan', 'Loan repayment'),
          const FieldSpec('other', 'Other deduction', hint: 'Needs the written consent of the employee.'),
          const FieldSpec('otherLabel', 'What is the other deduction for?'),
        ],
        function: 'savePayRunLine',
        data: ids,
        initial: {
          // A salary of zero was typed on purpose, so it is shown.
          'basic': i['basicCents'] == 0 ? '0' : typed(i['basicCents']),
          for (final h in hours.entries) h.key: plain(h.value),
          for (final x in extras.entries) x.key: typed(x.value),
          'loan': typed(i['loanCents']),
          'other': typed(i['otherCents']),
          'otherLabel': i['otherLabel'] ?? '',
        },
      ),
    );
    if (saved != null && context.mounted) Navigator.pop(context);
  }

  Future<void> _include(BuildContext context, bool included) async {
    final r = await runChange(context, 'savePayRunLine', {...ids, 'included': included}, done: included ? '${line.name} is in the run again.' : '${line.name} is left out of this run.');
    if (r != null && context.mounted) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: Text('${line.name} (${line.number})'),
        content: SizedBox(width: 440, child: SingleChildScrollView(child: PayLineFigures(line))),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Close')),
          if (canChange) ...[
            OutlinedButton(onPressed: () => _include(context, !line.included), child: Text(line.included ? 'Leave out' : 'Include')),
            if (line.included) FilledButton(onPressed: () => _change(context), child: const Text('Change')),
          ],
        ],
      );
}

/// Pay, deductions, net pay and what the business adds.
class PayLineFigures extends StatelessWidget {
  const PayLineFigures(this.line, {super.key});
  final PayLine line;

  static Widget row(String label, Object? cents, {bool bold = false}) {
    final style = TextStyle(fontWeight: bold ? FontWeight.w700 : null);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(children: [Expanded(child: Text(label, style: style)), const SizedBox(width: 12), Text(rands(cents), style: style)]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final r = line.result;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
      if (line.problem != null) Text(line.problem!, style: const TextStyle(color: AppColors.red, fontWeight: FontWeight.w600)),
      for (final w in line.warnings) Text(w, style: const TextStyle(color: AppColors.brass, fontWeight: FontWeight.w600)),
      if (r != null) ...[
        const SizedBox(height: 8),
        for (final e in PayLine.linesOf(r, 'earnings')) row('${e['label']}', e['cents']),
        for (final h in line.hours) Text('${h['label']}: ${plain(h['hours'])} hours', style: Theme.of(context).textTheme.bodySmall),
        const Divider(),
        row('Gross pay', r['grossCents'], bold: true),
        const SizedBox(height: 8),
        for (final d in PayLine.linesOf(r, 'deductions')) row('${d['label']}', d['cents']),
        const Divider(),
        row('Net pay', r['netCents'], bold: true),
        const SizedBox(height: 16),
        if (r['settlement'] != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(settlementText(Map<String, dynamic>.from(r['settlement'] as Map)))),
        row('UIF paid by the business', (r['uif'] as Map?)?['employerCents']),
        row('SDL', r['sdlCents']),
        row('Cost to company', r['costToCompanyCents'], bold: true),
      ],
    ]);
  }
}
