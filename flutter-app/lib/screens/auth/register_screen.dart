import 'package:flutter/services.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../providers/auth_provider.dart';
import '../../core/theme/app_theme.dart';
import '../../widgets/app_logo.dart';
import '../../widgets/auth_ui.dart';

class RegisterScreen extends ConsumerStatefulWidget {
  const RegisterScreen({super.key});

  @override
  ConsumerState<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends ConsumerState<RegisterScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameCtrl = TextEditingController();
  final _mobileCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  String _targetExam = 'BPSC';
  bool _obscure = true;
  bool _agreeTerms = true;
  String? _errorMessage;

  static const _exams = ['BPSC', 'BSSC', 'UPPSC', 'MPPSC', 'JPSC', 'Other'];

  @override
  void dispose() {
    _nameCtrl.dispose();
    _mobileCtrl.dispose();
    _emailCtrl.dispose();
    _passCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() => _errorMessage = null);
    if (!_formKey.currentState!.validate()) return;
    if (!_agreeTerms) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: const Text('Please accept the Terms of Service & Privacy Policy to continue.'),
          backgroundColor: AppTheme.error,
          behavior: SnackBarBehavior.floating,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
        ),
      );
      return;
    }

    final error = await ref.read(authStateProvider.notifier).register(
      fullName: _nameCtrl.text.trim(),
      mobile: _mobileCtrl.text.trim(),
      email: _emailCtrl.text.trim(),
      password: _passCtrl.text,
      targetExam: _targetExam,
    );
    if (!mounted) return;
    if (error == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Account created successfully! Welcome to Final Attempt.'),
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
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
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
    final accent = authAccent(isDark);
    final topInset = MediaQuery.of(context).padding.top;
    final fieldStyle = TextStyle(color: ink, fontSize: AppFontSize.body);

    return Scaffold(
      backgroundColor: isDark ? const Color(0xFF070B16) : const Color(0xFFF5F6F8),
      body: SingleChildScrollView(
        physics: const ClampingScrollPhysics(),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // ── Brand hero ──
            Container(
              padding: EdgeInsets.fromLTRB(AppSpacing.sm, topInset + AppSpacing.sm, AppSpacing.xl, 60),
              decoration: authHeroGradient,
              child: Column(
                children: [
                  Align(
                    alignment: Alignment.centerLeft,
                    child: IconButton(
                      icon: const Icon(Icons.arrow_back_rounded, color: Colors.white),
                      tooltip: 'Back to login',
                      onPressed: () => context.go('/login'),
                    ),
                  ),
                  const AuthLogoTile(logo: AppLogo(height: 44)),
                  const SizedBox(height: AppSpacing.lg),
                  Padding(
                    padding: const EdgeInsets.only(left: AppSpacing.lg),
                    child: Column(
                      children: [
                        Text(
                          'Create your account',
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
                          'Join thousands of aspirants. It takes a minute.',
                          textAlign: TextAlign.center,
                          style: TextStyle(color: Colors.white70, fontSize: AppFontSize.body),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),

            // ── Form card ──
            Transform.translate(
              offset: const Offset(0, -36),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 480),
                    child: AuthFormCard(
                      child: Form(
                        key: _formKey,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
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
                              controller: _nameCtrl,
                              textCapitalization: TextCapitalization.words,
                              textInputAction: TextInputAction.next,
                              autofillHints: const [AutofillHints.name],
                              style: fieldStyle,
                              decoration: authFieldDecoration(
                                isDark: isDark,
                                label: 'Full name',
                                icon: Icons.person_outline_rounded,
                              ),
                              validator: (v) => (v == null || v.trim().isEmpty)
                                  ? 'Enter your full name'
                                  : null,
                            ),
                            const SizedBox(height: AppSpacing.lg),
                            TextFormField(
                              controller: _mobileCtrl,
                              keyboardType: TextInputType.phone,
                              textInputAction: TextInputAction.next,
                              autofillHints: const [
                                AutofillHints.telephoneNumberNational
                              ],
                              inputFormatters: [
                                FilteringTextInputFormatter.digitsOnly,
                                LengthLimitingTextInputFormatter(10),
                              ],
                              style: fieldStyle,
                              decoration: authFieldDecoration(
                                isDark: isDark,
                                label: 'Mobile number',
                                hint: '10-digit number',
                                prefixText: '+91  ',
                                icon: Icons.phone_outlined,
                              ),
                              validator: (v) => (v == null ||
                                      !RegExp(r'^[6-9]\d{9}$').hasMatch(v.trim()))
                                  ? 'Enter a valid 10-digit mobile number'
                                  : null,
                            ),
                            const SizedBox(height: AppSpacing.lg),
                            TextFormField(
                              controller: _emailCtrl,
                              keyboardType: TextInputType.emailAddress,
                              textInputAction: TextInputAction.next,
                              autofillHints: const [AutofillHints.email],
                              style: fieldStyle,
                              decoration: authFieldDecoration(
                                isDark: isDark,
                                label: 'Email address',
                                hint: 'you@example.com',
                                icon: Icons.mail_outline_rounded,
                              ),
                              validator: (v) => (v == null || !v.contains('@'))
                                  ? 'Enter a valid email address'
                                  : null,
                            ),
                            const SizedBox(height: AppSpacing.lg),
                            TextFormField(
                              controller: _passCtrl,
                              obscureText: _obscure,
                              textInputAction: TextInputAction.done,
                              autofillHints: const [AutofillHints.newPassword],
                              style: fieldStyle,
                              decoration: authFieldDecoration(
                                isDark: isDark,
                                label: 'Create a password',
                                hint: 'Minimum 6 characters',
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
                            const SizedBox(height: 20),

                            // Target exam as tappable chips
                            Text('Preparing for',
                                style: TextStyle(
                                    color: ink,
                                    fontSize: AppFontSize.body,
                                    fontWeight: FontWeight.w700)),
                            const SizedBox(height: AppSpacing.md),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: _exams.map((e) {
                                final selected = _targetExam == e;
                                return GestureDetector(
                                  onTap: () => setState(() => _targetExam = e),
                                  child: AnimatedContainer(
                                    duration: const Duration(milliseconds: 160),
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: AppSpacing.lg, vertical: AppSpacing.sm),
                                    decoration: BoxDecoration(
                                      color: selected
                                          ? AppTheme.primaryBlue
                                          : (isDark
                                              ? const Color(0xFF0B1220)
                                              : const Color(0xFFF5F6F8)),
                                      borderRadius:
                                          BorderRadius.circular(AppRadius.pill),
                                      border: Border.all(
                                        color: selected
                                            ? AppTheme.primaryBlue
                                            : (isDark
                                                ? AppTheme.borderDark
                                                : const Color(0xFFE2E5EA)),
                                      ),
                                    ),
                                    child: Text(
                                      e,
                                      style: TextStyle(
                                        color: selected ? Colors.white : ink,
                                        fontSize: AppFontSize.body,
                                        fontWeight: selected
                                            ? FontWeight.w700
                                            : FontWeight.w500,
                                      ),
                                    ),
                                  ),
                                );
                              }).toList(),
                            ),
                            const SizedBox(height: AppSpacing.lg),

                            // Terms
                            InkWell(
                              borderRadius: BorderRadius.circular(AppRadius.sm),
                              onTap: () =>
                                  setState(() => _agreeTerms = !_agreeTerms),
                              child: Padding(
                                padding: const EdgeInsets.symmetric(vertical: AppSpacing.xs),
                                child: Row(
                                  children: [
                                    SizedBox(
                                      width: AppSpacing.xl,
                                      height: AppSpacing.xl,
                                      child: Checkbox(
                                        value: _agreeTerms,
                                        onChanged: (v) =>
                                            setState(() => _agreeTerms = v ?? false),
                                        activeColor: AppTheme.primaryBlue,
                                        side: BorderSide(color: muted),
                                        shape: RoundedRectangleBorder(
                                            borderRadius: BorderRadius.circular(4)),
                                      ),
                                    ),
                                    const SizedBox(width: AppSpacing.md),
                                    Expanded(
                                      child: Text.rich(
                                        TextSpan(children: [
                                          TextSpan(
                                              text: 'I agree to the ',
                                              style: TextStyle(color: muted)),
                                          TextSpan(
                                              text: 'Terms of Service',
                                              style: TextStyle(
                                                  color: accent,
                                                  fontWeight: FontWeight.w600)),
                                          TextSpan(
                                              text: ' and ',
                                              style: TextStyle(color: muted)),
                                          TextSpan(
                                              text: 'Privacy Policy',
                                              style: TextStyle(
                                                  color: accent,
                                                  fontWeight: FontWeight.w600)),
                                        ]),
                                        style: const TextStyle(fontSize: AppFontSize.caption),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                            const SizedBox(height: 20),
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
                                          Text('Create account',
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

            // ── Login link ──
            Transform.translate(
              offset: const Offset(0, -16),
              child: Column(
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text('Already have an account? ',
                          style: TextStyle(color: muted, fontSize: AppFontSize.body)),
                      TextButton(
                        onPressed: () => context.go('/login'),
                        style: TextButton.styleFrom(
                          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.xs),
                          minimumSize: Size.zero,
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        ),
                        child: Text('Log in',
                            style: TextStyle(
                                color: accent,
                                fontWeight: FontWeight.w700,
                                fontSize: AppFontSize.body)),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.md),
                  Text('Your Final Step Toward Success',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: muted.withValues(alpha: 0.8),
                        fontSize: AppFontSize.caption,
                        fontStyle: FontStyle.italic,
                        fontWeight: FontWeight.w600,
                        letterSpacing: 0.6,
                      )),
                  SizedBox(height: MediaQuery.of(context).padding.bottom + 16),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
