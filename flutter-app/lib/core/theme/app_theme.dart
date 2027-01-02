import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/cupertino.dart';
import 'package:google_fonts/google_fonts.dart';

class AppTheme {
  // Apple SF Pro & Inter cross-platform typography system
  // On iOS/macOS: uses native SF Pro Display/Text via system-ui
  // On Android/Web: uses Inter (metrically identical to SF Pro) with Noto Sans Devanagari fallback
  static TextStyle fontApple({
    double? fontSize,
    FontWeight? fontWeight,
    Color? color,
    double? letterSpacing,
    double? height,
  }) {
    // Apple WWDC Typography rule: optical tracking (negative for large titles, positive for small captions)
    final autoTracking = letterSpacing ??
        (fontSize != null
            ? (fontSize >= 28
                ? -0.6
                : fontSize >= 20
                    ? -0.4
                    : fontSize >= 16
                        ? -0.2
                        : fontSize <= 11
                            ? 0.3
                            : 0.0)
            : 0.0);

    // Apple WWDC Typography rule: inverse leading (tight leading on large headings, comfortable on body)
    final autoHeight = height ??
        (fontSize != null
            ? (fontSize >= 24 ? 1.18 : (fontSize >= 16 ? 1.25 : 1.4))
            : null);

    // Website body font: Inter, with Noto Sans Devanagari for Hindi (same as globals.css --font-body).
    return GoogleFonts.inter(
      fontSize: fontSize,
      fontWeight: fontWeight,
      color: color,
      letterSpacing: autoTracking,
      height: autoHeight,
    ).copyWith(fontFamilyFallback: _hindiFallback);
  }

  static final List<String> _hindiFallback = [GoogleFonts.notoSansDevanagari().fontFamily!];

  /// Website heading font: Plus Jakarta Sans (globals.css --font-heading).
  static TextStyle fontHeading({
    double? fontSize,
    FontWeight? fontWeight,
    Color? color,
    double? letterSpacing,
    double? height,
  }) =>
      GoogleFonts.plusJakartaSans(
        fontSize: fontSize,
        fontWeight: fontWeight,
        color: color,
        letterSpacing: letterSpacing ?? (fontSize != null && fontSize >= 20 ? -0.4 : -0.2),
        height: height,
      ).copyWith(fontFamilyFallback: _hindiFallback);

  // Alias for backwards compatibility across existing widgets
  static TextStyle fontOutfit({
    double? fontSize,
    FontWeight? fontWeight,
    Color? color,
    double? letterSpacing,
    double? height,
  }) =>
      fontApple(
        fontSize: fontSize,
        fontWeight: fontWeight,
        color: color,
        letterSpacing: letterSpacing,
        height: height,
      );

  // Rule 3: only four font sizes in the whole app (AppFontSize). Every slot of the
  // Material text theme maps onto one of them, so default Text widgets stay on the scale.
  static TextTheme _buildTextTheme(ThemeData base, Color primaryColor, Color secondaryColor, Color mutedColor) {
    return GoogleFonts.interTextTheme(base.textTheme).copyWith(
      displayLarge: fontHeading(fontSize: AppFontSize.display, fontWeight: FontWeight.w800, color: primaryColor),
      displayMedium: fontHeading(fontSize: AppFontSize.display, fontWeight: FontWeight.w700, color: primaryColor),
      displaySmall: fontHeading(fontSize: AppFontSize.display, fontWeight: FontWeight.w700, color: primaryColor),
      headlineLarge: fontHeading(fontSize: AppFontSize.display, fontWeight: FontWeight.w700, color: primaryColor),
      headlineMedium: fontHeading(fontSize: AppFontSize.title, fontWeight: FontWeight.w800, color: primaryColor),
      headlineSmall: fontHeading(fontSize: AppFontSize.title, fontWeight: FontWeight.w700, color: primaryColor),
      titleLarge: fontHeading(fontSize: AppFontSize.title, fontWeight: FontWeight.w700, color: primaryColor),
      titleMedium: fontApple(fontSize: AppFontSize.body, fontWeight: FontWeight.w600, color: primaryColor),
      titleSmall: fontApple(fontSize: AppFontSize.body, fontWeight: FontWeight.w600, color: secondaryColor),
      bodyLarge: fontApple(fontSize: AppFontSize.body, fontWeight: FontWeight.w400, color: primaryColor),
      bodyMedium: fontApple(fontSize: AppFontSize.body, fontWeight: FontWeight.w400, color: secondaryColor),
      bodySmall: fontApple(fontSize: AppFontSize.caption, fontWeight: FontWeight.w400, color: mutedColor),
      labelLarge: fontApple(fontSize: AppFontSize.body, fontWeight: FontWeight.w600, color: primaryColor),
      labelMedium: fontApple(fontSize: AppFontSize.caption, fontWeight: FontWeight.w600, color: secondaryColor),
      labelSmall: fontApple(fontSize: AppFontSize.caption, fontWeight: FontWeight.w500, color: mutedColor),
    );
  }

