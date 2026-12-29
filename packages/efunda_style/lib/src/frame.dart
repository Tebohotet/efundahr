import 'package:flutter/material.dart';

import 'side_panels.dart';
import 'theme.dart';
import 'widgets.dart';

/// The app's name and icon, shown in every header. Set it once in main().
class AppBrand {
  const AppBrand._();
  static String name = 'eFundaSA';
  static IconData icon = Icons.apartment;

  /// A small line next to the name in every header, for example who makes this part. Null: none.
  static String? by;

  /// The person icon that every page opened on top gets at the end of its header. Null: none.
  static Widget Function()? account;
}

/// The wordmark: icon and name in the heading font (CatholicSA's AppLogo).
class AppLogo extends StatelessWidget {
  const AppLogo({super.key, this.iconSize = 64, this.fontSize = 30, this.iconColor = AppColors.brass, this.textColor = AppColors.stoneDark, this.horizontal = false});

  final double iconSize;
  final double fontSize;
  final Color iconColor;
  final Color textColor;
  final bool horizontal;

  @override
  Widget build(BuildContext context) => Flex(
        direction: horizontal ? Axis.horizontal : Axis.vertical,
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(AppBrand.icon, size: iconSize, color: iconColor),
          SizedBox.square(dimension: iconSize * (horizontal ? 0.18 : 0.25)),
          Text(AppBrand.name, style: TextStyle(fontFamily: appSerif, fontSize: fontSize, color: textColor)),
        ],
      );
}

/// CatholicSA's page header: the app name in the middle, then the title with its buttons, then one line of explanation.
/// The colour fills the window; the text lines up with [CenteredContent] below it.
class AppPageHeader extends StatelessWidget {
  const AppPageHeader({super.key, required this.title, this.subtitle, this.actions});

  final String title;
  final String? subtitle;

  /// Icons at the end of the title line, white by default. The account menu goes last.
  final List<Widget>? actions;

  @override
  Widget build(BuildContext context) {
    final back = Navigator.canPop(context);
    return Container(
      width: double.infinity,
      color: AppColors.stone,
      padding: const EdgeInsets.fromLTRB(4, 12, 16, 20),
      child: CenteredContent(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
          const Padding(
            padding: EdgeInsets.only(bottom: 6),
            child: Center(child: AppLogo(horizontal: true, iconSize: 12, fontSize: 10, iconColor: Colors.white70, textColor: Colors.white70)),
          ),
          if (AppBrand.by != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Text(AppBrand.by!, textAlign: TextAlign.center, style: const TextStyle(fontSize: 10, color: Colors.white70)),
            ),
          Row(children: [
            if (back)
              IconButton(tooltip: 'Back', icon: const Icon(Icons.arrow_back, color: Colors.white), onPressed: () => Navigator.maybePop(context))
            else
              const SizedBox(width: 16),
            Expanded(child: Text(title, style: const TextStyle(fontFamily: appSerif, fontSize: 22, color: Colors.white))),
            if (actions != null)
              IconTheme.merge(data: const IconThemeData(color: Colors.white), child: Row(mainAxisSize: MainAxisSize.min, children: actions!)),
          ]),
          if (subtitle != null)
            Padding(
              padding: EdgeInsets.only(left: back ? 48 : 16, top: 2),
              child: Text(subtitle!, style: TextStyle(fontSize: 12, color: Colors.white.withValues(alpha: 0.75))),
            ),
        ]),
      ),
    );
  }
}

/// One place in the bottom bar.
class FrameTab {
  const FrameTab({required this.label, required this.icon, required this.selectedIcon, required this.page, this.title, this.subtitle, this.help, this.onOpen});

  final String label;
  final IconData icon;
  final IconData selectedIcon;
  final Widget page;

  /// Header title; the [label] when left out.
  final String? title;

  /// The line under it; the one of the frame when left out.
  final String? subtitle;

  /// Does this instead of showing [page], for a place that is not in this frame.
  final VoidCallback? onOpen;

  /// Which help the panel on the left shows, see [SidePanels].
  final String? help;
}

/// The frame of the app, like CatholicSA's HomeShell: header and bottom bar over the full width, the page between them.
/// Pages keep their state when you switch. With one tab there is no bar.
class AppFrame extends StatefulWidget {
  const AppFrame({super.key, required this.tabs, this.subtitle, this.actions, this.banner, this.initial = 0, this.toFirst});

  final List<FrameTab> tabs;

  /// Which tab is open at the start.
  final int initial;

  /// Every time this changes, the first tab opens.
  final Listenable? toFirst;
  final String? subtitle;
  final List<Widget>? actions;

