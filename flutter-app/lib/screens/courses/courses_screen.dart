import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../providers/courses_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../core/localization/app_localizations.dart';
import '../../widgets/course_card.dart';
import '../../widgets/loading_shimmer.dart';
import '../../widgets/top_header_actions.dart';

class CoursesScreen extends ConsumerStatefulWidget {
  const CoursesScreen({super.key});

  @override
  ConsumerState<CoursesScreen> createState() => _CoursesScreenState();
}

class _CoursesScreenState extends ConsumerState<CoursesScreen> {
  String _selectedExam = 'ALL';
  String _selectedCategory = 'ALL';
  String _searchQuery = '';
  final TextEditingController _searchController = TextEditingController();

  final List<String> _exams = ['ALL', 'BPSC', 'Arunachal PCS'];
  final List<String> _categories = ['ALL', 'Prelims', 'Mains', 'Interview', 'Foundation'];

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final loc = ref.watch(appLocalizationsProvider);
    final coursesAsync = ref.watch(coursesProvider);
    final bg = AppTheme.bgOf(context);
    final cardBg = AppTheme.cardBgOf(context);
    final borderCol = AppTheme.borderOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);

    return Scaffold(
      backgroundColor: bg,
      appBar: AppBar(
        backgroundColor: cardBg,
        elevation: 0,
        scrolledUnderElevation: 0,
        titleSpacing: 0,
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
        title: Text(
          loc.tr('all_courses'),
          style: AppText.headerTitle.copyWith(color: textPrimary),
        ),
        actions: const [
          TopHeaderActions(compact: true),
          SizedBox(width: AppSpacing.sm),
        ],
      ),
      body: AmbientBackground(
        child: Column(
        children: [
          // Filter Chips and Search Bar
          Container(
            decoration: BoxDecoration(
              color: cardBg,
              boxShadow: AppGlow.soft(context),
            ),
            padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.sm, AppSpacing.lg, AppSpacing.md),
            child: Column(
              children: [
                // Search Input
                Container(
                  height: AppSize.button,
                  decoration: BoxDecoration(
                    color: Theme.of(context).brightness == Brightness.dark
                        ? const Color(0xFF1E293B)
                        : const Color(0xFFF1F5F9),
                    borderRadius: BorderRadius.circular(AppRadius.md),
                    border: Border.all(color: borderCol),
                  ),
                  child: TextField(
                    controller: _searchController,
                    onChanged: (val) => setState(() => _searchQuery = val),
                    style: TextStyle(fontSize: AppFontSize.body, color: textPrimary),
                    decoration: InputDecoration(
                      hintText: 'Search courses, subjects & batches...',
                      hintStyle: TextStyle(fontSize: AppFontSize.body, color: AppTheme.textMutedOf(context)),
                      prefixIcon: Icon(Icons.search_rounded, size: 20, color: AppTheme.textMutedOf(context)),
                      suffixIcon: _searchQuery.isNotEmpty
                          ? IconButton(
                              icon: const Icon(Icons.clear, size: 16),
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
                // Exam Chips (BPSC, Arunachal PCS)
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: _exams.map((exam) {
                      final isSelected = _selectedExam == exam;
                      return Padding(
                        padding: const EdgeInsets.only(right: AppSpacing.sm),
                        child: ChoiceChip(
                          label: Text(exam == 'ALL' ? 'All Exams' : exam),
                          selected: isSelected,
                          onSelected: (_) => setState(() => _selectedExam = exam),
                          selectedColor: AppTheme.primaryOf(context),
                          showCheckmark: false,
                          labelStyle: TextStyle(
                            fontSize: AppFontSize.caption,
                            fontWeight: FontWeight.w700,
                            color: isSelected
                                ? (Theme.of(context).brightness == Brightness.dark ? AppTheme.darkBg : Colors.white)
                                : AppTheme.textSecondaryOf(context),
                          ),
                          backgroundColor: Theme.of(context).brightness == Brightness.dark
                              ? const Color(0xFF1E293B)
                              : const Color(0xFFF1F5F9),
                          side: BorderSide(color: isSelected ? AppTheme.primaryOf(context) : borderCol),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.pill)),
                        ),
                      );
                    }).toList(),
                  ),
                ),
                const SizedBox(height: AppSpacing.sm),
                // Category Chips (Prelims, Mains, Interview, Foundation)
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: _categories.map((cat) {
                      final isSelected = _selectedCategory == cat;
                      return Padding(
                        padding: const EdgeInsets.only(right: AppSpacing.sm),
                        child: ActionChip(
                          label: Text(cat == 'ALL' ? 'All Stages' : cat),
                          onPressed: () => setState(() => _selectedCategory = cat),
                          backgroundColor: isSelected
                              ? AppTheme.primaryOf(context).withValues(alpha: 0.12)
                              : Colors.transparent,
                          labelStyle: TextStyle(
                            fontSize: AppFontSize.caption,
                            fontWeight: isSelected ? FontWeight.w700 : FontWeight.w500,
                            color: isSelected ? AppTheme.primaryOf(context) : AppTheme.textMutedOf(context),
                          ),
                          side: BorderSide(color: isSelected ? AppTheme.primaryOf(context).withValues(alpha: 0.4) : borderCol),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.pill)),
                        ),
                      );
                    }).toList(),
                  ),
                ),
              ],
            ),
          ),

          // Courses Grid
          Expanded(
            child: coursesAsync.when(
              data: (courses) {
                final filtered = courses.where((c) {
                  final matchesExam = _selectedExam == 'ALL' ||
                      (c.title.toLowerCase().contains(_selectedExam.toLowerCase())) ||
                      (c.category?.toLowerCase().contains(_selectedExam.toLowerCase()) ?? false);

                  final matchesCat = _selectedCategory == 'ALL' ||
                      (c.category?.toLowerCase() == _selectedCategory.toLowerCase()) ||
                      (c.title.toLowerCase().contains(_selectedCategory.toLowerCase()));

                  final matchesSearch = _searchQuery.isEmpty ||
                      c.title.toLowerCase().contains(_searchQuery.toLowerCase()) ||
                      (c.description?.toLowerCase().contains(_searchQuery.toLowerCase()) ?? false);

                  return matchesExam && matchesCat && matchesSearch;
                }).toList();

                if (filtered.isEmpty) {
                  return Center(
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        const Icon(Icons.school_outlined, size: 48, color: AppColors.textMuted),
                        const SizedBox(height: AppSpacing.md),
                        Text(
                          'No courses found for selected filter',
                          style: AppText.cardTitle.copyWith(color: textPrimary),
                        ),
                        const SizedBox(height: AppSpacing.sm),
                        TextButton(
                          onPressed: () => setState(() {
                            _selectedExam = 'ALL';
                            _selectedCategory = 'ALL';
                            _searchQuery = '';
                            _searchController.clear();
                          }),
                          child: const Text('Reset All Filters', style: TextStyle(color: AppColors.primaryBlue, fontWeight: FontWeight.bold)),
                        ),
                      ],
                    ),
                  );
                }

                return GridView.builder(
                  padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.lg, AppSpacing.lg, 96),
                  physics: const BouncingScrollPhysics(),
                  gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: 2,
                    mainAxisSpacing: AppSpacing.lg,
                    crossAxisSpacing: AppSpacing.md,
                    // Height fits banner + tag + 2-line title + price, no empty tail.
                    mainAxisExtent: 200,
                  ),
                  itemCount: filtered.length,
                  itemBuilder: (_, i) => CourseCard(
                    course: filtered[i],
                    onTap: () => context.push('/courses/${filtered[i].id}'),
                  ),
                );
              },
              loading: () => const LoadingGrid(itemHeight: 200),
              error: (e, _) => Center(child: Text('Error: $e', style: const TextStyle(color: AppColors.error))),
            ),
          ),
        ],
        ),
      ),
    );
  }
}
