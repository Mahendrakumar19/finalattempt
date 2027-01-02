import 'package:flutter/material.dart';
import 'package:cached_network_image/cached_network_image.dart';
import '../models/course_model.dart';
import '../core/theme/app_theme.dart';
import 'apple_pressable.dart';

class CourseCard extends StatelessWidget {
  final CourseModel course;
  final VoidCallback onTap;

  const CourseCard({super.key, required this.course, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final primary = AppTheme.primaryOf(context);
    final inner = AppTheme.cardBgLightOf(context);
    return ApplePressable(
      onTap: onTap,
      scaleDown: 0.95,
      enableHaptic: true,
      child: Container(
        decoration: AppTheme.iOSCardDecoration(context),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Thumbnail
            // Course banners are ~2.9:1 (2135x736): a banner-shaped slot shows them
            // full width with no empty bands; other shapes are letterboxed, never cropped.
            ClipRRect(
              borderRadius: const BorderRadius.vertical(top: Radius.circular(AppRadius.card)),
              child: AspectRatio(
                aspectRatio: 2135 / 736,
                child: course.thumbnail != null && course.thumbnail!.isNotEmpty
                    ? CachedNetworkImage(
                        imageUrl: course.thumbnail!.startsWith('http')
                            ? course.thumbnail!
                            : 'https://finalattemptias.com/${course.thumbnail}',
                        fit: BoxFit.contain,
                        // Course banners come in mixed shapes (some ~3:1); show the whole image.
                        imageBuilder: (_, img) => Container(
                          color: inner,
                          child: Image(image: img, fit: BoxFit.contain),
                        ),
                        placeholder: (_, __) => Container(color: inner),
                        errorWidget: (_, __, ___) => _PlaceholderImage(),
                      )
                    : _PlaceholderImage(),
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(AppSpacing.md),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (course.category != null)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                      decoration: BoxDecoration(
                        color: primary.withValues(alpha: isDark ? 0.18 : 0.08),
                        borderRadius: BorderRadius.circular(AppRadius.sm),
                      ),
                      child: Text(course.category!,
                        style: AppText.label.copyWith(color: primary),
                      ),
                    ),
                  const SizedBox(height: AppSpacing.sm),
                  Text(course.title,
                    style: AppText.cardTitle.copyWith(color: AppTheme.textPrimaryOf(context)),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  Row(
                    children: [
                      Text(course.numericPrice <= 0 ? 'FREE' : course.displayPrice,
                        style: AppText.price.copyWith(
                          color: course.numericPrice <= 0 ? AppTheme.success : primary,
                        ),
                      ),
                      const Spacer(),
                      if (course.enrolledCount > 0) ...[
                        Icon(Icons.group_rounded, size: 12, color: AppTheme.textMutedOf(context)),
                        const SizedBox(width: AppSpacing.xs),
                        Text('${course.enrolledCount}',
                          style: AppText.caption.copyWith(color: AppTheme.textMutedOf(context)),
                        ),
                      ],
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _PlaceholderImage extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          colors: [Color(0xFF1E293B), Color(0xFF0F172A)],
        ),
      ),
      child: const Center(
        child: Icon(Icons.school_rounded, color: AppTheme.amber, size: 36),
      ),
    );
  }
}
