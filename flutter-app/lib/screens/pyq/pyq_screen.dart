import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../providers/pyq_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../core/localization/app_localizations.dart';
import '../../widgets/loading_shimmer.dart';
import '../../widgets/top_header_actions.dart';
import '../../widgets/apple_pressable.dart';
import '../../models/pyq_model.dart';

class PYQScreen extends ConsumerStatefulWidget {
  const PYQScreen({super.key});

  @override
  ConsumerState<PYQScreen> createState() => _PYQScreenState();
}

class _PYQScreenState extends ConsumerState<PYQScreen> {
  String _modalStageFilter = 'ALL';
  String _searchQuery = '';
  final TextEditingController _searchController = TextEditingController();

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  void _openExamVault(BuildContext context, String examId, String examName) {
    setState(() {
      _modalStageFilter = 'ALL';
      _searchQuery = '';
      _searchController.clear();
    });
    _showExamVaultModal(context, examId, examName);
  }

  void _showExamVaultModal(BuildContext context, String examId, String examName) {
    final cardBg = AppTheme.cardBgOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);
    final borderCol = AppTheme.borderOf(context);
    final textMuted = AppTheme.textMutedOf(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (modalContext, setModalState) {
            final pyqAsync = ref.watch(pyqListProvider);

            return Container(
              height: MediaQuery.of(context).size.height * 0.88,
              decoration: BoxDecoration(
                color: cardBg,
                borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
              ),
              child: Column(
                children: [
                  // Drag Handle
                  const SizedBox(height: AppSpacing.md),
                  Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: Colors.grey.withValues(alpha: 0.3),
                      borderRadius: BorderRadius.circular(4),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.md),

                  // Header
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 20),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(AppSpacing.sm),
                              decoration: BoxDecoration(
                                color: const Color(0xFFD97706).withValues(alpha: 0.12),
                                borderRadius: BorderRadius.circular(AppRadius.md),
                              ),
                              child: const Icon(Icons.folder_special_rounded, color: Color(0xFFD97706), size: 22),
                            ),
                            const SizedBox(width: AppSpacing.md),
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  examName,
                                  style: AppText.sectionTitle.copyWith(
                                    color: textPrimary,
                                  ),
                                ),
                                Text(
                                  'Solved Papers, Booklets & Solutions',
                                  style: TextStyle(fontSize: AppFontSize.caption, color: textMuted),
                                ),
                              ],
                            ),
                          ],
                        ),
                        IconButton(
                          onPressed: () => Navigator.of(ctx).pop(),
                          icon: Icon(Icons.close_rounded, color: textMuted),
                        ),
                      ],
                    ),
                  ),
                  Divider(height: 20, color: borderCol),

                  // Search & Sub-filters inside modal
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
                    child: Column(
                      children: [
                        // Search Box
                        Container(
                          height: 40,
                          decoration: BoxDecoration(
                            color: isDark ? const Color(0xFF1E293B) : const Color(0xFFF1F5F9),
                            borderRadius: BorderRadius.circular(AppRadius.md),
                            border: Border.all(color: borderCol),
                          ),
                          child: TextField(
                            controller: _searchController,
                            onChanged: (val) {
                              setModalState(() {
                                _searchQuery = val.trim().toLowerCase();
                              });
                            },
                            style: TextStyle(fontSize: AppFontSize.body, color: textPrimary),
                            decoration: InputDecoration(
                              hintText: 'Search $examName papers (e.g. Hindi, GS 1)...',
                              hintStyle: TextStyle(fontSize: AppFontSize.caption, color: textMuted),
                              prefixIcon: Icon(Icons.search, size: 18, color: textMuted),
                              border: InputBorder.none,
                              contentPadding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
                            ),
                          ),
                        ),
                        const SizedBox(height: AppSpacing.md),

                        // Stage Filter Chips (All, Prelims, Mains, Interview)
                        SingleChildScrollView(
                          scrollDirection: Axis.horizontal,
                          physics: const BouncingScrollPhysics(),
                          child: Row(
                            children: ['ALL', 'PRELIMS', 'MAINS', 'INTERVIEW'].map((stage) {
                              final isSel = _modalStageFilter == stage;
                              return Padding(
                                padding: const EdgeInsets.only(right: AppSpacing.sm),
                                child: InkWell(
                                  onTap: () {
                                    setModalState(() {
                                      _modalStageFilter = stage;
                                    });
                                  },
                                  borderRadius: BorderRadius.circular(AppRadius.card),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.xs),
                                    decoration: BoxDecoration(
                                      color: isSel ? AppTheme.primaryBlue : (isDark ? const Color(0xFF1E293B) : const Color(0xFFF1F5F9)),
                                      borderRadius: BorderRadius.circular(AppRadius.card),
                                      border: Border.all(color: isSel ? AppTheme.primaryBlue : borderCol),
                                    ),
                                    child: Text(
                                      stage == 'ALL' ? 'All Stages' : stage,
                                      style: TextStyle(
                                        fontSize: AppFontSize.caption,
                                        fontWeight: isSel ? FontWeight.w800 : FontWeight.w600,
                                        color: isSel ? Colors.white : textPrimary,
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
                  const SizedBox(height: AppSpacing.md),
                  Divider(height: 1, color: borderCol),

                  // Papers List
                  Expanded(
                    child: pyqAsync.when(
                      loading: () => const Center(child: CircularProgressIndicator(color: AppTheme.primaryBlue)),
                      error: (e, _) => Center(child: Text('Error: $e', style: const TextStyle(color: AppTheme.error))),
                      data: (pyqs) {
                        // Filter papers by this examId
                        var examPapers = pyqs.where((p) => p.examId == examId || (p.exam?.id == examId)).toList();

                        // Filter by stage
                        if (_modalStageFilter != 'ALL') {
                          examPapers = examPapers.where((p) => p.stage.toUpperCase() == _modalStageFilter).toList();
                        }

                        // Filter by search query
                        if (_searchQuery.isNotEmpty) {
                          examPapers = examPapers.where((p) => p.paperName.toLowerCase().contains(_searchQuery)).toList();
                        }

                        if (examPapers.isEmpty) {
                          return Center(
                            child: Padding(
                              padding: const EdgeInsets.all(AppSpacing.xl),
                              child: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Icon(Icons.folder_open_rounded, size: 48, color: textMuted),
                                  const SizedBox(height: AppSpacing.md),
                                  Text('No Question Papers Found', style: AppText.cardTitle.copyWith(color: textPrimary)),
                                  const SizedBox(height: AppSpacing.xs),
                                  Text('Try clearing your search query or stage filter.', style: TextStyle(fontSize: AppFontSize.caption, color: textMuted)),
                                ],
                              ),
                            ),
                          );
                        }

                        return ListView.builder(
                          padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.md, AppSpacing.lg, AppSpacing.xl),
                          physics: const BouncingScrollPhysics(),
                          itemCount: examPapers.length,
                          itemBuilder: (context, idx) {
                            return _PYQCard(pyq: examPapers[idx]);
                          },
                        );
                      },
                    ),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final loc = ref.watch(appLocalizationsProvider);
    final examsAsync = ref.watch(pyqExamsProvider);
    final pyqAsync = ref.watch(pyqListProvider);
    final bg = AppTheme.bgOf(context);
    final cardBg = AppTheme.cardBgOf(context);
    final borderCol = AppTheme.borderOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);
    final textMuted = AppTheme.textMutedOf(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Scaffold(
      backgroundColor: bg,
      appBar: AppBar(
        backgroundColor: cardBg,
        elevation: 0.5,
        scrolledUnderElevation: 0.5,
        titleSpacing: 0,
        leadingWidth: 48,
        leading: IconButton(
          icon: Icon(Icons.arrow_back_ios_new, size: 20, color: textPrimary),
          onPressed: () {
            if (Navigator.of(context).canPop()) {
              context.pop();
            } else {
              context.go('/');
            }
          },
        ),
        title: Text(
          loc.tr('previous_years_questions'),
          style: AppText.sectionTitle.copyWith(
            letterSpacing: -0.3,
            color: textPrimary,
          ),
        ),
        actions: const [
          TopHeaderActions(compact: true),
          SizedBox(width: AppSpacing.sm),
        ],
      ),
      body: pyqAsync.when(
        loading: () => ListView.separated(
          padding: const EdgeInsets.all(AppSpacing.lg),
          itemCount: 4,
          separatorBuilder: (_, __) => const SizedBox(height: AppSpacing.md),
          itemBuilder: (_, __) => const LoadingShimmer(height: 112),
        ),
        error: (e, _) => Center(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text('Error: $e', style: const TextStyle(color: AppColors.error)),
              const SizedBox(height: AppSpacing.md),
              ElevatedButton(
                onPressed: () => ref.invalidate(pyqListProvider),
                child: const Text('Retry'),
              ),
            ],
          ),
        ),
        data: (allPyqs) {
          return examsAsync.when(
            loading: () => const Center(child: CircularProgressIndicator(color: AppTheme.primaryBlue)),
            error: (e, _) => Center(child: Text('Error: $e', style: const TextStyle(color: AppColors.error))),
            data: (exams) {
              // Map exams with papers count, always prioritizing BPSC first
              final sortedExams = List<PyqExamModel>.from(exams);
              sortedExams.sort((a, b) {
                final isABpsc = a.name.toUpperCase().contains('BPSC') || (a.code ?? '').toUpperCase().contains('BPSC');
                final isBBpsc = b.name.toUpperCase().contains('BPSC') || (b.code ?? '').toUpperCase().contains('BPSC');
                if (isABpsc) return -1;
                if (isBBpsc) return 1;
                return a.name.compareTo(b.name);
              });

              return SingleChildScrollView(
                physics: const BouncingScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.lg, AppSpacing.lg, 120),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Header Vault Banner
                    Container(
                      padding: const EdgeInsets.all(AppSpacing.lg),
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          colors: isDark
                              ? [const Color(0xFF1E293B), const Color(0xFF0F172A)]
                              : [const Color(0xFFFEF3C7), const Color(0xFFFDE68A)],
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                        ),
                        borderRadius: BorderRadius.circular(AppRadius.sheet),
                        border: Border.all(
                          color: const Color(0xFFD97706).withValues(alpha: 0.25),
                        ),
                      ),
                      child: Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.all(AppSpacing.md),
                            decoration: BoxDecoration(
                              color: const Color(0xFFD97706).withValues(alpha: 0.15),
                              borderRadius: BorderRadius.circular(AppRadius.card),
                            ),
                            child: const Icon(Icons.folder_copy_rounded, color: Color(0xFFD97706), size: 28),
                          ),
                          const SizedBox(width: AppSpacing.lg),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'Exam PYQ Vaults',
                                  style: AppText.sectionTitle.copyWith(
                                    color: isDark ? Colors.white : const Color(0xFF92400E),
                                  ),
                                ),
                                const SizedBox(height: AppSpacing.xs),
                                Text(
                                  'Select an exam folder below to explore official question booklets, answer keys, and detailed solutions.',
                                  style: TextStyle(
                                    fontSize: AppFontSize.caption,
                                    color: isDark ? Colors.white70 : const Color(0xFFB45309),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 20),

                    // Section Title
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          'Exam Folders (${sortedExams.length})',
                          style: AppText.sectionTitle.copyWith(
                            color: textPrimary,
                          ),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                          decoration: BoxDecoration(
                            color: AppTheme.primaryBlue.withValues(alpha: 0.1),
                            borderRadius: BorderRadius.circular(AppRadius.md),
                          ),
                          child: Text(
                            '${allPyqs.length} Total Papers',
                            style: const TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.bold, color: AppTheme.primaryBlue),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.md),

                    // EXAM FOLDER CARDS (Matching website structure)
                    ...sortedExams.map((exam) {
                      final examPapers = allPyqs.where((p) => p.examId == exam.id || (p.exam?.id == exam.id)).toList();
                      final latestYear = examPapers.isNotEmpty
                          ? examPapers.map((p) => p.year).reduce((a, b) => a > b ? a : b)
                          : null;

                      // Distinguish Prelims and Mains papers count
                      final prelimsCount = examPapers.where((p) => p.stage.toUpperCase() == 'PRELIMS').length;
                      final mainsCount = examPapers.where((p) => p.stage.toUpperCase() == 'MAINS').length;

                      final isBpsc = exam.name.toUpperCase().contains('BPSC') || (exam.code ?? '').toUpperCase().contains('BPSC');
                      final folderAccent = isBpsc ? const Color(0xFFD97706) : AppTheme.primaryBlue;

                      return Container(
                        margin: const EdgeInsets.only(bottom: AppSpacing.lg),
                        decoration: BoxDecoration(
                          color: cardBg,
                          borderRadius: BorderRadius.circular(AppRadius.card),
                          border: Border.all(
                            color: isBpsc
                                ? folderAccent.withValues(alpha: 0.35)
                                : borderCol,
                            width: isBpsc ? 1.5 : 1,
                          ),
                        ),
                        child: ApplePressable(
                          scaleDown: 0.98,
                          onTap: () => _openExamVault(context, exam.id, exam.name),
                          child: Padding(
                            padding: const EdgeInsets.all(AppSpacing.lg),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    // Folder / Logo Box
                                    Container(
                                      width: AppSize.iconBoxLg,
                                      height: AppSize.iconBoxLg,
                                      decoration: BoxDecoration(
                                        color: folderAccent.withValues(alpha: 0.12),
                                        borderRadius: BorderRadius.circular(AppRadius.card),
                                        border: Border.all(color: folderAccent.withValues(alpha: 0.25)),
                                      ),
                                      child: Center(
                                        child: Icon(Icons.folder_rounded, color: folderAccent, size: 26),
                                      ),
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
                                                  exam.name,
                                                  style: AppText.sectionTitle.copyWith(
                                                    color: textPrimary,
                                                  ),
                                                  maxLines: 1,
                                                  overflow: TextOverflow.ellipsis,
                                                ),
                                              ),
                                              if (isBpsc)
                                                Container(
                                                  padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                                                  decoration: BoxDecoration(
                                                    color: folderAccent.withValues(alpha: 0.15),
                                                    borderRadius: BorderRadius.circular(8),
                                                  ),
                                                  child: Text(
                                                    'FEATURED',
                                                    style: TextStyle(
                                                      fontSize: AppFontSize.caption,
                                                      fontWeight: FontWeight.w900,
                                                      color: folderAccent,
                                                      letterSpacing: 0.5,
                                                    ),
                                                  ),
                                                ),
                                            ],
                                          ),
                                          const SizedBox(height: AppSpacing.xs),
                                          Text(
                                            '${examPapers.length} Question Papers Available',
                                            style: TextStyle(fontSize: AppFontSize.caption, color: textMuted, fontWeight: FontWeight.w500),
                                          ),
                                        ],
                                      ),
                                    ),
                                    Icon(Icons.arrow_forward_ios_rounded, size: 14, color: textMuted),
                                  ],
                                ),
                                const SizedBox(height: AppSpacing.lg),
                                const Divider(height: 1),
                                const SizedBox(height: AppSpacing.md),

                                // Tags Row
                                Row(
                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                  children: [
                                    Row(
                                      children: [
                                        if (prelimsCount > 0)
                                          _VaultStageBadge(
                                            label: '$prelimsCount Prelims',
                                            color: const Color(0xFF2563EB),
                                          ),
                                        if (mainsCount > 0) ...[
                                          const SizedBox(width: AppSpacing.sm),
                                          _VaultStageBadge(
                                            label: '$mainsCount Mains',
                                            color: const Color(0xFF7C3AED),
                                          ),
                                        ],
                                      ],
                                    ),
                                    Text(
                                      latestYear != null ? 'Latest: $latestYear' : 'Updated',
                                      style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.bold, color: textMuted),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        ),
                      );
                    }),
                  ],
                ),
              );
            },
          );
        },
      ),
    );
  }
}

