import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'api_service.dart';

/// Streak, leaderboard, study planner (/api/progress) and test analysis (/api/quizzes/:id/analysis).
final progressServiceProvider = Provider<ProgressService>((ref) => ProgressService(ref.read(apiServiceProvider)));

final streakProvider = FutureProvider.autoDispose<Map<String, dynamic>>(
    (ref) => ref.read(progressServiceProvider).streak());

final leaderboardProvider = FutureProvider.autoDispose.family<Map<String, dynamic>, String>(
    (ref, period) => ref.read(progressServiceProvider).leaderboard(period));

/// `plan` is null when the student has not made a plan yet.
final plannerProvider = FutureProvider.autoDispose<Map<String, dynamic>>(
    (ref) => ref.read(progressServiceProvider).planner());

final testAnalysisProvider = FutureProvider.autoDispose.family<Map<String, dynamic>, String>(
    (ref, quizId) => ref.read(progressServiceProvider).testAnalysis(quizId));

class ProgressService {
  ProgressService(this._api);
  final ApiService _api;

  Map<String, dynamic> _data(dynamic res) {
    if (res is Map && res['success'] == true) {
      final d = res['data'];
      return d is Map ? Map<String, dynamic>.from(d) : <String, dynamic>{};
    }
    throw (res is Map && res['error'] != null) ? res['error'].toString() : 'Something went wrong.';
  }

  Future<Map<String, dynamic>> streak() async => _data(await _api.get('/progress/streak'));

  Future<Map<String, dynamic>> leaderboard(String period) async =>
      _data(await _api.get('/progress/leaderboard', params: {'period': period}));

  Future<Map<String, dynamic>> planner({String? from, int days = 7}) async => _data(await _api.get(
        '/progress/planner',
        params: {'days': days, if (from != null) 'from': from},
      ));

  Future<void> savePlan({required String exam, required String examDate, required int hoursPerDay}) async {
    _data(await _api.post('/progress/planner', data: {
      'exam': exam,
      'examDate': examDate,
      'hoursPerDay': hoursPerDay,
    }));
  }

  Future<void> deletePlan() async {
    final res = await _api.delete('/progress/planner');
    if (!(res is Map && res['success'] == true)) throw 'Could not delete the plan.';
  }

  Future<void> setTaskDone(String taskId, bool done) async {
    final res = await _api.post('/progress/planner/tasks/$taskId', data: {'done': done});
    if (!(res is Map && res['success'] == true)) {
      throw (res is Map && res['error'] != null) ? res['error'].toString() : 'Could not save.';
    }
  }

  Future<Map<String, dynamic>> testAnalysis(String quizId) async =>
      _data(await _api.get('/quizzes/${Uri.encodeComponent(quizId)}/analysis'));
}
