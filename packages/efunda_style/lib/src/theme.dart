import 'package:flutter/material.dart';

/// CatholicSA's design tokens (lib/theme/app_theme.dart there). The documentation sites use the same values in
/// docs-shared/theme/custom.css.
class AppColors {
  const AppColors._();

  static const ink = Color(0xFF26241F);
  static const paper = Color(0xFFE9E2D0);
  static const paperDark = Color(0xFFDDD3BA);
  static const stone = Color(0xFF324054);
  static const stoneDark = Color(0xFF232C3A);
  static const brass = Color(0xFFA9822F);
  static const sage = Color(0xFF4C7A5E);
  static const red = Color(0xFF9B3B32);

  /// Fields and dialogs: lighter than [paper], so text boxes stand out.
  static const paperLight = Color(0xFFF6F2E7);
}

const appSerif = 'Times New Roman';

/// A Material theme from the palette, so ordinary widgets (and the efunda_core shell) look right by themselves.
ThemeData efundaTheme() {
  const scheme = ColorScheme(
    brightness: Brightness.light,
    primary: AppColors.stone,
    onPrimary: Colors.white,
    secondary: AppColors.brass,
    onSecondary: Colors.white,
    error: AppColors.red,
    onError: Colors.white,
    surface: AppColors.paper,
    onSurface: AppColors.ink,
    surfaceContainerLowest: AppColors.paperLight,
    surfaceContainerLow: AppColors.paperLight,
    surfaceContainer: AppColors.paperDark,
    surfaceContainerHigh: AppColors.paperLight,
    surfaceContainerHighest: AppColors.paperDark,
    secondaryContainer: Color(0xFFE6D6AC),
    onSecondaryContainer: AppColors.stoneDark,
    outline: Color(0xFF7B766A),
    outlineVariant: Color(0x3326241F),
  );
  final base = ThemeData(useMaterial3: true, colorScheme: scheme, scaffoldBackgroundColor: AppColors.paper);
  TextStyle? serif(TextStyle? s) => s?.copyWith(fontFamily: appSerif, color: AppColors.stoneDark);
  final text = base.textTheme;
  return base.copyWith(
    textTheme: text.copyWith(
      headlineMedium: serif(text.headlineMedium),
      headlineSmall: serif(text.headlineSmall),
      titleLarge: serif(text.titleLarge),
      titleMedium: serif(text.titleMedium),
    ),
    appBarTheme: const AppBarTheme(
      backgroundColor: AppColors.stone,
      foregroundColor: Colors.white,
      elevation: 0,
      scrolledUnderElevation: 0,
      titleTextStyle: TextStyle(fontFamily: appSerif, fontSize: 22, color: Colors.white),
    ),
    navigationRailTheme: const NavigationRailThemeData(
      backgroundColor: AppColors.paperDark,
      indicatorColor: AppColors.brass,
      selectedIconTheme: IconThemeData(color: Colors.white),
      unselectedIconTheme: IconThemeData(color: AppColors.stone),
      selectedLabelTextStyle: TextStyle(color: AppColors.stoneDark, fontWeight: FontWeight.w700),
      unselectedLabelTextStyle: TextStyle(color: AppColors.ink),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: AppColors.paperDark,
      indicatorColor: AppColors.brass,
      iconTheme: WidgetStateProperty.resolveWith(
        (s) => IconThemeData(color: s.contains(WidgetState.selected) ? Colors.white : AppColors.stone),
      ),
    ),
    dialogTheme: const DialogThemeData(
      backgroundColor: AppColors.paperLight,
      titleTextStyle: TextStyle(fontFamily: appSerif, fontSize: 22, color: AppColors.stoneDark),
    ),
    inputDecorationTheme: const InputDecorationTheme(
      filled: true,
      fillColor: AppColors.paperLight,
      border: OutlineInputBorder(borderRadius: BorderRadius.all(Radius.circular(4))),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: AppColors.brass,
        foregroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(4)),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: AppColors.stone,
        side: const BorderSide(color: AppColors.stone),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(4)),
      ),
    ),
    dividerTheme: const DividerThemeData(color: Color(0x2126241F), thickness: 1),
  );
}
