import '../../widgets/app_header.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:cached_network_image/cached_network_image.dart';
import '../../providers/content_providers.dart';
import '../../core/theme/app_theme.dart';
import '../../widgets/loading_shimmer.dart';
import '../../models/blog_model.dart';

class BlogScreen extends ConsumerStatefulWidget {
  const BlogScreen({super.key});

  @override
  ConsumerState<BlogScreen> createState() => _BlogScreenState();
}

class _BlogScreenState extends ConsumerState<BlogScreen> {
  String _targetLang = 'all'; // 'all', 'english', 'hindi'

  @override
  Widget build(BuildContext context) {
    final blogsAsync = ref.watch(blogsProvider);
    final cardBg = AppTheme.cardBgOf(context);

    return Scaffold(
      backgroundColor: AppTheme.bgOf(context),
      appBar: const AppHeader(title: 'Articles & Strategy Guides'),
      body: Column(
        children: [
          // Filter Tabs (All, English Medium, हिन्दी माध्यम)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.sm),
            color: cardBg,
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  _LangChip(
                    label: 'All Articles',
                    selected: _targetLang == 'all',
                    onTap: () => setState(() => _targetLang = 'all'),
                  ),
                  const SizedBox(width: AppSpacing.sm),
                  _LangChip(
                    label: 'English Medium',
                    selected: _targetLang == 'english',
                    onTap: () => setState(() => _targetLang = 'english'),
                  ),
                  const SizedBox(width: AppSpacing.sm),
                  _LangChip(
                    label: '🇮🇳 हिन्दी माध्यम (Hindi)',
                    selected: _targetLang == 'hindi',
                    onTap: () => setState(() => _targetLang = 'hindi'),
                  ),
                ],
              ),
            ),
          ),
          const Divider(height: 1),

          Expanded(
            child: blogsAsync.when(
              data: (blogs) {
                var published = blogs.where((b) => b.status != 'draft').toList();
                if (_targetLang == 'english') {
                  published = published.where((b) => b.category?.toLowerCase() != 'hindi').toList();
                } else if (_targetLang == 'hindi') {
                  published = published.where((b) => b.category?.toLowerCase() == 'hindi' || b.title.contains(RegExp(r'[\u0900-\u097F]'))).toList();
                }

                if (published.isEmpty) {
                  return const Center(child: Text('No articles found in this section', style: TextStyle(color: AppTheme.textMuted)));
                }
                return ListView.separated(
                  padding: const EdgeInsets.all(AppSpacing.lg),
                  itemCount: published.length,
                  separatorBuilder: (_, __) => const SizedBox(height: AppSpacing.md),
                  itemBuilder: (_, i) => _BlogCard(blog: published[i]),
                );
              },
              loading: () => ListView.separated(
                padding: const EdgeInsets.all(AppSpacing.lg),
                itemCount: 5,
                separatorBuilder: (_, __) => const SizedBox(height: AppSpacing.md),
                itemBuilder: (_, __) => const LoadingShimmer(height: 120),
              ),
              error: (e, _) => Center(child: Text('Error: $e', style: const TextStyle(color: AppTheme.error))),
            ),
          ),
        ],
      ),
    );
  }
}

class _LangChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;
  const _LangChip({required this.label, required this.selected, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 150),
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.sm),
        decoration: BoxDecoration(
          color: selected ? AppTheme.primaryBlue : AppTheme.cardBgOf(context),
          borderRadius: BorderRadius.circular(AppRadius.sheet),
          border: Border.all(color: selected ? AppTheme.primaryBlue : AppTheme.borderOf(context)),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: AppFontSize.caption,
            fontWeight: FontWeight.bold,
            color: selected ? Colors.white : AppTheme.textPrimaryOf(context),
          ),
        ),
      ),
    );
  }
}

class _BlogCard extends StatelessWidget {
  final BlogModel blog;
  const _BlogCard({required this.blog});

  String _resolveUrl(String url) {
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    return 'https://finalattemptias.com/${url.replaceAll(RegExp(r'^/'), '')}';
  }

  @override
  Widget build(BuildContext context) {
    final cardBg = AppTheme.cardBgOf(context);
    final borderCol = AppTheme.borderOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);

    return GestureDetector(
      onTap: () => context.push('/blog/${blog.id}'),
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          color: cardBg,
          borderRadius: BorderRadius.circular(AppRadius.card),
          border: Border.all(color: borderCol),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.03),
              blurRadius: 8,
              offset: const Offset(0, 3),
            ),
          ],
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Image
            if (blog.displayImage.isNotEmpty)
              ClipRRect(
                borderRadius: BorderRadius.circular(AppRadius.md),
                child: CachedNetworkImage(
                  imageUrl: _resolveUrl(blog.displayImage),
                  width: 96,
                  height: 96,
                  fit: BoxFit.cover,
                  errorWidget: (_, __, ___) => Container(
                    width: 96,
                    height: 96,
                    color: AppTheme.primaryBlue.withValues(alpha: 0.1),
                    child: Icon(Icons.article_rounded, color: AppTheme.primaryOf(context), size: 28),
                  ),
                ),
              ),

            const SizedBox(width: AppSpacing.md),

            // Content
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (blog.category != null)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                      decoration: BoxDecoration(
                        color: _categoryColor(blog.category!).withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        blog.category!.toUpperCase(),
                        style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w800, color: _categoryColor(blog.category!)),
                      ),
                    ),
                  const SizedBox(height: AppSpacing.sm),
                  Text(
                    blog.title,
                    style: TextStyle(fontSize: AppFontSize.body, fontWeight: FontWeight.w800, color: textPrimary, height: 1.3),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  Text(
                    blog.preview,
                    style: TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMutedOf(context), height: 1.4),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  Row(
                    children: [
                      // Author Photo Avatar
                      if (blog.displayAuthorImage.isNotEmpty)
                        ClipRRect(
                          borderRadius: BorderRadius.circular(AppRadius.md),
                          child: CachedNetworkImage(
                            imageUrl: _resolveUrl(blog.displayAuthorImage),
                            width: 16,
                            height: 16,
                            fit: BoxFit.cover,
                            errorWidget: (_, __, ___) => const Icon(Icons.person_rounded, size: 14, color: AppTheme.primaryBlue),
                          ),
                        )
                      else
                        const Icon(Icons.person_rounded, size: 14, color: AppTheme.primaryBlue),
                      const SizedBox(width: AppSpacing.xs),
                      Expanded(
                        child: Text(
                          blog.displayAuthor,
                          style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w700, color: textPrimary),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      if (blog.readTime != null) ...[
                        Text(' • ', style: TextStyle(color: AppTheme.textMutedOf(context))),
                        Text(blog.readTime!, style: TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMutedOf(context))),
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

/// Stable colour per category so readers can tell National, International, etc. apart at a glance.
Color _categoryColor(String category) {
  const palette = [
    Color(0xFFB45309), // amber
    Color(0xFF1D4ED8), // blue
    Color(0xFF047857), // green
    Color(0xFF7C3AED), // violet
    Color(0xFFBE123C), // rose
    Color(0xFF0E7490), // teal
  ];
  final key = category.trim().toLowerCase();
  if (key.contains('international')) return palette[1];
  if (key.contains('national')) return palette[0];
  if (key.contains('bihar') || key.contains('state')) return palette[2];
  if (key.contains('econom')) return palette[5];
  if (key.contains('strategy')) return palette[3];
  return palette[key.codeUnits.fold<int>(0, (a, b) => a + b) % palette.length];
}
