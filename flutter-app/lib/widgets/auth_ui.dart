import 'package:flutter/material.dart';
import '../core/theme/app_theme.dart';

/// Shared look for the login and register screens.

Color authAccent(bool isDark) =>
    isDark ? const Color(0xFF93B4FF) : AppTheme.primaryBlue;

InputDecoration authFieldDecoration({
  required bool isDark,
  required String label,
  String? hint,
  required IconData icon,
  Widget? suffix,
  String? prefixText,
}) {
  final accent = authAccent(isDark);
  OutlineInputBorder border(Color c, [double w = 1]) => OutlineInputBorder(
        borderRadius: BorderRadius.circular(AppRadius.md),
        borderSide: BorderSide(color: c, width: w),
      );
  return InputDecoration(
    labelText: label,
    hintText: hint,
    hintStyle: TextStyle(
        color: isDark ? Colors.white38 : const Color(0xFF94A3B8), fontSize: AppFontSize.body),
    labelStyle: TextStyle(
        color: isDark ? Colors.white60 : const Color(0xFF64748B), fontSize: AppFontSize.body),
    floatingLabelStyle: TextStyle(color: accent, fontWeight: FontWeight.w600),
    prefixText: prefixText,
    prefixStyle: TextStyle(
        color: isDark ? Colors.white : AppTheme.navyPrimary,
        fontSize: AppFontSize.body,
        fontWeight: FontWeight.w600),
    filled: true,
    fillColor: isDark ? const Color(0xFF0B1220) : const Color(0xFFF5F6F8),
    prefixIcon: Icon(icon,
        size: 20, color: isDark ? Colors.white54 : const Color(0xFF64748B)),
    suffixIcon: suffix,
    contentPadding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.lg),
    enabledBorder: border(isDark ? AppTheme.borderDark : const Color(0xFFE2E5EA)),
    focusedBorder: border(accent, 1.6),
    errorBorder: border(AppTheme.error),
    focusedErrorBorder: border(AppTheme.error, 1.6),
  );
}

class AuthHeroChip extends StatelessWidget {
  const AuthHeroChip({super.key, required this.icon, required this.label});
  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.sm),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(AppRadius.pill),
        border: Border.all(color: Colors.white.withValues(alpha: 0.18)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: Colors.white),
          const SizedBox(width: AppSpacing.sm),
          Text(label,
              style: const TextStyle(
                  color: Colors.white, fontSize: AppFontSize.caption, fontWeight: FontWeight.w600)),
        ],
      ),
    );
  }
}

/// White (or dark) card that holds the form and overlaps the blue hero.
class AuthFormCard extends StatelessWidget {
  const AuthFormCard({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.fromLTRB(20, AppSpacing.xl, 20, 20),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF111827) : Colors.white,
        borderRadius: BorderRadius.circular(AppRadius.xl),
        border: Border.all(color: isDark ? AppTheme.borderDark : AppTheme.borderLight),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: isDark ? 0.0 : 0.06),
            blurRadius: 24,
            offset: const Offset(0, 10),
          ),
        ],
      ),
      child: child,
    );
  }
}

/// Logo inside a soft rounded tile, readable on the blue hero in both themes.
class AuthLogoTile extends StatelessWidget {
  const AuthLogoTile({super.key, required this.logo});
  final Widget logo;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: isDark ? Colors.white.withValues(alpha: 0.10) : Colors.white,
        border: isDark
            ? Border.all(color: Colors.white.withValues(alpha: 0.18))
            : null,
        borderRadius: BorderRadius.circular(AppRadius.lg),
      ),
      child: logo,
    );
  }
}

const authHeroGradient = BoxDecoration(
  gradient: LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [Color(0xFF1E3A8A), Color(0xFF0F172A)],
  ),
  borderRadius: BorderRadius.vertical(bottom: Radius.circular(32)),
);
