import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:razorpay_flutter/razorpay_flutter.dart';
import '../../widgets/installment_checkout.dart';
import 'package:flutter/foundation.dart';

import '../../providers/courses_provider.dart';
import '../../providers/auth_provider.dart';
import '../../providers/student_provider.dart';
import '../../models/course_model.dart';
import '../../core/theme/app_theme.dart';
import '../../core/services/api_service.dart';
import '../../widgets/loading_shimmer.dart';
import '../../widgets/app_toast.dart';
import '../student/course_viewer_screen.dart';

class CourseDetailScreen extends ConsumerStatefulWidget {
  final String courseId;
  const CourseDetailScreen({super.key, required this.courseId});

  @override
  ConsumerState<CourseDetailScreen> createState() => _CourseDetailScreenState();
}

class _CourseDetailScreenState extends ConsumerState<CourseDetailScreen> {
  Razorpay? _razorpay;
  bool _isEnrolling = false;

  @override
  void initState() {
    super.initState();
    if (!kIsWeb) {
      _razorpay = Razorpay();
      _razorpay?.on(Razorpay.EVENT_PAYMENT_SUCCESS, _handlePaymentSuccess);
      _razorpay?.on(Razorpay.EVENT_PAYMENT_ERROR, _handlePaymentError);
      _razorpay?.on(Razorpay.EVENT_EXTERNAL_WALLET, _handleExternalWallet);
    }
  }

  @override
  void dispose() {
    if (!kIsWeb) {
      _razorpay?.clear();
    }
    super.dispose();
  }

  void _handlePaymentSuccess(PaymentSuccessResponse response) async {
    try {
      final apiService = ref.read(apiServiceProvider);
      await apiService.post('/payments/verify', data: {
        'razorpay_payment_id': response.paymentId,
        'razorpay_order_id': response.orderId,
        'razorpay_signature': response.signature,
        'courseId': widget.courseId,
      });

      if (mounted) {
        AppToast.success(
          context,
          'Enrollment Successful! Welcome to the course.',
          title: 'Enrolled Successfully',
        );
        ref.invalidate(courseDetailProvider(widget.courseId));
        ref.invalidate(enrollmentsProvider);
      }
    } catch (e) {
      if (mounted) {
        AppToast.error(
          context,
          'Payment confirmation failed: $e',
          title: 'Verification Failed',
        );
      }
    } finally {
      if (mounted) setState(() => _isEnrolling = false);
    }
  }

  void _handlePaymentError(PaymentFailureResponse response) {
    if (mounted) {
      setState(() => _isEnrolling = false);
      AppToast.error(
        context,
        response.message ?? 'Payment was cancelled or failed.',
        title: 'Payment Failed',
      );
    }
  }

  void _handleExternalWallet(ExternalWalletResponse response) {
    if (mounted) setState(() => _isEnrolling = false);
  }

