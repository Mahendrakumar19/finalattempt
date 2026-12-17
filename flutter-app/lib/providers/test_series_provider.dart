import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../models/test_series_model.dart';
import '../core/services/api_service.dart';

// Test Series List Provider - Strictly dynamic live API fetch
final testSeriesListProvider = FutureProvider.autoDispose<List<TestSeries>>((ref) async {
  final apiService = ref.watch(apiServiceProvider);
  final response = await apiService.get('/test-series');
  final data = response is Map ? (response['data'] ?? response) : response;
  if (data is List) {
    return data.map((item) => TestSeries.fromJson(item)).toList();
  }
  return [];
});

// Single Test Series Detail Provider
final testSeriesDetailProvider = FutureProvider.family.autoDispose<TestSeries, String>((ref, id) async {
  final apiService = ref.watch(apiServiceProvider);
  try {
    final response = await apiService.get('/test-series/$id');
    final data = response is Map ? (response['data'] ?? response) : response;
    if (data != null && data is Map<String, dynamic>) {
      return TestSeries.fromJson(data);
    }
  } catch (_) {}
  final list = await ref.watch(testSeriesListProvider.future);
  return list.firstWhere((item) => item.id == id || item.slug == id);
});

// Quizzes under a test series provider - Strictly dynamic live API fetch with natural sequence sorting
final testSeriesQuizzesProvider = FutureProvider.family.autoDispose<List<TestQuiz>, String>((ref, seriesId) async {
  final apiService = ref.watch(apiServiceProvider);
  final response = await apiService.get('/lms/courses/$seriesId/quizzes');
  final data = response is Map ? (response['data'] ?? response) : response;
  if (data is List) {
    final list = data.map((item) => TestQuiz.fromJson(item)).toList();
    list.sort((a, b) {
      if (a.sequenceNumber != b.sequenceNumber) {
        return a.sequenceNumber.compareTo(b.sequenceNumber);
      }
      return a.title.compareTo(b.title);
    });
    return list;
  }
  return [];
});

// Test Series Plans Provider (MINI, HALF, FULL)
final testSeriesPlansProvider = FutureProvider.family.autoDispose<List<TestSeriesPlan>, String>((ref, seriesId) async {
  final apiService = ref.watch(apiServiceProvider);
  try {
    final response = await apiService.get('/test-series-purchase/$seriesId/plans');
    final data = response is Map ? (response['data'] ?? response) : response;
    // An empty list is an answer too: the admin sells no package of this series
    if (data is List) {
      return data.map((item) => TestSeriesPlan.fromJson(item)).toList();
    }
  } catch (_) {}

  // If plans endpoint fails, dynamically resolve plan from series details
  try {
    final series = await ref.watch(testSeriesDetailProvider(seriesId).future);
    return [
      TestSeriesPlan(
        id: '${series.id}-full',
        seriesId: series.id,
        planCode: 'FULL',
        title: series.title,
        description: 'Complete Test Series Package',
        sequenceStartNumber: 1,
        sequenceEndNumber: series.totalTests > 0 ? series.totalTests : 40,
        price: series.price > 0 ? series.price : (series.discountedPrice ?? 0),
        discountedPrice: series.discountedPrice,
      ),
    ];
  } catch (_) {}

  return [];
});

// User Entitlements Provider
final userEntitlementsProvider = FutureProvider.family.autoDispose<List<UserEntitlement>, String>((ref, seriesId) async {
  final apiService = ref.watch(apiServiceProvider);
  try {
    final response = await apiService.get('/test-series-purchase/entitlements', params: {'seriesId': seriesId});
    final data = response is Map ? (response['data'] ?? response) : response;
    if (data is List) {
      return data.map((item) => UserEntitlement.fromJson(item)).toList();
    }
  } catch (_) {}
  return [];
});

// Interactive Test Player State Engine
class TestPlayerState {
  final TestQuiz quiz;
  final List<TestQuestion> questions;
  final int currentIndex;
  final Map<String, String> userAnswers; // questionId -> option ('A'..'E')
  final Map<String, bool> markedForReview; // questionId -> bool
  final Map<String, QuestionAttemptStatus> questionStatuses;
  final int remainingSeconds;
  final bool isHindi;
  final bool isStarted; // the clock runs only after the student presses start
  final bool isSubmitting;
  final bool isSubmitted;
  final String? errorMessage; // why starting or submitting failed
  final String? attemptId; // null for daily quizzes, which have no saved attempt
  final TestResultSummary? resultSummary;

