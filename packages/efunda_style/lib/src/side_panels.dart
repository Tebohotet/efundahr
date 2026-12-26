import 'package:flutter/material.dart';

import 'theme.dart';

/// The help of one page. Write it as data (JSON), so that the app, the documentation and a training course can use the
/// same text.
class HelpTopic {
  const HelpTopic({required this.title, required this.summary, this.steps = const [], this.tips = const [], this.limits = const [], this.link, this.go = const []});

  HelpTopic.fromJson(Map<String, dynamic> j)
      : title = j['title'] as String,
        summary = j['summary'] as String,
        steps = [...(j['steps'] as List? ?? const []).cast<String>()],
        tips = [...(j['tips'] as List? ?? const []).cast<String>()],
        limits = [...(j['limits'] as List? ?? const []).cast<String>()],
        link = j['link'] as String?,
        go = [...(j['go'] as List? ?? const []).cast<String>()];

  final String title;

  /// What this page is for, in one or two sentences.
  final String summary;

  /// What to do, in order.
  final List<String> steps;
  final List<String> tips;

  /// What this page cannot do.
  final List<String> limits;

  /// The page about it on the documentation site.
  final String? link;

  /// Other pages of the app that belong to this one. The app turns these names into [HelpLink]s.
  final List<String> go;
}

/// The way to another page of the app: its icon and its name.
class HelpLink {
  const HelpLink({required this.label, required this.icon, required this.onTap});
  final String label;
  final IconData icon;
  final VoidCallback onTap;
}

/// Shows a [HelpTopic] in a narrow panel: what the page is for, the way to other pages, and what to do.
class HelpView extends StatelessWidget {
  const HelpView(this.topic, {super.key, this.onOpenLink, this.links = const []});
  final HelpTopic topic;
  final List<HelpLink> links;
  final void Function(String link)? onOpenLink;

  @override
  Widget build(BuildContext context) {
    final body = Theme.of(context).textTheme.bodyMedium;
    Widget title(String t) => Padding(
          padding: const EdgeInsets.only(top: 18, bottom: 6),
          child: Text(t, style: const TextStyle(fontFamily: appSerif, fontSize: 16, color: AppColors.stoneDark)),
        );
    Widget line(String mark, String text) => Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            SizedBox(width: 22, child: Text(mark, style: body?.copyWith(fontWeight: FontWeight.w700))),
            Expanded(child: Text(text, style: body)),
          ]),
        );
    // Centered, with the icon before the name, like CatholicSA.
    Widget go(IconData icon, String label, VoidCallback onTap, {Color color = AppColors.stone}) => InkWell(
          onTap: () {
            // On a small window the help lies over the page: close it first.
            if (ModalRoute.of(context) is PopupRoute) Navigator.of(context).pop();
            onTap();
          },
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 10),
            child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              Icon(icon, size: 18, color: color),
              const SizedBox(width: 8),
              Flexible(child: Text(label, textAlign: TextAlign.center, style: const TextStyle(fontSize: 13))),
            ]),
          ),
        );
    return SelectionArea(
      child: ListView(padding: const EdgeInsets.all(16), children: [
        Text(topic.title, textAlign: TextAlign.center, style: const TextStyle(fontFamily: appSerif, fontSize: 19, color: AppColors.stoneDark)),
        const SizedBox(height: 6),
        Text(topic.summary, textAlign: TextAlign.center, style: body),
        if (links.isNotEmpty) const Divider(height: 24),
        for (final l in links) go(l.icon, l.label, l.onTap),
        if (topic.link != null && onOpenLink != null) ...[
          const Divider(height: 24),
          go(Icons.menu_book_outlined, 'About this page (docs)', () => onOpenLink!(topic.link!), color: AppColors.brass),
        ],
        if (topic.steps.isNotEmpty || topic.tips.isNotEmpty || topic.limits.isNotEmpty) const Divider(height: 24),
        if (topic.steps.isNotEmpty) title('What to do'),
        for (final (i, s) in topic.steps.indexed) line('${i + 1}.', s),
        if (topic.tips.isNotEmpty) title('Good to know'),
        for (final t in topic.tips) line('•', t),
        if (topic.limits.isNotEmpty) title('Not possible'),
        for (final t in topic.limits) line('×', t),
      ]),
    );
  }
}

/// What the app puts in the panels. Set it once in main(): `SidePanels.setup = SidePanelsSetup(...)`.
class SidePanelsSetup {
  const SidePanelsSetup({required this.help, this.chat, this.chatReady, this.unread});