  // Website Brand Palette — Warm Ivory (#FFFBF2) + Deep Navy (#0F172A) + Royal Blue (#1E3A8A) + Saffron Gold (#F59E0B)
  static const Color primaryBlue = Color(0xFF1E3A8A); // Website Secondary Royal Blue
  static const Color secondaryBlue = Color(0xFF2563EB); // Vibrant Accent Blue
  static const Color navyPrimary = Color(0xFF0F172A); // Website Primary Deep Navy
  static const Color accentGold = Color(0xFFF59E0B); // Website Saffron Gold
  static const Color lightBlueBg = Color(0xFFF1F3F6); // Soft neutral tint for inner panels
  static const Color warmIvoryBg = Color(0xFFF5F6F8); // App canvas: neutral light grey so white cards stand out without borders
  static const Color pureWhite = Color(0xFFFFFFFF); // Website --card-bg & --header-bg (Light)
  static const Color surfaceWhite = Color(0xFFF1F3F6);

  // Text Colors (matching Website globals.css)
  static const Color textDarkPrimary = Color(0xFF090E1A); // Website --text-primary (Light)
  static const Color textDarkSecondary = Color(0xFF1E293B); // Website --text-secondary (Light)
  static const Color textLightPrimary = Color(0xFFFFFFFF); // Website --text-primary (Dark)
  static const Color textLightSecondary = Color(0xFFE2E8F0); // Website --text-secondary (Dark)
  static const Color textLightMuted = Color(0xFFCBD5E1); // Website --text-muted (Dark)
  static const Color textMuted = Color(0xFF64748B); // Clean minimal: real muted tone for hierarchy
  static const Color borderLight = Color(0xFFECEEF2); // Faint hairline: cards separate by tone, not outlines
  static const Color borderDark = Color(0x14FFFFFF); // Website --card-border (Dark: rgba(255,255,255,0.12))

  // System Status
  static const Color success = Color(0xFF10B981);
  static const Color error = Color(0xFFEF4444);
  static const Color warning = Color(0xFFF59E0B);

  // Static compatibility aliases — Website Dark Palette (#070B16 bg / #0F172A card)
  static const Color amber = primaryBlue;
  static const Color darkBg = Color(0xFF070B16); // Website --bg-color (Dark)
  static const Color bgDark = Color(0xFF070B16);
  static const Color darkAccentBg = Color(0xFF0F1627); // Website --bg-color-accent (Dark)
  static const Color darkCardBg = Color(0xFF0F172A); // Website --card-bg (Dark)
  static const Color bgCard = pureWhite;
  static const Color bgCardLight = lightBlueBg;
  static const Color textPrimaryCol = textDarkPrimary;
  static const Color textSecondary = textDarkSecondary;
  static const Color textSecondaryCol = textDarkSecondary;
  static const Color textMutedColor = textMuted;
  static const Color borderColor = borderLight;

