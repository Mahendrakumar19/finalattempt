import 'dart:async';
import 'package:flutter/material.dart';
import '../progress/progress_screen.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../providers/current_affairs_provider.dart';
import '../../providers/test_series_provider.dart';
import '../../providers/auth_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../core/localization/app_localizations.dart';
import '../../widgets/loading_shimmer.dart';
import '../../widgets/app_logo.dart';
import '../../widgets/top_header_actions.dart';
import '../../providers/content_providers.dart';
import '../../models/site_settings_model.dart';
import '../../models/test_series_model.dart';
import '../../models/current_affair_model.dart';
import '../../models/course_model.dart';
import '../../providers/courses_provider.dart';
import '../../widgets/apple_pressable.dart';

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  String _getGreeting(AppLocalizations loc) {
    final hour = DateTime.now().hour;
    if (hour < 12) return loc.tr('good_morning');
    if (hour < 17) return loc.tr('good_afternoon');
    return loc.tr('good_evening');
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final loc = ref.watch(appLocalizationsProvider);
    final authState = ref.watch(authStateProvider);
    final testSeriesAsync = ref.watch(testSeriesListProvider);
    final caAsync = ref.watch(caEditionsProvider(loc.langCode));

    final userName =
        (authState.userName != null && authState.userName!.isNotEmpty)
            ? authState.userName!.split(' ').first
            : 'Aspirant';

    return Scaffold(
      backgroundColor: AppTheme.bgOf(context),
      body: AmbientBackground(
        child: Stack(
        children: [
          // Scroll Content
          SafeArea(
            child: RefreshIndicator(
              onRefresh: () async {
                ref.invalidate(testSeriesListProvider);
                ref.invalidate(caEditionsProvider(loc.langCode));
              },
              child: CustomScrollView(
                physics: const AlwaysScrollableScrollPhysics(
                    parent: BouncingScrollPhysics()),
                slivers: [
                  // 1. Sleek Header & Greeting
                  SliverPadding(
                    padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.md, AppSpacing.lg, AppSpacing.sm),
                    sliver: SliverToBoxAdapter(
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Expanded(
                            child: Row(
                              children: [
                                const AppLogo(height: 32),
                                const SizedBox(width: AppSpacing.md),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        '${_getGreeting(loc)} 👋',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: AppText.caption.copyWith(
                                            color: AppTheme.textMuted),
                                      ),
                                      Text(
                                        userName,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: AppText.sectionTitle.copyWith(
                                          fontSize: AppFontSize.title,
                                          color:
                                              AppTheme.textPrimaryOf(context),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: AppSpacing.sm),
                          const TopHeaderActions(compact: true),
                        ],
                      ),
                    ),
                  ),

                  SliverToBoxAdapter(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const SizedBox(height: AppSpacing.sm),

                        // 2. Actionable Dynamic Featured Test Pass Card
                        _buildContinueOrDiscoveryCard(
                            context, ref, loc, testSeriesAsync),

                        const SizedBox(height: AppSpacing.xl),

                        // 3. Quick Action Preparation Portal Grid (Matching Website Core Portal)
                        _buildPreparationPortalGrid(context, loc),

                        // Streak · weekly rank · today's plan
                        const Padding(
                          padding: EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.md, AppSpacing.lg, 0),
                          child: ProgressStrip(),
                        ),

                        const SizedBox(height: AppSpacing.section),

                        // Only what a student opens daily. PYQ lives in the
                        // shortcuts; blogs and "why us" live in Explore.
                        _buildTestSeriesSection(
                            context, ref, loc, testSeriesAsync),
                        const SizedBox(height: AppSpacing.section),
                        _buildDailyQuizSection(context, ref, loc),
                        const SizedBox(height: AppSpacing.section),
                        _buildCurrentAffairsSection(context, ref, loc, caAsync),
                        const SizedBox(height: AppSpacing.section),
                        _buildCoursesSection(context, ref, loc),
                        const SizedBox(height: 112),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
        ),
      ),
    );
  }

  // 2. Actionable Dynamic Image Banner Carousel Slider (matching website main site hero slider)
  Widget _buildContinueOrDiscoveryCard(BuildContext context, WidgetRef ref,
      AppLocalizations loc, AsyncValue<List<TestSeries>> testSeriesAsync) {
    final settingsAsync = ref.watch(settingsProvider);
    final settings = settingsAsync.value;

    return testSeriesAsync.when(
      loading: () => const Padding(
        padding: EdgeInsets.symmetric(horizontal: AppSpacing.lg),
        child: LoadingShimmer(height: 180),
      ),
      error: (_, __) => _HeroImageCarouselSlider(
          settings: settings, testSeriesList: const []),
      data: (list) {
        return _HeroImageCarouselSlider(
            settings: settings, testSeriesList: list);
      },
    );
  }

  // 4. Test Series Section
  Widget _buildTestSeriesSection(BuildContext context, WidgetRef ref,
      AppLocalizations loc, AsyncValue<List<TestSeries>> testSeriesAsync) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
          child: _SectionTitle(
            loc.tr('test_series'),
            action: TextButton(
              onPressed: () => context.go('/test-series'),
              child: Text(loc.tr('see_all'),
                  style: TextStyle(
                      color: AppTheme.primaryOf(context),
                      fontSize: AppFontSize.body,
                      fontWeight: FontWeight.bold)),
            ),
          ),
        ),
        const SizedBox(height: AppSpacing.md),
        testSeriesAsync.when(
          loading: () => const LoadingShimmer(height: 160),
          error: (err, _) => Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
            child: Container(
              padding: const EdgeInsets.all(AppSpacing.lg),
              decoration: BoxDecoration(
                color: Colors.red.shade50,
                borderRadius: BorderRadius.circular(AppRadius.md),
                border: Border.all(color: Colors.red.shade200),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text('Unable to load test series',
                      style: TextStyle(
                          color: Colors.red,
                          fontSize: AppFontSize.caption,
                          fontWeight: FontWeight.w600)),
                  TextButton(
                    onPressed: () => ref.refresh(testSeriesListProvider),
                    child: const Text('Retry',
                        style: TextStyle(
                            fontSize: AppFontSize.caption,
                            fontWeight: FontWeight.bold,
                            color: Colors.red)),
                  ),
                ],
              ),
            ),
          ),
          data: (list) {
            if (list.isEmpty) {
              return Padding(
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
                child: Container(
                  padding: const EdgeInsets.all(AppSpacing.lg),
                  decoration: BoxDecoration(
                    color: AppTheme.cardBgOf(context),
                    borderRadius: BorderRadius.circular(AppRadius.md),
                    border: Border.all(color: AppTheme.borderOf(context)),
                  ),
                  child: Text('No test series packages available.',
                      style: TextStyle(
                          fontSize: AppFontSize.caption, color: AppTheme.textMutedOf(context))),
                ),
              );
            }
            return SizedBox(
              // Card content is ~240px (16:9 image + tag + 2-line title + price row).
              height: 216,
              child: ListView.builder(
                scrollDirection: Axis.horizontal,
                physics: const BouncingScrollPhysics(),
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
                itemCount: list.length,
                itemBuilder: (context, i) {
                  final series = list[i];
                  return _TestSeriesHomeCard(series: series);
                },
              ),
            );
          },
        ),
      ],
    );
  }

  // 4b. Daily Quiz Practice Hub Card
  Widget _buildDailyQuizSection(
      BuildContext context, WidgetRef ref, AppLocalizations loc) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final primaryColor = AppTheme.primaryOf(context);
    final cardBg = isDark ? const Color(0xFF1E293B) : Colors.white;
    final borderCol = AppTheme.borderOf(context);

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
      child: ApplePressable(
        scaleDown: 0.98,
        enableHaptic: true,
        onTap: () => context.push('/test/daily-quiz-today/instructions'),
        child: Container(
          padding: const EdgeInsets.all(AppSpacing.lg),
          decoration: BoxDecoration(
            color: cardBg,
            borderRadius: BorderRadius.circular(AppRadius.card),
            border: Border.all(color: borderCol),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                    decoration: BoxDecoration(
                      color: const Color(0xFF10B981).withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(
                          color:
                              const Color(0xFF10B981).withValues(alpha: 0.3)),
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.bolt_rounded,
                            size: 14, color: Color(0xFF10B981)),
                        SizedBox(width: AppSpacing.xs),
                        Text(
                          'DAILY LIVE QUIZ',
                          style: TextStyle(
                            fontSize: AppFontSize.caption,
                            fontWeight: FontWeight.w800,
                            color: Color(0xFF10B981),
                            letterSpacing: 0.5,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const Spacer(),
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                    decoration: BoxDecoration(
                      color: primaryColor.withValues(alpha: 0.1),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(
                      'FREE PRACTICE',
                      style: TextStyle(
                        fontSize: AppFontSize.caption,
                        fontWeight: FontWeight.bold,
                        color: primaryColor,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: AppSpacing.md),
              Text(
                'Daily Current Affairs & Bihar GS Practice',
                style: AppText.sectionTitle.copyWith(
                  color: AppTheme.textPrimaryOf(context),
                ),
              ),
              const SizedBox(height: AppSpacing.xs),
              Text(
                '10 High-yield exam questions covering state economy, polity, history & international affairs.',
                style: TextStyle(
                  fontSize: AppFontSize.caption,
                  color: AppTheme.textMutedOf(context),
                  height: 1.35,
                ),
              ),
              const SizedBox(height: AppSpacing.lg),
              Wrap(
                spacing: 12,
                runSpacing: 12,
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.timer_outlined,
                              size: 14, color: AppTheme.textMutedOf(context)),
                          const SizedBox(width: AppSpacing.xs),
                          Text(
                            '10 Mins',
                            style: TextStyle(
                                fontSize: AppFontSize.caption,
                                fontWeight: FontWeight.w600,
                                color: AppTheme.textMutedOf(context)),
                          ),
                        ],
                      ),
                      const SizedBox(width: AppSpacing.lg),
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.help_outline_rounded,
                              size: 14, color: AppTheme.textMutedOf(context)),
                          const SizedBox(width: AppSpacing.xs),
                          Text(
                            '10 Questions',
                            style: TextStyle(
                                fontSize: AppFontSize.caption,
                                fontWeight: FontWeight.w600,
                                color: AppTheme.textMutedOf(context)),
                          ),
                        ],
                      ),
                    ],
                  ),
                  ElevatedButton.icon(
                    onPressed: () {
                      context.push('/test/daily-quiz-today/instructions');
                    },
                    icon: const Icon(Icons.play_arrow_rounded, size: 16),
                    label: const Text('Start Quiz'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: primaryColor,
                      foregroundColor: isDark ? Colors.black : Colors.white,
                      elevation: 0,
                      padding: const EdgeInsets.symmetric(
                          horizontal: AppSpacing.lg, vertical: AppSpacing.sm),
                      shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(AppRadius.md)),
                      textStyle: const TextStyle(
                          fontSize: AppFontSize.caption, fontWeight: FontWeight.bold),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  // 5. Current Affairs Section
  Widget _buildCurrentAffairsSection(
      BuildContext context,
      WidgetRef ref,
      AppLocalizations loc,
      AsyncValue<List<CurrentAffairEditionModel>> caAsync) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
          child: _SectionTitle(
            loc.tr('daily_current_affairs'),
            action: TextButton(
              onPressed: () => context.push('/current-affairs'),
              child: Text(loc.tr('see_all'),
                  style: TextStyle(
                      color: AppTheme.primaryOf(context),
                      fontSize: AppFontSize.body,
                      fontWeight: FontWeight.bold)),
            ),
          ),
        ),
        const SizedBox(height: AppSpacing.md),
        caAsync.when(
          loading: () => const LoadingShimmer(height: 100),
          error: (err, _) => Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
            child: Container(
              padding: const EdgeInsets.all(AppSpacing.lg),
              decoration: BoxDecoration(
                color: Colors.red.shade50,
                borderRadius: BorderRadius.circular(AppRadius.md),
                border: Border.all(color: Colors.red.shade200),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text('Unable to load current affairs',
                      style: TextStyle(
                          color: Colors.red,
                          fontSize: AppFontSize.caption,
                          fontWeight: FontWeight.w600)),
                  TextButton(
                    onPressed: () =>
                        ref.refresh(caEditionsProvider(loc.langCode)),
                    child: const Text('Retry',
                        style: TextStyle(
                            fontSize: AppFontSize.caption,
                            fontWeight: FontWeight.bold,
                            color: Colors.red)),
                  ),
                ],
              ),
            ),
          ),
          data: (editions) {
            if (editions.isEmpty) {
              return Padding(
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
                child: Container(
                  padding: const EdgeInsets.all(AppSpacing.lg),
                  decoration: BoxDecoration(
                    color: AppTheme.cardBgOf(context),
                    borderRadius: BorderRadius.circular(AppRadius.md),
                    border: Border.all(color: AppTheme.borderOf(context)),
                  ),
                  child: Text('No recent current affairs published yet.',
                      style: TextStyle(
                          fontSize: AppFontSize.caption, color: AppTheme.textMutedOf(context))),
                ),
              );
            }

            final latest = editions.first;
            final primaryColor = AppTheme.primaryOf(context);

            return Container(
              margin: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
              padding: const EdgeInsets.all(AppSpacing.lg),
              decoration: BoxDecoration(
                color: AppTheme.cardBgOf(context),
                borderRadius: BorderRadius.circular(AppRadius.card),
                border: Border.all(color: AppTheme.borderOf(context)),
              ),
              child: Row(
                children: [
                  Container(
                    width: AppSize.iconBoxLg,
                    height: AppSize.iconBoxLg,
                    decoration: BoxDecoration(
                      color: primaryColor.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(AppRadius.md),
                    ),
                    child: Icon(Icons.newspaper_rounded,
                        color: primaryColor, size: 22),
                  ),
                  const SizedBox(width: AppSpacing.lg),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${loc.tr('daily_current_affairs')} — ${latest.publishDate}',
                          style: AppText.cardTitle
                              .copyWith(color: AppTheme.textPrimaryOf(context)),
                        ),
                        const SizedBox(height: AppSpacing.xs),
                        Text(
                          '${latest.articles.length} exam-relevant articles available',
                          style: TextStyle(
                              fontSize: AppFontSize.caption,
                              color: AppTheme.textMutedOf(context)),
                        ),
                      ],
                    ),
                  ),
                  ElevatedButton(
                    onPressed: () => context.push('/current-affairs'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: primaryColor.withValues(alpha: 0.15),
                      foregroundColor: primaryColor,
                      elevation: 0,
                      padding: const EdgeInsets.symmetric(
                          horizontal: AppSpacing.lg, vertical: AppSpacing.sm),
                      shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(AppRadius.sm)),
                      textStyle: const TextStyle(
                          fontSize: AppFontSize.caption, fontWeight: FontWeight.bold),
                    ),
                    child: Text(loc.tr('read_now')),
                  ),
                ],
              ),
            );
          },
        ),
      ],
    );
  }

  // 4c. Website Live Courses & Batches Section (Matching Website)
  Widget _buildCoursesSection(
      BuildContext context, WidgetRef ref, AppLocalizations loc) {
    final coursesAsync = ref.watch(coursesProvider);
    final primaryColor = AppTheme.primaryOf(context);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
          child: _SectionTitle(
            'Target Batches & Courses',
            action: TextButton(
              onPressed: () => context.push('/courses'),
              child: Text(
                loc.tr('see_all'),
                style: TextStyle(
                    color: primaryColor,
                    fontSize: AppFontSize.body,
                    fontWeight: FontWeight.bold),
              ),
            ),
          ),
        ),
        const SizedBox(height: AppSpacing.md),
        coursesAsync.when(
          loading: () => const LoadingShimmer(height: 152),
          error: (_, __) => const SizedBox.shrink(),
          data: (courses) {
            if (courses.isEmpty) return const SizedBox.shrink();
            return SizedBox(
              height: 180, // banner + 2-line title + meta/price row
              child: ListView.builder(
                scrollDirection: Axis.horizontal,
                physics: const BouncingScrollPhysics(),
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
                itemCount: courses.length,
                itemBuilder: (context, i) {
                  final course = courses[i];
                  return _CourseHomeCard(course: course);
                },
              ),
            );
          },
        ),
      ],
    );
  }

  // 7. Core Preparation Portal 9-Grid (Matching Website Section 3.44)
  Widget _buildPreparationPortalGrid(
      BuildContext context, AppLocalizations loc) {
    final primary = AppTheme.primaryOf(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final textPrimary = AppTheme.textPrimaryOf(context);

    // 8 shortcuts = two clean rows of four. Everything else lives in Explore.
    const items = [
      (
        'Current affairs',
        Icons.newspaper_rounded,
        '/current-affairs',
        null,
        null
      ),
      (
        'Daily quiz',
        Icons.local_fire_department_rounded,
        '/test/daily-quiz-today/instructions',
        'HOT',
        null
      ),
      ('PYQ papers', Icons.description_rounded, '/pyq', null, null),
      ('Syllabus', Icons.explore_rounded, '/syllabus-strategy', null, null),
      ('NCERT', Icons.menu_book_rounded, '/downloads/ncert', null, null),
      (
        'Mains notes',
        Icons.lightbulb_rounded,
        '/downloads/value-added-mains',
        null,
        null
      ),
      (
        "Toppers' copies",
        Icons.fact_check_rounded,
        '/downloads/toppers-copies',
        null,
        null
      ),
      (
        'FA books',
        Icons.auto_stories_rounded,
        '/downloads/fa-publication',
        'NEW',
        'assets/images/favicon.png'
      ),
    ];

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
      child: Container(
        padding: const EdgeInsets.fromLTRB(AppSpacing.sm, AppSpacing.lg, AppSpacing.sm, AppSpacing.sm),
        decoration: AppTheme.iOSCardDecoration(context),
        child: GridView.builder(
          itemCount: items.length,
          shrinkWrap: true,
          padding: EdgeInsets.zero,
          physics: const NeverScrollableScrollPhysics(),
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 4,
            mainAxisExtent: 92,
          ),
          itemBuilder: (context, idx) {
            final (title, icon, path, badge, asset) = items[idx];
            return ApplePressable(
              onTap: () => context.push(path),
              scaleDown: 0.92,
              enableHaptic: true,
              child: Column(
                children: [
                  Badge(
                    isLabelVisible: badge != null,
                    label: Text(badge ?? '',
                        style: const TextStyle(
                            fontSize: AppFontSize.caption,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 0.3)),
                    backgroundColor: const Color(0xFFDC2626),
                    largeSize: 20,
                    padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm),
                    offset: const Offset(-4, -4),
                    child: Container(
                      width: 52,
                      height: 52,
                      decoration: BoxDecoration(
                        color: primary.withValues(alpha: isDark ? 0.16 : 0.08),
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: asset != null
                          ? Padding(
                              padding: const EdgeInsets.all(AppSpacing.md),
                              child: Image.asset(asset, fit: BoxFit.contain))
                          : Icon(icon, color: primary, size: 24),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  Text(
                    title,
                    textAlign: TextAlign.center,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                        fontSize: AppFontSize.caption,
                        fontWeight: FontWeight.w500,
                        height: 1.2,
                        color: textPrimary),
                  ),
                ],
              ),
            );
          },
        ),
      ),
    );
  }
}

