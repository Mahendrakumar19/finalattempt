import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/theme/app_theme.dart';
import '../../core/services/storage_service.dart';
import '../../models/course_model.dart';
import '../../models/test_series_model.dart';
import '../../providers/courses_provider.dart';
import '../../providers/student_provider.dart';
import '../../providers/test_series_provider.dart';
import '../../widgets/top_header_actions.dart';
import '../../widgets/apple_pressable.dart';
import 'course_viewer_screen.dart';
import 'upload_mains_modal.dart';

class StudentDashboardScreen extends ConsumerStatefulWidget {
  const StudentDashboardScreen({super.key});

  @override
  ConsumerState<StudentDashboardScreen> createState() =>
      _StudentDashboardScreenState();
}

class _StudentDashboardScreenState extends ConsumerState<StudentDashboardScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;

  final List<String> _tabs = [
    'Overview',
    'Courses',
    'Prelims',
    'Mains',
    'Analytics',
    'Mentor',
  ];

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: _tabs.length, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final storage = ref.read(storageServiceProvider);
    final userName = storage.getUserName() ?? 'Aspirant';
    final cardBg = AppTheme.cardBgOf(context);
    final borderCol = AppTheme.borderOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);
    final textMuted = AppTheme.textMutedOf(context);

    final enrollmentsAsync = ref.watch(enrollmentsProvider);
    final coursesAsync = ref.watch(coursesProvider);
    final testSeriesAsync = ref.watch(testSeriesListProvider);
    final attemptsAsync = ref.watch(studentQuizAttemptsProvider);
    final submissionsAsync = ref.watch(studentMainsSubmissionsProvider);
    final mainsTestsAsync = ref.watch(mainsTestsProvider(null));
    final analyticsAsync = ref.watch(studentAnalyticsProvider);

    return Scaffold(
      backgroundColor: AppTheme.bgOf(context),
      appBar: AppBar(
        automaticallyImplyLeading: false,
        backgroundColor: cardBg,
        elevation: 0,
        scrolledUnderElevation: 0,
        title: Row(
          children: [
            Container(
              width: AppSize.iconBox,
              height: AppSize.iconBox,
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [Color(0xFF2563EB), Color(0xFF4F46E5)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                shape: BoxShape.circle,
                border: Border.all(color: Colors.white.withValues(alpha: 0.2)),
              ),
              child: Center(
                child: Text(
                  userName.isNotEmpty ? userName[0].toUpperCase() : 'S',
                  style: const TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.bold,
                      fontSize: AppFontSize.title),
                ),
              ),
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'My dashboard',
                    style: AppText.caption.copyWith(color: textMuted),
                  ),
                  Text(
                    userName,
                    style: AppText.headerTitle.copyWith(color: textPrimary),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'My Profile',
            onPressed: () => context.push('/student/profile'),
            icon: Icon(Icons.person_outline_rounded,
                color: textPrimary, size: 22),
          ),
          const TopHeaderActions(compact: true, showAvatar: false),
          const SizedBox(width: AppSpacing.sm),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(48),
          child: Container(
            color: cardBg,
            child: TabBar(
              controller: _tabController,
              isScrollable: true,
              tabAlignment: TabAlignment.start,
              physics: const BouncingScrollPhysics(),
              labelColor: AppTheme.primaryOf(context),
              unselectedLabelColor: textMuted,
              labelStyle:
                  const TextStyle(fontSize: AppFontSize.body, fontWeight: FontWeight.w700),
              unselectedLabelStyle:
                  const TextStyle(fontSize: AppFontSize.body, fontWeight: FontWeight.w500),
              indicatorColor: AppTheme.primaryOf(context),
              indicatorWeight: 3,
              indicatorSize: TabBarIndicatorSize.label,
              dividerColor: borderCol,
              tabs: _tabs.map((tab) => Tab(text: tab)).toList(),
            ),
          ),
        ),
      ),
      body: AmbientBackground(
        child: TabBarView(
        controller: _tabController,
        children: [
          // 1. Overview Dashboard
          _buildOverviewTab(
            context,
            userName,
            enrollmentsAsync,
            attemptsAsync,
            submissionsAsync,
            coursesAsync,
            testSeriesAsync,
          ),

          // 2. My Courses Tab
          _buildCoursesTab(context, enrollmentsAsync, coursesAsync),

          // 3. Prelims Tests & Attempts Tab
          _buildPrelimsTab(context, attemptsAsync, testSeriesAsync),

          // 4. Mains Tests, Papers & Evaluations Tab
          _buildMainsTab(context, submissionsAsync, mainsTestsAsync),

          // 5. Performance Analytics Tab
          _buildAnalyticsTab(
              context, analyticsAsync, attemptsAsync, enrollmentsAsync),

          // 6. Mentor Connect Tab
          _buildMentorConnectTab(context),
        ],
        ),
      ),
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // TAB 1: OVERVIEW DASHBOARD
  // ══════════════════════════════════════════════════════════════════════════
  Widget _buildOverviewTab(
    BuildContext context,
    String userName,
    AsyncValue<List<Enrollment>> enrollmentsAsync,
    AsyncValue<List<dynamic>> attemptsAsync,
    AsyncValue<List<dynamic>> submissionsAsync,
    AsyncValue<List<CourseModel>> coursesAsync,
    AsyncValue<List<TestSeries>> testSeriesAsync,
  ) {
    final textPrimary = AppTheme.textPrimaryOf(context);
    final textMuted = AppTheme.textMutedOf(context);

    final enrolledList = enrollmentsAsync.valueOrNull ?? [];
    final attemptsList = attemptsAsync.valueOrNull ?? [];
    final submissionsList = submissionsAsync.valueOrNull ?? [];

    int avgProgress = 0;
    if (enrolledList.isNotEmpty) {
      final sum =
          enrolledList.fold<int>(0, (prev, e) => prev + e.completionPercentage);
      avgProgress = (sum / enrolledList.length).round();
    }

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(enrollmentsProvider);
        ref.invalidate(studentQuizAttemptsProvider);
        ref.invalidate(studentMainsSubmissionsProvider);
        ref.invalidate(studentAnalyticsProvider);
      },
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.lg, AppSpacing.lg, 120),
        physics: const AlwaysScrollableScrollPhysics(
            parent: BouncingScrollPhysics()),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // The one main thing on this screen: overall progress, on the hero
            // gradient, with the three counts as glass tiles below it.
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(AppSpacing.xl),
              decoration: BoxDecoration(
                gradient: AppGlow.hero,
                borderRadius: BorderRadius.circular(AppRadius.sheet),
                boxShadow: AppGlow.accent(context, AppTheme.secondaryBlue),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Course progress',
                    style: AppText.caption.copyWith(color: Colors.white.withValues(alpha: 0.72)),
                  ),
                  const SizedBox(height: AppSpacing.xs),
                  Text(
                    enrolledList.isEmpty ? 'Not started' : '$avgProgress%',
                    style: AppText.display.copyWith(color: Colors.white),
                  ),
                  const SizedBox(height: AppSpacing.md),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(AppRadius.pill),
                    child: LinearProgressIndicator(
                      value: enrolledList.isEmpty ? 0 : avgProgress / 100,
                      minHeight: 8,
                      backgroundColor: Colors.white.withValues(alpha: 0.16),
                      valueColor: const AlwaysStoppedAnimation(AppTheme.accentGold),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.lg),
                  Row(
                    children: [
                      _StatTile(
                        icon: Icons.menu_book_rounded,
                        label: 'Courses',
                        value: enrolledList.length.toString(),
                      ),
                      const SizedBox(width: AppSpacing.sm),
                      _StatTile(
                        icon: Icons.quiz_outlined,
                        label: 'Prelims',
                        value: attemptsList.length.toString(),
                      ),
                      const SizedBox(width: AppSpacing.sm),
                      _StatTile(
                        icon: Icons.assignment_turned_in_outlined,
                        label: 'Mains',
                        value: submissionsList.length.toString(),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: AppSpacing.section),

            // Quick Hub Actions
            Text(
              'Shortcuts',
              style: AppText.sectionTitle.copyWith(color: textPrimary),
            ),
            const SizedBox(height: AppSpacing.md),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _QuickActionPill(
                  icon: Icons.upload_file_rounded,
                  label: 'Upload Mains',
                  color: AppTheme.primaryOf(context),
                  onTap: () => UploadMainsModal.show(context),
                ),
                const SizedBox(width: AppSpacing.md),
                _QuickActionPill(
                  icon: Icons.quiz_rounded,
                  label: 'Daily Quiz',
                  color: AppTheme.primaryOf(context),
                  onTap: () =>
                      context.push('/test/daily-quiz-today/instructions'),
                ),
                const SizedBox(width: AppSpacing.md),
                _QuickActionPill(
                  icon: Icons.newspaper_rounded,
                  label: 'Current Affairs',
                  color: AppTheme.primaryOf(context),
                  onTap: () => context.push('/current-affairs'),
                ),
                const SizedBox(width: AppSpacing.md),
                _QuickActionPill(
                  icon: Icons.chat_bubble_outline_rounded,
                  label: 'Doubt Chat',
                  color: AppTheme.primaryOf(context),
                  onTap: () => context.go('/chat'),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.section),

            // Recent Enrolled Courses
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'Continue Learning',
                  style: AppText.sectionTitle.copyWith(color: textPrimary),
                ),
                TextButton(
                  onPressed: () => _tabController.animateTo(1),
                  child: Text('View All',
                      style: TextStyle(
                          color: AppTheme.primaryOf(context),
                          fontSize: AppFontSize.caption,
                          fontWeight: FontWeight.w700)),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.sm),

            if (enrolledList.isEmpty)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(AppSpacing.xl),
                decoration: AppTheme.iOSCardDecoration(context),
                child: Column(
                  children: [
                    Icon(Icons.school_outlined, size: 40, color: textMuted),
                    const SizedBox(height: AppSpacing.md),
                    Text(
                      'No Enrolled Courses Yet',
                      style: AppText.cardTitle.copyWith(color: textPrimary),
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    Text(
                      'Enroll in a course or test series to access lectures, tests & study materials.',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: AppFontSize.caption, color: textMuted),
                    ),
                    const SizedBox(height: AppSpacing.lg),
                    ElevatedButton.icon(
                      onPressed: () => context.push('/courses'),
                      icon: const Icon(Icons.explore_rounded, size: 16),
                      label: const Text('Browse Programs'),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppTheme.primaryBlue,
                        foregroundColor: Colors.white,
                        shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(AppRadius.md)),
                      ),
                    ),
                  ],
                ),
              )
            else
              ...enrolledList.take(3).map((e) => _buildCourseCard(context, e)),

            const SizedBox(height: AppSpacing.xl),

            // Mains Evaluation Callout Banner
            Container(
              padding: const EdgeInsets.all(AppSpacing.lg),
              decoration: BoxDecoration(
                color: AppTheme.cardBgOf(context), // Clean minimal: flat card
                borderRadius: BorderRadius.circular(AppRadius.card),
                border: Border.all(color: AppTheme.borderOf(context)),
              ),
              child: Row(
                children: [
                  Container(
                    width: AppSize.iconBoxLg,
                    height: AppSize.iconBoxLg,
                    decoration: BoxDecoration(
                      color:
                          AppTheme.primaryOf(context).withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(AppRadius.md),
                    ),
                    child: Icon(Icons.edit_note_rounded,
                        color: AppTheme.primaryOf(context), size: 24),
                  ),
                  const SizedBox(width: AppSpacing.lg),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Mains Answer Evaluation',
                          style: AppText.cardTitle.copyWith(color: textPrimary),
                        ),
                        const SizedBox(height: AppSpacing.xs),
                        Text(
                          'Upload your written answers to receive 1-on-1 feedback and line-by-line mark breakdown.',
                          style: TextStyle(fontSize: AppFontSize.caption, color: textMuted),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: AppSpacing.sm),
                  ElevatedButton(
                    onPressed: () => UploadMainsModal.show(context),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppTheme.primaryOf(context),
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(
                          horizontal: AppSpacing.md, vertical: AppSpacing.sm),
                      shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(AppRadius.md)),
                    ),
                    child: const Text('Upload',
                        style: TextStyle(
                            fontSize: AppFontSize.caption, fontWeight: FontWeight.bold)),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // TAB 2: MY COURSES
  // ══════════════════════════════════════════════════════════════════════════
  Widget _buildCoursesTab(
    BuildContext context,
    AsyncValue<List<Enrollment>> enrollmentsAsync,
    AsyncValue<List<CourseModel>> coursesAsync,
  ) {
    final textPrimary = AppTheme.textPrimaryOf(context);
    final textMuted = AppTheme.textMutedOf(context);

    return enrollmentsAsync.when(
      loading: () => Center(
          child: CircularProgressIndicator(color: AppTheme.primaryOf(context))),
      error: (e, _) => Center(
          child:
              Text('Error: $e', style: const TextStyle(color: AppTheme.error))),
      data: (allEnrollments) {
        final packages = ref.watch(purchasedPackagesProvider).valueOrNull ?? [];
        // A series that is listed as a package is not repeated as a course
        final enrollments = allEnrollments
            .where((e) =>
                e.totalLessons > 0 ||
                !packages.any((p) => p.seriesId == e.courseId))
            .toList();
        if (enrollments.isEmpty && packages.isEmpty) {
          return Center(
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.xl),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(Icons.school_outlined, size: 54, color: textMuted),
                  const SizedBox(height: AppSpacing.md),
                  Text('No Courses Enrolled',
                      style: AppText.sectionTitle.copyWith(color: textPrimary)),
                  const SizedBox(height: AppSpacing.xs),
                  Text(
                      'Start your preparation with our GS foundation and optional programs.',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: AppFontSize.caption, color: textMuted)),
                  const SizedBox(height: AppSpacing.lg),
                  ElevatedButton(
                    onPressed: () => context.push('/courses'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppTheme.primaryBlue,
                      foregroundColor: Colors.white,
                    ),
                    child: const Text('Explore Courses'),
                  ),
                ],
              ),
            ),
          );
        }

        return RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(enrollmentsProvider);
            ref.invalidate(purchasedPackagesProvider);
          },
          child: ListView.builder(
            padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.lg, AppSpacing.lg, 120),
            physics: const AlwaysScrollableScrollPhysics(
                parent: BouncingScrollPhysics()),
            itemCount: packages.length + enrollments.length,
            itemBuilder: (context, i) => i < packages.length
                ? _buildPackageCard(context, packages[i])
                : _buildCourseCard(context, enrollments[i - packages.length]),
          ),
        );
      },
    );
  }

  Widget _buildPackageCard(BuildContext context, PurchasedPackage p) {
    final tests = p.testCount > 0
        ? ' • ${p.testCount} ${p.testCount == 1 ? 'test' : 'tests'}'
        : '';
    return Card(
      margin: const EdgeInsets.only(bottom: AppSpacing.md),
      color: AppTheme.cardBgOf(context),
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.card),
        side: BorderSide(color: AppTheme.borderOf(context)),
      ),
      clipBehavior: Clip.antiAlias,
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.sm),
        leading: const Icon(Icons.layers_rounded,
            color: Color(0xFFD97706), size: 28),
        title: Text(
          p.seriesTitle,
          style: AppText.cardTitle
              .copyWith(color: AppTheme.textPrimaryOf(context)),
        ),
        subtitle: Text(
          'Test Series • ${p.name}$tests',
          style: TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMutedOf(context)),
        ),
        trailing: const Icon(Icons.chevron_right_rounded),
        onTap: () => context.push('/test-series/${p.seriesId}'),
      ),
    );
  }

  Widget _buildCourseCard(BuildContext context, Enrollment e) {
    final cardBg = AppTheme.cardBgOf(context);
    final borderCol = AppTheme.borderOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);
    final textMuted = AppTheme.textMutedOf(context);

    final isTestSeries = (e.totalLessons <= 0 &&
        !e.courseId.startsWith('c-') &&
        !e.courseId.startsWith('course-') &&
        (e.testSeriesSlug != null ||
            e.courseId.startsWith('ts-') ||
            e.courseId.startsWith('bpsc-test-series') ||
            e.courseId.startsWith('bpsc-prelims-pyq') ||
            e.courseId.contains('test-series') ||
            e.category.toLowerCase().contains('test series') ||
            e.title.toLowerCase().contains('test series')));

    final clampedProgress = (e.completionPercentage).clamp(0, 100);

    return Container(
      margin: const EdgeInsets.only(bottom: AppSpacing.md),
      decoration: BoxDecoration(
        color: cardBg,
        borderRadius: BorderRadius.circular(AppRadius.card),
        border: Border.all(color: borderCol),
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(AppRadius.card),
          onTap: () {
            if (isTestSeries) {
              final targetSlug =
                  (e.testSeriesSlug != null && e.testSeriesSlug!.isNotEmpty)
                      ? e.testSeriesSlug!
                      : e.courseId;
              context.push('/test-series/$targetSlug');
            } else {
              Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => CourseViewerScreen(
                    courseId: e.courseId,
                    courseTitle: e.title,
                  ),
                ),
              );
            }
          },
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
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
                        color: AppTheme.primaryOf(context),
                        borderRadius: BorderRadius.circular(AppRadius.md),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: (e.thumbnailUrl != null &&
                              e.thumbnailUrl!.trim().isNotEmpty)
                          ? Image.network(
                              e.thumbnailUrl!.trim().startsWith('/')
                                  ? 'https://finalattemptias.com${e.thumbnailUrl!.trim()}'
                                  : e.thumbnailUrl!.trim(),
                              fit: BoxFit.cover,
                              errorBuilder: (_, __, ___) => Center(
                                child: Text(
                                  e.title.trim().isNotEmpty
                                      ? e.title
                                          .trim()
                                          .substring(0, 1)
                                          .toUpperCase()
                                      : (isTestSeries ? 'T' : 'C'),
                                  style: const TextStyle(
                                      color: Colors.white,
                                      fontWeight: FontWeight.bold,
                                      fontSize: AppFontSize.body),
                                ),
                              ),
                            )
                          : Center(
                              child: Text(
                                e.title.trim().isNotEmpty
                                    ? e.title
                                        .trim()
                                        .substring(0, 1)
                                        .toUpperCase()
                                    : (isTestSeries ? 'T' : 'C'),
                                style: const TextStyle(
                                    color: Colors.white,
                                    fontWeight: FontWeight.bold,
                                    fontSize: AppFontSize.body),
                              ),
                            ),
                    ),
                    const SizedBox(width: AppSpacing.md),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            e.title.trim().isNotEmpty
                                ? e.title
                                : (isTestSeries ? 'Test series' : 'Course'),
                            style:
                                AppText.cardTitle.copyWith(color: textPrimary),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                          ),
                          const SizedBox(height: AppSpacing.xs),
                          Text(
                            '${e.category} • Enrolled on ${e.enrolledAt.length > 10 ? e.enrolledAt.substring(0, 10) : e.enrolledAt}',
                            style: TextStyle(fontSize: AppFontSize.caption, color: textMuted),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: AppSpacing.md),
                if (clampedProgress <= 0)
                  // A row of 0% bars reads as broken; say what it means instead.
                  Row(
                    children: [
                      Icon(Icons.play_circle_outline_rounded,
                          size: 16, color: AppTheme.primaryOf(context)),
                      const SizedBox(width: AppSpacing.sm),
                      Text(
                        isTestSeries
                            ? 'Not started yet: take your first test'
                            : 'Not started yet',
                        style: AppText.caption.copyWith(
                            color: AppTheme.primaryOf(context),
                            fontWeight: FontWeight.w600),
                      ),
                    ],
                  )
                else ...[
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        isTestSeries ? 'Tests taken' : 'Course progress',
                        style: const TextStyle(
                            fontSize: AppFontSize.caption,
                            fontWeight: FontWeight.w600,
                            color: AppTheme.textMuted),
                      ),
                      Text(
                        '$clampedProgress%',
                        style: TextStyle(
                            fontSize: AppFontSize.caption,
                            fontWeight: FontWeight.w800,
                            color: AppTheme.primaryOf(context)),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(4),
                    child: LinearProgressIndicator(
                      value: (clampedProgress / 100).clamp(0.0, 1.0),
                      minHeight: 8,
                      backgroundColor: borderCol,
                      valueColor: AlwaysStoppedAnimation<Color>(
                          AppTheme.primaryOf(context)),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // TAB 3: PRELIMS TESTS & QUIZZES
  // ══════════════════════════════════════════════════════════════════════════
  Widget _buildPrelimsTab(
    BuildContext context,
    AsyncValue<List<dynamic>> attemptsAsync,
    AsyncValue<List<TestSeries>> testSeriesAsync,
  ) {
    final cardBg = AppTheme.cardBgOf(context);
    final borderCol = AppTheme.borderOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);
    final textMuted = AppTheme.textMutedOf(context);

    return attemptsAsync.when(
      loading: () => Center(
          child: CircularProgressIndicator(color: AppTheme.primaryOf(context))),
      error: (e, _) => Center(
          child:
              Text('Error: $e', style: const TextStyle(color: AppTheme.error))),
      data: (attempts) {
        return SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.lg, AppSpacing.lg, 120),
          physics: const BouncingScrollPhysics(),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Prelims banner
              Container(
                padding: const EdgeInsets.all(AppSpacing.lg),
                decoration: BoxDecoration(
                  color: const Color(0xFFD97706).withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(AppRadius.card),
                  border: Border.all(
                      color: const Color(0xFFD97706).withValues(alpha: 0.25)),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.timer_outlined,
                        color: Color(0xFFD97706), size: 28),
                    const SizedBox(width: AppSpacing.md),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Prelims Test Attempts & Performance',
                            style: AppText.cardTitle
                                .copyWith(color: const Color(0xFFD97706)),
                          ),
                          Text(
                            'Track your live speed, accuracy and rank progression across full mocks.',
                            style: TextStyle(fontSize: AppFontSize.caption, color: textMuted),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 20),

              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'Attempts History (${attempts.length})',
                    style: AppText.sectionTitle.copyWith(color: textPrimary),
                  ),
                  TextButton.icon(
                    onPressed: () => context.go('/test-series'),
                    icon: const Icon(Icons.add, size: 16),
                    label: const Text('Take Test',
                        style: TextStyle(
                            fontSize: AppFontSize.caption, fontWeight: FontWeight.bold)),
                  ),
                ],
              ),
              const SizedBox(height: AppSpacing.md),

              if (attempts.isEmpty)
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(AppSpacing.xl),
                  decoration: BoxDecoration(
                    color: cardBg,
                    borderRadius: BorderRadius.circular(AppRadius.card),
                    border: Border.all(color: borderCol),
                  ),
                  child: Column(
                    children: [
                      Icon(Icons.quiz_outlined, size: 40, color: textMuted),
                      const SizedBox(height: AppSpacing.md),
                      Text('No Prelims Attempts Yet',
                          style:
                              AppText.cardTitle.copyWith(color: textPrimary)),
                      const SizedBox(height: AppSpacing.xs),
                      Text(
                          'Select any Test Series to practice full mocks, sectional & PYQ tests.',
                          textAlign: TextAlign.center,
                          style: TextStyle(fontSize: AppFontSize.caption, color: textMuted)),
                      const SizedBox(height: AppSpacing.lg),
                      ElevatedButton(
                        onPressed: () => context.go('/test-series'),
                        style: ElevatedButton.styleFrom(
                            backgroundColor: AppTheme.primaryBlue,
                            foregroundColor: Colors.white),
                        child: const Text('Go to Test Series'),
                      ),
                    ],
                  ),
                )
              else
                ...attempts.map((att) {
                  final title = att['quizTitle'] ?? att['title'] ?? 'Mock Test';
                  final score = (att['score'] != null
                      ? (att['score'] as num).toDouble()
                      : 0.0);
                  final maxScore = (att['maxScore'] != null
                      ? (att['maxScore'] as num).toDouble()
                      : 150.0);
                  final timeSecs = (att['timeTakenSecs'] != null
                      ? (att['timeTakenSecs'] as num).toInt()
                      : 0);
                  final quizId = att['quizId']?.toString() ?? '';

                  return Container(
                    margin: const EdgeInsets.only(bottom: AppSpacing.md),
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
                            color:
                                const Color(0xFFD97706).withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(AppRadius.md),
                          ),
                          child: Center(
                            child: Text(
                              '${score.toStringAsFixed(1)}\npts',
                              textAlign: TextAlign.center,
                              style: const TextStyle(
                                  fontSize: AppFontSize.caption,
                                  fontWeight: FontWeight.w900,
                                  color: Color(0xFFD97706)),
                            ),
                          ),
                        ),
                        const SizedBox(width: AppSpacing.md),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(title,
                                  style: TextStyle(
                                      fontSize: AppFontSize.body,
                                      fontWeight: FontWeight.bold,
                                      color: textPrimary),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis),
                              const SizedBox(height: AppSpacing.xs),
                              Text(
                                'Score: ${score.toStringAsFixed(1)} / ${maxScore.toStringAsFixed(0)} • Time: ${(timeSecs / 60).toStringAsFixed(0)} mins',
                                style:
                                    TextStyle(fontSize: AppFontSize.caption, color: textMuted),
                              ),
                            ],
                          ),
                        ),
                        if (quizId.isNotEmpty)
                          IconButton(
                            icon: const Icon(Icons.arrow_forward_ios_rounded,
                                size: 14),
                            onPressed: () =>
                                context.push('/test/$quizId/instructions'),
                          ),
                      ],
                    ),
                  );
                }),
            ],
          ),
        );
      },
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // TAB 4: MAINS TESTS, PAPERS & EVALUATIONS
  // ══════════════════════════════════════════════════════════════════════════
  Widget _buildMainsTab(
    BuildContext context,
    AsyncValue<List<dynamic>> submissionsAsync,
    AsyncValue<List<dynamic>> mainsTestsAsync,
  ) {
    final cardBg = AppTheme.cardBgOf(context);
    final borderCol = AppTheme.borderOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);
    final textMuted = AppTheme.textMutedOf(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    final subs = submissionsAsync.valueOrNull ?? [];
    final tests = mainsTestsAsync.valueOrNull ?? [];

    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.lg, AppSpacing.lg, 120),
      physics: const BouncingScrollPhysics(),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Header Banner Card
          Container(
            padding: const EdgeInsets.all(AppSpacing.lg),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: isDark
                    ? [const Color(0xFF881337), const Color(0xFF4C0519)]
                    : [const Color(0xFFFFF1F2), const Color(0xFFFFE4E6)],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              borderRadius: BorderRadius.circular(AppRadius.card),
              border: Border.all(
                  color: const Color(0xFFF43F5E).withValues(alpha: 0.25)),
            ),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(AppSpacing.md),
                  decoration: BoxDecoration(
                    color: const Color(0xFFE11D48).withValues(alpha: 0.15),
                    borderRadius: BorderRadius.circular(AppRadius.md),
                  ),
                  child: const Icon(Icons.history_edu_rounded,
                      color: Color(0xFFE11D48), size: 26),
                ),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Mains Answer Writing & Evaluation',
                        style: AppText.cardTitle.copyWith(
                          color:
                              isDark ? Colors.white : const Color(0xFF9F1239),
                        ),
                      ),
                      const SizedBox(height: AppSpacing.xs),
                      Text(
                        'Download question papers, upload your handwritten copy, and receive detailed mentor feedback within 48h.',
                        style: TextStyle(
                          fontSize: AppFontSize.caption,
                          color:
                              isDark ? Colors.white70 : const Color(0xFF881337),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: AppSpacing.sm),
                ElevatedButton(
                  onPressed: () => UploadMainsModal.show(context),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFFE11D48),
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(
                        horizontal: AppSpacing.md, vertical: AppSpacing.md),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(AppRadius.md)),
                  ),
                  child: const Text('Upload Copy',
                      style:
                          TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.bold)),
                ),
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.xl),

          // ──────────────────────────────────────────────────────────
          // SECTION 1: AVAILABLE MAINS TEST PAPERS
          // ──────────────────────────────────────────────────────────
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                'Available Mains Papers (${tests.length})',
                style: AppText.sectionTitle.copyWith(color: textPrimary),
              ),
              if (mainsTestsAsync.isLoading)
                SizedBox(
                  width: AppSpacing.lg,
                  height: AppSpacing.lg,
                  child: CircularProgressIndicator(
                      strokeWidth: 2, color: AppTheme.primaryOf(context)),
                ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),

          if (mainsTestsAsync.isLoading && tests.isEmpty)
            Center(
              child: Padding(
                padding: const EdgeInsets.all(AppSpacing.xl),
                child: CircularProgressIndicator(color: AppTheme.primaryOf(context)),
              ),
            )
          else if (tests.isEmpty)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(AppSpacing.lg),
              decoration: BoxDecoration(
                color: cardBg,
                borderRadius: BorderRadius.circular(AppRadius.card),
                border: Border.all(color: borderCol),
              ),
              child: Column(
                children: [
                  Icon(Icons.description_outlined, size: 36, color: textMuted),
                  const SizedBox(height: AppSpacing.sm),
                  Text('No Active Mains Papers',
                      style: TextStyle(
                          fontSize: AppFontSize.body,
                          fontWeight: FontWeight.bold,
                          color: textPrimary)),
                  const SizedBox(height: AppSpacing.xs),
                  Text(
                      'New tests and mock assignments will appear here once published.',
                      style: TextStyle(fontSize: AppFontSize.caption, color: textMuted)),
                ],
              ),
            )
          else
            ...tests.map((t) {
              final testId = t['id']?.toString() ?? '';
              final seriesId = t['testSeriesId']?.toString();
              final title = t['title']?.toString() ?? 'Mains Test Paper';
              final desc = t['description']?.toString() ?? '';
              final maxMarks = t['maxMarks'] ?? 300;
              final durationMins = t['durationMins'] ?? 180;
              final questionPaperUrl = t['questionPaperUrl']?.toString();
              final answerBookletUrl = t['answerBookletUrl']?.toString();
              final modelAnswerUrl = t['modelAnswerUrl']?.toString();
              final syllabusPdfUrl = t['syllabusPdfUrl']?.toString();
              final discussionVideoUrl = t['discussionVideoUrl']?.toString();

              return Container(
                margin: const EdgeInsets.only(bottom: AppSpacing.md),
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
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                title,
                                style: AppText.cardTitle
                                    .copyWith(color: textPrimary),
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                              ),
                              if (desc.isNotEmpty) ...[
                                const SizedBox(height: AppSpacing.xs),
                                Text(
                                  desc,
                                  style:
                                      TextStyle(fontSize: AppFontSize.caption, color: textMuted),
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ],
                            ],
                          ),
                        ),
                        const SizedBox(width: AppSpacing.sm),
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                          decoration: BoxDecoration(
                            color:
                                const Color(0xFF6366F1).withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(AppRadius.sm),
                          ),
                          child: Text(
                            '$maxMarks Marks',
                            style: const TextStyle(
                                fontSize: AppFontSize.caption,
                                fontWeight: FontWeight.w800,
                                color: Color(0xFF6366F1)),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    Row(
                      children: [
                        Icon(Icons.schedule_rounded,
                            size: 13, color: textMuted),
                        const SizedBox(width: AppSpacing.xs),
                        Text('$durationMins Mins',
                            style: TextStyle(
                                fontSize: AppFontSize.caption,
                                color: textMuted,
                                fontWeight: FontWeight.w600)),
                        const SizedBox(width: AppSpacing.lg),
                        Icon(Icons.language_rounded,
                            size: 13, color: textMuted),
                        const SizedBox(width: AppSpacing.xs),
                        Text('Bilingual (Hindi / English)',
                            style: TextStyle(
                                fontSize: AppFontSize.caption,
                                color: textMuted,
                                fontWeight: FontWeight.w600)),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.md),
                    const Divider(height: 1),
                    const SizedBox(height: AppSpacing.md),

                    // Resource action chips
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        if (questionPaperUrl != null &&
                            questionPaperUrl.isNotEmpty)
                          _MainsActionChip(
                            icon: Icons.download_rounded,
                            label: 'Question Paper',
                            color: const Color(0xFF2563EB),
                            onTap: () => launchUrl(Uri.parse(questionPaperUrl),
                                mode: LaunchMode.externalApplication),
                          ),
                        if (answerBookletUrl != null &&
                            answerBookletUrl.isNotEmpty)
                          _MainsActionChip(
                            icon: Icons.menu_book_rounded,
                            label: 'Blank Booklet',
                            color: const Color(0xFF0D9488),
                            onTap: () => launchUrl(Uri.parse(answerBookletUrl),
                                mode: LaunchMode.externalApplication),
                          ),
                        if (modelAnswerUrl != null && modelAnswerUrl.isNotEmpty)
                          _MainsActionChip(
                            icon: Icons.verified_rounded,
                            label: 'Model Answer',
                            color: const Color(0xFF16A34A),
                            onTap: () => launchUrl(Uri.parse(modelAnswerUrl),
                                mode: LaunchMode.externalApplication),
                          ),
                        if (syllabusPdfUrl != null && syllabusPdfUrl.isNotEmpty)
                          _MainsActionChip(
                            icon: Icons.list_alt_rounded,
                            label: 'Syllabus',
                            color: const Color(0xFFD97706),
                            onTap: () => launchUrl(Uri.parse(syllabusPdfUrl),
                                mode: LaunchMode.externalApplication),
                          ),
                        if (discussionVideoUrl != null &&
                            discussionVideoUrl.isNotEmpty)
                          _MainsActionChip(
                            icon: Icons.play_circle_outline_rounded,
                            label: 'Discussion',
                            color: const Color(0xFF7C3AED),
                            onTap: () => launchUrl(
                                Uri.parse(discussionVideoUrl),
                                mode: LaunchMode.externalApplication),
                          ),
                        _MainsActionChip(
                          icon: Icons.upload_file_rounded,
                          label: 'Submit Answer',
                          color: const Color(0xFFE11D48),
                          isFilled: true,
                          onTap: () => UploadMainsModal.show(
                            context,
                            initialSeriesId: seriesId,
                            initialTestId: testId,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              );
            }),

          const SizedBox(height: 28),

          // ──────────────────────────────────────────────────────────
          // SECTION 2: MY SUBMISSIONS & EVALUATION COPIES
          // ──────────────────────────────────────────────────────────
          Text(
            'My Submitted Copies (${subs.length})',
            style: AppText.sectionTitle.copyWith(color: textPrimary),
          ),
          const SizedBox(height: AppSpacing.md),

          if (submissionsAsync.isLoading && subs.isEmpty)
            Center(
              child: Padding(
                padding: const EdgeInsets.all(AppSpacing.xl),
                child: CircularProgressIndicator(color: AppTheme.primaryOf(context)),
              ),
            )
          else if (subs.isEmpty)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(AppSpacing.xl),
              decoration: BoxDecoration(
                color: cardBg,
                borderRadius: BorderRadius.circular(AppRadius.card),
                border: Border.all(color: borderCol),
              ),
              child: Column(
                children: [
                  Icon(Icons.assignment_outlined, size: 40, color: textMuted),
                  const SizedBox(height: AppSpacing.md),
                  Text('No Mains Copies Submitted Yet',
                      style: AppText.cardTitle.copyWith(color: textPrimary)),
                  const SizedBox(height: AppSpacing.xs),
                  Text(
                      'Upload handwritten answer copies in PDF format to receive marks and evaluator remarks.',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: AppFontSize.caption, color: textMuted)),
                  const SizedBox(height: AppSpacing.lg),
                  ElevatedButton.icon(
                    onPressed: () => UploadMainsModal.show(context),
                    icon: const Icon(Icons.upload_file_rounded, size: 16),
                    label: const Text('Upload Answer Copy'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFFE11D48),
                      foregroundColor: Colors.white,
                    ),
                  ),
                ],
              ),
            )
          else
            ...subs.map((s) {
              final title = s['assignmentTitle'] ?? s['title'] ?? 'Mains Test';
              final status = s['status']?.toString() ?? 'Submitted';
              final isEvaluated = status.toLowerCase() == 'evaluated';
              final grade = s['grade'];
              final evalPdf = s['evaluatedCopyUrl']?.toString();
              final feedback = s['feedback']?.toString();

              return Container(
                margin: const EdgeInsets.only(bottom: AppSpacing.md),
                padding: const EdgeInsets.all(AppSpacing.lg),
                decoration: BoxDecoration(
                  color: cardBg,
                  borderRadius: BorderRadius.circular(AppRadius.card),
                  border: Border.all(
                      color: isEvaluated
                          ? const Color(0xFF10B981).withValues(alpha: 0.3)
                          : borderCol),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Text(
                            title,
                            style:
                                AppText.cardTitle.copyWith(color: textPrimary),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                          decoration: BoxDecoration(
                            color: isEvaluated
                                ? const Color(0xFF10B981)
                                    .withValues(alpha: 0.12)
                                : const Color(0xFFD97706)
                                    .withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text(
                            status.toUpperCase(),
                            style: TextStyle(
                              fontSize: AppFontSize.caption,
                              fontWeight: FontWeight.w800,
                              color: isEvaluated
                                  ? const Color(0xFF10B981)
                                  : const Color(0xFFD97706),
                            ),
                          ),
                        ),
                      ],
                    ),
                    if (isEvaluated && grade != null) ...[
                      const SizedBox(height: AppSpacing.sm),
                      Row(
                        children: [
                          Text(
                            'Score: ',
                            style: TextStyle(
                                fontSize: AppFontSize.caption,
                                fontWeight: FontWeight.bold,
                                color: textMuted),
                          ),
                          Text(
                            '$grade Marks',
                            style: const TextStyle(
                                fontSize: AppFontSize.body,
                                fontWeight: FontWeight.w900,
                                color: Color(0xFF10B981)),
                          ),
                        ],
                      ),
                    ],
                    if (feedback != null && feedback.isNotEmpty) ...[
                      const SizedBox(height: AppSpacing.sm),
                      Text(
                        'Evaluator Feedback: $feedback',
                        style: TextStyle(
                            fontSize: AppFontSize.caption,
                            fontStyle: FontStyle.italic,
                            color: textPrimary),
                      ),
                    ],
                    if (evalPdf != null && evalPdf.isNotEmpty) ...[
                      const SizedBox(height: AppSpacing.md),
                      InkWell(
                        onTap: () => launchUrl(Uri.parse(evalPdf),
                            mode: LaunchMode.externalApplication),
                        child: Row(
                          children: [
                            Icon(Icons.picture_as_pdf_rounded,
                                color: AppTheme.primaryOf(context), size: 16),
                            const SizedBox(width: AppSpacing.sm),
                            Text(
                              'Download Evaluated Copy PDF',
                              style: TextStyle(
                                  fontSize: AppFontSize.caption,
                                  fontWeight: FontWeight.bold,
                                  color: AppTheme.primaryOf(context)),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ],
                ),
              );
            }),
        ],
      ),
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // TAB 5: PERFORMANCE ANALYTICS
  // ══════════════════════════════════════════════════════════════════════════
  Widget _buildAnalyticsTab(
    BuildContext context,
    AsyncValue<Map<String, dynamic>?> analyticsAsync,
    AsyncValue<List<dynamic>> attemptsAsync,
    AsyncValue<List<Enrollment>> enrollmentsAsync,
  ) {
    final cardBg = AppTheme.cardBgOf(context);
    final borderCol = AppTheme.borderOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);
    final textMuted = AppTheme.textMutedOf(context);

    final attempts = attemptsAsync.valueOrNull ?? [];
    final enrollments = enrollmentsAsync.valueOrNull ?? [];

    double avgScore = 0;
    if (attempts.isNotEmpty) {
      final total = attempts.fold<double>(
          0, (prev, a) => prev + ((a['score'] as num?)?.toDouble() ?? 0.0));
      avgScore = total / attempts.length;
    }

    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.lg, AppSpacing.lg, 120),
      physics: const BouncingScrollPhysics(),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Performance Analytics & Rank Tracker',
            style: AppText.sectionTitle.copyWith(color: textPrimary),
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            'Aggregated insights from your test series and lectures',
            style: TextStyle(fontSize: AppFontSize.caption, color: textMuted),
          ),
          const SizedBox(height: AppSpacing.lg),

          // Cards Row
          Row(
            children: [
              Expanded(
                child: Container(
                  padding: const EdgeInsets.all(AppSpacing.lg),
                  decoration: BoxDecoration(
                    color: const Color(0xFF2563EB).withValues(alpha: 0.08),
                    borderRadius: BorderRadius.circular(AppRadius.card),
                    border: Border.all(
                        color: const Color(0xFF2563EB).withValues(alpha: 0.2)),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('COURSES',
                          style: TextStyle(
                              fontSize: AppFontSize.caption,
                              fontWeight: FontWeight.w800,
                              color: Color(0xFF2563EB))),
                      const SizedBox(height: AppSpacing.xs),
                      Text(enrollments.length.toString(),
                          style: AppText.title
                              .copyWith(color: const Color(0xFF2563EB))),
                      Text('Active Subscriptions',
                          style: TextStyle(fontSize: AppFontSize.caption, color: textMuted)),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Container(
                  padding: const EdgeInsets.all(AppSpacing.lg),
                  decoration: BoxDecoration(
                    color: const Color(0xFF10B981).withValues(alpha: 0.08),
                    borderRadius: BorderRadius.circular(AppRadius.card),
                    border: Border.all(
                        color: const Color(0xFF10B981).withValues(alpha: 0.2)),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('AVG SCORE',
                          style: TextStyle(
                              fontSize: AppFontSize.caption,
                              fontWeight: FontWeight.w800,
                              color: Color(0xFF10B981))),
                      const SizedBox(height: AppSpacing.xs),
                      Text(avgScore.toStringAsFixed(1),
                          style: AppText.title
                              .copyWith(color: const Color(0xFF10B981))),
                      Text('Across Mocks',
                          style: TextStyle(fontSize: AppFontSize.caption, color: textMuted)),
                    ],
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 20),

          // Course Progress Breakdown
          Text(
            'Course Syllabi Coverage',
            style: AppText.cardTitle.copyWith(color: textPrimary),
          ),
          const SizedBox(height: AppSpacing.md),
          if (enrollments.isEmpty)
            Container(
              padding: const EdgeInsets.all(AppSpacing.lg),
              decoration: BoxDecoration(
                  color: cardBg,
                  borderRadius: BorderRadius.circular(AppRadius.card),
                  border: Border.all(color: borderCol)),
              child: Center(
                  child: Text('Enroll in courses to see syllabus tracking',
                      style: TextStyle(fontSize: AppFontSize.caption, color: textMuted))),
            )
          else
            ...enrollments.map((e) => Container(
                  margin: const EdgeInsets.only(bottom: AppSpacing.md),
                  padding: const EdgeInsets.all(AppSpacing.lg),
                  decoration: BoxDecoration(
                      color: cardBg,
                      borderRadius: BorderRadius.circular(AppRadius.card),
                      border: Border.all(color: borderCol)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Expanded(
                            child: Text(e.title,
                                style: TextStyle(
                                    fontSize: AppFontSize.body,
                                    fontWeight: FontWeight.bold,
                                    color: textPrimary),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis),
                          ),
                          Text('${e.completionPercentage}%',
                              style: TextStyle(
                                  fontSize: AppFontSize.caption,
                                  fontWeight: FontWeight.w800,
                                  color: AppTheme.primaryOf(context))),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.sm),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(4),
                        child: LinearProgressIndicator(
                          value: (e.completionPercentage / 100).clamp(0.0, 1.0),
                          minHeight: 8,
                          backgroundColor: borderCol,
                          valueColor: AlwaysStoppedAnimation<Color>(
                              AppTheme.primaryOf(context)),
                        ),
                      ),
                    ],
                  ),
                )),
        ],
      ),
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // TAB 6: MENTOR CONNECT
  // ══════════════════════════════════════════════════════════════════════════
  Widget _buildMentorConnectTab(BuildContext context) {
    final textPrimary = AppTheme.textPrimaryOf(context);

    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.lg, AppSpacing.lg, 120),
      physics: const BouncingScrollPhysics(),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.all(AppSpacing.lg),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                colors: [Color(0xFF4F46E5), Color(0xFF7C3AED)],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              borderRadius: BorderRadius.circular(AppRadius.sheet),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.2),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: const Text('1-ON-1 GUIDANCE',
                      style: TextStyle(
                          color: Colors.white,
                          fontSize: AppFontSize.caption,
                          fontWeight: FontWeight.w900,
                          letterSpacing: 0.5)),
                ),
                const SizedBox(height: AppSpacing.md),
                const Text(
                  'Connect with Top Mentors & Faculty',
                  style: TextStyle(
                      color: Colors.white,
                      fontSize: AppFontSize.title,
                      fontWeight: FontWeight.w900),
                ),
                const SizedBox(height: AppSpacing.xs),
                const Text(
                  'Resolve your exam strategy doubts, request Mains copy feedback clarifications, and discuss optional subject preparation.',
                  style: TextStyle(
                      color: Colors.white70, fontSize: AppFontSize.caption, height: 1.4),
                ),
                const SizedBox(height: AppSpacing.lg),
                ElevatedButton.icon(
                  onPressed: () => context.go('/chat'),
                  icon: const Icon(Icons.chat_bubble_outline_rounded, size: 16),
                  label: const Text('Open Mentorship Chat'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: Colors.white,
                    foregroundColor: const Color(0xFF4F46E5),
                    elevation: 0,
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(AppRadius.md)),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.xl),
          Text('Mentorship Channels',
              style: AppText.sectionTitle.copyWith(color: textPrimary)),
          const SizedBox(height: AppSpacing.md),
          _buildMentorTile(
            context,
            icon: Icons.question_answer_outlined,
            title: 'Live Chat Support & Doubt Clearing',
            desc: 'Real-time response from Final Attempt IAS academic mentors.',
            badge: 'ONLINE',
            badgeColor: const Color(0xFF10B981),
            onTap: () => context.go('/chat'),
          ),
          _buildMentorTile(
            context,
            icon: Icons.edit_calendar_outlined,
            title: 'Mains Evaluation Follow-up',
            desc:
                'Ask questions regarding marks awarded in your evaluated answer copy.',
            badge: 'MAINS PORTAL',
            badgeColor: const Color(0xFF6366F1),
            onTap: () => _tabController.animateTo(3),
          ),
          _buildMentorTile(
            context,
            icon: Icons.groups_outlined,
            title: 'Faculty Profiles & Strategies',
            desc:
                'Explore insights and guidance lectures from our experienced educators.',
            badge: 'FACULTY',
            badgeColor: const Color(0xFFD97706),
            onTap: () => context.push('/faculty'),
          ),
        ],
      ),
    );
  }

  Widget _buildMentorTile(
    BuildContext context, {
    required IconData icon,
    required String title,
    required String desc,
    required String badge,
    required Color badgeColor,
    required VoidCallback onTap,
  }) {
    final cardBg = AppTheme.cardBgOf(context);
    final borderCol = AppTheme.borderOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);
    final textMuted = AppTheme.textMutedOf(context);

    return Container(
      margin: const EdgeInsets.only(bottom: AppSpacing.md),
      decoration: BoxDecoration(
        color: cardBg,
        borderRadius: BorderRadius.circular(AppRadius.card),
        border: Border.all(color: borderCol),
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(AppRadius.card),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: Row(
              children: [
                Container(
                  width: AppSize.iconBoxLg,
                  height: AppSize.iconBoxLg,
                  decoration: BoxDecoration(
                    color: badgeColor.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(AppRadius.md),
                  ),
                  child: Icon(icon, color: badgeColor, size: 22),
                ),
                const SizedBox(width: AppSpacing.lg),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              title,
                              style: TextStyle(
                                  fontSize: AppFontSize.body,
                                  fontWeight: FontWeight.w800,
                                  color: textPrimary),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(
                                horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                            decoration: BoxDecoration(
                              color: badgeColor.withValues(alpha: 0.1),
                              borderRadius: BorderRadius.circular(4),
                            ),
                            child: Text(
                              badge,
                              style: TextStyle(
                                  fontSize: AppFontSize.caption,
                                  fontWeight: FontWeight.w900,
                                  color: badgeColor),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.xs),
                      Text(desc,
                          style: TextStyle(fontSize: AppFontSize.caption, color: textMuted)),
                    ],
                  ),
                ),
                const SizedBox(width: AppSpacing.sm),
                Icon(Icons.arrow_forward_ios_rounded,
                    size: 14, color: textMuted),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

// ── Helpers ──────────────────────────────────────────────────────────────────
class _StatTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;

  const _StatTile({required this.icon, required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.md),
        decoration: AppGlass.onColor(radius: AppRadius.md),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(value, style: AppText.sectionTitle.copyWith(color: Colors.white)),
            const SizedBox(height: AppSpacing.xs),
            Row(
              children: [
                Icon(icon, color: Colors.white.withValues(alpha: 0.72), size: 12),
                const SizedBox(width: AppSpacing.xs),
                Flexible(
                  child: Text(label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppText.caption.copyWith(color: Colors.white.withValues(alpha: 0.72))),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _QuickActionPill extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;

  const _QuickActionPill(
      {required this.icon,
      required this.label,
      required this.color,
      required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: ApplePressable(
        scaleDown: 0.96,
        onTap: onTap,
        child: Column(
          children: [
            Container(
              width: 52,
              height: 52,
              decoration: BoxDecoration(
                color: color.withValues(
                    alpha: Theme.of(context).brightness == Brightness.dark
                        ? 0.16
                        : 0.08),
                borderRadius: BorderRadius.circular(16),
              ),
              child: Icon(icon, color: color, size: 24),
            ),
            const SizedBox(height: AppSpacing.sm),
            Text(
              label,
              textAlign: TextAlign.center,
              maxLines: 2,
              style: TextStyle(
                  fontSize: AppFontSize.caption,
                  height: 1.2,
                  fontWeight: FontWeight.w500,
                  color: AppTheme.textPrimaryOf(context)),
            ),
          ],
        ),
      ),
    );
  }
}

class _MainsActionChip extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback onTap;
  final bool isFilled;

  const _MainsActionChip({
    required this.icon,
    required this.label,
    required this.color,
    required this.onTap,
    this.isFilled = false,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(AppRadius.sm),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.sm),
        decoration: BoxDecoration(
          color: isFilled ? color : color.withValues(alpha: 0.1),
          borderRadius: BorderRadius.circular(AppRadius.sm),
          border: isFilled
              ? null
              : Border.all(color: color.withValues(alpha: 0.25)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 14, color: isFilled ? Colors.white : color),
            const SizedBox(width: AppSpacing.xs),
            Text(
              label,
              style: TextStyle(
                fontSize: AppFontSize.caption,
                fontWeight: FontWeight.w700,
                color: isFilled ? Colors.white : color,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