  // Context-aware getters matching Website CSS variables
  static Color bgOf(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark ? darkBg : warmIvoryBg;

  static Color cardBgOf(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark ? darkCardBg : pureWhite;

  static Color cardBgLightOf(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark ? darkAccentBg : lightBlueBg;

  static Color textPrimaryOf(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark ? textLightPrimary : textDarkPrimary;

  static Color textSecondaryOf(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark ? textLightSecondary : textDarkSecondary;

  static Color textMutedOf(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark ? textLightMuted : textMuted;

  static Color primaryOf(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark ? const Color(0xFF38BDF8) : primaryBlue;

  static Color borderOf(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark ? borderDark : borderLight;

  // Card surfaces. Cards stay solid (glass is kept for overlays: header, dock, sheets,
  // hero panels). Depth comes from a soft ambient shadow, not heavy outlines (rule 5).
  static BoxDecoration glassDecoration(
    BuildContext context, {
    double radius = AppRadius.card,
    bool isSelected = false,
    Color? customBorderColor,
  }) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return BoxDecoration(
      color: cardBgOf(context),
      borderRadius: BorderRadius.circular(radius),
      border: Border.all(
        color: customBorderColor ?? (isSelected ? primaryOf(context) : (isDark ? borderDark : borderLight)),
        width: isSelected ? 1.5 : 1.0,
      ),
      boxShadow: AppGlow.soft(context),
    );
  }

  static BoxDecoration iOSCardDecoration(
    BuildContext context, {
    double radius = AppRadius.card,
    bool showBorder = true,
  }) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return BoxDecoration(
      color: cardBgOf(context),
      borderRadius: BorderRadius.circular(radius),
      border: showBorder
          ? Border.all(color: isDark ? borderDark : borderLight, width: 1)
          : null,
      boxShadow: AppGlow.soft(context),
    );
  }

  // Global Warm Ivory (#FFFBF2) & Royal Blue Light Theme (matching Website globals.css)
  static ThemeData get lightTheme {
    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.light,
      scaffoldBackgroundColor: warmIvoryBg,
      colorScheme: const ColorScheme.light(
        primary: primaryBlue,
        secondary: secondaryBlue,
        surface: pureWhite,
        onSurface: textDarkPrimary,
        onPrimary: pureWhite,
        error: error,
      ),
      textTheme: _buildTextTheme(ThemeData.light(), textDarkPrimary, textDarkSecondary, textMuted),
      cardTheme: CardThemeData(
        color: pureWhite,
        elevation: 0,
        shadowColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.card),
          side: const BorderSide(color: borderLight, width: 1),
        ),
        margin: EdgeInsets.zero,
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: pureWhite,
        foregroundColor: primaryBlue,
        elevation: 0,
        centerTitle: false,
        titleTextStyle: fontHeading(fontSize: AppFontSize.title, fontWeight: FontWeight.w800, color: primaryBlue),
        toolbarHeight: 64,
        surfaceTintColor: Colors.transparent,
        iconTheme: const IconThemeData(color: primaryBlue),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: pureWhite,
        indicatorColor: primaryBlue.withValues(alpha: 0.1),
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          return fontOutfit(
            fontSize: AppFontSize.caption,
            fontWeight: states.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500,
            color: states.contains(WidgetState.selected) ? primaryBlue : textMuted,
          );
        }),
        iconTheme: WidgetStateProperty.resolveWith((states) {
          return IconThemeData(
            color: states.contains(WidgetState.selected) ? primaryBlue : textMuted,
            size: 24,
          );
        }),
        height: 64,
        elevation: 0,
        surfaceTintColor: Colors.transparent,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: pureWhite,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: const BorderSide(color: borderLight)),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: const BorderSide(color: borderLight)),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: const BorderSide(color: primaryBlue, width: 2)),
        errorBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: const BorderSide(color: error)),
        hintStyle: fontOutfit(fontSize: AppFontSize.body, color: textMuted),
        labelStyle: fontOutfit(fontSize: AppFontSize.body, color: textDarkSecondary),
        contentPadding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.md),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: primaryBlue,
          foregroundColor: pureWhite,
          elevation: 0,
          shadowColor: Colors.transparent,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.xl, vertical: AppSpacing.md),
          textStyle: fontOutfit(fontSize: AppFontSize.body, fontWeight: FontWeight.w700),
        ),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: pureWhite,
        selectedColor: primaryBlue.withValues(alpha: 0.10),
        labelStyle: fontOutfit(fontSize: AppFontSize.caption, fontWeight: FontWeight.w600, color: primaryBlue),
        side: const BorderSide(color: borderLight),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.sm)),
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.xs),
      ),
      dividerTheme: const DividerThemeData(color: borderLight, thickness: 1),
      pageTransitionsTheme: const PageTransitionsTheme(
        builders: {
          TargetPlatform.android: CupertinoPageTransitionsBuilder(),
          TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
          TargetPlatform.windows: CupertinoPageTransitionsBuilder(),
          TargetPlatform.macOS: CupertinoPageTransitionsBuilder(),
          TargetPlatform.linux: CupertinoPageTransitionsBuilder(),
        },
      ),
    );
  }

  // Dark Theme matching Website Midnight Blue/Black (#070B16 bg & #0F172A card)
  static ThemeData get darkTheme {
    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      scaffoldBackgroundColor: darkBg,
      colorScheme: const ColorScheme.dark(
        primary: Color(0xFF38BDF8),
        secondary: Color(0xFF60A5FA),
        surface: darkCardBg,
        onSurface: textLightPrimary,
        onPrimary: darkBg,
        error: error,
      ),
      textTheme: _buildTextTheme(ThemeData.dark(), textLightPrimary, textLightSecondary, textLightMuted),
      cardTheme: CardThemeData(
        color: darkCardBg,
        elevation: 0,
        shadowColor: Colors.black.withValues(alpha: 0.6),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppRadius.card),
          side: const BorderSide(color: borderDark, width: 1),
        ),
        margin: EdgeInsets.zero,
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: Colors.black,
        foregroundColor: textLightPrimary,
        elevation: 0,
        centerTitle: false,
        titleTextStyle: fontHeading(fontSize: AppFontSize.title, fontWeight: FontWeight.w800, color: textLightPrimary),
        toolbarHeight: 64,
        surfaceTintColor: Colors.transparent,
        iconTheme: const IconThemeData(color: textLightPrimary),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: darkCardBg,
        indicatorColor: const Color(0xFF38BDF8).withValues(alpha: 0.16),
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          return fontOutfit(
            fontSize: AppFontSize.caption,
            fontWeight: states.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500,
            color: states.contains(WidgetState.selected) ? const Color(0xFF38BDF8) : const Color(0xFF64748B),
          );
        }),
        iconTheme: WidgetStateProperty.resolveWith((states) {
          return IconThemeData(
            color: states.contains(WidgetState.selected) ? const Color(0xFF38BDF8) : const Color(0xFF64748B),
            size: 24,
          );
        }),
        height: 64,
        elevation: 0,
        surfaceTintColor: Colors.transparent,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: darkCardBg,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: const BorderSide(color: borderDark)),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: const BorderSide(color: borderDark)),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: const BorderSide(color: Color(0xFF38BDF8), width: 1.8)),
        errorBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: const BorderSide(color: error)),
        hintStyle: fontOutfit(fontSize: AppFontSize.body, color: textLightMuted),
        labelStyle: fontOutfit(fontSize: AppFontSize.body, color: textLightSecondary),
        contentPadding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.md),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: const Color(0xFF2563EB),
          foregroundColor: pureWhite,
          elevation: 2,
          shadowColor: const Color(0xFF2563EB).withValues(alpha: 0.3),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.xl, vertical: AppSpacing.md),
          textStyle: fontOutfit(fontSize: AppFontSize.body, fontWeight: FontWeight.w700),
        ),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: const Color(0xFF1E293B),
        selectedColor: const Color(0xFF60A5FA).withValues(alpha: 0.25),
        labelStyle: fontOutfit(fontSize: AppFontSize.caption, fontWeight: FontWeight.w600, color: pureWhite),
        side: const BorderSide(color: borderDark),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.sm)),
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.xs),
      ),
      dividerTheme: const DividerThemeData(color: borderDark, thickness: 1),
      pageTransitionsTheme: const PageTransitionsTheme(
        builders: {
          TargetPlatform.android: CupertinoPageTransitionsBuilder(),
          TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
          TargetPlatform.windows: CupertinoPageTransitionsBuilder(),
          TargetPlatform.macOS: CupertinoPageTransitionsBuilder(),
          TargetPlatform.linux: CupertinoPageTransitionsBuilder(),
        },
      ),
    );
  }
}

