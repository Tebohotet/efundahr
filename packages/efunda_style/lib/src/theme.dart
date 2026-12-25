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
}

const appSerif = 'Times New Roman';

/// CatholicSA's app theme (lib/app.dart there): same colour scheme and corners. The button, dialog and heading styles
/// that CatholicSA repeats on every screen are set once here.
ThemeData efundaTheme() {
  const corner = 8.0;
  final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(corner));
  final base = ThemeData(
    useMaterial3: true,
    colorScheme: ColorScheme.fromSeed(seedColor: AppColors.brass, primary: AppColors.stone, secondary: AppColors.brass),
    scaffoldBackgroundColor: AppColors.paper,
  );
  TextStyle? serif(TextStyle? s) => s?.copyWith(fontFamily: appSerif, color: AppColors.stoneDark);
  return base.copyWith(
    textTheme: base.textTheme.copyWith(
      headlineMedium: serif(base.textTheme.headlineMedium),
      headlineSmall: serif(base.textTheme.headlineSmall),
      titleMedium: serif(base.textTheme.titleMedium),
    ),
    cardTheme: CardThemeData(shape: shape),
    dialogTheme: const DialogThemeData(
      backgroundColor: AppColors.paper,
      titleTextStyle: TextStyle(fontFamily: appSerif, fontSize: 18, color: AppColors.ink),
    ),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(backgroundColor: AppColors.brass, foregroundColor: Colors.white, shape: shape)),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(foregroundColor: AppColors.stone, side: const BorderSide(color: AppColors.stone)),
    ),
  );
}
