import '../../widgets/app_header.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:cached_network_image/cached_network_image.dart';
import '../../providers/content_providers.dart';
import '../../core/theme/app_theme.dart';
import '../../widgets/loading_shimmer.dart';
import '../../widgets/empty_state.dart';

class AchieversScreen extends ConsumerWidget {
  const AchieversScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final resultsAsync = ref.watch(resultsProvider);

    return Scaffold(
      appBar: const AppHeader(title: 'Our Achievers'),
      body: resultsAsync.when(
        data: (results) => results.isEmpty
            ? const EmptyState(icon: Icons.emoji_events_outlined, title: 'Results coming soon', message: "Our toppers' stories will appear here soon.")
            : GridView.builder(
          padding: const EdgeInsets.all(AppSpacing.lg),
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 2,
            mainAxisSpacing: 12,
            crossAxisSpacing: 12,
            childAspectRatio: 0.85,
          ),
          itemCount: results.length,
          itemBuilder: (_, i) {
            final r = results[i];
            return Container(
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [Color(0xFF1E293B), Color(0xFF0F172A)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(AppRadius.card),
                border: Border.all(color: AppTheme.borderColor),
              ),
              child: Column(
                children: [
                  const SizedBox(height: AppSpacing.lg),
                  Stack(
                    children: [
                      CircleAvatar(
                        radius: 36,
                        backgroundColor: AppTheme.bgCardLight,
                        backgroundImage: r.resolvedPhoto.isNotEmpty
                            ? CachedNetworkImageProvider(r.resolvedPhoto)
                            : null,
                        child: r.resolvedPhoto.isEmpty
                            ? Text(r.name[0].toUpperCase(),
                                style: AppText.title.copyWith(color: AppTheme.amber))
                            : null,
                      ),
                      if (r.rank != null)
                        Positioned(
                          bottom: 0, right: 0,
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.xs, vertical: AppSpacing.xs),
                            decoration: BoxDecoration(
                              color: AppTheme.amber,
                              borderRadius: BorderRadius.circular(AppRadius.sm),
                            ),
                            child: Text('Rank ${r.rank}',
                              style: const TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w900, color: AppTheme.bgDark),
                            ),
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.md),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md),
                    child: Column(
                      children: [
                        Text(r.name, textAlign: TextAlign.center,
                          style: const TextStyle(fontSize: AppFontSize.body, fontWeight: FontWeight.w800, color: Colors.white),
                          maxLines: 2, overflow: TextOverflow.ellipsis,
                        ),
                        if (r.exam != null) ...[
                          const SizedBox(height: AppSpacing.xs),
                          Text(r.exam!, textAlign: TextAlign.center,
                            style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.amber, fontWeight: FontWeight.w600),
                          ),
                        ],
                        if (r.service != null) ...[
                          const SizedBox(height: AppSpacing.xs),
                          Text(r.service!, textAlign: TextAlign.center,
                            style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted),
                          ),
                        ],
                        if (r.year != null) ...[
                          const SizedBox(height: AppSpacing.xs),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                            decoration: BoxDecoration(
                              color: AppTheme.amber.withValues(alpha: 0.08),
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: Text('Batch ${r.year}',
                              style: const TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w700, color: AppTheme.amber),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            );
          },
        ),
        loading: () => const LoadingGrid(childAspectRatio: 0.85),
        error: (e, _) => Center(child: Text('Error: $e', style: const TextStyle(color: AppTheme.error))),
      ),
    );
  }
}