class AppColors {
  static const Color primaryBlue = AppTheme.primaryBlue;
  static const Color secondaryBlue = AppTheme.secondaryBlue;
  static const Color lightBlueBackground = AppTheme.lightBlueBg;
  static const Color textPrimary = AppTheme.textDarkPrimary;
  static const Color textSecondary = AppTheme.textDarkSecondary;
  static const Color textMuted = AppTheme.textMuted;
  static const Color border = AppTheme.borderLight;
  static const Color success = AppTheme.success;
  static const Color error = AppTheme.error;

  static Color primaryOf(BuildContext context) => AppTheme.primaryOf(context);
  static Color textPrimaryOf(BuildContext context) => AppTheme.textPrimaryOf(context);
  static Color textSecondaryOf(BuildContext context) => AppTheme.textSecondaryOf(context);
  static Color textMutedOf(BuildContext context) => AppTheme.textMutedOf(context);
  static Color bgOf(BuildContext context) => AppTheme.bgOf(context);
  static Color cardBgOf(BuildContext context) => AppTheme.cardBgOf(context);
  static Color borderOf(BuildContext context) => AppTheme.borderOf(context);
}


/// Rule 2: the 8-point grid. Every padding, margin, gap and size is a multiple of 4.
/// Prefer these names; a raw number is allowed only if it is a multiple of 4.
class AppSpacing {
  static const double xs = 4;
  static const double sm = 8;
  static const double md = 12;
  static const double lg = 16;
  static const double xl = 24;
  static const double xxl = 32;
  static const double xxxl = 48;
  static const double screen = 16; // horizontal page padding
  static const double section = 32; // gap between the main blocks of a screen
}

