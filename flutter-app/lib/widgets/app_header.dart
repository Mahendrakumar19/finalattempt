import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../core/theme/app_theme.dart';
import 'top_header_actions.dart';

/// The one header every inner screen uses: back, title, compact actions (bell + avatar).
/// Back always works, even when the screen was opened from a deep link with nothing to pop.
class AppHeader extends StatelessWidget implements PreferredSizeWidget {
  final String title;
  final List<Widget>? actions;
  final bool showActions;
  final bool showBack;
  final PreferredSizeWidget? bottom;

  const AppHeader({
    super.key,
    required this.title,
    this.actions,
    this.showActions = true,
    this.showBack = true,
    this.bottom,
  });

  @override
  Size get preferredSize => Size.fromHeight(kToolbarHeight + (bottom?.preferredSize.height ?? 0));

  @override
  Widget build(BuildContext context) {
    return AppBar(
      automaticallyImplyLeading: false,
      titleSpacing: showBack ? 0 : AppSpacing.lg,
      leadingWidth: showBack ? 48 : null,
      leading: showBack
          ? IconButton(
              tooltip: 'Back',
              icon: const Icon(Icons.arrow_back_ios_new_rounded, size: 20),
              onPressed: () => context.canPop() ? context.pop() : context.go('/'),
            )
          : null,
      title: Text(
        title,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: AppText.headerTitle.copyWith(color: AppTheme.textPrimaryOf(context)),
      ),
      actions: [
        ...?actions,
        if (showActions) const TopHeaderActions(compact: true),
        const SizedBox(width: AppSpacing.sm),
      ],
      bottom: bottom,
    );
  }
}