  TestPlayerState({
    required this.quiz,
    required this.questions,
    this.currentIndex = 0,
    required this.userAnswers,
    required this.markedForReview,
    required this.questionStatuses,
    required this.remainingSeconds,
    this.isHindi = false,
    this.isStarted = false,
    this.isSubmitting = false,
    this.isSubmitted = false,
    this.errorMessage,
    this.attemptId,
    this.resultSummary,
  });

  TestPlayerState copyWith({
    List<TestQuestion>? questions,
    int? currentIndex,
    Map<String, String>? userAnswers,
    Map<String, bool>? markedForReview,
    Map<String, QuestionAttemptStatus>? questionStatuses,
    int? remainingSeconds,
    bool? isHindi,
    bool? isStarted,
    bool? isSubmitting,
    bool? isSubmitted,
    String? errorMessage,
    bool clearError = false,
    String? attemptId,
    TestResultSummary? resultSummary,
  }) {
    return TestPlayerState(
      quiz: quiz,
      questions: questions ?? this.questions,
      currentIndex: currentIndex ?? this.currentIndex,

      userAnswers: userAnswers ?? this.userAnswers,
      markedForReview: markedForReview ?? this.markedForReview,
      questionStatuses: questionStatuses ?? this.questionStatuses,
      remainingSeconds: remainingSeconds ?? this.remainingSeconds,
      isHindi: isHindi ?? this.isHindi,
      isStarted: isStarted ?? this.isStarted,
      isSubmitting: isSubmitting ?? this.isSubmitting,
      isSubmitted: isSubmitted ?? this.isSubmitted,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
      attemptId: attemptId ?? this.attemptId,
      resultSummary: resultSummary ?? this.resultSummary,
    );
  }
}

class TestPlayerNotifier extends StateNotifier<TestPlayerState> {
  final ApiService apiService;
  final bool isDaily;
  Timer? _timer;
  DateTime _endsAt = DateTime.now();
  // Answers are saved one after the other, so a cleared answer never arrives before the one it clears
  Future<void> _saves = Future.value();

  TestPlayerNotifier(this.apiService, TestPaper paper)
      : isDaily = paper.isDaily,
        super(TestPlayerState(
          quiz: paper.quiz,
          questions: paper.questions,
          userAnswers: {},
          markedForReview: {},
          questionStatuses: {
            for (var q in paper.questions) q.id: QuestionAttemptStatus.notVisited
          },
          remainingSeconds: paper.quiz.timeLimitMins * 60,
        ));

  /// Starts the clock, or continues a test that is already running with its saved answers.
  /// Returns false, with the reason in [TestPlayerState.errorMessage], when the test cannot start.
  Future<bool> begin() async {
    if (state.isStarted) return true;
    if (state.questions.isEmpty) {
      state = state.copyWith(errorMessage: 'The questions of this test are not uploaded yet.');
      return false;
    }
    if (isDaily) {
      _run(state.quiz.timeLimitMins * 60);
      return true;
    }
    try {
      final response = await apiService.post('/quizzes/${state.quiz.id}/begin');
      if (!mounted) return false;
      final data = response['data'];
      final saved = data['session']['savedAnswers'];
      final answers = <String, String>{
        if (saved is Map)
          for (final entry in saved.entries) entry.key.toString(): entry.value.toString(),
      };
      state = state.copyWith(
        attemptId: data['session']['id'].toString(),
        userAnswers: answers,
        questionStatuses: {
          for (final q in state.questions)
            q.id: answers.containsKey(q.id) ? QuestionAttemptStatus.answered : QuestionAttemptStatus.notVisited
        },
      );
      _run((data['secsLeft'] as num).toInt());
      return true;
    } catch (e) {
      if (mounted) state = state.copyWith(errorMessage: _messageOf(e, 'The test could not be started. Please try again.'));
      return false;
    }
  }

  /// The api service throws readable messages as text
  String _messageOf(Object error, String fallback) => error is String ? error : fallback;

