import '../../widgets/app_header.dart';
import '../../widgets/empty_state.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../providers/test_series_provider.dart';
import '../../core/theme/app_theme.dart';

class TestInstructionsScreen extends ConsumerStatefulWidget {
  final String quizId;

  const TestInstructionsScreen({super.key, required this.quizId});

  @override
  ConsumerState<TestInstructionsScreen> createState() => _TestInstructionsScreenState();
}

class _TestInstructionsScreenState extends ConsumerState<TestInstructionsScreen> {
  bool _agreedToTerms = false;
  bool _starting = false;
  String _selectedLanguage = 'en'; // 'en' or 'hi'

  @override
  Widget build(BuildContext context) {
    final paperAsync = ref.watch(testPaperProvider(widget.quizId));
    final bg = AppTheme.bgOf(context);
    final cardBg = AppTheme.cardBgOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);
    final borderCol = AppTheme.borderOf(context);

    return Scaffold(
      backgroundColor: bg,
      appBar: const AppHeader(title: 'Instructions', showActions: false),
      body: paperAsync.when(
        loading: () => const Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              CircularProgressIndicator(color: AppColors.primaryBlue),
              SizedBox(height: AppSpacing.lg),
              Text('Preparing exam paper...', style: TextStyle(color: AppColors.textSecondary)),
            ],
          ),
        ),
        error: (err, _) {
          final msg = err.toString().replaceFirst('Exception: ', '');
          final alreadyDone = msg.toLowerCase().contains('already submitted');
          // Already-submitted is a normal state, not a failure: point the student to their result.
          return Center(
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.xl),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  EmptyState(
                    icon: alreadyDone ? Icons.task_alt_rounded : Icons.error_outline_rounded,
                    title: alreadyDone ? 'You have already taken this test' : 'Could not open this test',
                    message: alreadyDone
                        ? 'Each test can be attempted once so rankings stay fair. Your score is in your dashboard under Prelims.'
                        : msg,
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  if (alreadyDone)
                    ElevatedButton(
                      onPressed: () => context.push('/student/dashboard'),
                      child: const Text('View my results'),
                    ),
                  TextButton(
                    onPressed: () => context.canPop() ? context.pop() : context.go('/test-series'),
                    child: const Text('Go back'),
                  ),
                ],
              ),
            ),
          );
        },
        data: (paper) {
          final notifier = ref.read(testPlayerProvider(widget.quizId).notifier);
          final quizState = ref.watch(testPlayerProvider(widget.quizId));
          final quiz = quizState.quiz;

          final totalQuestions = paper.questions.length;
          final timeLimit = quiz.timeLimitMins > 0 ? quiz.timeLimitMins : (totalQuestions * 1.2).toInt();
          final totalMarks = quiz.totalMarks > 0 ? quiz.totalMarks : (totalQuestions * 2.0);
          final marksPerQ = totalQuestions > 0 ? (totalMarks / totalQuestions) : 2.0;

          return Column(
            children: [
              Expanded(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.all(AppSpacing.lg),
                  physics: const BouncingScrollPhysics(),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // Header Summary Card
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(AppSpacing.lg),
                        decoration: BoxDecoration(
                          gradient: const LinearGradient(
                            colors: [Color(0xFF1E3A8A), Color(0xFF0F172A)],
                            begin: Alignment.topLeft,
                            end: Alignment.bottomRight,
                          ),
                          borderRadius: BorderRadius.circular(AppRadius.card),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.xs),
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.15),
                                borderRadius: BorderRadius.circular(AppRadius.sheet),
                              ),
                              child: const Text(
                                'ONLINE EXAMINATION',
                                style: TextStyle(
                                  color: Color(0xFF93C5FD),
                                  fontSize: AppFontSize.caption,
                                  fontWeight: FontWeight.bold,
                                  letterSpacing: 1.2,
                                ),
                              ),
                            ),
                            const SizedBox(height: AppSpacing.md),
                            Text(
                              quiz.title,
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: AppFontSize.title,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                            const SizedBox(height: AppSpacing.lg),
                            // Stats Row
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                _buildStatPill(Icons.help_outline, '$totalQuestions', 'Questions'),
                                _buildStatPill(Icons.timer_outlined, '$timeLimit Mins', 'Duration'),
                                _buildStatPill(Icons.stars_outlined, '${totalMarks.toInt()}', 'Total Marks'),
                              ],
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 20),

                      // Marking Scheme Alert
                      Container(
                        padding: const EdgeInsets.all(AppSpacing.lg),
                        decoration: BoxDecoration(
                          color: const Color(0xFFEFF6FF),
                          borderRadius: BorderRadius.circular(AppRadius.md),
                          border: Border.all(color: const Color(0xFFBFDBFE)),
                        ),
                        child: Row(
                          children: [
                            const Icon(Icons.info_outline, color: Color(0xFF1D4ED8), size: 22),
                            const SizedBox(width: AppSpacing.md),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Text(
                                    'Marking Scheme',
                                    style: TextStyle(
                                      fontWeight: FontWeight.bold,
                                      fontSize: AppFontSize.body,
                                      color: Color(0xFF1E40AF),
                                    ),
                                  ),
                                  const SizedBox(height: AppSpacing.xs),
                                  Text(
                                    'Correct Answer: +${marksPerQ.toStringAsFixed(1)} Marks | Incorrect Answer: -${(marksPerQ / 3).toStringAsFixed(2)} Marks (1/3 Negative)',
                                    style: const TextStyle(fontSize: AppFontSize.caption, color: Color(0xFF1E3A8A)),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 20),

                      // Instructions Section
                      Text(
                        'General Exam Rules & Instructions',
                        style: AppText.sectionTitle.copyWith(color: textPrimary),
                      ),
                      const SizedBox(height: AppSpacing.md),

                      _buildInstructionCard(
                        context,
                        cardBg,
                        borderCol,
                        textPrimary,
                        [
                          '1. The test clock starts as soon as you tap "Start test" at the bottom.',
                          '2. The timer at the top-right corner of the screen will show the remaining time available to complete the test.',
                          '3. Question Palette status color legend:',
                        ],
                      ),

                      const SizedBox(height: AppSpacing.md),

                      // Question Palette Legend
                      Container(
                        padding: const EdgeInsets.all(AppSpacing.lg),
                        decoration: BoxDecoration(
                          color: cardBg,
                          borderRadius: BorderRadius.circular(AppRadius.md),
                          border: Border.all(color: borderCol),
                        ),
                        child: Column(
                          children: [
                            _buildLegendRow(Colors.green.shade600, 'Answered', 'You have selected an answer.'),
                            const SizedBox(height: AppSpacing.sm),
                            _buildLegendRow(Colors.purple.shade600, 'Marked for Review', 'Question marked for later review.'),
                            const SizedBox(height: AppSpacing.sm),
                            _buildLegendRow(Colors.red.shade400, 'Unanswered', 'Visited but no answer selected.'),
                            const SizedBox(height: AppSpacing.sm),
                            _buildLegendRow(Colors.grey.shade400, 'Not Visited', 'Question has not been opened yet.'),
                          ],
                        ),
                      ),

                      const SizedBox(height: AppSpacing.lg),

                      _buildInstructionCard(
                        context,
                        cardBg,
                        borderCol,
                        textPrimary,
                        [
                          '4. You can switch between English and Hindi questions at any time using the language toggle in the top bar.',
                          '5. Click "Save & Next" to record your response and proceed to the next question.',
                          '6. Do not refresh or exit the browser/app during an ongoing exam session. Your test will automatically submit when the timer expires.',
                        ],
                      ),

                      const SizedBox(height: 20),

                      // Default Language Selection
                      Text(
                        'Choose Default Question Paper Language',
                        style: AppText.cardTitle.copyWith(color: textPrimary),
                      ),
                      const SizedBox(height: AppSpacing.sm),
                      Row(
                        children: [
                          Expanded(
                            child: _buildLangSelector(
                              label: 'English',
                              subLabel: 'Standard English Paper',
                              value: 'en',
                              selected: _selectedLanguage == 'en',
                              onTap: () => setState(() => _selectedLanguage = 'en'),
                              cardBg: cardBg,
                              borderCol: borderCol,
                            ),
                          ),
                          const SizedBox(width: AppSpacing.md),
                          Expanded(
                            child: _buildLangSelector(
                              label: 'हिन्दी माध्यम',
                              subLabel: 'Hindi Medium Paper',
                              value: 'hi',
                              selected: _selectedLanguage == 'hi',
                              onTap: () => setState(() => _selectedLanguage = 'hi'),
                              cardBg: cardBg,
                              borderCol: borderCol,
                            ),
                          ),
                        ],
                      ),

                      const SizedBox(height: AppSpacing.xl),

                      // Declaration Checkbox
                      Container(
                        padding: const EdgeInsets.all(AppSpacing.md),
                        decoration: BoxDecoration(
                          color: _agreedToTerms ? AppColors.lightBlueBackground : cardBg,
                          borderRadius: BorderRadius.circular(AppRadius.md),
                          border: Border.all(
                            color: _agreedToTerms ? AppColors.primaryBlue : borderCol,
                          ),
                        ),
                        child: CheckboxListTile(
                          value: _agreedToTerms,
                          onChanged: (val) => setState(() => _agreedToTerms = val ?? false),
                          activeColor: AppColors.primaryBlue,
                          contentPadding: EdgeInsets.zero,
                          controlAffinity: ListTileControlAffinity.leading,
                          title: const Text(
                            'I have read and understood all instructions. I agree to abide by the exam regulations and start the test with full integrity.',
                            style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w600, height: 1.4),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),

              // Bottom Start Bar
              Container(
                padding: const EdgeInsets.all(AppSpacing.lg),
                decoration: BoxDecoration(
                  color: cardBg,
                  border: Border(top: BorderSide(color: borderCol)),
                ),
                child: SafeArea(
                  child: ElevatedButton(
                    onPressed: _agreedToTerms && !_starting
                        ? () async {
                            if (_selectedLanguage == 'hi' && !quizState.isHindi) {
                              notifier.toggleLanguage();
                            } else if (_selectedLanguage == 'en' && quizState.isHindi) {
                              notifier.toggleLanguage();
                            }
                            setState(() => _starting = true);
                            final started = await notifier.begin();
                            if (!context.mounted) return;
                            if (started) {
                              context.pushReplacement('/test/${widget.quizId}/attempt');
                              return;
                            }
                            setState(() => _starting = false);
                            ScaffoldMessenger.of(context).showSnackBar(SnackBar(
                              content: Text(ref.read(testPlayerProvider(widget.quizId)).errorMessage ?? 'The test could not be started.'),
                            ));
                          }
                        : null,
                    style: ElevatedButton.styleFrom(
                      minimumSize: const Size(double.infinity, AppSize.button),
                      backgroundColor: AppColors.primaryBlue,
                      foregroundColor: Colors.white,
                      disabledBackgroundColor: Colors.grey.shade300,
                      disabledForegroundColor: Colors.grey.shade600,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
                      elevation: 0,
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text(
                          'Start test',
                          style: AppText.sectionTitle.copyWith(letterSpacing: 0),
                        ),
                        const SizedBox(width: AppSpacing.sm),
                        const Icon(Icons.arrow_forward_rounded, size: 18),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _buildStatPill(IconData icon, String val, String label) {
    return Column(
      children: [
        Row(
          children: [
            Icon(icon, size: 16, color: const Color(0xFF93C5FD)),
            const SizedBox(width: AppSpacing.xs),
            Text(
              val,
              style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: AppFontSize.body),
            ),
          ],
        ),
        const SizedBox(height: AppSpacing.xs),
        Text(
          label,
          style: const TextStyle(color: Color(0xFF94A3B8), fontSize: AppFontSize.caption),
        ),
      ],
    );
  }

  Widget _buildInstructionCard(
    BuildContext context,
    Color cardBg,
    Color borderCol,
    Color textPrimary,
    List<String> rules,
  ) {
    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: cardBg,
        borderRadius: BorderRadius.circular(AppRadius.md),
        border: Border.all(color: borderCol),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: rules
            .map((r) => Padding(
                  padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                  child: Text(
                    r,
                    style: TextStyle(fontSize: AppFontSize.caption, color: textPrimary, height: 1.4),
                  ),
                ))
            .toList(),
      ),
    );
  }

  Widget _buildLegendRow(Color color, String label, String desc) {
    return Row(
      children: [
        Container(
          width: 24,
          height: 24,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        ),
        const SizedBox(width: AppSpacing.md),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label,
                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: AppFontSize.caption),
              ),
              Text(
                desc,
                style: const TextStyle(fontSize: AppFontSize.caption, color: AppColors.textSecondary),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildLangSelector({
    required String label,
    required String subLabel,
    required String value,
    required bool selected,
    required VoidCallback onTap,
    required Color cardBg,
    required Color borderCol,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(AppRadius.md),
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          color: selected ? AppColors.lightBlueBackground : cardBg,
          borderRadius: BorderRadius.circular(AppRadius.md),
          border: Border.all(
            color: selected ? AppColors.primaryBlue : borderCol,
            width: selected ? 2 : 1,
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  selected ? Icons.radio_button_checked : Icons.radio_button_off,
                  size: 18,
                  color: selected ? AppColors.primaryBlue : Colors.grey,
                ),
                const SizedBox(width: AppSpacing.sm),
                Text(
                  label,
                  style: TextStyle(
                    fontWeight: FontWeight.bold,
                    fontSize: AppFontSize.body,
                    color: selected ? AppColors.primaryBlue : AppColors.textSecondary,
                  ),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.xs),
            Text(
              subLabel,
              style: const TextStyle(fontSize: AppFontSize.caption, color: AppColors.textSecondary),
            ),
          ],
        ),
      ),
    );
  }
}