/// Shared shell for Home rail cards: same look as the Test Series page card
/// (poster edge to edge, tag on the poster, title, then one meta/price line).
class _RailCard extends StatelessWidget {
  final double width;
  final String? imageUrl;
  final double imageAspect;
  final BoxFit imageFit;
  final String? tag;
  final String title;
  final String meta;
  final String price;
  final bool isFree;
  final VoidCallback onTap;

  const _RailCard({
    required this.width,
    required this.imageUrl,
    required this.imageAspect,
    this.imageFit = BoxFit.cover,
    required this.tag,
    required this.title,
    required this.meta,
    required this.price,
    required this.isFree,
    required this.onTap,
  });

  static String? absolute(String? url) {
    if (url == null || url.trim().isEmpty) return null;
    final u = url.trim();
    if (u.startsWith('http')) return u;
    return u.startsWith('/') ? 'https://finalattemptias.com$u' : 'https://finalattemptias.com/$u';
  }

  @override
  Widget build(BuildContext context) {
    final primary = AppTheme.primaryOf(context);
    final placeholder = Container(
      color: primary.withValues(alpha: 0.08),
      child: Center(child: Icon(Icons.school_rounded, color: primary, size: 28)),
    );
    return Padding(
      padding: const EdgeInsets.only(right: AppSpacing.md),
      child: SizedBox(
        width: width,
        child: ApplePressable(
          scaleDown: 0.96,
          enableHaptic: true,
          onTap: onTap,
          child: Container(
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(AppRadius.card),
              boxShadow: AppGlow.soft(context),
            ),
            child: Material(
            color: AppTheme.cardBgOf(context),
            borderRadius: BorderRadius.circular(AppRadius.card),
            clipBehavior: Clip.antiAlias,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Stack(
                  children: [
                    AspectRatio(
                      aspectRatio: imageAspect,
                      child: imageUrl == null
                          ? placeholder
                          : Container(
                              color: primary.withValues(alpha: 0.05),
                              child: Image.network(imageUrl!,
                                  fit: imageFit, errorBuilder: (_, __, ___) => placeholder),
                            ),
                    ),
                    if (tag != null && tag!.isNotEmpty)
                      Positioned(
                        left: 8,
                        top: 8,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                          decoration: BoxDecoration(
                            color: Colors.black.withValues(alpha: 0.55),
                            borderRadius: BorderRadius.circular(AppRadius.pill),
                          ),
                          child: Text(tag!.toUpperCase(),
                              style: const TextStyle(
                                  color: Colors.white, fontSize: AppFontSize.caption, fontWeight: FontWeight.w700, letterSpacing: 0.3)),
                        ),
                      ),
                  ],
                ),
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(AppSpacing.md, AppSpacing.md, AppSpacing.md, AppSpacing.md),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          title,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: AppText.cardTitle.copyWith(height: 1.3, color: AppTheme.textPrimaryOf(context)),
                        ),
                        Row(
                          children: [
                            Expanded(
                              child: Text(meta,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: AppText.caption.copyWith(color: AppTheme.textMutedOf(context))),
                            ),
                            Text(
                              price,
                              style: AppText.cardTitle.copyWith(
                                color: isFree ? const Color(0xFF16A34A) : AppTheme.textPrimaryOf(context),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
          ),
        ),
      ),
    );
  }
}

class _CourseHomeCard extends StatelessWidget {
  final CourseModel course;
  const _CourseHomeCard({required this.course});

  @override
  Widget build(BuildContext context) => _RailCard(
        width: 240,
        imageUrl: _RailCard.absolute(course.thumbnail),
        imageAspect: 2135 / 736, // course banners are ~2.9:1
        imageFit: BoxFit.contain, // mixed banner shapes: never crop text
        tag: course.category,
        title: course.title,
        meta: course.duration ?? 'Batch access',
        price: course.fee != null ? '₹${course.fee}' : 'Enquire',
        isFree: false,
        onTap: () => context.push('/courses/${course.id}'),
      );
}

class _TestSeriesHomeCard extends StatelessWidget {
  final TestSeries series;
  const _TestSeriesHomeCard({required this.series});

  @override
  Widget build(BuildContext context) {
    final p = series.discountedPrice ?? series.price;
    return _RailCard(
      width: 220,
      imageUrl: _RailCard.absolute(series.thumbnailUrl ?? series.bannerUrl),
      imageAspect: 16 / 9,
      tag: series.examCategory,
      title: series.title,
      meta: '${series.totalTests} tests',
      price: p > 0 ? '₹${p.toInt()}' : 'Free',
      isFree: p <= 0,
      onTap: () => context.push('/test-series/${series.id}'),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  final String title;
  final Widget? action;

  const _SectionTitle(this.title, {this.action});

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          title,
          style: AppText.sectionTitle
              .copyWith(color: AppTheme.textPrimaryOf(context)),
        ),
        if (action != null) action!,
      ],
    );
  }
}