  /// The help for a page, or null when there is none.
  final Widget? Function(BuildContext context, String topic) help;

  /// The chat. [inSheet]: opened from the bottom on a small window, so it should close itself when a chat opens.
  /// Any widget will do; this package knows nothing about a chat.
  final Widget Function(BuildContext context, {required bool inSheet})? chat;

  /// Is there somebody signed in who can chat?
  final bool Function()? chatReady;

  /// Unread messages. The chat panel opens by itself when there are any.
  final Stream<int> Function()? unread;
}

/// Help on the left and chat on the right of a page, like CatholicSA. [AppFrame] and [AdminSectionHost] already have it;
/// a page with a frame of its own puts its body in here.
///
/// Wide windows get a thin tab on each side. An opened panel lies over the page, so nothing on the page moves. Small
/// windows and phones get a bar at the bottom, Help on the left and Chat on the right, that opens the same panels from
/// below.
class SidePanels extends StatelessWidget {
  const SidePanels({super.key, required this.child, this.help, this.chat = true, this.top = 0});

  static SidePanelsSetup? _setup;
  static SidePanelsSetup? get setup => _setup;
  static set setup(SidePanelsSetup? s) {
    _setup = s;
    _helpOpen.value = null;
    _chatOpen.value = null;
  }

  // What the person chose, kept while the app runs: the help stays open while you walk through the pages.
  static final _helpOpen = ValueNotifier<bool?>(null);
  static final _chatOpen = ValueNotifier<bool?>(null);

  /// From this width on there is room for the tabs.
  static const double wide = 1100;
  static const double tabWidth = 28;

  final Widget child;

  /// Which help to show. Null: no help on this page.
  final String? help;

  /// False on the pages of the chat itself, so that nobody sees the same chat twice.
  final bool chat;

  /// Room above the tabs, for a page that draws its own header inside [child].
  final double top;

  @override
  Widget build(BuildContext context) {
    final s = _setup;
    final helpPanel = help == null ? null : s?.help(context, help!);
    final chatOn = chat && s?.chat != null && (s!.chatReady?.call() ?? true);
    final any = helpPanel != null || chatOn;
    final isWide = MediaQuery.sizeOf(context).width >= wide;
    // Out of the way while somebody types on a phone.
    final bar = any && !isWide && MediaQuery.viewInsetsOf(context).bottom == 0;
    // The page always sits at the same place in the tree, so it keeps its state when the window changes size.
    return Column(children: [
      Expanded(
        child: Stack(children: [
          Positioned.fill(
            // Always the same margins, whether a panel is open or not.
            child: Padding(
              padding: EdgeInsets.symmetric(horizontal: any && isWide && top == 0 ? tabWidth : 0),
              child: MediaQuery.removePadding(context: context, removeBottom: bar, child: child),
            ),
          ),
          if (isWide && helpPanel != null)
            Positioned(left: 0, top: top, bottom: 0, child: _SidePanel(title: 'Help', icon: Icons.help_outline, chosen: _helpOpen, builder: (_) => helpPanel)),
          if (isWide && chatOn)
            Positioned(
              right: 0,
              top: top,
              bottom: 0,
              child: _SidePanel(
                title: 'Chat',
                icon: Icons.chat_bubble_outline,
                chosen: _chatOpen,
                onRight: true,
                width: 340,
                unread: s.unread,
                builder: (c) => s.chat!(c, inSheet: false),
              ),
            ),
        ]),
      ),
      if (bar) _BottomBar(help: helpPanel, chat: chatOn ? (c) => s.chat!(c, inSheet: true) : null, unread: chatOn ? s.unread : null),
    ]);
  }
}

/// How many unread messages, on the icon. Keeps one stream for as long as it is on screen.
class _Unread extends StatefulWidget {
  const _Unread({required this.unread, required this.builder});
  final Stream<int> Function()? unread;
  final Widget Function(BuildContext context, int count) builder;

  @override
  State<_Unread> createState() => _UnreadState();
}

class _UnreadState extends State<_Unread> {
  late final Stream<int>? _stream = widget.unread?.call();

  @override
  Widget build(BuildContext context) => StreamBuilder<int>(stream: _stream, builder: (context, s) => widget.builder(context, s.data ?? 0));
}

Widget _icon(IconData icon, int unread, {Color color = AppColors.stone}) =>
    Badge(isLabelVisible: unread > 0, label: Text(unread > 99 ? '99+' : '$unread'), child: Icon(icon, color: color, size: 20));

