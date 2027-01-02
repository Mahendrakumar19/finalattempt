import '../../core/theme/app_theme.dart';
import '../../widgets/app_header.dart';
import '../../widgets/empty_state.dart';
import 'package:flutter/material.dart';
import '../progress/progress_screen.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter_html/flutter_html.dart';
import '../../models/test_series_model.dart';
import '../../providers/test_series_provider.dart';

class TestResultScreen extends ConsumerStatefulWidget {
  final TestResultSummary summary;
  final List<TestQuestion> questions;
  final Map<String, String> userAnswers;

  const TestResultScreen({
    super.key,
    required this.summary,
    required this.questions,
    required this.userAnswers,
  });

  @override
  ConsumerState<TestResultScreen> createState() => _TestResultScreenState();
}

class _TestResultScreenState extends ConsumerState<TestResultScreen> {
  String activeFilter = 'All';

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final summary = widget.summary;

    if (summary.resultsHidden) {
      return Scaffold(
        appBar: const AppHeader(title: 'Test submitted', showActions: false),
        body: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const EmptyState(
                icon: Icons.task_alt_rounded,
                title: 'Your answers are saved',
                message: 'Scores for this test are released together for everyone. You will see yours in your dashboard once they are published.',
              ),
              ElevatedButton(
                onPressed: () => context.go('/student/dashboard'),
                child: const Text('Go to my dashboard'),
              ),
              TextButton(
                onPressed: () => context.canPop() ? context.pop() : context.go('/test-series'),
                child: const Text('Back to test series'),
              ),
            ],
          ),
        ),
      );
    }

    final ranking = summary.hasRanking ? ref.watch(testRankingProvider(summary.quizId)) : null;
    final me = ranking?.valueOrNull?.where((r) => r.isMe).firstOrNull;
    final percentile = me?.percentile;

    return DefaultTabController(
      length: ranking == null ? 2 : 3,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Your result'),
          bottom: TabBar(
            isScrollable: false,
            tabs: [
              const Tab(text: 'Scorecard'),
              const Tab(text: 'Solutions'),
              if (ranking != null) const Tab(text: 'Leaderboard 🏆'),
            ],
          ),
        ),
        body: Column(
          children: [
            // Already Attempted Notification Banner
            Container(
              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.sm),
              color: const Color(0xFFEFF6FF),
              child: const Row(
                children: [
                  Icon(Icons.info_outline_rounded, color: Color(0xFF2563EB), size: 18),
                  SizedBox(width: AppSpacing.sm),
                  Expanded(
                    child: Text(
                      'You have already completed this test. Viewing your result.',
                      style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w600, color: Color(0xFF1E40AF)),
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: TabBarView(
                children: [
                  // Tab 1: Scorecard
                  SingleChildScrollView(
                    padding: const EdgeInsets.all(AppSpacing.lg),
                    child: Column(
                      children: [
                        // Hero Score Card
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(AppSpacing.lg),
                          decoration: BoxDecoration(
                            gradient: LinearGradient(
                              colors: [theme.primaryColor, Colors.blue.shade900],
                            ),
                            borderRadius: BorderRadius.circular(AppRadius.card),
                          ),
                          child: Column(
                            children: [
                              const Text(
                                'YOUR TOTAL SCORE',
                                style: TextStyle(color: Colors.white70, fontSize: AppFontSize.caption, fontWeight: FontWeight.bold),
                              ),
                              const SizedBox(height: AppSpacing.sm),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                crossAxisAlignment: CrossAxisAlignment.baseline,
                                textBaseline: TextBaseline.alphabetic,
                                children: [
                                  Text(
                                    '${summary.score}',
                                    style: const TextStyle(
                                      fontSize: AppFontSize.display,
                                      fontWeight: FontWeight.bold,
                                      color: Colors.white,
                                    ),
                                  ),
                                  Text(
                                    ' / ${summary.maxScore.toInt()}',
                                    style: const TextStyle(fontSize: AppFontSize.title, color: Colors.white70),
                                  ),
                                ],
                              ),
                              const SizedBox(height: AppSpacing.lg),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceAround,
                                children: [
                                  _whiteStatTile('Accuracy', '${summary.accuracyPercentage}%'),
                                  if (me != null) _whiteStatTile('Rank', '${me.rank} / ${me.totalParticipants}'),
                                  if (percentile != null) _whiteStatTile('Percentile', '${percentile.toStringAsFixed(1)}%'),
                                ],
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 20),

                        // Breakdown grid
                        Row(
                          children: [
                            Expanded(child: _breakdownTile(Icons.check_circle_rounded, 'Correct', '${summary.correctCount}', Colors.green)),
                            const SizedBox(width: AppSpacing.md),
                            Expanded(child: _breakdownTile(Icons.cancel_rounded, 'Incorrect', '${summary.incorrectCount}', Colors.red)),
                            const SizedBox(width: AppSpacing.md),
                            Expanded(child: _breakdownTile(Icons.help_outline_rounded, 'Unattempted', '${summary.unattemptedCount}', Colors.orange)),
                          ],
                        ),
                        // Rank, percentile and weak subjects
                        if (summary.hasRanking) TestAnalysisCard(quizId: summary.quizId),
                        const SizedBox(height: AppSpacing.xl),

                        ElevatedButton.icon(
                          onPressed: () {
                            context.pop();
                          },
                          icon: const Icon(Icons.arrow_back),
                          label: const Text('Back to Test Series'),
                          style: ElevatedButton.styleFrom(
                            minimumSize: const Size(double.infinity, 48),
                          ),
                        ),
                      ],
                    ),
                  ),

                  // Tab 2: Solutions
                  if (summary.solutionsHidden)
                    const Center(child: Text('Answers and explanations will be published later.'))
                  else
                    Column(
                    children: [
                      // Filter chips
                      Padding(
                        padding: const EdgeInsets.all(AppSpacing.md),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                          children: ['All', 'Incorrect', 'Correct', 'Unattempted'].map((f) {
                            final isSelected = activeFilter == f;
                            return ChoiceChip(
                              label: Text(f),
                              selected: isSelected,
                              onSelected: (sel) {
                                if (sel) setState(() => activeFilter = f);
                              },
                            );
                          }).toList(),
                        ),
                      ),
                      Expanded(
                        child: _buildSolutionsList(),
                      ),
                    ],
                  ),

                  // Tab 3: Leaderboard
                  if (ranking != null) _buildLeaderboardTab(context, ranking),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _whiteStatTile(String label, String value) {
    return Column(
      children: [
        Text(value, style: const TextStyle(color: Colors.white, fontSize: AppFontSize.title, fontWeight: FontWeight.bold)),
        Text(label, style: const TextStyle(color: Colors.white70, fontSize: AppFontSize.caption)),
      ],
    );
  }

  Widget _breakdownTile(IconData icon, String label, String count, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.lg, horizontal: AppSpacing.sm),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(AppRadius.md),
        border: Border.all(color: color.withValues(alpha: 0.3)),
      ),
      child: Column(
        children: [
          FittedBox(
            fit: BoxFit.scaleDown,
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(icon, size: 16, color: color),
                const SizedBox(width: AppSpacing.xs),
                Text(label, style: TextStyle(fontSize: AppFontSize.caption, color: color.withValues(alpha: 0.9))),
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(count, style: AppText.title.copyWith(color: color)),
        ],
      ),
    );
  }

  Widget _buildSolutionsList() {
    final filtered = widget.questions.where((q) {
      final userAns = widget.userAnswers[q.id];
      if (activeFilter == 'Incorrect') {
        return userAns != null && userAns != q.correctAnswer;
      } else if (activeFilter == 'Correct') {
        return userAns == q.correctAnswer;
      } else if (activeFilter == 'Unattempted') {
        return userAns == null;
      }
      return true;
    }).toList();

    if (filtered.isEmpty) {
      return const Center(child: Text('No questions match this filter.'));
    }

    return ListView.builder(
      padding: const EdgeInsets.all(AppSpacing.lg),
      itemCount: filtered.length,
      itemBuilder: (context, index) {
        final q = filtered[index];
        final userAns = widget.userAnswers[q.id];
        final isCorrect = userAns == q.correctAnswer;
        final isUnattempted = userAns == null;

        return Card(
          margin: const EdgeInsets.only(bottom: AppSpacing.lg),
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('Question ${q.orderIndex}', style: const TextStyle(fontWeight: FontWeight.bold)),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                      decoration: BoxDecoration(
                        color: isCorrect
                            ? Colors.green.shade100
                            : (isUnattempted ? Colors.orange.shade100 : Colors.red.shade100),
                        borderRadius: BorderRadius.circular(4),
                      ),
                      child: Text(
                        isCorrect ? 'CORRECT' : (isUnattempted ? 'UNATTEMPTED' : 'INCORRECT'),
                        style: TextStyle(
                          fontSize: AppFontSize.caption,
                          fontWeight: FontWeight.bold,
                          color: isCorrect ? Colors.green : (isUnattempted ? Colors.orange.shade900 : Colors.red),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: AppSpacing.md),
                Html(
                  data: q.questionTextEn,
                  style: {
                    "body": Style(
                      fontSize: FontSize(AppFontSize.body),
                      fontWeight: FontWeight.w600,
                      margin: Margins.zero,
                      padding: HtmlPaddings.zero,
                    ),
                  },
                ),
                const SizedBox(height: AppSpacing.md),

                // All Options with Visual Feedback
                const SizedBox(height: AppSpacing.sm),
                ...[
                  {'key': 'A', 'text': q.optionAEn},
                  {'key': 'B', 'text': q.optionBEn},
                  {'key': 'C', 'text': q.optionCEn},
                  {'key': 'D', 'text': q.optionDEn},
                  if (q.optionEEn != null && q.optionEEn!.isNotEmpty) {'key': 'E', 'text': q.optionEEn!},
                ].map((opt) {
                  final isThisCorrect = q.correctAnswer == opt['key'];
                  final isUserSelected = userAns == opt['key'];

                  Color optBg = Colors.grey.shade50;
                  Color optBorder = Colors.grey.shade200;
                  Color textColor = Colors.black87;

                  if (isThisCorrect) {
                    optBg = const Color(0xFFDCFCE7);
                    optBorder = const Color(0xFF16A34A);
                    textColor = const Color(0xFF14532D);
                  } else if (isUserSelected && !isThisCorrect) {
                    optBg = const Color(0xFFFEE2E2);
                    optBorder = const Color(0xFFDC2626);
                    textColor = const Color(0xFF7F1D1D);
                  }

                  return Container(
                    margin: const EdgeInsets.only(bottom: AppSpacing.sm),
                    padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.sm),
                    decoration: BoxDecoration(
                      color: optBg,
                      borderRadius: BorderRadius.circular(AppRadius.sm),
                      border: Border.all(color: optBorder, width: (isThisCorrect || isUserSelected) ? 1.5 : 1),
                    ),
                    child: Row(
                      children: [
                        Container(
                          width: 24,
                          height: 24,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: isThisCorrect
                                ? const Color(0xFF16A34A)
                                : (isUserSelected ? const Color(0xFFDC2626) : Colors.grey.shade300),
                          ),
                          child: Center(
                            child: Text(
                              opt['key']!,
                              style: TextStyle(
                                fontSize: AppFontSize.caption,
                                fontWeight: FontWeight.bold,
                                color: (isThisCorrect || isUserSelected) ? Colors.white : Colors.black87,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(width: AppSpacing.md),
                        Expanded(
                          child: Text(
                            opt['text']!,
                            style: TextStyle(
                              fontSize: AppFontSize.body,
                              fontWeight: (isThisCorrect || isUserSelected) ? FontWeight.bold : FontWeight.normal,
                              color: textColor,
                            ),
                          ),
                        ),
                        if (isThisCorrect)
                          const Icon(Icons.check_circle_rounded, color: Color(0xFF16A34A), size: 18),
                        if (isUserSelected && !isThisCorrect)
                          const Icon(Icons.cancel_rounded, color: Color(0xFFDC2626), size: 18),
                      ],
                    ),
                  );
                }),
                const SizedBox(height: AppSpacing.md),

                // Correct answer badge
                Container(
                  padding: const EdgeInsets.all(AppSpacing.md),
                  decoration: BoxDecoration(
                    color: Colors.green.shade50,
                    borderRadius: BorderRadius.circular(AppRadius.sm),
                    border: Border.all(color: Colors.green.shade200),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.check_circle, color: Colors.green, size: 18),
                      const SizedBox(width: AppSpacing.sm),
                      Expanded(
                        child: Text(
                          'Correct Answer: Option ${q.correctAnswer}',
                          style: const TextStyle(fontWeight: FontWeight.bold, color: Colors.green),
                        ),
                      ),
                    ],
                  ),
                ),
                if (!isUnattempted && !isCorrect) ...[
                  const SizedBox(height: AppSpacing.sm),
                  Container(
                    padding: const EdgeInsets.all(AppSpacing.md),
                    decoration: BoxDecoration(
                      color: Colors.red.shade50,
                      borderRadius: BorderRadius.circular(AppRadius.sm),
                      border: Border.all(color: Colors.red.shade200),
                    ),
                    child: Row(
                      children: [
                        const Icon(Icons.cancel, color: Colors.red, size: 18),
                        const SizedBox(width: AppSpacing.sm),
                        Expanded(
                          child: Text(
                            'Your Answer: Option $userAns',
                            style: const TextStyle(fontWeight: FontWeight.bold, color: Colors.red),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: AppSpacing.md),

                // Explanation
                const Text('Explanation:', style: TextStyle(fontWeight: FontWeight.bold, fontSize: AppFontSize.body)),
                const SizedBox(height: AppSpacing.xs),
                q.explanationEn != null
                    ? Html(
                        data: q.explanationEn!,
                        style: {
                          "body": Style(
                            fontSize: FontSize(AppFontSize.body),
                            color: Colors.grey.shade800,
                            margin: Margins.zero,
                            padding: HtmlPaddings.zero,
                          ),
                        },
                      )
                    : Text(
                        'No detailed explanation provided.',
                        style: TextStyle(fontSize: AppFontSize.body, color: Colors.grey.shade800, height: 1.3),
                      ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildLeaderboardTab(BuildContext context, AsyncValue<List<TestRank>> ranking) {
    return ranking.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (error, _) => Center(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.xl),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              // The api service throws readable messages as text
              Text(error is String ? error : 'The ranking could not be loaded.', textAlign: TextAlign.center),
              const SizedBox(height: AppSpacing.lg),
              ElevatedButton(
                onPressed: () => ref.invalidate(testRankingProvider(widget.summary.quizId)),
                child: const Text('Try again'),
              ),
            ],
          ),
        ),
      ),
      data: (rows) => rows.isEmpty
          ? const Center(child: Text('Nobody is ranked in this test yet.'))
          : _buildRanking(context, rows),
    );
  }

  String _formatTime(int secs) => '${secs ~/ 60}:${(secs % 60).toString().padLeft(2, '0')}';

  Widget _buildRanking(BuildContext context, List<TestRank> rows) {
    final theme = Theme.of(context);
    // The best ten, and the student's own place when it is further down
    final shown = [...rows.take(10), ...rows.skip(10).where((r) => r.isMe)];

    return SingleChildScrollView(
      padding: const EdgeInsets.all(AppSpacing.lg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.all(AppSpacing.lg),
            decoration: BoxDecoration(
              gradient: LinearGradient(
                colors: [theme.primaryColor.withValues(alpha: 0.15), theme.primaryColor.withValues(alpha: 0.05)],
              ),
              borderRadius: BorderRadius.circular(AppRadius.card),
              border: Border.all(color: theme.primaryColor.withValues(alpha: 0.2)),
            ),
            child: Row(
              children: [
                const Icon(Icons.emoji_events_rounded, color: Color(0xFFEAB308), size: 36),
                const SizedBox(width: AppSpacing.lg),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Test Leaderboard', style: AppText.sectionTitle.copyWith()),
                      const SizedBox(height: AppSpacing.xs),
                      Text(
                        rows.length == 1 ? '1 student has completed this test.' : '${rows.length} students have completed this test.',
                        style: TextStyle(fontSize: AppFontSize.caption, color: Colors.grey.shade700),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),
          const Text(
            'TOP RANKERS',
            style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.bold, letterSpacing: 0.8, color: Colors.grey),
          ),
          const SizedBox(height: AppSpacing.md),
          ...shown.map((r) {
            final isUser = r.isMe;
            return Container(
              margin: const EdgeInsets.only(bottom: AppSpacing.md),
              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.md),
              decoration: BoxDecoration(
                color: isUser ? theme.primaryColor.withValues(alpha: 0.12) : Colors.white,
                borderRadius: BorderRadius.circular(AppRadius.md),
                border: Border.all(
                  color: isUser ? theme.primaryColor : Colors.grey.shade200,
                  width: isUser ? 1.5 : 1,
                ),
                boxShadow: [
                  if (isUser)
                    BoxShadow(color: theme.primaryColor.withValues(alpha: 0.1), blurRadius: 8, offset: const Offset(0, 2)),
                ],
              ),
              child: Row(
                children: [
                  Text(
                    '#${r.rank}',
                    style: AppText.sectionTitle.copyWith(
                      color: isUser ? theme.primaryColor : Colors.black87,
                    ),
                  ),
                  const SizedBox(width: AppSpacing.lg),
                  Text(switch (r.rank) { 1 => '🥇', 2 => '🥈', 3 => '🥉', _ => '👤' }, style: const TextStyle(fontSize: AppFontSize.display)),
                  const SizedBox(width: AppSpacing.md),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          isUser ? '${r.name} (You)' : r.name,
                          style: TextStyle(
                            fontSize: AppFontSize.body,
                            fontWeight: isUser ? FontWeight.w800 : FontWeight.w600,
                            color: isUser ? theme.primaryColor : Colors.black87,
                          ),
                        ),
                        Text(
                          'Time: ${_formatTime(r.timeTakenSeconds)}',
                          style: TextStyle(fontSize: AppFontSize.caption, color: Colors.grey.shade600),
                        ),
                      ],
                    ),
                  ),
                  Text(
                    '${r.score.toStringAsFixed(2)} / ${r.maxScore.toStringAsFixed(0)}',
                    style: AppText.cardTitle.copyWith(
                      color: isUser ? theme.primaryColor : Colors.black87,
                    ),
                  ),
                ],
              ),
            );
          }),
        ],
      ),
    );
  }
}