class _HeroImageCarouselSlider extends StatefulWidget {
  final SiteSettingsModel? settings;
  final List<TestSeries> testSeriesList;

  const _HeroImageCarouselSlider({
    this.settings,
    required this.testSeriesList,
  });

  @override
  State<_HeroImageCarouselSlider> createState() =>
      _HeroImageCarouselSliderState();
}

class _HeroImageCarouselSliderState extends State<_HeroImageCarouselSlider> {
  late final PageController _pageController;
  int _currentIndex = 0;
  Timer? _timer;

  /// Phone banners (4:3) when admin has set them, else the wide website banners.
  bool get _usesMobileBanners =>
      (widget.settings?.heroMobileImageUrl ?? '').trim().isNotEmpty;

  List<String> _resolveImageUrls() {
    final rawUrls = _usesMobileBanners
        ? widget.settings?.heroMobileImageUrl
        : widget.settings?.heroImageUrl;
    if (rawUrls != null && rawUrls.trim().isNotEmpty) {
      final split = rawUrls
          .split(',')
          .map((s) => s.trim())
          .where((s) => s.isNotEmpty)
          .toList();
      if (split.isNotEmpty) {
        return split.map((url) {
          if (url.startsWith('http://') || url.startsWith('https://')) {
            return url;
          }
          if (url.startsWith('/')) return 'https://finalattemptias.com$url';
          return 'https://finalattemptias.com/$url';
        }).toList();
      }
    }
    return [];
  }

