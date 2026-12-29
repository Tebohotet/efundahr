import 'package:efunda_core/efunda_core.dart';
import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../services/hr_api.dart';

/// Shows a stream: a spinner, a plain message when it fails (and an entry in the error log), or the data.
class Loaded<T> extends StatefulWidget {
  const Loaded({super.key, required this.stream, required this.builder, required this.source});

  final Stream<T> stream;
  final Widget Function(BuildContext context, T data) builder;

  /// For the error log, e.g. 'EmployeesPage'.
  final String source;

  @override
  State<Loaded<T>> createState() => _LoadedState<T>();
}

class _LoadedState<T> extends State<Loaded<T>> {
  // Kept, so that rebuilding the page does not start the query again. Give the widget a key to change the stream.
  late final Stream<T> _stream = widget.stream.handleError((Object e, StackTrace st) {
    AppLog.error('Could not load', source: widget.source, error: e, stack: st);
    throw e;
  });

  @override
  Widget build(BuildContext context) => StreamBuilder<T>(
        stream: _stream,
        builder: (context, snap) {
          if (snap.hasError) return const Message('This could not be loaded. Check your connection, or ask an administrator whether you have access.');
          if (snap.connectionState == ConnectionState.waiting) return const Center(child: CircularProgressIndicator());
          return widget.builder(context, snap.data as T);
        },
      );
}

/// A short text in the middle of an empty page.
class Message extends StatelessWidget {
  const Message(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 480), child: Text(text, textAlign: TextAlign.center)),
        ),
      );
}

void say(BuildContext context, String text) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));

/// Runs a change and says how it went. Returns the result, or null when it failed.
/// When there is nobody else to check it, the server asks the person to confirm, this asks and tries once more.
Future<Map<String, dynamic>?> runChange(BuildContext context, String function, Map<String, dynamic> data, {String? done}) async {
  try {
    final r = await HrApi.call(function, data);
    if (context.mounted && done != null) say(context, done);
    return r;
  } on ApiException catch (e) {
    if (!context.mounted) return null;
    if (e.needsOverride && data['override'] != true) {
      final yes = await confirm(context, 'Check your own work?',
          'Nobody else in this business can check this. The activity log will show that you approved it yourself.', 'I checked it');
      if (yes && context.mounted) return runChange(context, function, {...data, 'override': true}, done: done);
      return null;
    }
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Not done'),
        content: Text((e.details?['blockers'] as List?)?.map((b) => '• $b').join('\n') ?? e.message),
        actions: [FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('OK'))],
      ),
    );
    return null;
  }
}

Future<bool> confirm(BuildContext context, String title, String text, String action) async =>
    await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 420), child: Text(text)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(action)),
        ],
      ),
    ) ??
    false;

/// One input of a [FormDialog].
class FieldSpec {
  const FieldSpec(this.key, this.label, {this.options, this.required = false, this.hint, this.isDate = false, this.multi = false, this.lines = 1});

  final String key;
  final String label;

  /// value → text: shows a list to choose from (or tick boxes with [multi]).
  final Map<String, String>? options;
  final bool required;
  final String? hint;
  final bool isDate;
  final bool multi;

  /// Higher than 1: a box for a longer text.
  final int lines;
}

/// A dialog made from a list of fields. It stays open when the server refuses, so nothing typed is lost.
/// Closes with the server's answer.
class FormDialog extends StatefulWidget {
  const FormDialog({super.key, required this.title, required this.fields, required this.function, required this.data, this.initial = const {}, this.intro, this.action = 'Save'});

  final String title;
  final String? intro;
  final List<FieldSpec> fields;

  /// The Cloud Function to call, with [data] plus the fields.
  final String function;
  final Map<String, dynamic> data;
  final Map<String, dynamic> initial;
  final String action;

  static Future<Map<String, dynamic>?> show(BuildContext context, FormDialog dialog) =>
      showDialog<Map<String, dynamic>>(context: context, barrierDismissible: false, builder: (_) => dialog);

  @override
  State<FormDialog> createState() => _FormDialogState();
}

