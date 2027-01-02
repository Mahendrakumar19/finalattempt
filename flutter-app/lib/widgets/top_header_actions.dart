import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../providers/auth_provider.dart';
import '../providers/theme_provider.dart';
import '../core/theme/app_theme.dart';
import '../providers/notifications_provider.dart';
import 'notifications_modal.dart';

/// Opens the English / Hindi picker from anywhere (Explore > Preferences).
void showLanguageSelector(BuildContext context, WidgetRef ref) =>
    const TopHeaderActions()._showLanguageSelector(context, ref, ref.read(appLanguageProvider));

class TopHeaderActions extends ConsumerWidget {
  /// Compact = bell + avatar only (for inner screens). Theme and language live on Home.
  final bool compact;
  /// Hide the avatar on screens that are already the student's own area.
  final bool showAvatar;
  const TopHeaderActions({super.key, this.compact = false, this.showAvatar = true});

  void _showLanguageSelector(BuildContext context, WidgetRef ref, String currentLang) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    showModalBottomSheet(
      context: context,
      useRootNavigator: true,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (context) {
        return SafeArea(
          child: Container(
            padding: const EdgeInsets.fromLTRB(AppSpacing.xl, 20, AppSpacing.xl, 28),
            decoration: BoxDecoration(
              color: AppTheme.cardBgOf(context),
              borderRadius: const BorderRadius.vertical(top: Radius.circular(32)),
              border: Border.all(
                color: isDark ? Colors.white.withValues(alpha: 0.12) : Colors.black.withValues(alpha: 0.08),
              ),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: isDark ? Colors.white30 : Colors.grey.shade400,
                      borderRadius: BorderRadius.circular(4),
                    ),
                  ),
                ),
                const SizedBox(height: 20),
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(AppSpacing.sm),
                      decoration: BoxDecoration(
                        color: AppTheme.primaryBlue.withValues(alpha: 0.12),
                        shape: BoxShape.circle,
                      ),
                      child: Icon(Icons.language_rounded, color: AppTheme.primaryOf(context), size: 20),
                    ),
                    const SizedBox(width: AppSpacing.md),
                    Text(
                      'Select Application Language',
                      style: AppText.sectionTitle.copyWith(
                        color: AppTheme.textPrimaryOf(context),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: AppSpacing.sm),
                Text(
                  'Choose your preferred language for study materials and interface.',
                  style: TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMutedOf(context)),
                ),
                const SizedBox(height: 20),

                // English Option
                _LanguageOptionTile(
                  title: 'English',
                  subtitle: 'Default language (English medium)',
                  code: 'en',
                  isSelected: currentLang == 'en',
                  onTap: () {
                    ref.read(appLanguageProvider.notifier).setLanguage('en');
                    Navigator.of(context).pop();
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('Language set to English'), duration: Duration(seconds: 1)),
                    );
                  },
                ),
                const SizedBox(height: AppSpacing.md),

                // Hindi Option
                _LanguageOptionTile(
                  title: 'हिंदी (Hindi)',
                  subtitle: 'हिंदी माध्यम (Hindi medium)',
                  code: 'hi',
                  isSelected: currentLang == 'hi',
                  onTap: () {
                    ref.read(appLanguageProvider.notifier).setLanguage('hi');
                    Navigator.of(context).pop();
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('भाषा हिंदी में बदली गई (Language set to Hindi)'), duration: Duration(seconds: 1)),
                    );
                  },
                ),
                const SizedBox(height: AppSpacing.lg),
              ],
            ),
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final authState = ref.watch(authStateProvider);
    final currentLang = ref.watch(appLanguageProvider);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    final userName = (authState.userName != null && authState.userName!.isNotEmpty)
        ? authState.userName!.split(' ').first
        : 'User';

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        // 1. Dark/Light Theme Toggle Button
        if (!compact) IconButton(
          tooltip: isDark ? 'Switch to Light Theme' : 'Switch to Dark Theme',
          icon: AnimatedSwitcher(
            duration: const Duration(milliseconds: 220),
            transitionBuilder: (child, anim) => ScaleTransition(scale: anim, child: child),
            child: Container(
              padding: const EdgeInsets.all(AppSpacing.sm),
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: isDark
                    ? const Color(0xFFF59E0B).withValues(alpha: 0.15)
                    : AppTheme.primaryBlue.withValues(alpha: 0.10),
              ),
              child: Icon(
                isDark ? Icons.light_mode_rounded : Icons.dark_mode_rounded,
                key: ValueKey(isDark),
                color: isDark ? const Color(0xFFF59E0B) : AppTheme.primaryBlue,
                size: 18,
              ),
            ),
          ),
          onPressed: () {
            ref.read(themeModeProvider.notifier).toggleTheme();
          },
        ),

        const SizedBox(width: AppSpacing.xs),

        // 2. Notifications & Alerts Bell with Unread Badge
        Consumer(
          builder: (context, ref, _) {
            final unreadCount = ref.watch(unreadNotificationsCountProvider);
            return Stack(
              clipBehavior: Clip.none,
              children: [
                IconButton(
                  tooltip: 'Announcements & Alerts',
                  icon: Container(
                    padding: const EdgeInsets.all(AppSpacing.sm),
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: isDark
                          ? Colors.white.withValues(alpha: 0.08)
                          : AppTheme.primaryBlue.withValues(alpha: 0.08),
                    ),
                    child: Icon(
                      unreadCount > 0 ? Icons.notifications_active_rounded : Icons.notifications_none_rounded,
                      color: unreadCount > 0 ? const Color(0xFFF59E0B) : (isDark ? Colors.white : AppTheme.primaryBlue),
                      size: 18,
                    ),
                  ),
                  onPressed: () {
                    NotificationsModal.show(context);
                  },
                ),
                if (unreadCount > 0)
                  Positioned(
                    top: 6,
                    right: 6,
                    child: Container(
                      padding: const EdgeInsets.all(AppSpacing.xs),
                      decoration: const BoxDecoration(
                        color: Color(0xFFEF4444),
                        shape: BoxShape.circle,
                      ),
                      constraints: const BoxConstraints(minWidth: 16, minHeight: 16),
                      child: Center(
                        child: Text(
                          unreadCount > 9 ? '9+' : '$unreadCount',
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: AppFontSize.caption,
                            fontWeight: FontWeight.w900,
                            height: 1,
                          ),
                        ),
                      ),
                    ),
                  ),
              ],
            );
          },
        ),

        const SizedBox(width: AppSpacing.xs),

        // 2. Language Change Button
        if (!compact) InkWell(
          onTap: () => _showLanguageSelector(context, ref, currentLang),
          borderRadius: BorderRadius.circular(AppRadius.sheet),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.sm),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: isDark
                    ? [const Color(0xFF1E293B), const Color(0xFF0F172A)]
                    : [const Color(0xFFEFF6FF), const Color(0xFFDBEAFE)],
              ),
              borderRadius: BorderRadius.circular(AppRadius.sheet),
              border: Border.all(
                color: AppTheme.primaryBlue.withValues(alpha: isDark ? 0.3 : 0.25),
                width: 1,
              ),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.language_rounded, color: AppTheme.primaryOf(context), size: 14),
                const SizedBox(width: AppSpacing.xs),
                Text(
                  currentLang == 'hi' ? 'हिंदी' : 'EN',
                  style: TextStyle(
                    fontSize: AppFontSize.caption,
                    fontWeight: FontWeight.w800,
                    color: AppTheme.primaryOf(context),
                    letterSpacing: 0.3,
                  ),
                ),
              ],
            ),
          ),
        ),

        const SizedBox(width: AppSpacing.sm),

        // 3. User Account Button (Directly opens Student Dashboard)
        if (authState.isLoggedIn && showAvatar)
          GestureDetector(
            onTap: () {
              context.push('/student/dashboard');
            },
            child: Container(
              padding: const EdgeInsets.all(AppSpacing.xs),
              decoration: const BoxDecoration(
                shape: BoxShape.circle,
                gradient: LinearGradient(
                  colors: [AppTheme.primaryBlue, Color(0xFF3B82F6), Color(0xFF06B6D4)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
              ),
              child: CircleAvatar(
                radius: 16,
                backgroundColor: isDark ? const Color(0xFF0F172A) : Colors.white,
                child: Text(
                  userName.isNotEmpty ? userName[0].toUpperCase() : 'U',
                  style: TextStyle(
                    color: AppTheme.primaryOf(context),
                    fontWeight: FontWeight.w900,
                    fontSize: AppFontSize.body,
                  ),
                ),
              ),
            ),
          )
        else if (!authState.isLoggedIn)
          ElevatedButton.icon(
            onPressed: () => context.push('/login'),
            icon: const Icon(Icons.login_rounded, size: 14),
            label: const Text('Sign In'),
            style: ElevatedButton.styleFrom(
              backgroundColor: AppTheme.primaryBlue,
              foregroundColor: Colors.white,
              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.sm),
              minimumSize: Size.zero,
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.sheet)),
              textStyle: const TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.bold),
            ),
          ),
      ],
    );
  }
}

class _LanguageOptionTile extends StatelessWidget {
  final String title;
  final String subtitle;
  final String code;
  final bool isSelected;
  final VoidCallback onTap;

  const _LanguageOptionTile({
    required this.title,
    required this.subtitle,
    required this.code,
    required this.isSelected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(AppRadius.md),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.md),
        decoration: BoxDecoration(
          color: isSelected
              ? AppTheme.primaryBlue.withValues(alpha: isDark ? 0.18 : 0.10)
              : (isDark ? Colors.white.withValues(alpha: 0.04) : Colors.black.withValues(alpha: 0.02)),
          borderRadius: BorderRadius.circular(AppRadius.md),
          border: Border.all(
            color: isSelected
                ? AppTheme.primaryBlue
                : AppTheme.borderOf(context).withValues(alpha: 0.5),
            width: 1,
          ),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: AppText.cardTitle.copyWith(
                    color: isSelected ? AppTheme.primaryBlue : AppTheme.textPrimaryOf(context),
                  ),
                ),
                Text(
                  subtitle,
                  style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted),
                ),
              ],
            ),
            if (isSelected)
              Icon(Icons.check_circle_rounded, color: AppTheme.primaryOf(context), size: 20),
          ],
        ),
      ),
    );
  }
}