  Future<void> _startEnrollment(dynamic course) async {
    if (_isEnrolling) return;

    final authState = ref.read(authStateProvider);
    if (!authState.isLoggedIn) {
      AppToast.warning(
        context,
        'Please sign in to enroll in this course.',
        title: 'Sign In Required',
      );
      context.push('/login');
      return;
    }

    setState(() => _isEnrolling = true);

    try {
      final apiService = ref.read(apiServiceProvider);
      final double targetPrice = course is CourseModel ? course.numericPrice : 0.0;
      if (targetPrice <= 0) {
        // Free course: enroll directly, never open a ₹0 checkout.
        try {
          await apiService.post('/lms/enrollments', data: {'courseId': widget.courseId});
        } catch (e) {
          if (!e.toString().contains('409') && !e.toString().toLowerCase().contains('already enrolled')) rethrow;
        }
        if (mounted) {
          AppToast.success(context, 'You are enrolled. Welcome to the course.', title: 'Enrolled Successfully');
          ref.invalidate(courseDetailProvider(widget.courseId));
          ref.invalidate(enrollmentsProvider);
          setState(() => _isEnrolling = false);
        }
        return;
      }
      final res = await apiService.post('/payments/create-order', data: {
        'courseId': widget.courseId,
        if (targetPrice > 0) 'amount': targetPrice,
        'currency': 'INR',
      });

      final data = res['data'] ?? res;
      final options = {
        'key': data['key'] ?? 'rzp_test_TTzBxGpMqc0rAD',
        'amount': data['amount'],
        'currency': data['currency'] ?? 'INR',
        'name': 'Final Attempt',
        'order_id': data['order_id'] ?? data['id'],
        'description': course.title,
        'prefill': {
          'name': authState.userName ?? '',
          'contact': authState.userMobile ?? '',
          'email': authState.userEmail ?? '',
        },
        'theme': {'color': '#15803D'},
      };

      if (!kIsWeb && _razorpay != null) {
        _razorpay!.open(options);
      } else {
        // Fallback simulation for non-mobile/dev environments
        final simRes = await apiService.post('/payments/verify', data: {
          'razorpay_payment_id': 'pay_sim_${DateTime.now().millisecondsSinceEpoch}',
          'razorpay_order_id': data['order_id'] ?? 'order_sim',
          'courseId': widget.courseId,
        });
        if (mounted && simRes['success'] == true) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              backgroundColor: Color(0xFF15803D),
              content: Text('Enrollment Confirmed!'),
            ),
          );
          ref.invalidate(courseDetailProvider(widget.courseId));
        ref.invalidate(enrollmentsProvider);
        }
        if (mounted) setState(() => _isEnrolling = false);
      }
    } catch (e) {
      if (mounted) {
        setState(() => _isEnrolling = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            backgroundColor: const Color(0xFFDC2626),
            content: Text('Could not start checkout: $e'),
          ),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final courseAsync = ref.watch(courseDetailProvider(widget.courseId));
    final enrollmentsAsync = ref.watch(enrollmentsProvider);
    final bg = AppTheme.bgOf(context);
    final cardBg = AppTheme.cardBgOf(context);
    final borderCol = AppTheme.borderOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);

    final isEnrolled = enrollmentsAsync.valueOrNull?.any((e) => e.courseId == widget.courseId) ?? false;

    return Scaffold(
      backgroundColor: bg,
      appBar: AppBar(
        backgroundColor: cardBg,
        elevation: 0.5,
        scrolledUnderElevation: 0.5,
        leading: IconButton(
          icon: Icon(Icons.arrow_back_ios_new, size: 18, color: textPrimary),
          onPressed: () {
            if (Navigator.of(context).canPop()) {
              context.pop();
            } else {
              context.go('/courses');
            }
          },
        ),
        title: Text(
          'Course Details',
          style: AppText.sectionTitle.copyWith(color: textPrimary),
        ),
        actions: [
          IconButton(
            icon: Icon(Icons.share_rounded, color: textPrimary),
            onPressed: () {},
          ),
        ],
      ),
      // Sticky enroll bar: price stays visible and the action is always one tap away.
      bottomNavigationBar: courseAsync.valueOrNull == null
          ? null
          : Builder(builder: (context) {
              final course = courseAsync.valueOrNull!;
              return Container(
                decoration: BoxDecoration(
                  color: AppTheme.cardBgOf(context),
                  border: Border(top: BorderSide(color: AppTheme.borderOf(context))),
                ),
                child: SafeArea(
                  top: false,
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.md, AppSpacing.lg, AppSpacing.md),
                    child: Row(
                      children: [
                        if (!isEnrolled) ...[
                          Column(
                            mainAxisSize: MainAxisSize.min,
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(course.numericPrice <= 0 ? 'Free course' : 'Course fee', style: AppText.caption.copyWith(color: AppTheme.textMuted)),
                              Text(course.numericPrice <= 0 ? 'FREE' : course.displayPrice, style: AppText.price.copyWith(color: AppTheme.textPrimaryOf(context))),
                            ],
                          ),
                          const SizedBox(width: AppSpacing.lg),
                        ],
                        Expanded(
                          child: ElevatedButton(
                          onPressed: _isEnrolling
                              ? null
                              : (isEnrolled
                                  ? () {
                                      Navigator.of(context).push(
                                        MaterialPageRoute(
                                          builder: (_) => CourseViewerScreen(
                                            courseId: course.id,
                                            courseTitle: course.title,
                                          ),
                                        ),
                                      );
                                    }
                                  : () => _startEnrollment(course)),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: isEnrolled ? const Color(0xFF10B981) : AppColors.primaryBlue,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(vertical: AppSpacing.lg),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
                          ),
                          child: _isEnrolling
                              ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                              : Text(
                                  isEnrolled ? 'Go to Course Room →' : (course.numericPrice <= 0 ? 'Enroll Free' : 'Enroll Now'),
                                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: AppFontSize.body),
                                ),
                        ),
                        ),
                      ],
                    ),
                  ),
                ),
              );
            }),
      body: courseAsync.when(
        data: (course) {
          if (course == null) {
            return const Center(child: Text('Course not found', style: TextStyle(color: AppColors.textMuted)));
          }
          return SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Header
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(AppSpacing.lg),
                  decoration: const BoxDecoration(
                    color: AppColors.primaryBlue,
                    borderRadius: BorderRadius.only(
                      bottomLeft: Radius.circular(AppRadius.sheet),
                      bottomRight: Radius.circular(AppRadius.sheet),
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          if (course.category != null)
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.xs),
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.2),
                                borderRadius: BorderRadius.circular(AppRadius.sheet),
                              ),
                              child: Text(
                                course.category!,
                                style: const TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w800, color: Colors.white, letterSpacing: 0.6),
                              ),
                            ),
                          if (isEnrolled)
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.xs),
                              decoration: BoxDecoration(
                                color: const Color(0xFF10B981),
                                borderRadius: BorderRadius.circular(AppRadius.sheet),
                              ),
                              child: const Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(Icons.check_circle_rounded, size: 13, color: Colors.white),
                                  SizedBox(width: AppSpacing.xs),
                                  Text(
                                    'ENROLLED',
                                    style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w900, color: Colors.white, letterSpacing: 0.6),
                                  ),
                                ],
                              ),
                            ),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.md),
                      Text(
                        course.title,
                        style: AppText.title.copyWith(color: Colors.white),
                      ),
                      const SizedBox(height: AppSpacing.md),
                      Row(
                        children: [
                          if (course.enrolledCount > 0) ...[
                            _InfoChip(icon: Icons.group_rounded, label: '${course.enrolledCount} enrolled'),
                            const SizedBox(width: AppSpacing.md),
                          ],
                          if (course.duration != null)
                            _InfoChip(icon: Icons.schedule_rounded, label: course.duration!),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.lg),
                      // Dynamic Price & Offer Breakdown
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.baseline,
                        textBaseline: TextBaseline.alphabetic,
                        children: [
                          Text(
                            course.displayPrice,
                            style: AppText.display.copyWith(color: Colors.white),
                          ),
                          if (course.originalPrice != null && course.originalPrice! > course.numericPrice) ...[
                            const SizedBox(width: AppSpacing.sm),
                            Text(
                              '₹${course.originalPrice!.toInt()}',
                              style: TextStyle(
                                fontSize: AppFontSize.body,
                                color: Colors.white.withValues(alpha: 0.7),
                                decoration: TextDecoration.lineThrough,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ],
                          const SizedBox(width: AppSpacing.sm),
                          if (course.discount != null && course.discount!.isNotEmpty)
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                              decoration: BoxDecoration(
                                color: const Color(0xFF10B981),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Text(
                                course.discount!,
                                style: const TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w800, color: Colors.white),
                              ),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),

                // Pay in monthly installments (only when the course offers it)
                if (!isEnrolled && course.numericPrice > 0)
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
                    child: InstallmentOptionCard(
                      itemId: widget.courseId,
                      onEnrolled: () {
                        ref.invalidate(courseDetailProvider(widget.courseId));
                        ref.invalidate(enrollmentsProvider);
                      },
                    ),
                  ),

                // Description
                if (course.description != null && course.description!.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.all(AppSpacing.lg),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'About this Course',
                          style: AppText.sectionTitle.copyWith(color: textPrimary),
                        ),
                        const SizedBox(height: AppSpacing.sm),
                        Text(
                          course.description!,
                          style: const TextStyle(fontSize: AppFontSize.body, color: AppColors.textSecondary, height: 1.6),
                        ),
                      ],
                    ),
                  ),

                // Features
                if (course.features.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.sm, AppSpacing.lg, AppSpacing.lg),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'What\'s Included',
                          style: AppText.sectionTitle.copyWith(color: textPrimary),
                        ),
                        const SizedBox(height: AppSpacing.md),
                        ...course.features.map((f) => Padding(
                          padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                          child: Row(
                            children: [
                              const Icon(Icons.check_circle_rounded, color: AppColors.success, size: 16),
                              const SizedBox(width: AppSpacing.sm),
                              Expanded(child: Text(f, style: const TextStyle(fontSize: AppFontSize.body, color: AppColors.textSecondary))),
                            ],
                          ),
                        )),
                      ],
                    ),
                  ),

                // Syllabus
                if (course.syllabus.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(AppSpacing.lg, 0, AppSpacing.lg, AppSpacing.xl),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Syllabus',
                          style: AppText.sectionTitle.copyWith(color: textPrimary),
                        ),
                        const SizedBox(height: AppSpacing.md),
                        ...course.syllabus.asMap().entries.map((e) => Container(
                          margin: const EdgeInsets.only(bottom: AppSpacing.sm),
                          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.md),
                          decoration: BoxDecoration(
                            color: cardBg,
                            borderRadius: BorderRadius.circular(AppRadius.md),
                            border: Border.all(color: borderCol),
                          ),
                          child: Row(
                            children: [
                              Container(
                                width: 24, height: 24,
                                decoration: BoxDecoration(
                                  color: AppColors.primaryBlue.withValues(alpha: 0.15),
                                  borderRadius: BorderRadius.circular(8),
                                ),
                                child: Center(
                                  child: Text('${e.key + 1}',
                                    style: const TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w800, color: AppColors.primaryBlue),
                                  ),
                                ),
                              ),
                              const SizedBox(width: AppSpacing.md),
                              Expanded(child: Text(e.value, style: const TextStyle(fontSize: AppFontSize.body, color: AppColors.textSecondary))),
                            ],
                          ),
                        )),
                      ],
                    ),
                  ),
              ],
            ),
          );
        },
        loading: () => const LoadingShimmer(height: 400),
        error: (e, _) => Center(child: Text('Error: $e', style: const TextStyle(color: AppColors.error))),
      ),
    );
  }
}

class _InfoChip extends StatelessWidget {
  final IconData icon;
  final String label;
  const _InfoChip({required this.icon, required this.label});

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 13, color: Colors.white.withValues(alpha: 0.8)),
        const SizedBox(width: AppSpacing.xs),
        Text(label, style: TextStyle(fontSize: AppFontSize.caption, color: Colors.white.withValues(alpha: 0.85), fontWeight: FontWeight.w500)),
      ],
    );
  }
}