/// Corner radius scale (also on the 4-pt grid).
class AppRadius {
  static const double sm = 8; // chips, badges, thumbnails
  static const double md = 12; // inputs, buttons, inner boxes
  static const double card = 16; // every card
  static const double lg = 16;
  static const double sheet = 24; // bottom sheets, dialogs, hero panels
  static const double xl = 24;
  static const double pill = 999;
}

/// Fixed component sizes so boxes look the same on every screen.
class AppSize {
  static const double iconBoxSm = 32; // inline / small rows
  static const double iconBox = 40; // list rows
  static const double iconBoxLg = 48; // grid tiles, headers
  static const double button = 48; // full-width primary buttons
  static const double buttonSm = 36; // compact buttons
}

/// Rule 3: the only four font sizes in the app. Hierarchy inside a size comes from
/// weight and colour, never from a fifth size.
class AppFontSize {
  static const double display = 24; // the one main thing on a screen
  static const double title = 16; // section and card headings, header bar
  static const double body = 14; // reading text, buttons, list rows
  static const double caption = 12; // meta, badges, labels, nav
}

/// Text roles, all on the four sizes. Colour is applied by the caller (or the theme)
/// so these work in light and dark.
class AppText {
  static TextStyle get display => AppTheme.fontHeading(fontSize: AppFontSize.display, fontWeight: FontWeight.w800, letterSpacing: -0.6, height: 1.2);
  static TextStyle get title => AppTheme.fontHeading(fontSize: AppFontSize.display, fontWeight: FontWeight.w700, letterSpacing: -0.5, height: 1.2);
  static TextStyle get headerTitle => AppTheme.fontHeading(fontSize: AppFontSize.title, fontWeight: FontWeight.w700, letterSpacing: -0.3);
  static TextStyle get sectionTitle => AppTheme.fontHeading(fontSize: AppFontSize.title, fontWeight: FontWeight.w700, letterSpacing: -0.2);
  static TextStyle get cardTitle => AppTheme.fontHeading(fontSize: AppFontSize.body, fontWeight: FontWeight.w700, height: 1.3);
  static const TextStyle body = TextStyle(fontSize: AppFontSize.body, fontWeight: FontWeight.w400, height: 1.5);
  static const TextStyle caption = TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w500, height: 1.35);
  static const TextStyle label = TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w700, letterSpacing: 0.4);
  static TextStyle get price => AppTheme.fontHeading(fontSize: AppFontSize.title, fontWeight: FontWeight.w800, letterSpacing: -0.2);
}

/// Rule 4: layered glass. Translucent, blurred surfaces that float over content.
/// Use only for things that sit on top of something: the header bar, the dock,
/// sheets, and a hero panel over a gradient. Never for every card in a list.
class AppGlass {
  static const double blur = 24;

