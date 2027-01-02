import '../../widgets/empty_state.dart';
import '../../widgets/app_header.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../providers/downloads_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../widgets/loading_shimmer.dart';
import '../../widgets/apple_pressable.dart';

class ValueAddedMainsScreen extends ConsumerStatefulWidget {
  const ValueAddedMainsScreen({super.key});

  @override
  ConsumerState<ValueAddedMainsScreen> createState() => _ValueAddedMainsScreenState();
}

class _ValueAddedMainsScreenState extends ConsumerState<ValueAddedMainsScreen> {
  String _searchQuery = '';
  final TextEditingController _searchController = TextEditingController();

  Future<void> _openFile(String url) async {
    try {
      final uri = Uri.parse(url);
      if (await canLaunchUrl(uri)) {
        await launchUrl(uri, mode: LaunchMode.externalApplication);
      }
    } catch (_) {}
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final docsAsync = ref.watch(valueAddedMainsProvider);
    final cardBg = AppTheme.cardBgOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);
    final textMuted = AppTheme.textMutedOf(context);
    final borderCol = AppTheme.borderOf(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Scaffold(
      backgroundColor: AppTheme.bgOf(context),
      appBar: const AppHeader(title: 'Value Added Mains'),
      body: Column(
        children: [
          // Search Bar
          Container(
            padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.md, AppSpacing.lg, AppSpacing.md),
            color: cardBg,
            child: Container(
              height: 44,
              decoration: BoxDecoration(
                color: isDark ? const Color(0xFF1E293B) : const Color(0xFFF1F5F9),
                borderRadius: BorderRadius.circular(AppRadius.md),
                border: Border.all(color: borderCol),
              ),
              child: TextField(
                controller: _searchController,
                onChanged: (val) => setState(() => _searchQuery = val.trim().toLowerCase()),
                style: TextStyle(fontSize: AppFontSize.body, color: textPrimary),
                decoration: InputDecoration(
                  hintText: 'Search Supreme Court judgments, data points...',
                  hintStyle: TextStyle(fontSize: AppFontSize.caption, color: textMuted),
                  prefixIcon: Icon(Icons.search, size: 18, color: textMuted),
                  suffixIcon: _searchQuery.isNotEmpty
                      ? IconButton(
                          icon: Icon(Icons.clear, size: 16, color: textMuted),
                          onPressed: () {
                            _searchController.clear();
                            setState(() => _searchQuery = '');
                          },
                        )
                      : null,
                  border: InputBorder.none,
                  contentPadding: const EdgeInsets.symmetric(vertical: AppSpacing.md),
                ),
              ),
            ),
          ),
          const Divider(height: 1),

          // Mains Documents List
          Expanded(
            child: docsAsync.when(
              loading: () => ListView.separated(
                padding: const EdgeInsets.all(AppSpacing.lg),
                itemCount: 5,
                separatorBuilder: (_, __) => const SizedBox(height: AppSpacing.md),
                itemBuilder: (_, __) => const LoadingShimmer(height: 80),
              ),
              error: (err, _) => Center(
                child: Text('Unable to load materials: $err', style: TextStyle(color: textMuted)),
              ),
              data: (docs) {
                var filtered = docs.where((d) {
                  if (_searchQuery.isNotEmpty) {
                    final title = d.title.toLowerCase();
                    final desc = (d.description ?? '').toLowerCase();
                    return title.contains(_searchQuery) || desc.contains(_searchQuery);
                  }
                  return true;
                }).toList();

                if (filtered.isEmpty) {
                  return _searchQuery.isNotEmpty
                      ? EmptyState(icon: Icons.search_off_rounded, title: 'No matches', message: 'Nothing matches "$_searchQuery". Try a different word.')
                      : const EmptyState(icon: Icons.lightbulb_outline_rounded, title: "Mains notes coming soon", message: 'Judgments, data points and value-add notes will appear here.');
                }

                return ListView.separated(
                  padding: const EdgeInsets.all(AppSpacing.lg),
                  physics: const BouncingScrollPhysics(),
                  itemCount: filtered.length,
                  separatorBuilder: (_, __) => const SizedBox(height: AppSpacing.md),
                  itemBuilder: (context, idx) {
                    final item = filtered[idx];
                    return Container(
                      padding: const EdgeInsets.all(AppSpacing.lg),
                      decoration: BoxDecoration(
                        color: cardBg,
                        borderRadius: BorderRadius.circular(AppRadius.card),
                        border: Border.all(color: borderCol),
                      ),
                      child: Row(
                        children: [
                          Container(
                            width: AppSize.iconBoxLg,
                            height: AppSize.iconBoxLg,
                            decoration: BoxDecoration(
                              color: const Color(0xFFA855F7).withValues(alpha: 0.12),
                              borderRadius: BorderRadius.circular(AppRadius.md),
                            ),
                            child: const Icon(Icons.lightbulb_rounded, color: Color(0xFFA855F7), size: 24),
                          ),
                          const SizedBox(width: AppSpacing.lg),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFFA855F7).withValues(alpha: 0.1),
                                        borderRadius: BorderRadius.circular(4),
                                      ),
                                      child: const Text(
                                        'MAINS ENRICHMENT',
                                        style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.bold, color: Color(0xFFA855F7)),
                                      ),
                                    ),
                                    const SizedBox(width: AppSpacing.sm),
                                    Text(
                                      item.fileType ?? 'PDF',
                                      style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.bold, color: textMuted),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: AppSpacing.xs),
                                Text(
                                  item.title,
                                  style: TextStyle(fontSize: AppFontSize.body, fontWeight: FontWeight.bold, color: textPrimary),
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                ),
                                if (item.description != null && item.description!.isNotEmpty) ...[
                                  const SizedBox(height: AppSpacing.xs),
                                  Text(
                                    item.description!,
                                    style: TextStyle(fontSize: AppFontSize.caption, color: textMuted),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ],
                              ],
                            ),
                          ),
                          const SizedBox(width: AppSpacing.md),
                          ApplePressable(
                            onTap: () {
                              if (item.fileUrl != null && item.fileUrl!.isNotEmpty) {
                                _openFile(item.fileUrl!);
                              } else {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(content: Text('File download coming soon!')),
                                );
                              }
                            },
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.sm),
                              decoration: BoxDecoration(
                                color: const Color(0xFFA855F7),
                                borderRadius: BorderRadius.circular(AppRadius.sm),
                              ),
                              child: const Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(Icons.download_rounded, color: Colors.white, size: 16),
                                  SizedBox(width: AppSpacing.xs),
                                  Text(
                                    'Download',
                                    style: TextStyle(color: Colors.white, fontSize: AppFontSize.caption, fontWeight: FontWeight.bold),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
                    );
                  },
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