  /// Optional strip under the header, e.g. "This business is suspended".
  final Widget? banner;

  // The frames that exist now, the last one opened at the end. The pages on top of a frame show its bar, see [WithFrameBar].
  static final _frames = <_AppFrameState>[];
  static final _changed = ValueNotifier<int>(0);
  static void _tell() => WidgetsBinding.instance.addPostFrameCallback((_) => _changed.value++);

  /// Goes to the tab with this [FrameTab.help], and closes the pages on top of it. False when there is no such tab.
  static bool open(String help) {
    for (final f in _frames.reversed) {
      final i = f.widget.tabs.indexWhere((t) => t.help == help);
      if (i >= 0) {
        f._goTo(i);
        return true;
      }
    }
    return false;
  }

  @override
  State<AppFrame> createState() => _AppFrameState();
}

class _AppFrameState extends State<AppFrame> {
  late int _index = widget.initial;
  late final _opened = <int>{widget.initial};

  void _first() => _open(0);
  void _open(int i) => setState(() {
        _index = i;
        _opened.add(i);
      });

  void _choose(int i) => widget.tabs[i].onOpen == null ? _open(i) : widget.tabs[i].onOpen!();

  /// From a page on top of this frame.
  void _goTo(int i) {
    final route = ModalRoute.of(context);
    Navigator.of(context).popUntil((r) => r == route || r.isFirst);
    _choose(i);
  }

  int get _now => _index.clamp(0, widget.tabs.length - 1);

  Widget _bar(ValueChanged<int> onChoose) => NavigationBar(
        selectedIndex: _now,
        onDestinationSelected: onChoose,
        destinations: [for (final t in widget.tabs) NavigationDestination(icon: Icon(t.icon), selectedIcon: Icon(t.selectedIcon), label: t.label)],
      );

  @override
  void initState() {
    super.initState();
    widget.toFirst?.addListener(_first);
    AppFrame._frames.add(this);
    AppFrame._tell();
  }

  @override
  void didUpdateWidget(AppFrame old) {
    super.didUpdateWidget(old);
    AppFrame._tell();
  }

  @override
  void dispose() {
    widget.toFirst?.removeListener(_first);
    AppFrame._frames.remove(this);
    AppFrame._tell();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final tabs = widget.tabs;
    final now = _now;
    return Scaffold(
      backgroundColor: AppColors.paper,
      body: Column(children: [
        ColoredBox(
          color: AppColors.stone,
          child: SafeArea(
            bottom: false,
            child: AppPageHeader(title: tabs[now].title ?? tabs[now].label, subtitle: tabs[now].subtitle ?? widget.subtitle, actions: widget.actions),
          ),
        ),
        if (widget.banner != null) widget.banner!,
        Expanded(
          child: SidePanels(
            help: tabs[now].help,
            child: IndexedStack(index: now, sizing: StackFit.expand, children: [
              // A page is built the first time it is opened, and then kept.
              for (var i = 0; i < tabs.length; i++) _opened.contains(i) ? tabs[i].page : const SizedBox.shrink(),
            ]),
          ),
        ),
      ]),
      bottomNavigationBar: tabs.length < 2 ? null : _bar(_choose),
    );
  }
}

/// A page on top of the [AppFrame], with the same bar at the bottom as the frame it was opened from. [AdminSectionHost]
/// has it already; a page with a Scaffold of its own goes in here. Without a frame, or with one tab, there is no bar.
class WithFrameBar extends StatefulWidget {
  const WithFrameBar({super.key, required this.child});
  final Widget child;

  @override
  State<WithFrameBar> createState() => _WithFrameBarState();
}

class _WithFrameBarState extends State<WithFrameBar> {
  _AppFrameState? _frame;

  @override
  Widget build(BuildContext context) => ValueListenableBuilder<int>(
        valueListenable: AppFrame._changed,
        builder: (context, _, __) {
          // Keeps its own frame. After opening an address directly, the frame comes later than the page.
          if (_frame?.mounted != true) _frame = AppFrame._frames.lastOrNull;
          final frame = _frame;
          // Out of the way while somebody types on a phone.
          final bar = frame != null && frame.widget.tabs.length > 1 && MediaQuery.viewInsetsOf(context).bottom == 0;
          // The page stays at the same place in the tree, so it keeps its state when the bar comes and goes.
          return Column(children: [
            Expanded(child: MediaQuery.removePadding(context: context, removeBottom: bar, child: widget.child)),
            if (bar) frame._bar(frame._goTo),
          ]);
        },
      );
}
