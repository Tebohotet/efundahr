import 'dart:convert';

import 'package:efunda_docs/efunda_docs.dart';
import 'package:efunda_style/efunda_style.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/material.dart';

import '../../models/models.dart';
import '../../models/paper_kinds.dart';
import '../../services/hr_api.dart';
import '../../widgets/common.dart';

/// Papers with upload, view and check, built from efunda_docs (the same parts Ilapha uses).
class PapersSection extends StatefulWidget {
  const PapersSection({super.key, required this.me, required this.employee});
  final Member me;
  final Employee employee;

  @override
  State<PapersSection> createState() => _PapersSectionState();
}

class _PapersSectionState extends State<PapersSection> {
  String? _busy;

  bool get _mayOpen => widget.me.isAdmin || widget.me.employeeId == widget.employee.id;
  Map<String, dynamic> _ids(String kind) => {'tenantId': widget.me.tenantId, 'employeeId': widget.employee.id, 'kind': kind};

  Future<void> _upload(DocKind kind) async {
    try {
      final f = await pickDocument();
      if (f == null || !mounted) return;
      setState(() => _busy = kind.id);
      final path = 'tenants/${widget.me.tenantId}/employees/${widget.employee.id}/documents/${kind.id}-${DateTime.now().millisecondsSinceEpoch}.${f.extension}';
      await FirebaseStorage.instance.ref(path).putData(f.bytes, SettableMetadata(contentType: f.contentType));
      await HrApi.call('documentUploaded', {..._ids(kind.id), 'path': path, 'name': f.name});
      if (mounted) say(context, '${kind.label} uploaded. It now waits for a check.');
    } on DocPickError catch (e) {
      if (mounted) say(context, e.message);
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
    } on FirebaseException {
      if (mounted) say(context, 'The upload did not go through. Try again.');
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Future<void> _view(DocRecord r) => openSecureDoc(
        context,
        title: r.kind.label,
        details: '${widget.employee.name} (${widget.employee.number})',
        watermark: '${widget.me.email} ${DateTime.now().toString().substring(0, 16)}',
        load: () async {
          final d = await HrApi.call('openDocument', _ids(r.kind.id));
          return DocBytes(base64Decode(d['data'] as String), '${d['type']}', '${d['name']}');
        },
      );

  Future<void> _decide(DocRecord r) async {
    // The path tells the server which copy was looked at.
    final data = {..._ids(r.kind.id), 'path': r.file?.path};
    final choice = await showDialog<String>(
      context: context,
      builder: (ctx) => SimpleDialog(title: Text(r.kind.label), children: [
        for (final c in const [('verified', 'Accept'), ('rejected', 'Do not accept'), ('not_needed', 'Not needed for this person')])
          SimpleDialogOption(onPressed: () => Navigator.pop(ctx, c.$1), child: Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: Text(c.$2))),
      ]),
    );
    if (choice == null || !mounted) return;
    var extra = <String, dynamic>{};
    if (choice == 'rejected' || (choice == 'verified' && r.kind.expires)) {
      final answer = await _ask(choice == 'rejected' ? 'Why is it not accepted?' : 'Expiry date on the paper (YYYY-MM-DD)');
      if (answer == null || !mounted) return;
      extra = {choice == 'rejected' ? 'note' : 'expires': answer};
    }
    await runChange(context, 'decideDocument', {...data, ...extra, 'status': choice}, done: 'Saved.');
  }

  Future<String?> _ask(String question) {
    var text = '';
    return showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(question),
        content: TextField(autofocus: true, onChanged: (v) => text = v),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(onPressed: () => text.trim().isEmpty ? null : Navigator.pop(ctx, text.trim()), child: const Text('Save')),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final e = widget.employee;
    // A work permit is only asked for from people on a passport.
    final kinds = employeePapers.where((k) => k.id != 'workPermit' || e.onPassport || e.docs.containsKey('workPermit'));
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      const SectionLabel(numeral: 'II', title: 'Papers'),
      DocChecklist(
        records: [for (final k in kinds) DocRecord.fromMaps(k, checks: e.checks, expires: e.checkExpires, notes: e.checkNotes, docs: e.docs)],
        today: DateTime.now(),
        busyKind: _busy,
        onUpload: _mayOpen ? _upload : null,
        onView: _mayOpen ? _view : null,
        onDecide: widget.me.isAdmin ? _decide : null,
      ),
    ]);
  }
}