  @override
  void initState() {
    super.initState();
    _pageController = PageController(initialPage: 0);
    _timer = Timer.periodic(const Duration(seconds: 4), (timer) {
      if (!mounted) return;
      if (_pageController.hasClients) {
        final urls = _resolveImageUrls();
        final itemCount = urls.isNotEmpty ? urls.length : 4;
        final nextPage = (_currentIndex + 1) % itemCount;
        _pageController.animateToPage(
          nextPage,
          duration: const Duration(milliseconds: 600),
          curve: Curves.fastOutSlowIn,
        );
      }
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _pageController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final imageUrls = _resolveImageUrls();
    final testSeriesList = widget.testSeriesList;
    final featuredSeries =
        testSeriesList.isNotEmpty ? testSeriesList.first : null;

    if (imageUrls.isNotEmpty) {
      // IMAGE SLIDER MODE (matching main website hero image carousel slider)
      return Column(
        children: [
          Container(
            margin: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
            width: double.infinity,
            decoration: BoxDecoration(
              color: isDark ? const Color(0xFF0F172A) : const Color(0xFFF1F5F9),
              borderRadius: BorderRadius.circular(AppRadius.sheet),
              boxShadow: AppGlow.accent(context, AppTheme.primaryBlue),
            ),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(AppRadius.sheet),
              child: AspectRatio(
                // Phone banners are 4:3 (1200x900); the wide ones match the website (3840x1326)
                aspectRatio: _usesMobileBanners ? 4 / 3 : 3840 / 1326,
                child: PageView.builder(
                  controller: _pageController,
                  itemCount: imageUrls.length,
                  onPageChanged: (index) {
                    setState(() => _currentIndex = index);
                  },
                  itemBuilder: (context, index) {
                    final imgUrl = imageUrls[index];
                    return InkWell(
                      onTap: () {
                        if (featuredSeries != null) {
                          context.push('/test-series/${featuredSeries.id}');
                        } else {
                          context.go('/test-series');
                        }
                      },
                      child: Image.network(
                        imgUrl,
                        fit: BoxFit.cover,
                        width: double.infinity,
                        height: double.infinity,
                        gaplessPlayback: true,
                        filterQuality: FilterQuality.medium,
                        errorBuilder: (context, error, stackTrace) {
                          return _buildFallbackCard(
                              context, index, isDark, featuredSeries);
                        },
                        loadingBuilder: (context, child, loadingProgress) {
                          if (loadingProgress == null) return child;
                          return AnimatedContainer(
                            duration: const Duration(milliseconds: 200),
                            color: isDark
                                ? const Color(0xFF1E293B)
                                : const Color(0xFFE2E8F0),
                            child: const Center(
                              child: SizedBox(
                                width: AppSpacing.xl,
                                height: AppSpacing.xl,
                                child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    color: AppColors.primaryBlue),
                              ),
                            ),
                          );
                        },
                      ),
                    );
                  },
                ),
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.md),

          // Indicator Dots
          if (imageUrls.length > 1)
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: List.generate(
                imageUrls.length,
                (index) => AnimatedContainer(
                  duration: const Duration(milliseconds: 300),
                  margin: const EdgeInsets.symmetric(horizontal: AppSpacing.xs),
                  width: _currentIndex == index ? 24 : 8,
                  height: 8,
                  decoration: BoxDecoration(
                    color: _currentIndex == index
                        ? AppTheme.primaryOf(context)
                        : AppTheme.textMutedOf(context).withValues(alpha: 0.3),
                    borderRadius: BorderRadius.circular(AppRadius.md),
                  ),
                ),
              ),
            ),
        ],
      );
    }

    // FALLBACK CAROUSEL BANNER CARDS
    final fallbackSlides = [
      _SlideData(
        tag: 'FEATURED TEST • PRELIMS',
        title: featuredSeries?.title ?? 'BPSC Prelims PYQ Test Series 2026',
        subtitle: featuredSeries != null
            ? '${featuredSeries.totalTests} Tests • ${featuredSeries.freeTestsCount} Free Mocks • ${featuredSeries.language}'
            : '40 Tests • 1 Free Mock • Bilingual',
        buttonText: 'Start Practice Test',
        buttonIcon: Icons.play_arrow_rounded,
        gradient: isDark
            ? [const Color(0xFF1E3A8A), const Color(0xFF1D4ED8)]
            : [const Color(0xFF1E3A8A), const Color(0xFF2563EB)],
        onTap: () {
          if (featuredSeries != null) {
            context.push('/test-series/${featuredSeries.id}');
          } else {
            context.go('/test-series');
          }
        },
      ),
      _SlideData(
        tag: 'ADMISSIONS OPEN • BATCH 2026',
        title: '71st BPSC Foundation & Prelims Master Batch',
        subtitle:
            'Live Classes • Daily Mains Copy Evaluation • Bilingual Study Notes',
        buttonText: 'Explore Course',
        buttonIcon: Icons.school_rounded,
        gradient: isDark
            ? [const Color(0xFF0F172A), const Color(0xFF334155)]
            : [const Color(0xFF0F172A), const Color(0xFF1E293B)],
        onTap: () => context.push('/courses'),
      ),
      _SlideData(
        tag: 'DAILY UPDATE • BILINGUAL',
        title: 'Daily Current Affairs & Editorial Analysis',
        subtitle:
            'National, International & Bihar Special Mains Analysis with MCQs',
        buttonText: 'Read Today\'s CA',
        buttonIcon: Icons.newspaper_rounded,
        gradient: isDark
            ? [const Color(0xFF065F46), const Color(0xFF047857)]
            : [const Color(0xFF047857), const Color(0xFF10B981)],
        onTap: () => context.push('/current-affairs'),
      ),
      _SlideData(
        tag: 'FREE DOWNLOADS • PYQ BANK',
        title: 'Official 10+ Years PYQs & NCERT Study Notes',
        subtitle:
            'Download Prelims & Mains Past Year Question Papers with Answer Keys',
        buttonText: 'Practice PYQs',
        buttonIcon: Icons.library_books_rounded,
        gradient: isDark
            ? [const Color(0xFF78350F), const Color(0xFFB45309)]
            : [const Color(0xFFB45309), const Color(0xFFF59E0B)],
        onTap: () => context.push('/pyq'),
      ),
    ];

    return Column(
      children: [
        SizedBox(
          height: 184,
          child: PageView.builder(
            controller: _pageController,
            itemCount: fallbackSlides.length,
            onPageChanged: (index) {
              setState(() => _currentIndex = index);
            },
            itemBuilder: (context, index) {
              final slide = fallbackSlides[index];
              return Padding(
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
                child: Container(
                  padding: const EdgeInsets.all(AppSpacing.lg),
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      colors: slide.gradient,
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                    ),
                    borderRadius: BorderRadius.circular(24),
                    border: Border.all(
                      color:
                          Colors.white.withValues(alpha: isDark ? 0.20 : 0.40),
                      width: 1.2,
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: AppSpacing.md, vertical: AppSpacing.xs),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.18),
                              borderRadius: BorderRadius.circular(AppRadius.md),
                            ),
                            child: Text(
                              slide.tag,
                              style: const TextStyle(
                                fontSize: AppFontSize.caption,
                                fontWeight: FontWeight.bold,
                                color: Colors.white,
                                letterSpacing: 0.6,
                              ),
                            ),
                          ),
                          const Icon(Icons.arrow_forward_ios_rounded,
                              color: Colors.white70, size: 14),
                        ],
                      ),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            slide.title,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: AppText.headerTitle.copyWith(
                              color: Colors.white,
                              height: 1.2,
                            ),
                          ),
                          const SizedBox(height: AppSpacing.xs),
                          Text(
                            slide.subtitle,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                                fontSize: AppFontSize.caption, color: Colors.white70),
                          ),
                        ],
                      ),
                      ElevatedButton.icon(
                        onPressed: slide.onTap,
                        icon: Icon(slide.buttonIcon, size: 18),
                        label: Text(slide.buttonText),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: Colors.white,
                          foregroundColor: slide.gradient.first,
                          elevation: 0,
                          padding: const EdgeInsets.symmetric(
                              horizontal: 20, vertical: AppSpacing.sm),
                          shape: RoundedRectangleBorder(
                              borderRadius:
                                  BorderRadius.circular(AppRadius.sheet)),
                          textStyle: const TextStyle(
                              fontSize: AppFontSize.caption, fontWeight: FontWeight.bold),
                        ),
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
        ),
        const SizedBox(height: AppSpacing.md),

        // Indicator Dots
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: List.generate(
            fallbackSlides.length,
            (index) => AnimatedContainer(
              duration: const Duration(milliseconds: 300),
              margin: const EdgeInsets.symmetric(horizontal: AppSpacing.xs),
              width: _currentIndex == index ? 22 : 6,
              height: 8,
              decoration: BoxDecoration(
                color: _currentIndex == index
                    ? AppTheme.primaryOf(context)
                    : AppTheme.textMutedOf(context).withValues(alpha: 0.3),
                borderRadius: BorderRadius.circular(AppRadius.md),
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildFallbackCard(BuildContext context, int index, bool isDark,
      TestSeries? featuredSeries) {
    return Container(
      color: isDark ? const Color(0xFF1E293B) : const Color(0xFF2563EB),
      padding: const EdgeInsets.all(AppSpacing.lg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(
            featuredSeries?.title ?? 'Final Attempt - IAS & BPSC Prep',
            style: const TextStyle(
                color: Colors.white, fontSize: AppFontSize.title, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: AppSpacing.xs),
          const Text(
            'Explore test series, daily current affairs, and mentorship.',
            style: TextStyle(color: Colors.white70, fontSize: AppFontSize.caption),
          ),
        ],
      ),
    );
  }
}

class _SlideData {
  final String tag;
  final String title;
  final String subtitle;
  final String buttonText;
  final IconData buttonIcon;
  final List<Color> gradient;
  final VoidCallback onTap;

  _SlideData({
    required this.tag,
    required this.title,
    required this.subtitle,
    required this.buttonText,
    required this.buttonIcon,
    required this.gradient,
    required this.onTap,
  });
}