  void _run(int secsLeft) {
    _endsAt = DateTime.now().add(Duration(seconds: secsLeft));
    state = state.copyWith(isStarted: true, remainingSeconds: secsLeft, clearError: true);
    _markVisited(0);
    // Counted from the end time, so that the time in the background counts too
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      final left = _endsAt.difference(DateTime.now()).inSeconds;
      state = state.copyWith(remainingSeconds: left > 0 ? left : 0);
      if (left <= 0) {
        timer.cancel();
        submitTest();
      }
    });
  }

  void _saveAnswer(String questionId, String? option) {
    final attemptId = state.attemptId;
    if (attemptId == null) return;
    final quizId = state.quiz.id;
    _saves = _saves.then((_) async {
      try {
        await apiService.post(
          '/quizzes/$quizId/save-answer',
          data: {'attemptId': attemptId, 'questionId': questionId, 'answer': option},
        );
      } catch (_) {
        // The answer stays on the phone and is sent again when the test is submitted
      }
    });
  }

  void _markVisited(int index) {
    if (index < 0 || index >= state.questions.length) return;
    final qId = state.questions[index].id;
    if (state.questionStatuses[qId] == QuestionAttemptStatus.notVisited) {
      final updatedStatuses = Map<String, QuestionAttemptStatus>.from(state.questionStatuses);
      updatedStatuses[qId] = QuestionAttemptStatus.unanswered;
      state = state.copyWith(questionStatuses: updatedStatuses);
    }
  }

  void selectQuestion(int index) {
    _markVisited(index);
    state = state.copyWith(currentIndex: index);
  }

  void toggleLanguage() {
    state = state.copyWith(isHindi: !state.isHindi);
  }

  void selectOption(String option) {
    if (state.remainingSeconds <= 0 || state.isSubmitting) return;
    final qId = state.questions[state.currentIndex].id;
    final updatedAnswers = Map<String, String>.from(state.userAnswers);
    updatedAnswers[qId] = option;

    _updateStatusForQuestion(qId, updatedAnswers, state.markedForReview);
    state = state.copyWith(userAnswers: updatedAnswers);
    _saveAnswer(qId, option);
  }

  void clearResponse() {
    if (state.remainingSeconds <= 0 || state.isSubmitting) return;
    final qId = state.questions[state.currentIndex].id;
    final updatedAnswers = Map<String, String>.from(state.userAnswers);
    updatedAnswers.remove(qId);

    _updateStatusForQuestion(qId, updatedAnswers, state.markedForReview);
    state = state.copyWith(userAnswers: updatedAnswers);
    _saveAnswer(qId, null);
  }

  void toggleMarkForReview() {
    final qId = state.questions[state.currentIndex].id;
    final updatedMarked = Map<String, bool>.from(state.markedForReview);
    final isCurrentlyMarked = updatedMarked[qId] ?? false;
    updatedMarked[qId] = !isCurrentlyMarked;

    _updateStatusForQuestion(qId, state.userAnswers, updatedMarked);
    state = state.copyWith(markedForReview: updatedMarked);
  }

  void _updateStatusForQuestion(
    String qId,
    Map<String, String> answers,
    Map<String, bool> marked,
  ) {
    final hasAnswer = answers.containsKey(qId);
    final isMarked = marked[qId] ?? false;

    QuestionAttemptStatus status;
    if (hasAnswer && isMarked) {
      status = QuestionAttemptStatus.answeredAndMarked;
    } else if (hasAnswer) {
      status = QuestionAttemptStatus.answered;
    } else if (isMarked) {
      status = QuestionAttemptStatus.markedForReview;
    } else {
      status = QuestionAttemptStatus.unanswered;
    }

    final updatedStatuses = Map<String, QuestionAttemptStatus>.from(state.questionStatuses);
    updatedStatuses[qId] = status;
    state = state.copyWith(questionStatuses: updatedStatuses);
  }

  void nextQuestion() {
    if (state.currentIndex < state.questions.length - 1) {
      selectQuestion(state.currentIndex + 1);
    }
  }

  void previousQuestion() {
    if (state.currentIndex > 0) {
      selectQuestion(state.currentIndex - 1);
    }
  }

  /// Sends the answers. When that fails they stay on the phone, so that the student can send them again.
  Future<void> submitTest() async {
    if (!state.isStarted || state.isSubmitting || state.isSubmitted) return;
    state = state.copyWith(isSubmitting: true, clearError: true);

    try {
      final quizId = state.quiz.id;
      final response = await apiService.post(
        isDaily ? '/quizzes/daily/$quizId/submit' : '/quizzes/$quizId/submit',
        data: {
          'answers': state.userAnswers,
          'timeTakenSecs': (state.quiz.timeLimitMins * 60) - state.remainingSeconds,
          if (state.attemptId != null) 'attemptId': state.attemptId,
        },
      );
      if (!mounted) return;
      final data = response['data'] as Map;
      final details = {
        for (final d in (data['details'] as List? ?? [])) d['questionId']: d as Map,
      };
      final correct = _intOf(data['correctCount']);
      final incorrect = _intOf(data['incorrectCount']);
      final answered = correct + incorrect;

      _timer?.cancel();
      state = state.copyWith(
        isSubmitting: false,
        isSubmitted: true,
        // What the server counted
        userAnswers: details.isEmpty
            ? null
            : {
                for (final d in details.values)
                  if (d['studentAnswer'] != null) d['questionId'].toString(): d['studentAnswer'].toString(),
              },
        questions: state.questions.map((q) {
          final detail = details[q.id];
          return detail == null
              ? q
              : q.copyWith(
                  correctAnswer: detail['correctAnswer'],
                  explanationEn: detail['explanation'],
                  explanationHi: detail['explanationHi'],
                );
        }).toList(),
        resultSummary: TestResultSummary(
          quizId: quizId,
          quizTitle: state.quiz.title,
          score: double.tryParse('${data['score']}') ?? 0,
          maxScore: double.tryParse('${data['maxScore']}') ?? state.quiz.totalMarks,
          totalQuestions: state.questions.length,
          correctCount: correct,
          incorrectCount: incorrect,
          unattemptedCount: _intOf(data['unansweredCount']),
          accuracyPercentage: answered == 0 ? 0 : double.parse((correct / answered * 100).toStringAsFixed(1)),
          timeTakenSeconds: _intOf(data['timeTakenSecs']),
          resultsHidden: data['resultsHidden'] == true,
          solutionsHidden: data['solutionsHidden'] == true,
          hasRanking: !isDaily,
        ),
      );
    } catch (e) {
      if (!mounted) return;
      state = state.copyWith(
        isSubmitting: false,
        errorMessage: _messageOf(e, 'Something went wrong. Please try again.'),
      );
    }
  }

  int _intOf(dynamic value) => (num.tryParse('$value') ?? 0).round();

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }
}

