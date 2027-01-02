import '../../widgets/app_header.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:cached_network_image/cached_network_image.dart';
import '../../providers/content_providers.dart';
import '../../core/theme/app_theme.dart';
import '../../widgets/loading_shimmer.dart';
import '../../widgets/empty_state.dart';

class FacultyScreen extends ConsumerWidget {
  const FacultyScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final facultyAsync = ref.watch(facultyProvider);

    return Scaffold(
      appBar: const AppHeader(title: 'Our Faculty'),
      body: facultyAsync.when(
        data: (faculty) => faculty.isEmpty
            ? const EmptyState(icon: Icons.school_outlined, title: 'Faculty profiles coming soon', message: "We're adding our mentors here. Check back shortly.")
            : GridView.builder(
          padding: const EdgeInsets.all(AppSpacing.lg),
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 2,
            mainAxisSpacing: 12,
            crossAxisSpacing: 12,
            childAspectRatio: 0.82,
          ),
          itemCount: faculty.length,
          itemBuilder: (_, i) {
            final f = faculty[i];
            return Container(
              decoration: BoxDecoration(
                color: AppTheme.bgCard,
                borderRadius: BorderRadius.circular(AppRadius.card),
                border: Border.all(color: AppTheme.borderColor),
              ),
              child: Column(
                children: [
                  const SizedBox(height: AppSpacing.lg),
                  CircleAvatar(
                    radius: 40,
                    backgroundColor: AppTheme.bgCardLight,
                    backgroundImage: f.resolvedAvatar.isNotEmpty
                        ? CachedNetworkImageProvider(f.resolvedAvatar)
                        : null,
                    child: f.resolvedAvatar.isEmpty
                        ? Text(f.name[0].toUpperCase(),
                            style: AppText.title.copyWith(color: AppTheme.amber))
                        : null,
                  ),
                  const SizedBox(height: AppSpacing.md),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md),
                    child: Column(
                      children: [
                        Text(f.name, textAlign: TextAlign.center,
                          style: const TextStyle(fontSize: AppFontSize.body, fontWeight: FontWeight.w800, color: AppTheme.textPrimaryCol),
                          maxLines: 2, overflow: TextOverflow.ellipsis,
                        ),
                        if (f.role != null) ...[
                          const SizedBox(height: AppSpacing.xs),
                          Text(f.role!, textAlign: TextAlign.center,
                            style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.amber, fontWeight: FontWeight.w600),
                            maxLines: 2, overflow: TextOverflow.ellipsis,
                          ),
                        ],
                        if (f.experience != null) ...[
                          const SizedBox(height: AppSpacing.xs),
                          Text(f.experience!, textAlign: TextAlign.center,
                            style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted),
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
        loading: () => const LoadingGrid(childAspectRatio: 0.82),
        error: (e, _) => Center(child: Text('Error: $e', style: const TextStyle(color: AppTheme.error))),
      ),
    );
  }
}
