import 'package:go_router/go_router.dart';
import '../../widgets/app_header.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../providers/content_providers.dart';
import '../../core/theme/app_theme.dart';
import '../../widgets/loading_shimmer.dart';
import '../../widgets/app_logo.dart';
import 'package:url_launcher/url_launcher.dart';

class AboutScreen extends ConsumerWidget {
  const AboutScreen({super.key});

  Future<void> _launch(String url) async {
    final uri = Uri.parse(url);
    if (await canLaunchUrl(uri)) await launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final settingsAsync = ref.watch(settingsProvider);
    final bg = AppTheme.bgOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);

    return Scaffold(
      backgroundColor: bg,
      appBar: const AppHeader(title: 'About Us'),
      body: Stack(
        children: [
          Positioned(
            top: -50,
            right: -50,
            child: Container(
              width: 180,
              height: 180,
              decoration: const BoxDecoration(
                shape: BoxShape.circle,
                color: Color(0xFFE8F1FF),
              ),
            ),
          ),
          settingsAsync.when(
            data: (s) => SingleChildScrollView(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Center(
                    child: AppLogo(height: 80),
                  ),

                  const SizedBox(height: AppSpacing.lg),
                  Center(
                    child: Text(
                      'Final Attempt',
                      style: AppText.title.copyWith(color: textPrimary),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xs),
                  const Center(
                    child: Text(
                      'PREPARE • PRACTICE • SUCCEED',
                      style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w700, color: AppColors.primaryBlue, letterSpacing: 1.0),
                    ),
                  ),
                  if (s.tagline != null && s.tagline!.trim().isNotEmpty) ...[
                    const SizedBox(height: AppSpacing.md),
                    Center(
                      child: Text(
                        s.tagline!,
                        textAlign: TextAlign.center,
                        style: AppText.body.copyWith(color: textPrimary, fontStyle: FontStyle.italic),
                      ),
                    ),
                  ],
                  const SizedBox(height: AppSpacing.xl),
                  if (s.aboutMission != null) _InfoCard(title: '🎯 Our Mission', content: s.aboutMission!),
                  if (s.aboutVision != null) _InfoCard(title: '🔭 Our Vision', content: s.aboutVision!),
                  if (s.contactAddress != null)
                    _ContactItem(
                      icon: Icons.location_on_rounded,
                      label: s.contactAddress!,
                      onTap: () => _launch('https://www.google.com/maps/search/?api=1&query=${Uri.encodeComponent(s.contactAddress!)}'),
                    ),
                  if (s.contactPhone != null)
                    _ContactItem(icon: Icons.phone_rounded, label: s.contactPhone!, onTap: () => _launch('tel:${s.contactPhone}')),
                  if (s.contactEmail != null)
                    _ContactItem(icon: Icons.email_rounded, label: s.contactEmail!, onTap: () => _launch('mailto:${s.contactEmail}')),
                  if (s.whatsappLink != null)
                    _ContactItem(icon: Icons.chat_rounded, label: 'WhatsApp Community', onTap: () => _launch(s.whatsappLink!)),
                  const SizedBox(height: 20),
                  Text('Explore Final Attempt', style: AppText.sectionTitle.copyWith(color: textPrimary)),
                  const SizedBox(height: AppSpacing.md),
                  _ContactItem(icon: Icons.assignment_rounded, label: 'Test series', onTap: () => context.go('/test-series')),
                  _ContactItem(icon: Icons.school_rounded, label: 'Courses & mentorship', onTap: () => context.push('/courses')),
                  _ContactItem(icon: Icons.newspaper_rounded, label: 'Daily current affairs', onTap: () => context.push('/current-affairs')),
                  _ContactItem(icon: Icons.support_agent_rounded, label: 'Ask a mentor', onTap: () => context.go('/chat')),
                  if (s.telegramLink != null)
                    _ContactItem(icon: Icons.telegram_rounded, label: 'Telegram Channel', onTap: () => _launch(s.telegramLink!)),
                ],
              ),
            ),
            loading: () => const LoadingShimmer(height: 400),
            error: (_, __) => const Center(child: Text('Failed to load', style: TextStyle(color: AppColors.textSecondary))),
          ),
        ],
      ),
    );
  }
}

class _InfoCard extends StatelessWidget {
  final String title;
  final String content;
  const _InfoCard({required this.title, required this.content});

  @override
  Widget build(BuildContext context) {
    final cardBg = AppTheme.cardBgOf(context);
    final borderCol = AppTheme.borderOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);

    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: AppSpacing.md),
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: cardBg,
        borderRadius: BorderRadius.circular(AppRadius.card),
        border: Border.all(color: borderCol),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: AppText.cardTitle.copyWith(color: textPrimary)),
          const SizedBox(height: AppSpacing.sm),
          Text(content, style: const TextStyle(fontSize: AppFontSize.body, color: AppColors.textSecondary, height: 1.6)),
        ],
      ),
    );
  }
}

class _ContactItem extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback? onTap;
  const _ContactItem({required this.icon, required this.label, this.onTap});

  @override
  Widget build(BuildContext context) {
    final cardBg = AppTheme.cardBgOf(context);
    final borderCol = AppTheme.borderOf(context);

    return GestureDetector(
      onTap: onTap,
      child: Container(
        margin: const EdgeInsets.only(bottom: AppSpacing.md),
        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.lg),
        decoration: BoxDecoration(
          color: cardBg,
          borderRadius: BorderRadius.circular(AppRadius.md),
          border: Border.all(color: borderCol),
        ),
        child: Row(
          children: [
            Icon(icon, size: 18, color: AppColors.primaryBlue),
            const SizedBox(width: AppSpacing.md),
            Expanded(child: Text(label, style: const TextStyle(fontSize: AppFontSize.body, color: AppColors.textSecondary))),
            if (onTap != null) const Icon(Icons.open_in_new_rounded, size: 14, color: AppColors.textSecondary),
          ],
        ),
      ),
    );
  }
}