class _PanelHeader extends StatelessWidget {
  const _PanelHeader({required this.title, required this.icon, this.onClose});
  final String title;
  final IconData icon;
  final VoidCallback? onClose;

  @override
  Widget build(BuildContext context) => Container(
        color: AppColors.stone,
        constraints: const BoxConstraints(minHeight: 44),
        padding: const EdgeInsets.only(left: 12),
        child: Row(children: [
          Icon(icon, color: Colors.white, size: 18),
          const SizedBox(width: 8),
          Expanded(child: Text(title, style: const TextStyle(fontFamily: appSerif, color: Colors.white, fontSize: 16))),
          if (onClose != null) IconButton(tooltip: 'Close', onPressed: onClose, icon: const Icon(Icons.close, color: Colors.white, size: 20)),
        ]),
      );
}

class _SidePanel extends StatelessWidget {
  const _SidePanel({required this.title, required this.icon, required this.chosen, required this.builder, this.onRight = false, this.width = 300, this.unread});
  final String title;
  final IconData icon;

  /// Null until somebody opens or closes it. Until then the panel follows the unread messages.
  final ValueNotifier<bool?> chosen;
  final WidgetBuilder builder;
  final bool onRight;
  final double width;
  final Stream<int> Function()? unread;

  @override
  Widget build(BuildContext context) => _Unread(
        unread: unread,
        builder: (context, count) => ValueListenableBuilder<bool?>(
          valueListenable: chosen,
          builder: (context, choice, _) {
            final open = choice ?? count > 0;
            final edge = BorderSide(color: AppColors.brass.withValues(alpha: 0.35));
            final tab = Tooltip(
              message: open ? 'Hide $title' : 'Show $title',
              child: Material(
                color: AppColors.paperDark,
                child: InkWell(
                  onTap: () => chosen.value = !open,
                  child: Container(
                    width: SidePanels.tabWidth,
                    decoration: BoxDecoration(border: onRight ? Border(left: edge) : Border(right: edge)),
                    padding: const EdgeInsets.only(top: 14),
                    child: Column(children: [
                      if (open) Icon(onRight ? Icons.chevron_right : Icons.chevron_left, color: AppColors.stone, size: 20) else _icon(icon, count),
                      const SizedBox(height: 10),
                      // Written along the tab, so that people find it without trying.
                      RotatedBox(quarterTurns: onRight ? 1 : 3, child: Text(title, style: const TextStyle(fontSize: 13, color: AppColors.stoneDark))),
                    ]),
                  ),
                ),
              ),
            );
            if (!open) return tab;
            final panel = Container(
              width: width,
              decoration: const BoxDecoration(color: AppColors.paperDark, boxShadow: [BoxShadow(color: Color(0x2E000000), blurRadius: 10)]),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                _PanelHeader(title: title, icon: icon, onClose: () => chosen.value = false),
                Expanded(child: Material(color: AppColors.paperDark, child: Builder(builder: builder))),
              ]),
            );
            return Row(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: onRight ? [tab, panel] : [panel, tab]);
          },
        ),
      );
}

class _BottomBar extends StatelessWidget {
  const _BottomBar({required this.help, required this.chat, required this.unread});
  final Widget? help;
  final WidgetBuilder? chat;
  final Stream<int> Function()? unread;

  void _open(BuildContext context, String title, IconData icon, WidgetBuilder builder) => showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        backgroundColor: AppColors.paperDark,
        builder: (sheet) => Padding(
          // Above the keyboard.
          padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(sheet).bottom),
          child: SizedBox(
            height: MediaQuery.sizeOf(sheet).height * 0.8,
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              _PanelHeader(title: title, icon: icon, onClose: () => Navigator.pop(sheet)),
              Expanded(child: Builder(builder: builder)),
            ]),
          ),
        ),
      );

  @override
  Widget build(BuildContext context) => Material(
        color: AppColors.paperDark,
        child: SafeArea(
          top: false,
          child: SizedBox(
            height: 44,
            child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
              if (help != null)
                TextButton.icon(
                  onPressed: () => _open(context, 'Help', Icons.help_outline, (_) => help!),
                  icon: _icon(Icons.help_outline, 0),
                  label: const Text('Help'),
                )
              else
                const SizedBox.shrink(),
              if (chat != null)
                _Unread(
                  unread: unread,
                  builder: (context, count) =>
                      TextButton.icon(onPressed: () => _open(context, 'Chat', Icons.chat_bubble_outline, chat!), icon: _icon(Icons.chat_bubble_outline, count), label: const Text('Chat')),
                ),
            ]),
          ),
        ),
      );
}
