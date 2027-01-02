import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'package:go_router/go_router.dart';
import '../../providers/auth_provider.dart';
import '../../screens/splash/splash_screen.dart';
import '../../screens/student/id_card_screen.dart';
import '../../screens/student/payments_screen.dart';
import '../../screens/progress/progress_screen.dart';
import '../../screens/home/home_screen.dart';
import '../../screens/courses/courses_screen.dart';
import '../../screens/courses/course_detail_screen.dart';
import '../../screens/pyq/pyq_screen.dart';
import '../../screens/current_affairs/current_affairs_screen.dart';
import '../../screens/current_affairs/ca_article_screen.dart';
import '../../screens/blog/blog_screen.dart';
import '../../screens/blog/blog_detail_screen.dart';
import '../../screens/faculty/faculty_screen.dart';
import '../../screens/achievers/achievers_screen.dart';
import '../../screens/about/about_screen.dart';
import '../../screens/auth/login_screen.dart';
import '../../screens/auth/register_screen.dart';
import '../../screens/student/dashboard_screen.dart';
import '../../screens/student/profile_screen.dart';
import '../../screens/chat/chat_screen.dart';
import '../../screens/explore/explore_screen.dart';
import '../../widgets/app_shell.dart';

import '../../screens/test_series/test_series_catalog_screen.dart';
import '../../screens/test_series/test_series_detail_screen.dart';
import '../../screens/test_series/test_instructions_screen.dart';
import '../../screens/test_series/test_player_screen.dart';

import '../../screens/syllabus_strategy/syllabus_strategy_screen.dart';
import '../../screens/downloads/useful_documents_screen.dart';
import '../../screens/downloads/value_added_mains_screen.dart';
import '../../screens/downloads/toppers_copies_screen.dart';
import '../../screens/downloads/ncert_books_screen.dart';
import '../../screens/downloads/fa_publications_screen.dart';

final appRouterProvider = Provider<GoRouter>((ref) {
  final authState = ref.watch(authStateProvider);

  return GoRouter(
    initialLocation: '/splash',
    redirect: (context, state) {
      final isLoggedIn = authState.isLoggedIn;
      final isOnSplash = state.matchedLocation == '/splash';
      final isOnAuth = state.matchedLocation.startsWith('/login') ||
          state.matchedLocation.startsWith('/register');

      if (isOnSplash) return null;

      // Force mandatory login: Guest exploration disabled
      if (!isLoggedIn && !isOnAuth) {
        return '/login';
      }

      // If logged in and trying to access login/register, go to Home
      if (isLoggedIn && isOnAuth) {
        return '/';
      }

      return null;
    },
    routes: [
      GoRoute(
        path: '/splash',
        builder: (_, __) => const SplashScreen(),
      ),
      ShellRoute(
        builder: (context, state, child) => AppShell(child: child),
        routes: [
          GoRoute(path: '/', builder: (_, __) => const HomeScreen()),
          GoRoute(path: '/test-series', builder: (_, __) => const TestSeriesCatalogScreen()),
          GoRoute(
            path: '/test-series/:id',
            builder: (_, state) => TestSeriesDetailScreen(seriesId: state.pathParameters['id']!),
          ),
          GoRoute(path: '/courses', builder: (_, __) => const CoursesScreen()),
          GoRoute(
            path: '/courses/:id',
            builder: (_, state) => CourseDetailScreen(courseId: state.pathParameters['id']!),
          ),
          GoRoute(path: '/pyq', builder: (_, __) => const PYQScreen()),
          GoRoute(path: '/syllabus-strategy', builder: (_, __) => const SyllabusStrategyScreen()),
          GoRoute(path: '/current-affairs', builder: (_, __) => const CurrentAffairsScreen()),
          GoRoute(
            path: '/current-affairs/article/:slug',
            builder: (_, state) => CAArticleScreen(
              slug: state.pathParameters['slug']!,
              lang: state.uri.queryParameters['lang'] ?? 'en',
            ),
          ),
          GoRoute(path: '/blog', builder: (_, __) => const BlogScreen()),
          GoRoute(
            path: '/blog/:id',
            builder: (_, state) => BlogDetailScreen(blogId: state.pathParameters['id']!),
          ),
          GoRoute(path: '/faculty', builder: (_, __) => const FacultyScreen()),
          GoRoute(path: '/achievers', builder: (_, __) => const AchieversScreen()),
          GoRoute(path: '/about', builder: (_, __) => const AboutScreen()),
          GoRoute(path: '/student/dashboard', builder: (_, __) => const StudentDashboardScreen()),
          GoRoute(path: '/student/profile', builder: (_, __) => const StudentProfileScreen()),
          GoRoute(path: '/student/id-card', builder: (_, __) => const IdCardScreen()),
          GoRoute(path: '/student/payments', builder: (_, __) => const PaymentsScreen()),
          GoRoute(path: '/progress', builder: (_, __) => const ProgressScreen()),
          GoRoute(path: '/planner', builder: (_, __) => const PlannerScreen()),
          GoRoute(
            path: '/student/receipt/:no',
            builder: (_, state) => ReceiptScreen(receiptNumber: state.pathParameters['no'] ?? ''),
          ),
          GoRoute(path: '/chat', builder: (_, __) => const ChatScreen()),
          GoRoute(path: '/explore', builder: (_, __) => const ExploreScreen()),
          GoRoute(path: '/downloads/useful-documents', builder: (_, __) => const UsefulDocumentsScreen()),
          GoRoute(path: '/downloads/value-added-mains', builder: (_, __) => const ValueAddedMainsScreen()),
          GoRoute(path: '/downloads/toppers-copies', builder: (_, __) => const ToppersCopiesScreen()),
          GoRoute(path: '/downloads/ncert', builder: (_, __) => const NcertBooksScreen()),
          GoRoute(path: '/downloads/fa-publication', builder: (_, __) => const FaPublicationsScreen()),
        ],
      ),
      GoRoute(
        path: '/test/:id/instructions',
        builder: (_, state) => TestInstructionsScreen(quizId: state.pathParameters['id']!),
      ),
      GoRoute(
        path: '/test/:id/attempt',
        builder: (_, state) => TestPlayerScreen(quizId: state.pathParameters['id']!),
      ),
      GoRoute(path: '/login', builder: (_, __) => const LoginScreen()),
      GoRoute(path: '/register', builder: (_, __) => const RegisterScreen()),
    ],
  );
});