  static Color fillOf(BuildContext context, {bool strong = false}) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    if (isDark) return const Color(0xFF111A2E).withValues(alpha: strong ? 0.86 : 0.64);
    return Colors.white.withValues(alpha: strong ? 0.90 : 0.68);
  }

  static BoxDecoration decoration(BuildContext context, {double radius = AppRadius.card, bool strong = false}) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return BoxDecoration(
      color: fillOf(context, strong: strong),
      borderRadius: BorderRadius.circular(radius),
      border: Border.all(
        color: isDark ? Colors.white.withValues(alpha: 0.12) : Colors.white.withValues(alpha: 0.80),
        width: 1,
      ),
      boxShadow: AppGlow.soft(context),
    );
  }

  /// Glass on a dark or coloured hero (white tint, works in both themes).
  static BoxDecoration onColor({double radius = AppRadius.md}) => BoxDecoration(
        color: Colors.white.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(radius),
        border: Border.all(color: Colors.white.withValues(alpha: 0.20), width: 1),
      );
}

/// A blurred glass panel. Wrap overlays in this, not list items.
class GlassSurface extends StatelessWidget {
  final Widget child;
  final double radius;
  final EdgeInsetsGeometry? padding;
  final bool strong;

  const GlassSurface({super.key, required this.child, this.radius = AppRadius.card, this.padding, this.strong = false});

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(radius),
      child: BackdropFilter(
        filter: ui.ImageFilter.blur(sigmaX: AppGlass.blur, sigmaY: AppGlass.blur),
        child: Container(
          padding: padding,
          decoration: AppGlass.decoration(context, radius: radius, strong: strong),
          child: child,
        ),
      ),
    );
  }
}

/// Rule 5: ambient light. Soft shadows and gentle coloured glows give depth.
class AppGlow {
  /// The one card shadow: wide, faint and low, like light from above.
  static List<BoxShadow> soft(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return isDark
        ? [BoxShadow(color: Colors.black.withValues(alpha: 0.32), blurRadius: 24, offset: const Offset(0, 8))]
        : [
            BoxShadow(color: const Color(0xFF0F172A).withValues(alpha: 0.05), blurRadius: 24, offset: const Offset(0, 8)),
            BoxShadow(color: const Color(0xFF0F172A).withValues(alpha: 0.03), blurRadius: 4, offset: const Offset(0, 1)),
          ];
  }

  /// A coloured halo under the one main element of a screen (hero, primary button).
  static List<BoxShadow> accent(BuildContext context, Color color) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return [BoxShadow(color: color.withValues(alpha: isDark ? 0.40 : 0.28), blurRadius: 32, offset: const Offset(0, 12))];
  }

  /// Hero gradient (navy to royal blue) used behind the main panel of a screen.
  static const LinearGradient hero = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [Color(0xFF0F172A), Color(0xFF1E3A8A), Color(0xFF2563EB)],
    stops: [0, 0.6, 1],
  );
}

/// Ambient background: the page colour with two very soft light pools (blue at the
/// top, gold low on the other side). Put it behind the content of a main screen.
class AmbientBackground extends StatelessWidget {
  final Widget child;
  const AmbientBackground({super.key, required this.child});

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final blue = isDark ? const Color(0xFF2563EB).withValues(alpha: 0.20) : const Color(0xFF2563EB).withValues(alpha: 0.08);
    final gold = isDark ? const Color(0xFFF59E0B).withValues(alpha: 0.08) : const Color(0xFFF59E0B).withValues(alpha: 0.07);
    return DecoratedBox(
      decoration: BoxDecoration(color: AppTheme.bgOf(context)),
      child: Stack(
        children: [
          Positioned.fill(
            child: IgnorePointer(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: RadialGradient(center: const Alignment(-0.9, -1.0), radius: 1.1, colors: [blue, blue.withValues(alpha: 0)]),
                ),
              ),
            ),
          ),
          Positioned.fill(
            child: IgnorePointer(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: RadialGradient(center: const Alignment(1.0, 0.4), radius: 0.9, colors: [gold, gold.withValues(alpha: 0)]),
                ),
              ),
            ),
          ),
          child,
        ],
      ),
    );
  }
}
