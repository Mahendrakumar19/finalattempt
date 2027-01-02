import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../core/theme/app_theme.dart';
import '../../widgets/app_logo.dart';
import '../../providers/auth_provider.dart';

class SplashScreen extends ConsumerStatefulWidget {
  const SplashScreen({super.key});

  @override
  ConsumerState<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends ConsumerState<SplashScreen>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1700),
    )..forward();
    _navigate();
  }

  Future<void> _navigate() async {
    await Future.delayed(const Duration(milliseconds: 1900));
    if (!mounted) return;
    final isLoggedIn = ref.read(authStateProvider).isLoggedIn;
    context.go(isLoggedIn ? '/' : '/login');
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Animation<double> _step(double begin, double end, [Curve curve = Curves.easeOutCubic]) =>
      CurvedAnimation(parent: _controller, curve: Interval(begin, end, curve: curve));

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final size = MediaQuery.of(context).size;
    final logoHeight = (size.height * 0.11).clamp(80.0, 112.0);
    final ink = isDark ? Colors.white : AppTheme.navyPrimary;
    final muted = isDark ? Colors.white60 : const Color(0xFF64748B);
    final accent = isDark ? const Color(0xFF93B4FF) : AppTheme.primaryBlue;

    final logoAnim = _step(0.0, 0.45);
    final textAnim = _step(0.25, 0.7);
    final barAnim = _step(0.35, 1.0, Curves.easeInOut);

    return Scaffold(
      backgroundColor: isDark ? const Color(0xFF070B16) : const Color(0xFFF5F6F8),
      body: Stack(
        children: [
          // Soft brand glow behind the logo
          Positioned.fill(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: RadialGradient(
                  center: const Alignment(0, -0.25),
                  radius: 0.9,
                  colors: [
                    accent.withValues(alpha: isDark ? 0.18 : 0.10),
                    Colors.transparent,
                  ],
                ),
              ),
            ),
          ),
          SafeArea(
            child: Column(
              children: [
                const Spacer(flex: 5),
                // Logo card
                FadeTransition(
                  opacity: logoAnim,
                  child: ScaleTransition(
                    scale: Tween(begin: 0.88, end: 1.0).animate(logoAnim),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 28, vertical: AppSpacing.xl),
                      decoration: BoxDecoration(
                        color: isDark ? const Color(0xFF111827) : Colors.white,
                        borderRadius: BorderRadius.circular(AppRadius.xl),
                        border: Border.all(
                          color: isDark ? AppTheme.borderDark : AppTheme.borderLight,
                        ),
                        boxShadow: [
                          BoxShadow(
                            color: accent.withValues(alpha: isDark ? 0.0 : 0.10),
                            blurRadius: 40,
                            offset: const Offset(0, 16),
                          ),
                        ],
                      ),
                      child: AppLogo(height: logoHeight),
                    ),
                  ),
                ),
                const SizedBox(height: AppSpacing.xxl),
                // Tagline
                FadeTransition(
                  opacity: textAnim,
                  child: SlideTransition(
                    position: Tween(begin: const Offset(0, 0.25), end: Offset.zero)
                        .animate(textAnim),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.xxl),
                      child: Column(
                        children: [
                          Text.rich(
                            TextSpan(children: [
                              const TextSpan(text: 'Your Final Step Toward '),
                              TextSpan(text: 'Success', style: TextStyle(color: accent)),
                            ]),
                            textAlign: TextAlign.center,
                            style: GoogleFonts.plusJakartaSans(
                              fontSize: AppFontSize.display,
                              height: 1.25,
                              fontWeight: FontWeight.w800,
                              letterSpacing: -0.4,
                              color: ink,
                            ),
                          ),
                          const SizedBox(height: AppSpacing.md),
                          Text(
                            'BPSC · UPSC · Test Series · Mentorship',
                            textAlign: TextAlign.center,
                            style: GoogleFonts.inter(
                              fontSize: AppFontSize.body,
                              fontWeight: FontWeight.w500,
                              color: muted,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                const Spacer(flex: 6),
                // Loading bar
                AnimatedBuilder(
                  animation: barAnim,
                  builder: (context, _) => ClipRRect(
                    borderRadius: BorderRadius.circular(AppRadius.pill),
                    child: SizedBox(
                      width: 120,
                      height: AppSpacing.xs,
                      child: LinearProgressIndicator(
                        value: barAnim.value,
                        backgroundColor:
                            isDark ? Colors.white12 : const Color(0xFFE2E5EA),
                        valueColor: AlwaysStoppedAnimation(accent),
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: AppSpacing.lg),
                FadeTransition(
                  opacity: textAnim,
                  child: Text(
                    'finalattemptias.com',
                    style: GoogleFonts.inter(
                      fontSize: AppFontSize.caption,
                      fontWeight: FontWeight.w500,
                      color: muted,
                      letterSpacing: 0.2,
                    ),
                  ),
                ),
                const SizedBox(height: 28),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
