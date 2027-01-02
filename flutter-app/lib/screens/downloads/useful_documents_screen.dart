import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../providers/downloads_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../widgets/loading_shimmer.dart';
import '../../widgets/apple_pressable.dart';
import '../../widgets/apple_sheet.dart';
import '../../models/downloads_model.dart';

class UsefulDocumentsScreen extends ConsumerStatefulWidget {
  const UsefulDocumentsScreen({super.key});

  @override
  ConsumerState<UsefulDocumentsScreen> createState() => _UsefulDocumentsScreenState();
}

class _UsefulDocumentsScreenState extends ConsumerState<UsefulDocumentsScreen> {
  String _selectedCategory = 'ALL';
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

  void _showDocumentSheet(BuildContext context, DownloadItemModel item) {
    AppleSheet.show(
      context: context,
      initialChildSize: 0.52,
      builder: (sheetContext) {
        final textPrimary = AppTheme.textPrimaryOf(sheetContext);
        final textMuted = AppTheme.textMutedOf(sheetContext);

        return Padding(
          padding: const EdgeInsets.fromLTRB(20, AppSpacing.sm, 20, AppSpacing.xl),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: AppSize.iconBoxLg,
                    height: AppSize.iconBoxLg,
                    decoration: BoxDecoration(
                      color: const Color(0xFFF59E0B).withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(AppRadius.card),
                    ),
                    child: const Icon(Icons.description_rounded, color: Color(0xFFF59E0B), size: 28),
                  ),
                  const SizedBox(width: AppSpacing.lg),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          item.title,
                          style: AppText.sectionTitle.copyWith(color: textPrimary),
                        ),
                        const SizedBox(height: AppSpacing.xs),
                        Row(
                          children: [
                            if (item.language != null)
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                                margin: const EdgeInsets.only(right: AppSpacing.sm),
                                decoration: BoxDecoration(
                                  color: const Color(0xFF3B82F6).withValues(alpha: 0.12),
                                  borderRadius: BorderRadius.circular(8),
                                ),
                                child: Text(
                                  item.language!.toUpperCase(),
                                  style: const TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w800, color: Color(0xFF3B82F6)),
                                ),
                              ),
                            Text(
                              'Format: ${item.fileType ?? "PDF"}',
                              style: TextStyle(fontSize: AppFontSize.caption, color: textMuted, fontWeight: FontWeight.w600),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: AppSpacing.lg),
              if (item.description != null && item.description!.isNotEmpty) ...[
                Text(
                  'About Document',
                  style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w700, color: textPrimary),
                ),
                const SizedBox(height: AppSpacing.sm),
                Text(
                  item.description!,
                  style: TextStyle(fontSize: AppFontSize.caption, color: textMuted, height: 1.4),
                ),
                const SizedBox(height: 20),
              ],
              SizedBox(
                width: double.infinity,
                child: ApplePressable(
                  onTap: () {
                    Navigator.of(sheetContext).pop();
                    if (item.fileUrl != null && item.fileUrl!.isNotEmpty) {
                      _openFile(item.fileUrl!);
                    }
                  },
                  child: Container(
                    padding: const EdgeInsets.symmetric(vertical: AppSpacing.lg),
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(
                        colors: [Color(0xFFD97706), Color(0xFFF59E0B)],
                      ),
                      borderRadius: BorderRadius.circular(AppRadius.card),
                    ),
                    child: const Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(Icons.download_rounded, color: Colors.white, size: 18),
                        SizedBox(width: AppSpacing.sm),
                        Text(
                          'Download PDF Document',
                          style: TextStyle(color: Colors.white, fontSize: AppFontSize.body, fontWeight: FontWeight.w800),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final docsAsync = ref.watch(usefulDocumentsProvider);
    final cardBg = AppTheme.cardBgOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);
    final textMuted = AppTheme.textMutedOf(context);
    final borderCol = AppTheme.borderOf(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Scaffold(
      backgroundColor: AppTheme.bgOf(context),
      appBar: AppleFrostedAppBar(
        leading: IconButton(
          icon: Icon(Icons.arrow_back_ios_new, size: 18, color: textPrimary),
          onPressed: () => Navigator.of(context).canPop() ? context.pop() : context.go('/'),
        ),
        title: Text(
          'Useful Documents & Notes',
          style: AppText.sectionTitle.copyWith(color: textPrimary),
        ),
      ),
      body: Column(
        children: [
          // Search & Filter Header
          Container(
            padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.md, AppSpacing.lg, AppSpacing.md),
            color: cardBg,
            child: Column(
              children: [
                Container(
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
                      hintText: 'Search documents, revision notes...',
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
                const SizedBox(height: AppSpacing.md),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  physics: const BouncingScrollPhysics(),
                  child: Row(
                    children: ['ALL', 'Bilingual', 'English', 'Hindi'].map((cat) {
                      final isSelected = _selectedCategory == cat;
                      return Padding(
                        padding: const EdgeInsets.only(right: AppSpacing.sm),
                        child: ChoiceChip(
                          label: Text(cat == 'ALL' ? 'All Types' : cat),
                          selected: isSelected,
                          onSelected: (_) => setState(() => _selectedCategory = cat),
                          selectedColor: const Color(0xFFF59E0B),
                          backgroundColor: isDark ? const Color(0xFF1E293B) : const Color(0xFFF1F5F9),
                          labelStyle: TextStyle(
                            fontSize: AppFontSize.caption,
                            fontWeight: FontWeight.bold,
                            color: isSelected ? Colors.white : textPrimary,
                          ),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.sm)),
                          side: BorderSide(color: isSelected ? Colors.transparent : borderCol),
                        ),
                      );
                    }).toList(),
                  ),
                ),
              ],
            ),
          ),
          const Divider(height: 1),

          // Documents List
          Expanded(
            child: docsAsync.when(
              loading: () => const ListSkeleton(count: 6, itemHeight: 84),
              error: (err, _) => Center(
                child: Text('Unable to load documents: $err', style: TextStyle(color: textMuted)),
              ),
              data: (docs) {
                var filtered = docs.where((d) {
                  if (_selectedCategory != 'ALL' && d.language != null && d.language != _selectedCategory) {
                    return false;
                  }
                  if (_searchQuery.isNotEmpty) {
                    final title = d.title.toLowerCase();
                    final desc = (d.description ?? '').toLowerCase();
                    return title.contains(_searchQuery) || desc.contains(_searchQuery);
                  }
                  return true;
                }).toList();

                if (filtered.isEmpty) {
                  return Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.folder_open_rounded, size: 48, color: textMuted),
                        const SizedBox(height: AppSpacing.md),
                        Text('No documents found in this section', style: TextStyle(color: textMuted, fontSize: AppFontSize.body)),
                      ],
                    ),
                  );
                }

                return ListView.separated(
                  padding: const EdgeInsets.all(AppSpacing.lg),
                  physics: const BouncingScrollPhysics(),
                  itemCount: filtered.length,
                  separatorBuilder: (_, __) => const SizedBox(height: AppSpacing.md),
                  itemBuilder: (context, idx) {
                    final item = filtered[idx];
                    return ApplePressable(
                      onTap: () => _showDocumentSheet(context, item),
                      scaleDown: 0.98,
                      child: Container(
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
                              color: const Color(0xFFF59E0B).withValues(alpha: 0.12),
                              borderRadius: BorderRadius.circular(AppRadius.md),
                            ),
                            clipBehavior: Clip.antiAlias,
                            child: (item.coverImage != null && item.coverImage!.isNotEmpty)
                                ? Image.network(
                                    item.coverImage!,
                                    fit: BoxFit.cover,
                                    errorBuilder: (_, __, ___) => const Icon(
                                      Icons.description_rounded,
                                      color: Color(0xFFF59E0B),
                                      size: 24,
                                    ),
                                  )
                                : const Icon(Icons.description_rounded, color: Color(0xFFF59E0B), size: 24),
                          ),
                          const SizedBox(width: AppSpacing.lg),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    if (item.language != null)
                                      Container(
                                        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                                        decoration: BoxDecoration(
                                          color: const Color(0xFF3B82F6).withValues(alpha: 0.1),
                                          borderRadius: BorderRadius.circular(4),
                                        ),
                                        child: Text(
                                          item.language!.toUpperCase(),
                                          style: const TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.bold, color: Color(0xFF3B82F6)),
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
                          const SizedBox(width: AppSpacing.sm),
                          IconButton(
                            tooltip: 'Copy Share Link',
                            onPressed: () {
                              final shareUrl = (item.fileUrl != null && item.fileUrl!.isNotEmpty)
                                  ? item.fileUrl!
                                  : 'https://finalattemptias.com/downloads/useful-documents#${item.id}';
                              Clipboard.setData(ClipboardData(text: shareUrl));
                              ScaffoldMessenger.of(context).showSnackBar(
                                const SnackBar(
                                  content: Text('Document link copied to clipboard!'),
                                  backgroundColor: Color(0xFF15803D),
                                ),
                              );
                            },
                            icon: Icon(Icons.share_rounded, size: 18, color: textMuted),
                            padding: EdgeInsets.zero,
                            constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                          ),
                          const SizedBox(width: AppSpacing.xs),
                          ApplePressable(
                            onTap: () {
                              if (item.fileUrl != null && item.fileUrl!.isNotEmpty) {
                                _openFile(item.fileUrl!);
                              } else {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(content: Text('File download link coming soon!')),
                                );
                              }
                            },
                            // Icon-only download keeps room for the document title (it was cut to ~2 words).
                            child: Tooltip(
                              message: 'Download',
                              child: Container(
                                width: AppSize.iconBox,
                                height: AppSize.iconBox,
                                decoration: BoxDecoration(
                                  color: AppTheme.primaryOf(context).withValues(alpha: 0.14),
                                  borderRadius: BorderRadius.circular(AppRadius.md),
                                ),
                                child: Icon(Icons.download_rounded, color: AppTheme.primaryOf(context), size: 20),
                              ),
                            ),
                          ),
                        ],
                      ),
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
