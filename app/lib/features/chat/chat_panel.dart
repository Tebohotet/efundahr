import 'package:efunda_chat/efunda_chat.dart';
import 'package:efunda_style/efunda_style.dart';
import 'package:flutter/material.dart';

import '../../models/models.dart';
import '../../services/hr_api.dart';
import '../../widgets/common.dart';
import 'chat_setup.dart';

/// The chat in the panel on the right: the list, and one chat in its place. From the bottom of a phone ([inSheet]) a chat
/// opens as a page, because a sheet is too small to type in.
class ChatPanel extends StatefulWidget {
  const ChatPanel({super.key, required this.inSheet});
  final bool inSheet;

  @override
  State<ChatPanel> createState() => _ChatPanelState();
}

class _ChatPanelState extends State<ChatPanel> {
  String? _open;

  void _page(String path) {
    final navigator = Navigator.of(context);
    if (widget.inSheet) navigator.pop();
    navigator.pushNamed(path);
  }

  void _show(String id) => widget.inSheet ? _page(ChatRoutes.thread(id)) : setState(() => _open = id);

  @override
  Widget build(BuildContext context) {
    final id = _open;
    if (id != null) {
      return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton.icon(onPressed: () => setState(() => _open = null), icon: const Icon(Icons.arrow_back, size: 18), label: const Text('All chats')),
        ),
        Expanded(child: ChatThread(key: ValueKey(id), conversationId: id, compact: true, onFullScreen: () => _page(ChatRoutes.thread(id)))),
      ]);
    }
    return Column(children: [
      Row(children: [
        const SizedBox(width: 8),
        if (HrChat.me != null)
          TextButton.icon(onPressed: () => newMessage(context, onOpen: _show), icon: const Icon(Icons.edit_outlined, size: 18), label: const Text('New message')),
        const Spacer(),
        IconButton(tooltip: 'Get help', onPressed: () => _page('${ChatRoutes.base}/help'), icon: const Icon(Icons.support_agent, size: 20, color: AppColors.stone)),
        IconButton(tooltip: 'Full screen', onPressed: () => _page(ChatRoutes.base), icon: const Icon(Icons.open_in_full, size: 18, color: AppColors.stone)),
      ]),
      Expanded(child: ChatInbox(onOpen: (_, id) => _show(id))),
    ]);
  }
}

/// Asks who to write to, then opens the chat with that person.
Future<void> newMessage(BuildContext context, {void Function(String id)? onOpen}) async {
  final me = HrChat.me;
  if (me == null) return say(context, 'Open your business first, then start a chat.');
  final uid = await showDialog<String>(context: context, builder: (_) => PeopleDialog(people: _people(me.tenantId)));
  if (uid == null || !context.mounted) return;
  await ChatButton.start(context, to: uid, about: ChatContext('business', me.tenantId), onOpen: onOpen == null ? null : (_, id) => onOpen(id));
}

/// Employees cannot read who else has access, so the server says who they may write to.
Future<List<ChatPerson>> _people(String tenantId) async {
  final r = await HrApi.call('chatPeople', {'tenantId': tenantId});
  return [for (final p in (r['people'] as List? ?? const []).cast<Map<Object?, Object?>>()) ChatPerson('${p['uid']}', '${p['name']}', [...(p['roles'] as List).cast<String>()])];
}

class ChatPerson {
  const ChatPerson(this.uid, this.name, this.roles);
  final String uid, name;
  final List<String> roles;
}

class PeopleDialog extends StatefulWidget {
  const PeopleDialog({super.key, required this.people});
  final Future<List<ChatPerson>> people;

  @override
  State<PeopleDialog> createState() => _PeopleDialogState();
}

class _PeopleDialogState extends State<PeopleDialog> {
  String _search = '';

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const Text('New message'),
        content: SizedBox(
          width: 400,
          height: 420,
          child: FutureBuilder<List<ChatPerson>>(
            future: widget.people,
            builder: (context, s) {
              if (s.hasError) return Center(child: Text('${s.error}', textAlign: TextAlign.center));
              if (!s.hasData) return const Center(child: CircularProgressIndicator());
              final found = [for (final p in s.data!) if (p.name.toLowerCase().contains(_search)) p];
              return Column(children: [
                TextField(
                  onChanged: (v) => setState(() => _search = v.trim().toLowerCase()),
                  decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Name', isDense: true),
                ),
                const SizedBox(height: 8),
                Expanded(
                  child: found.isEmpty
                      ? Center(child: Text(s.data!.isEmpty ? 'There is nobody to write to yet.' : 'Nobody matches.'))
                      : ListView(children: [
                          for (final p in found)
                            ListTile(leading: const Icon(Icons.person_outline), title: Text(p.name), subtitle: Text(Roles.describe(p.roles)), onTap: () => Navigator.pop(context, p.uid)),
                        ]),
                ),
              ]);
            },
          ),
        ),
        actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel'))],
      );
}