class _FormDialogState extends State<FormDialog> {
  final _form = GlobalKey<FormState>();
  late final Map<String, dynamic> _values = {
    for (final f in widget.fields)
      f.key: f.multi
          ? [...((widget.initial[f.key] as List?) ?? const [])]
          : widget.initial[f.key] ?? (f.options != null && f.required && f.options!.length == 1 ? f.options!.keys.first : null),
  };
  late final Map<String, TextEditingController> _text = {
    for (final f in widget.fields)
      if (f.options == null) f.key: TextEditingController(text: _values[f.key] as String? ?? ''),
  };
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    for (final c in _text.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final r = await HrApi.call(widget.function, {
        ...widget.data,
        for (final f in widget.fields) f.key: f.options == null ? _text[f.key]!.text.trim() : _values[f.key],
      });
      if (mounted) Navigator.pop(context, r);
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = e.message;
        });
      }
    }
  }

  Future<void> _pickDate(FieldSpec f) async {
    final now = DateTime.now();
    final d = await showDatePicker(
      context: context,
      initialDate: DateTime.tryParse(_text[f.key]!.text) ?? now,
      firstDate: DateTime(1950),
      lastDate: DateTime(now.year + 20),
    );
    if (d != null) _text[f.key]!.text = d.toIso8601String().substring(0, 10);
  }

  Widget _field(FieldSpec f) {
    final decoration = InputDecoration(labelText: f.required ? f.label : '${f.label} (optional)', helperText: f.hint, helperMaxLines: 2);
    if (f.multi) {
      return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(f.label, style: Theme.of(context).textTheme.titleMedium),
        for (final o in f.options!.entries)
          CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            dense: true,
            title: Text(o.value),
            value: (_values[f.key] as List).contains(o.key),
            onChanged: _busy ? null : (on) => setState(() => on == true ? (_values[f.key] as List).add(o.key) : (_values[f.key] as List).remove(o.key)),
          ),
      ]);
    }
    if (f.options != null) {
      return DropdownButtonFormField<String>(
        initialValue: f.options!.containsKey(_values[f.key]) ? _values[f.key] as String : null,
        isExpanded: true,
        decoration: decoration,
        items: [for (final o in f.options!.entries) DropdownMenuItem(value: o.key, child: Text(o.value, overflow: TextOverflow.ellipsis))],
        onChanged: _busy ? null : (v) => _values[f.key] = v,
        validator: (v) => f.required && v == null ? 'Choose one.' : null,
      );
    }
    return TextFormField(
      controller: _text[f.key],
      maxLines: f.lines,
      enabled: !_busy,
      decoration: f.isDate
          ? decoration.copyWith(
              hintText: 'YYYY-MM-DD',
              suffixIcon: IconButton(tooltip: 'Choose a date', icon: const Icon(Icons.calendar_today, size: 18), onPressed: () => _pickDate(f)),
            )
          : decoration,
      validator: (v) => f.required && (v ?? '').trim().isEmpty ? 'Fill this in.' : null,
    );
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: Text(widget.title),
        content: SizedBox(
          width: 440,
          child: Form(
            key: _form,
            child: SingleChildScrollView(
              child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                if (widget.intro != null) Padding(padding: const EdgeInsets.only(bottom: 16), child: Text(widget.intro!)),
                for (final f in widget.fields) Padding(padding: const EdgeInsets.only(top: 6, bottom: 10), child: _field(f)),
                if (_error != null) Text(_error!, style: const TextStyle(color: AppColors.red, fontWeight: FontWeight.w600)),
              ]),
            ),
          ),
        ),
        actions: [
          TextButton(onPressed: _busy ? null : () => Navigator.pop(context), child: const Text('Cancel')),
          FilledButton(onPressed: _busy ? null : _save, child: Text(_busy ? 'Saving...' : widget.action)),
        ],
      );
}

/// "Label    value" lines.
class Facts extends StatelessWidget {
  const Facts(this.rows, {super.key});
  final Map<String, String> rows;

  @override
  Widget build(BuildContext context) => Column(children: [
        for (final r in rows.entries)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              SizedBox(width: 140, child: Text(r.key, style: TextStyle(color: AppColors.ink.withValues(alpha: 0.75)))),
              Expanded(child: SelectableText(r.value.isEmpty ? 'Not filled in' : r.value)),
            ]),
          ),
      ]);
}

/// A key that the server gives only once.
Future<void> showKeyOnce(BuildContext context, String key) => showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => AlertDialog(
        title: const Text('Copy the key now'),
        content: SizedBox(
          width: 460,
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('It is shown only once. Store it as a server secret, never in an app or in a chat.'),
            const SizedBox(height: 12),
            SelectableText(key, style: const TextStyle(fontFamily: 'monospace')),
          ]),
        ),
        actions: [
          OutlinedButton(onPressed: () => Clipboard.setData(ClipboardData(text: key)), child: const Text('Copy')),
          FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('I saved it')),
        ],
      ),
    );