// The ranking of a test, best student first
final testRankingProvider = FutureProvider.family.autoDispose<List<TestRank>, String>((ref, quizId) async {
  final response = await ref.watch(apiServiceProvider).get('/quizzes/$quizId/leaderboard');
  return (response['data'] as List).map((row) => TestRank.fromJson(row)).toList();
});

/// A test with its questions, as loaded before the start
class TestPaper {
  final TestQuiz quiz;
  final List<TestQuestion> questions;
  final bool isDaily;

  TestPaper({required this.quiz, required this.questions, this.isDaily = false});
}

// Loads a test. Errors (not bought, not open yet, already submitted) reach the screen with the server's message.
final testPaperProvider = FutureProvider.family.autoDispose<TestPaper, String>((ref, quizId) async {
  final apiService = ref.watch(apiServiceProvider);
  final isDailyId = quizId.startsWith('daily-') || quizId.startsWith('dq-');
  final response = await apiService.get(isDailyId ? '/quizzes/daily/$quizId/start' : '/quizzes/$quizId/start');
  final data = response['data'] as Map;
  final quiz = data['quiz'] as Map;
  final questions = (data['questions'] as List? ?? []).map((q) => TestQuestion.fromJson(q)).toList();
  final session = data['session'];

  return TestPaper(
    quiz: TestQuiz(
      id: quizId,
      courseId: quiz['courseId']?.toString() ?? '',
      title: quiz['title']?.toString() ?? 'Test',
      timeLimitMins: int.tryParse('${quiz['timeLimitMins']}') ?? 60,
      totalQuestions: questions.length,
      totalMarks: questions.fold(0.0, (sum, q) => sum + q.marks),
    ),
    questions: questions,
    // The server also finds daily quizzes by other ids, and marks their session this way
    isDaily: isDailyId || (session is Map && session['id'].toString().startsWith('daily-sess-')),
  );
});

final testPlayerProvider = StateNotifierProvider.family.autoDispose<TestPlayerNotifier, TestPlayerState, String>((ref, quizId) {
  final paper = ref.watch(testPaperProvider(quizId)).valueOrNull ??
      TestPaper(quiz: TestQuiz(id: quizId, courseId: '', title: ''), questions: []);
  return TestPlayerNotifier(ref.watch(apiServiceProvider), paper);
});
