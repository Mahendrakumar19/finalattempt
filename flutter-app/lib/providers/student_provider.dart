import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../core/services/student_service.dart';
import 'auth_provider.dart';

class Enrollment {
  final String courseId;
  final String title;
  final String category;
  final String? thumbnailUrl;
  final String? duration;
  final String enrolledAt;
  final String? testSeriesSlug;
  final int completedLessons;
  final int totalLessons;
  final int completionPercentage;

  Enrollment({
    required this.courseId,
    required this.title,
    required this.category,
    this.thumbnailUrl,
    this.duration,
    required this.enrolledAt,
    this.testSeriesSlug,
    this.completedLessons = 0,
    this.totalLessons = 0,
    this.completionPercentage = 0,
  });

  factory Enrollment.fromJson(Map<String, dynamic> json) {
    return Enrollment(
      courseId: json['courseId']?.toString() ?? '',
      title: json['title']?.toString() ?? '',
      category: json['category']?.toString() ?? 'Course',
      thumbnailUrl: json['thumbnailUrl']?.toString(),
      duration: json['duration']?.toString(),
      enrolledAt: json['enrolledAt']?.toString() ?? '',
      testSeriesSlug: json['testSeriesSlug']?.toString(),
      completedLessons: int.tryParse(json['completedLessons']?.toString() ?? '0') ?? 0,
      totalLessons: int.tryParse(json['totalLessons']?.toString() ?? '0') ?? 0,
      completionPercentage: int.tryParse(json['completionPercentage']?.toString() ?? '0') ?? 0,
    );
  }
}

final enrollmentsProvider = FutureProvider<List<Enrollment>>((ref) async {
  final isLoggedIn = ref.watch(authStateProvider).isLoggedIn;
  if (!isLoggedIn) return [];
  
  final service = ref.watch(studentServiceProvider);
  final raw = await service.getMyEnrollments();
  final list = raw.map((e) => Enrollment.fromJson(e as Map<String, dynamic>)).toList();

  // Deduplicate enrollments by canonical courseId or normalized title
  final dedupeMap = <String, Enrollment>{};
  for (final e in list) {
    final titleKey = e.title.trim().toLowerCase();
    final idKey = e.courseId.trim().toLowerCase();
    final key = titleKey.isNotEmpty ? titleKey : idKey;
    if (!dedupeMap.containsKey(key)) {
      dedupeMap[key] = e;
    } else {
      final existing = dedupeMap[key]!;
      if (e.completionPercentage > existing.completionPercentage) {
        dedupeMap[key] = e;
      }
    }
  }

  return dedupeMap.values.toList();
});

// ── Purchased Test Series Packages ──────────────────────────────────────────
class PurchasedPackage {
  final String seriesId;
  final String seriesTitle;
  final String name;
  final int testCount;

  PurchasedPackage({required this.seriesId, required this.seriesTitle, required this.name, required this.testCount});

  factory PurchasedPackage.fromJson(Map<String, dynamic> json) {
    final type = json['type']?.toString() ?? '';
    return PurchasedPackage(
      seriesId: json['seriesId']?.toString() ?? '',
      seriesTitle: json['seriesTitle']?.toString() ?? '',
      name: type == 'INDIVIDUAL_TEST'
          ? 'Single tests'
          : type == 'LEGACY_ENROLLMENT'
              ? 'Full series'
              : json['title']?.toString() ?? '$type Package',
      testCount: int.tryParse(json['testCount']?.toString() ?? '0') ?? 0,
    );
  }
}

final purchasedPackagesProvider = FutureProvider<List<PurchasedPackage>>((ref) async {
  if (!ref.watch(authStateProvider).isLoggedIn) return [];
  final raw = await ref.watch(studentServiceProvider).getMyPackages();
  return raw.map((e) => PurchasedPackage.fromJson(e as Map<String, dynamic>)).toList();
});

// ── Student Analytics Provider ──────────────────────────────────────────────
final studentAnalyticsProvider = FutureProvider<Map<String, dynamic>?>((ref) async {
  final isLoggedIn = ref.watch(authStateProvider).isLoggedIn;
  if (!isLoggedIn) return null;
  final service = ref.watch(studentServiceProvider);
  return await service.getStudentAnalytics();
});

// ── Student Quiz Attempts Provider ──────────────────────────────────────────
final studentQuizAttemptsProvider = FutureProvider<List<dynamic>>((ref) async {
  final isLoggedIn = ref.watch(authStateProvider).isLoggedIn;
  if (!isLoggedIn) return [];
  final service = ref.watch(studentServiceProvider);
  return await service.getMyQuizAttempts();
});

// ── Student Mains Submissions Provider ──────────────────────────────────────
final studentMainsSubmissionsProvider = FutureProvider<List<dynamic>>((ref) async {
  final isLoggedIn = ref.watch(authStateProvider).isLoggedIn;
  if (!isLoggedIn) return [];
  final service = ref.watch(studentServiceProvider);
  return await service.getMyMainsSubmissions();
});

// ── Mains Tests Provider ────────────────────────────────────────────────────
final mainsTestsProvider = FutureProvider.family<List<dynamic>, String?>((ref, testSeriesId) async {
  final service = ref.watch(studentServiceProvider);
  return await service.getMainsTests(testSeriesId: testSeriesId);
});
