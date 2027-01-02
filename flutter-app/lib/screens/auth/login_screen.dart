import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../providers/auth_provider.dart';
import '../../core/services/auth_service.dart';
import '../../core/theme/app_theme.dart';
import '../../widgets/app_logo.dart';
import '../../widgets/auth_ui.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _emailCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  bool _obscure = true;
  String? _errorMessage;

  @override
  void dispose() {
    _emailCtrl.dispose();
    _passCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() => _errorMessage = null);
    if (!_formKey.currentState!.validate()) return;

    final error = await ref.read(authStateProvider.notifier).login(
          _emailCtrl.text.trim(),
          _passCtrl.text,
        );
    if (!mounted) return;
    if (error == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Welcome back! Signed in successfully.'),
          backgroundColor: Colors.green,
          duration: Duration(seconds: 2),
        ),
      );
      context.go('/');
    } else {
      setState(() {
        _errorMessage = error;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(error),
          backgroundColor: AppTheme.error,
          behavior: SnackBarBehavior.floating,
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authStateProvider);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final ink = isDark ? Colors.white : AppTheme.navyPrimary;
    final muted = isDark ? Colors.white60 : const Color(0xFF64748B);
    final accent = isDark ? const Color(0xFF93B4FF) : AppTheme.primaryBlue;
    final topInset = MediaQuery.of(context).padding.top;

    return Scaffold(
      backgroundColor: isDark ? const Color(0xFF070B16) : const Color(0xFFF5F6F8),
      body: SingleChildScrollView(
        physics: const ClampingScrollPhysics(),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // ── Brand hero ──
            Container(
              padding: EdgeInsets.fromLTRB(AppSpacing.xl, topInset + 28, AppSpacing.xl, 64),
              decoration: const BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [Color(0xFF1E3A8A), Color(0xFF0F172A)],
                ),
                borderRadius: BorderRadius.vertical(bottom: Radius.circular(32)),
              ),
              child: Column(
                children: [
                  Container(
                    padding: const EdgeInsets.all(AppSpacing.md),
                    decoration: BoxDecoration(
                      color: isDark
                          ? Colors.white.withValues(alpha: 0.10)
                          : Colors.white,
                      border: isDark
                          ? Border.all(color: Colors.white.withValues(alpha: 0.18))
                          : null,
                      borderRadius: BorderRadius.circular(AppRadius.lg),
                    ),
                    child: const AppLogo(height: 52),
                  ),
                  const SizedBox(height: 20),
                  Text(
                    'Welcome back',
                    textAlign: TextAlign.center,
                    style: AppText.display.copyWith(
                      color: Colors.white,
                      fontSize: AppFontSize.display,
                      fontWeight: FontWeight.w800,
                      letterSpacing: -0.5,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  const Text(
                    'Log in to continue your preparation journey',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: Colors.white70, fontSize: AppFontSize.body),
                  ),
                  const SizedBox(height: 20),
                  const Wrap(
                    alignment: WrapAlignment.center,
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      AuthHeroChip(icon: Icons.assignment_outlined, label: 'Test Series'),
                      AuthHeroChip(icon: Icons.forum_outlined, label: 'Mentorship'),
                      AuthHeroChip(icon: Icons.newspaper_outlined, label: 'Daily CA'),
                    ],
                  ),
                ],
              ),
            ),

            // ── Form card (overlaps the hero) ──
            Transform.translate(
              offset: const Offset(0, -36),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 480),
                    child: Container(
                      padding: const EdgeInsets.fromLTRB(20, AppSpacing.xl, 20, 20),
                      decoration: BoxDecoration(
                        color: isDark ? const Color(0xFF111827) : Colors.white,
                        borderRadius: BorderRadius.circular(AppRadius.xl),
                        border: Border.all(
                            color: isDark ? AppTheme.borderDark : AppTheme.borderLight),
                        boxShadow: [
                          BoxShadow(
                            color: Colors.black.withValues(alpha: isDark ? 0.0 : 0.06),
                            blurRadius: 24,
                            offset: const Offset(0, 10),
                          ),
                        ],
                      ),
                      child: Form(
                        key: _formKey,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Text('Sign in',
                                style: AppText.sectionTitle.copyWith(color: ink)),
                            const SizedBox(height: AppSpacing.xs),
                            Text('Use your email or mobile number',
                                style: TextStyle(fontSize: AppFontSize.caption, color: muted)),
                            const SizedBox(height: 20),
                            if (_errorMessage != null) ...[
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: AppSpacing.lg, vertical: AppSpacing.md),
                                decoration: BoxDecoration(
                                  color: isDark
                                      ? const Color(0x33EF4444)
                                      : const Color(0xFFFEF2F2),
                                  borderRadius: BorderRadius.circular(AppRadius.md),
                                ),
                                child: Row(
                                  children: [
                                    const Icon(Icons.error_outline_rounded,
                                        color: Color(0xFFEF4444), size: 18),
                                    const SizedBox(width: AppSpacing.md),
                                    Expanded(
                                      child: Text(
                                        _errorMessage!,
                                        style: TextStyle(
                                            color: isDark
                                                ? const Color(0xFFFCA5A5)
                                                : const Color(0xFF991B1B),
                                            fontSize: AppFontSize.caption),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(height: AppSpacing.lg),
                            ],
                            TextFormField(
                              controller: _emailCtrl,
                              keyboardType: TextInputType.emailAddress,
                              textInputAction: TextInputAction.next,
                              autofillHints: const [AutofillHints.username],
                              style: TextStyle(color: ink, fontSize: AppFontSize.body),
                              decoration: authFieldDecoration(
                                isDark: isDark,
                                label: 'Email or mobile',
                                hint: 'you@example.com',
                                icon: Icons.mail_outline_rounded,
                              ),
                              validator: (v) => (v == null || v.trim().isEmpty)
                                  ? 'Please enter your email or mobile'
                                  : null,
                            ),
                            const SizedBox(height: AppSpacing.lg),
                            TextFormField(
                              controller: _passCtrl,
                              obscureText: _obscure,
                              textInputAction: TextInputAction.done,
                              autofillHints: const [AutofillHints.password],
                              onFieldSubmitted: (_) {
                                if (!authState.isLoading) _submit();
                              },
                              style: TextStyle(color: ink, fontSize: AppFontSize.body),
                              decoration: authFieldDecoration(
                                isDark: isDark,
                                label: 'Password',
                                hint: 'Enter your password',
                                icon: Icons.lock_outline_rounded,
                                suffix: IconButton(
                                  icon: Icon(
                                    _obscure
                                        ? Icons.visibility_outlined
                                        : Icons.visibility_off_outlined,
                                    size: 20,
                                    color: muted,
                                  ),
                                  onPressed: () =>
                                      setState(() => _obscure = !_obscure),
                                ),
                              ),
                              validator: (v) => (v == null || v.length < 6)
                                  ? 'Password must be at least 6 characters'
                                  : null,
                            ),
                            Align(
                              alignment: Alignment.centerRight,
                              child: TextButton(
                                onPressed: () => _showForgotPasswordModal(context),
                                style: TextButton.styleFrom(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: AppSpacing.xs, vertical: AppSpacing.md),
                                  minimumSize: Size.zero,
                                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                ),
                                child: Text(
                                  'Forgot password?',
                                  style: TextStyle(
                                    color: accent,
                                    fontWeight: FontWeight.w600,
                                    fontSize: AppFontSize.body,
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(height: AppSpacing.sm),
                            SizedBox(
                              height: 52,
                              child: ElevatedButton(
                                onPressed: authState.isLoading ? null : _submit,
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: AppTheme.primaryBlue,
                                  foregroundColor: Colors.white,
                                  disabledBackgroundColor:
                                      AppTheme.primaryBlue.withValues(alpha: 0.5),
                                  elevation: 0,
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(AppRadius.md),
                                  ),
                                ),
                                child: authState.isLoading
                                    ? const SizedBox(
                                        width: AppSpacing.xl,
                                        height: AppSpacing.xl,
                                        child: CircularProgressIndicator(
                                            strokeWidth: 2.5, color: Colors.white),
                                      )
                                    : const Row(
                                        mainAxisAlignment: MainAxisAlignment.center,
                                        children: [
                                          Text('Log in',
                                              style: TextStyle(
                                                  fontSize: AppFontSize.title,
                                                  fontWeight: FontWeight.w700)),
                                          SizedBox(width: AppSpacing.sm),
                                          Icon(Icons.arrow_forward_rounded, size: 18),
                                        ],
                                      ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),

            // ── Sign up ──
            Transform.translate(
              offset: const Offset(0, -16),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 480),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text('New to Final Attempt?',
                            textAlign: TextAlign.center,
                            style: TextStyle(color: muted, fontSize: AppFontSize.body)),
                        const SizedBox(height: AppSpacing.md),
                        SizedBox(
                          height: AppSpacing.xxxl,
                          child: OutlinedButton(
                            onPressed: () => context.go('/register'),
                            style: OutlinedButton.styleFrom(
                              foregroundColor: accent,
                              side: BorderSide(
                                  color: isDark
                                      ? Colors.white24
                                      : const Color(0xFFD5DAE3)),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(AppRadius.md),
                              ),
                            ),
                            child: const Text('Create a free account',
                                style: TextStyle(
                                    fontSize: AppFontSize.body, fontWeight: FontWeight.w700)),
                          ),
                        ),
                        const SizedBox(height: 20),
                        Text('Your Final Step Toward Success',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              color: muted.withValues(alpha: 0.8),
                              fontSize: AppFontSize.caption,
                              fontStyle: FontStyle.italic,
                              fontWeight: FontWeight.w600,
                              letterSpacing: 0.6,
                            )),
                        SizedBox(height: MediaQuery.of(context).padding.bottom + 8),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _showForgotPasswordModal(BuildContext context) {
    final resetEmailCtrl = TextEditingController(text: _emailCtrl.text.trim());
    final otpCtrl = TextEditingController();
    final newPasswordCtrl = TextEditingController();
    bool otpSent = false;
    bool isLoading = false;
    String? modalError;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            return Padding(
              padding: EdgeInsets.only(
                  bottom: MediaQuery.of(context).viewInsets.bottom),
              child: Container(
                padding: const EdgeInsets.all(AppSpacing.xl),
                decoration: const BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Center(
                      child: Container(
                        width: 40,
                        height: 4,
                        decoration: BoxDecoration(
                          color: Colors.grey.shade300,
                          borderRadius: BorderRadius.circular(4),
                        ),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.lg),
                    Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(AppSpacing.sm),
                          decoration: BoxDecoration(
                            color:
                                AppTheme.primaryBlue.withValues(alpha: 0.1),
                            shape: BoxShape.circle,
                          ),
                          child: Icon(Icons.lock_reset_rounded,
                              color: AppTheme.primaryOf(context), size: 22),
                        ),
                        const SizedBox(width: AppSpacing.md),
                        Text(
                          'Reset Password',
                          style: AppText.headerTitle.copyWith(
                              color: const Color(0xFF0F172A)),
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    Text(
                      otpSent
                          ? 'Enter the 6-digit OTP sent to your email and your new password.'
                          : 'Enter your registered email address to receive a password reset OTP.',
                      style: const TextStyle(
                          fontSize: AppFontSize.caption, color: Color(0xFF64748B)),
                    ),
                    const SizedBox(height: AppSpacing.lg),

                    if (modalError != null) ...[
                      Container(
                        padding: const EdgeInsets.all(AppSpacing.md),
                        decoration: BoxDecoration(
                          color: const Color(0xFFFEF2F2),
                          borderRadius: BorderRadius.circular(AppRadius.md),
                          border: Border.all(color: const Color(0xFFFCA5A5)),
                        ),
                        child: Text(modalError!,
                            style: const TextStyle(
                                color: Color(0xFF991B1B), fontSize: AppFontSize.caption)),
                      ),
                      const SizedBox(height: AppSpacing.md),
                    ],

                    // Step 1: Email Input
                    TextField(
                      controller: resetEmailCtrl,
                      enabled: !otpSent,
                      keyboardType: TextInputType.emailAddress,
                      style: const TextStyle(
                          fontSize: AppFontSize.body, color: Color(0xFF0F172A)),
                      decoration: InputDecoration(
                        labelText: 'Email Address',
                        prefixIcon:
                            const Icon(Icons.mail_outline_rounded, size: 18),
                        border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(AppRadius.md)),
                        contentPadding: const EdgeInsets.symmetric(
                            horizontal: AppSpacing.lg, vertical: AppSpacing.lg),
                      ),
                    ),

                    // Step 2: OTP & New Password Inputs
                    if (otpSent) ...[
                      const SizedBox(height: AppSpacing.md),
                      TextField(
                        controller: otpCtrl,
                        keyboardType: TextInputType.number,
                        maxLength: 6,
                        style: const TextStyle(
                            fontSize: AppFontSize.body,
                            letterSpacing: 2,
                            fontWeight: FontWeight.bold),
                        decoration: InputDecoration(
                          labelText: '6-Digit OTP',
                          counterText: '',
                          prefixIcon: const Icon(Icons.pin_outlined, size: 18),
                          border: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(AppRadius.md)),
                          contentPadding: const EdgeInsets.symmetric(
                              horizontal: AppSpacing.lg, vertical: AppSpacing.lg),
                        ),
                      ),
                      const SizedBox(height: AppSpacing.md),
                      TextField(
                        controller: newPasswordCtrl,
                        obscureText: true,
                        style: const TextStyle(fontSize: AppFontSize.body),
                        decoration: InputDecoration(
                          labelText: 'New Password (min 8 characters)',
                          prefixIcon:
                              const Icon(Icons.lock_outline_rounded, size: 18),
                          border: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(AppRadius.md)),
                          contentPadding: const EdgeInsets.symmetric(
                              horizontal: AppSpacing.lg, vertical: AppSpacing.lg),
                        ),
                      ),
                    ],

                    const SizedBox(height: 20),

                    // Button: Send OTP or Submit Reset
                    SizedBox(
                      height: AppSpacing.xxxl,
                      child: ElevatedButton(
                        onPressed: isLoading
                            ? null
                            : () async {
                                final email = resetEmailCtrl.text.trim();
                                if (email.isEmpty || !email.contains('@')) {
                                  setModalState(() => modalError =
                                      'Please enter a valid email address.');
                                  return;
                                }

                                setModalState(() {
                                  isLoading = true;
                                  modalError = null;
                                });

                                if (!otpSent) {
                                  // Request OTP from backend
                                  final err = await ref
                                      .read(authServiceProvider)
                                      .requestPasswordReset(email);
                                  setModalState(() {
                                    isLoading = false;
                                    if (err == null) {
                                      otpSent = true;
                                    } else {
                                      modalError = err;
                                    }
                                  });
                                } else {
                                  // Submit OTP and Reset Password
                                  final otp = otpCtrl.text.trim();
                                  final newPass = newPasswordCtrl.text;
                                  if (otp.length != 6) {
                                    setModalState(() {
                                      isLoading = false;
                                      modalError = 'Enter valid 6-digit OTP.';
                                    });
                                    return;
                                  }
                                  if (newPass.length < 8) {
                                    setModalState(() {
                                      isLoading = false;
                                      modalError =
                                          'New password must be at least 8 characters.';
                                    });
                                    return;
                                  }

                                  final err = await ref
                                      .read(authServiceProvider)
                                      .resetPassword(
                                        email: email,
                                        otp: otp,
                                        newPassword: newPass,
                                      );

                                  setModalState(() => isLoading = false);

                                  if (err == null) {
                                    if (context.mounted) {
                                      Navigator.pop(context);
                                      ScaffoldMessenger.of(context)
                                          .showSnackBar(
                                        const SnackBar(
                                          content: Text(
                                              'Password reset successfully! Please log in with your new password.'),
                                          backgroundColor: Colors.green,
                                          duration: Duration(seconds: 3),
                                        ),
                                      );
                                    }
                                  } else {
                                    setModalState(() => modalError = err);
                                  }
                                }
                              },
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppTheme.primaryBlue,
                          foregroundColor: Colors.white,
                          shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(AppRadius.md)),
                        ),
                        child: isLoading
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(
                                    strokeWidth: 2, color: Colors.white))
                            : Text(
                                otpSent ? 'Reset Password' : 'Send Reset OTP',
                                style: AppText.sectionTitle.copyWith(
                                    ),
                              ),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.sm),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }
}