class _VaultStageBadge extends StatelessWidget {
  final String label;
  final Color color;

  const _VaultStageBadge({required this.label, required this.color});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(AppRadius.sm),
        border: Border.all(color: color.withValues(alpha: 0.2)),
      ),
      child: Text(
        label,
        style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w800, color: color),
      ),
    );
  }
}

class _PYQCard extends StatelessWidget {
  final PyqModel pyq;
  const _PYQCard({required this.pyq});

  Future<void> _openUrl(String url) async {
    final uri = Uri.parse(url);
    if (await canLaunchUrl(uri)) await launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  @override
  Widget build(BuildContext context) {
    final borderCol = AppTheme.borderOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    final isMains = pyq.stage.toUpperCase() == 'MAINS';
    final stageColor = isMains ? const Color(0xFF7C3AED) : const Color(0xFF2563EB);

    return Container(
      margin: const EdgeInsets.only(bottom: AppSpacing.md),
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E293B) : const Color(0xFFF8FAFC),
        borderRadius: BorderRadius.circular(AppRadius.card),
        border: Border.all(color: borderCol),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                decoration: BoxDecoration(
                  color: AppColors.primaryBlue.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text('${pyq.year}', style: const TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w800, color: AppColors.primaryBlue)),
              ),
              const SizedBox(width: AppSpacing.sm),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                decoration: BoxDecoration(
                  color: stageColor.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(pyq.stage, style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w800, color: stageColor)),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.sm),
          Text(
            pyq.paperName,
            style: TextStyle(fontSize: AppFontSize.body, fontWeight: FontWeight.w800, color: textPrimary),
          ),
          const SizedBox(height: AppSpacing.md),
          Row(
            children: [
              if (pyq.questionPaperPath != null && pyq.questionPaperPath!.isNotEmpty)
                _ActionBtn(
                  label: 'View Paper',
                  icon: Icons.visibility_rounded,
                  color: AppColors.primaryBlue,
                  onTap: () => _openUrl(pyq.questionPaperPath!),
                ),
              const SizedBox(width: AppSpacing.sm),
              if (pyq.answerKeyPath != null && pyq.answerKeyPath!.isNotEmpty)
                _ActionBtn(
                  label: 'Answer Key',
                  icon: Icons.key_rounded,
                  color: const Color(0xFF0D9488),
                  onTap: () => _openUrl(pyq.answerKeyPath!),
                ),
              const SizedBox(width: AppSpacing.sm),
              if (pyq.solutionPath != null && pyq.solutionPath!.isNotEmpty)
                _ActionBtn(
                  label: 'Solution',
                  icon: Icons.check_circle_rounded,
                  color: AppColors.success,
                  onTap: () => _openUrl(pyq.solutionPath!),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _ActionBtn extends StatelessWidget {
  final String label;
  final IconData icon;
  final Color color;
  final VoidCallback onTap;
  const _ActionBtn({required this.label, required this.icon, required this.color, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.sm),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.1),
          borderRadius: BorderRadius.circular(AppRadius.sm),
          border: Border.all(color: color.withValues(alpha: 0.3)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 12, color: color),
            const SizedBox(width: AppSpacing.xs),
            Text(label, style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w700, color: color)),
          ],
        ),
      ),
    );
  }
}


