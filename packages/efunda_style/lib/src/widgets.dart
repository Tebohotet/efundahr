import 'package:flutter/material.dart';

import 'theme.dart';

/// Keeps a page's content in the middle and not wider than [maxWidth].
class CenteredContent extends StatelessWidget {
  const CenteredContent({super.key, required this.child, this.maxWidth = 1200});

  final Widget child;
  final double maxWidth;

  @override
  Widget build(BuildContext context) => Center(
        child: ConstrainedBox(constraints: BoxConstraints(maxWidth: maxWidth), child: child),
      );
}

/// "I. Section title ─────", the numbered section header.
class SectionLabel extends StatelessWidget {
  const SectionLabel({super.key, required this.numeral, required this.title, this.trailing});

  final String numeral;
  final String title;

  /// Optional button at the end of the line.
  final Widget? trailing;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 14),
        child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text(numeral, style: const TextStyle(color: AppColors.brass, fontStyle: FontStyle.italic, fontFamily: appSerif, fontSize: 14)),
          const SizedBox(width: 12),
          Flexible(child: Text(title, style: const TextStyle(fontFamily: appSerif, fontSize: 22, color: AppColors.stoneDark))),
          const SizedBox(width: 12),
          Expanded(child: Container(height: 1, color: AppColors.ink.withValues(alpha: 0.13))),
          if (trailing != null) ...[const SizedBox(width: 12), trailing!],
        ]),
      );
}

/// Small tag. [tone]: 'brass' (needs attention), 'sage' (good), 'outline' (neutral) or 'red' (stopped).
class Pill extends StatelessWidget {
  const Pill(this.text, {super.key, this.tone = 'brass'});

  final String text;
  final String tone;

  @override
  Widget build(BuildContext context) {
    final outline = tone == 'outline';
    final colour = switch (tone) {
      'sage' => AppColors.sage,
      'red' => AppColors.red,
      'outline' => Colors.transparent,
      _ => AppColors.brass,
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: colour,
        border: outline ? Border.all(color: AppColors.ink.withValues(alpha: 0.35)) : null,
        borderRadius: BorderRadius.circular(3),
      ),
      child: Text(
        text,
        style: TextStyle(color: outline ? AppColors.ink : Colors.white, fontSize: 10, fontWeight: FontWeight.w700, letterSpacing: 0.4),
      ),
    );
  }
}

/// A darker parchment panel.
class PaperCard extends StatelessWidget {
  const PaperCard({super.key, required this.child, this.padding = const EdgeInsets.all(14)});

  final Widget child;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        padding: padding,
        decoration: BoxDecoration(color: AppColors.paperDark, borderRadius: BorderRadius.circular(4)),
        child: child,
      );
}

/// "Powered by eFundaSA", as in CatholicSA.
class PoweredByBadge extends StatelessWidget {
  const PoweredByBadge({super.key});

  @override
  Widget build(BuildContext context) => const Padding(
        padding: EdgeInsets.symmetric(horizontal: 6, vertical: 2),
        child: Text('Powered by eFundaSA', style: TextStyle(fontSize: 10, color: Colors.black45, fontStyle: FontStyle.italic)),
      );
}
