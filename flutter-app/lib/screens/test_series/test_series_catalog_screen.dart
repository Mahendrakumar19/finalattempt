import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../providers/test_series_provider.dart';
import '../../models/test_series_model.dart';
import '../../core/theme/app_theme.dart';
import '../../core/localization/app_localizations.dart';
import '../../widgets/top_header_actions.dart';

class TestSeriesCatalogScreen extends ConsumerStatefulWidget {
  const TestSeriesCatalogScreen({super.key});

  @override
  ConsumerState<TestSeriesCatalogScreen> createState() =>
      _TestSeriesCatalogScreenState();
}

class _TestSeriesCatalogScreenState
    extends ConsumerState<TestSeriesCatalogScreen> {
  String _searchQuery = '';
  String _selectedCategory = 'All';
  final TextEditingController _searchController = TextEditingController();

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final loc = ref.watch(appLocalizationsProvider);
    final testSeriesAsync = ref.watch(testSeriesListProvider);
    final bg = AppTheme.bgOf(context);
    final cardBg = AppTheme.cardBgOf(context);
    final borderCol = AppTheme.borderOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);

    return Scaffold(
      backgroundColor: bg,
      appBar: AppBar(
        backgroundColor: cardBg,
        elevation: 0.5,
        scrolledUnderElevation: 0.5,
        leading: IconButton(
          icon: Icon(Icons.arrow_back_ios_new, size: 18, color: textPrimary),
          onPressed: () {
            if (Navigator.of(context).canPop()) {
              context.pop();
            } else {
              context.go('/');
            }
          },
        ),
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              loc.tr('test_series_catalog'),
              style: AppText.sectionTitle.copyWith(
                color: textPrimary,
                letterSpacing: -0.3,
              ),
            ),
          ],
        ),
        actions: const [
          TopHeaderActions(compact: true),
          SizedBox(width: AppSpacing.sm),
        ],
      ),
      body: Stack(
        children: [
          // Background organic accent circle
          Positioned(
            top: -60,
            right: -60,
            child: Container(
              width: 200,
              height: 200,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: Theme.of(context).brightness == Brightness.dark
                    ? const Color(0xFF1E293B)
                    : const Color(0xFFE8F1FF),
              ),
            ),
          ),
          RefreshIndicator(
            onRefresh: () async {
              ref.invalidate(testSeriesListProvider);
            },
            child: Column(
              children: [
                // Top Search & Category Filter Section
                Container(
                  color: cardBg,
                  padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.md, AppSpacing.lg, AppSpacing.md),
                  child: Column(
                    children: [
                      // Search Bar
                      Container(
                        height: 44,
                        decoration: BoxDecoration(
                          color: Theme.of(context).brightness == Brightness.dark
                              ? const Color(0xFF1E293B)
                              : const Color(0xFFF1F5F9),
                          borderRadius: BorderRadius.circular(AppRadius.md),
                          border: Border.all(color: borderCol),
                        ),
                        child: TextField(
                          controller: _searchController,
                          onChanged: (val) {
                            setState(() {
                              _searchQuery = val.trim();
                            });
                          },
                          style: TextStyle(fontSize: AppFontSize.body, color: textPrimary),
                          decoration: InputDecoration(
                            hintText: 'Search exam or test series...',
                            hintStyle: TextStyle(
                                fontSize: AppFontSize.body,
                                color: AppTheme.textMutedOf(context)),
                            prefixIcon: Icon(Icons.search,
                                size: 20, color: AppTheme.textMutedOf(context)),
                            suffixIcon: _searchQuery.isNotEmpty
                                ? IconButton(
                                    icon: Icon(Icons.clear,
                                        size: 18,
                                        color: AppTheme.textMutedOf(context)),
                                    onPressed: () {
                                      _searchController.clear();
                                      setState(() {
                                        _searchQuery = '';
                                      });
                                    },
                                  )
                                : null,
                            border: InputBorder.none,
                            contentPadding:
                                const EdgeInsets.symmetric(vertical: AppSpacing.md),
                          ),
                        ),
                      ),
                      const SizedBox(height: AppSpacing.md),

                      // Categories Horizontal Bar
                      SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        physics: const BouncingScrollPhysics(),
                        child: Row(
                          children: [
                            'All',
                            'PRELIMS',
                            'MAINS',
                            'PYQ',
                            'CURRENT AFFAIRS',
                            'FOUNDATION',
                            'BPSC'
                          ].map((cat) {
                            final isSelected = _selectedCategory == cat;
                            final primaryCol = AppTheme.primaryOf(context);
                            final isDark =
                                Theme.of(context).brightness == Brightness.dark;

                            return Padding(
                              padding: const EdgeInsets.only(right: AppSpacing.sm),
                              child: InkWell(
                                onTap: () {
                                  setState(() {
                                    _selectedCategory = cat;
                                  });
                                },
                                borderRadius:
                                    BorderRadius.circular(AppRadius.sheet),
                                child: AnimatedContainer(
                                  duration: const Duration(milliseconds: 150),
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: AppSpacing.lg, vertical: AppSpacing.sm),
                                  decoration: BoxDecoration(
                                    color: isSelected
                                        ? primaryCol
                                        : (isDark
                                            ? const Color(0xFF1E293B)
                                            : const Color(0xFFF1F5F9)),
                                    borderRadius:
                                        BorderRadius.circular(AppRadius.sheet),
                                    border: Border.all(
                                      color:
                                          isSelected ? primaryCol : borderCol,
                                    ),
                                  ),
                                  child: Text(
                                    cat,
                                    style: TextStyle(
                                      fontSize: AppFontSize.caption,
                                      fontWeight: isSelected
                                          ? FontWeight.w600
                                          : FontWeight.w500,
                                      color: isSelected
                                          ? (isDark
                                              ? Colors.black
                                              : Colors.white)
                                          : AppTheme.textPrimaryOf(context),
                                    ),
                                  ),
                                ),
                              ),
                            );
                          }).toList(),
                        ),
                      ),
                    ],
                  ),
                ),

                Divider(height: 1, color: borderCol),

                // Catalog List Area
                Expanded(
                  child: testSeriesAsync.when(
                    loading: () => _buildSkeletonLoading(context),
                    error: (err, stack) =>
                        _buildErrorState(context, err.toString()),
                    data: (list) {
                      var filtered = list.where((item) {
                        final catLower = _selectedCategory.toLowerCase();
                        final matchesCategory = _selectedCategory == 'All' ||
                            item.examCategory
                                .toLowerCase()
                                .contains(catLower) ||
                            item.title.toLowerCase().contains(catLower) ||
                            (_selectedCategory == 'PYQ' &&
                                (item.title.toLowerCase().contains('pyq') ||
                                    item.title
                                        .toLowerCase()
                                        .contains('previous') ||
                                    item.highlights.any((h) =>
                                        h.toLowerCase().contains('pyq')))) ||
                            ((_selectedCategory == 'CURRENT AFFAIRS' ||
                                    _selectedCategory == 'CURRENT') &&
                                (item.title.toLowerCase().contains('current') ||
                                    item.title
                                        .toLowerCase()
                                        .contains('samayiki') ||
                                    item.highlights.any((h) =>
                                        h.toLowerCase().contains('current'))));
                        final matchesQuery = _searchQuery.isEmpty ||
                            item.title
                                .toLowerCase()
                                .contains(_searchQuery.toLowerCase()) ||
                            item.examCategory
                                .toLowerCase()
                                .contains(_searchQuery.toLowerCase());
                        return matchesCategory && matchesQuery;
                      }).toList();

                      if (filtered.isEmpty) {
                        return _buildEmptyState(context);
                      }

                      return ListView.builder(
                        padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.lg, AppSpacing.lg, 96),
                        physics: const AlwaysScrollableScrollPhysics(
                            parent: BouncingScrollPhysics()),
                        itemCount: filtered.length,
                        itemBuilder: (context, index) {
                          final series = filtered[index];
                          return _buildTestSeriesCard(context, series);
                        },
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildTestSeriesCard(BuildContext context, TestSeries series) {
    final hasDiscount = series.discountedPrice != null &&
        series.discountedPrice! < series.price;
    final finalPrice = hasDiscount ? series.discountedPrice! : series.price;
    final textPrimary = AppTheme.textPrimaryOf(context);
    final primary = AppTheme.primaryOf(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    String? imgUrl = series.thumbnailUrl ?? series.bannerUrl;
    if (imgUrl != null && imgUrl.isNotEmpty && !imgUrl.startsWith('http')) {
      imgUrl = imgUrl.startsWith('/')
          ? 'https://finalattemptias.com$imgUrl'
          : 'https://finalattemptias.com/$imgUrl';
    }

    Widget pill(String text, Color bg, Color fg, {IconData? icon}) => Container(
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
          decoration: BoxDecoration(
              color: bg, borderRadius: BorderRadius.circular(AppRadius.pill)),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (icon != null) ...[
                Icon(icon, size: 12, color: fg),
                const SizedBox(width: AppSpacing.xs)
              ],
              Text(text,
                  style: TextStyle(
                      color: fg,
                      fontSize: AppFontSize.caption,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 0.3)),
            ],
          ),
        );

    final statusPill = series.isPurchased
        ? pill('UNLOCKED', const Color(0xFF15803D), Colors.white,
            icon: Icons.check_circle)
        : series.freeTestsCount > 0
            ? pill('${series.freeTestsCount} FREE', const Color(0xFFF59E0B),
                Colors.white)
            : null;
    final categoryPill = pill(series.examCategory.toUpperCase(),
        Colors.black.withValues(alpha: 0.55), Colors.white);

    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.lg),
      child: Material(
        color: AppTheme.cardBgOf(context),
        borderRadius: BorderRadius.circular(AppRadius.lg),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => context.push('/test-series/${series.id}'),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Poster runs edge to edge; tags sit on it instead of taking a row.
              if (imgUrl != null && imgUrl.isNotEmpty)
                Stack(
                  children: [
                    AspectRatio(
                      aspectRatio: 16 / 9,
                      child: Image.network(
                        imgUrl,
                        fit: BoxFit.cover,
                        width: double.infinity,
                        errorBuilder: (_, __, ___) =>
                            Container(color: primary.withValues(alpha: 0.08)),
                      ),
                    ),
                    Positioned(left: 10, top: 10, child: categoryPill),
                    if (statusPill != null)
                      Positioned(right: 10, top: 10, child: statusPill),
                  ],
                )
              else
                Padding(
                  padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.lg, AppSpacing.lg, 0),
                  child: Row(children: [
                    categoryPill,
                    const Spacer(),
                    if (statusPill != null) statusPill
                  ]),
                ),
              Padding(
                padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.md, AppSpacing.lg, AppSpacing.lg),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      series.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: AppText.sectionTitle
                          .copyWith(color: textPrimary, height: 1.3),
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    DefaultTextStyle(
                      style: AppText.caption
                          .copyWith(color: AppTheme.textMutedOf(context)),
                      child: Wrap(
                        spacing: AppSpacing.md,
                        runSpacing: AppSpacing.xs,
                        children: [
                          _fact(Icons.assignment_outlined,
                              '${series.totalTests} tests'),
                          if (series.fullLengthCount > 0)
                            _fact(Icons.quiz_outlined,
                                '${series.fullLengthCount} full length'),
                          _fact(
                              Icons.translate,
                              series.language.contains('Bilingual')
                                  ? 'Hindi & English'
                                  : series.language),
                        ],
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: AppSpacing.md),
                      child:
                          Divider(height: 1, color: AppTheme.borderOf(context)),
                    ),
                    Row(
                      children: [
                        Expanded(
                          child: Wrap(
                            crossAxisAlignment: WrapCrossAlignment.end,
                            spacing: 8,
                            children: [
                              Text(
                                finalPrice <= 0
                                    ? 'FREE'
                                    : '₹${finalPrice.toInt()}',
                                style: AppText.headerTitle.copyWith(
                                  color: finalPrice <= 0
                                      ? const Color(0xFF15803D)
                                      : textPrimary,
                                ),
                              ),
                              if (hasDiscount)
                                Padding(
                                  padding: const EdgeInsets.only(bottom: AppSpacing.xs),
                                  child: Text(
                                    '₹${series.price.toInt()}',
                                    style: TextStyle(
                                      decoration: TextDecoration.lineThrough,
                                      color: AppTheme.textMutedOf(context),
                                      fontSize: AppFontSize.caption,
                                    ),
                                  ),
                                ),
                              Padding(
                                padding: const EdgeInsets.only(bottom: AppSpacing.xs),
                                child: Text(
                                  '· ${series.validityDays} days',
                                  style: TextStyle(
                                      fontSize: AppFontSize.caption,
                                      color: AppTheme.textMutedOf(context)),
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: AppSpacing.sm),
                        FilledButton(
                          onPressed: () =>
                              context.push('/test-series/${series.id}'),
                          style: FilledButton.styleFrom(
                            backgroundColor: primary,
                            foregroundColor:
                                isDark ? Colors.black : Colors.white,
                            minimumSize: const Size(0, AppSize.buttonSm),
                            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
                            shape: RoundedRectangleBorder(
                                borderRadius:
                                    BorderRadius.circular(AppRadius.pill)),
                          ),
                          child: Text(
                            series.isPurchased ? 'Open' : 'View',
                            style: const TextStyle(
                                fontSize: AppFontSize.body, fontWeight: FontWeight.w600),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _fact(IconData icon, String text) => Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: AppTheme.textMuted),
          const SizedBox(width: AppSpacing.xs),
          Text(text),
        ],
      );

  Widget _buildSkeletonLoading(BuildContext context) {
    final cardBg = AppTheme.cardBgOf(context);
    final borderCol = AppTheme.borderOf(context);

    return ListView.builder(
      padding: const EdgeInsets.all(AppSpacing.lg),
      itemCount: 3,
      itemBuilder: (context, index) {
        return Container(
          margin: const EdgeInsets.only(bottom: AppSpacing.lg),
          height: 180,
          decoration: BoxDecoration(
            color: cardBg,
            borderRadius: BorderRadius.circular(AppRadius.card),
            border: Border.all(color: borderCol),
          ),
          child: const Padding(
            padding: EdgeInsets.all(AppSpacing.lg),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SizedBox(
                    height: AppSpacing.lg,
                    width: 80,
                    child: DecoratedBox(
                        decoration: BoxDecoration(color: Color(0xFFF1F5F9)))),
                SizedBox(height: AppSpacing.md),
                SizedBox(
                    height: 20,
                    width: double.infinity,
                    child: DecoratedBox(
                        decoration: BoxDecoration(color: Color(0xFFF1F5F9)))),
                SizedBox(height: AppSpacing.lg),
                SizedBox(
                    height: 40,
                    width: double.infinity,
                    child: DecoratedBox(
                        decoration: BoxDecoration(color: Color(0xFFF1F5F9)))),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildEmptyState(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.xl),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.search_off_outlined,
                size: 48, color: AppColors.textMuted),
            const SizedBox(height: AppSpacing.md),
            Text(
              'No Test Series Found',
              style: AppText.sectionTitle
                  .copyWith(color: AppColors.textPrimaryOf(context)),
            ),
            const SizedBox(height: AppSpacing.sm),
            Text(
              _searchQuery.isNotEmpty
                  ? 'No results match "$_searchQuery". Try searching another term.'
                  : 'No test series currently available under this category.',
              textAlign: TextAlign.center,
              style:
                  const TextStyle(fontSize: AppFontSize.body, color: AppColors.textSecondary),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildErrorState(BuildContext context, String message) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.xl),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.wifi_off_rounded,
                size: 48, color: Color(0xFFEF4444)),
            const SizedBox(height: AppSpacing.md),
            Text(
              'Unable to Load Catalog',
              style: AppText.sectionTitle
                  .copyWith(color: AppColors.textPrimaryOf(context)),
            ),
            const SizedBox(height: AppSpacing.sm),
            const Text(
              'Please check your internet connection or try again.',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: AppFontSize.body, color: AppColors.textSecondary),
            ),
            const SizedBox(height: AppSpacing.lg),
            ElevatedButton.icon(
              onPressed: () {
                ref.invalidate(testSeriesListProvider);
              },
              icon: const Icon(Icons.refresh, size: 16),
              label: const Text('Retry'),
              style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.primaryBlue,
                foregroundColor: Colors.white,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
