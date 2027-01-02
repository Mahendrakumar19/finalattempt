
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/services/api_service.dart';
import '../../core/theme/app_theme.dart';

/// Card details from GET /api/id-card/me.
final idCardInfoProvider = FutureProvider.autoDispose<Map<String, dynamic>>((ref) async {
  final data = await ref.read(apiServiceProvider).get('/id-card/me');
  if (data is Map && data['success'] == true && data['data'] is Map) {
    return Map<String, dynamic>.from(data['data'] as Map);
  }
  throw (data is Map && data['error'] != null) ? data['error'].toString() : 'Could not load ID card.';
});

/// The card picture (PNG) from GET /api/id-card/me.png, for a theme.
final idCardImageProvider =
    FutureProvider.autoDispose.family<Uint8List, String>((ref, theme) async {
  final data = await ref.read(apiServiceProvider).get(
        '/id-card/me.png',
        params: {'theme': theme},
        options: Options(responseType: ResponseType.bytes),
      );
  return Uint8List.fromList(List<int>.from(data as List));
});

class IdCardScreen extends ConsumerStatefulWidget {
  const IdCardScreen({super.key});

  @override
  ConsumerState<IdCardScreen> createState() => _IdCardScreenState();
}

class _IdCardScreenState extends ConsumerState<IdCardScreen> {
  String? _theme; // 'light' | 'dark'; null = follow the app

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final theme = _theme ?? (isDark ? 'dark' : 'light');
    final info = ref.watch(idCardInfoProvider);
    final textPrimary = AppTheme.textPrimaryOf(context);

    return Scaffold(
      backgroundColor: AppTheme.bgOf(context),
      appBar: AppBar(
        backgroundColor: AppTheme.cardBgOf(context),
        elevation: 0.5,
        scrolledUnderElevation: 0.5,
        title: Text('Student ID Card', style: AppText.headerTitle.copyWith(color: textPrimary)),
        leading: IconButton(
          icon: Icon(Icons.arrow_back_ios_new, size: 18, color: textPrimary),
          onPressed: () => context.canPop() ? context.pop() : context.go('/student/profile'),
        ),
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(idCardInfoProvider);
          ref.invalidate(idCardImageProvider);
          await ref.read(idCardInfoProvider.future).catchError((_) => <String, dynamic>{});
        },
        child: info.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (e, _) => _Message(
            icon: Icons.error_outline_rounded,
            title: 'Could not load your ID card',
            body: e.toString(),
            action: TextButton(
              onPressed: () => ref.invalidate(idCardInfoProvider),
              child: const Text('Try again'),
            ),
          ),
          data: (d) {
            if (d['eligible'] != true) {
              return _Message(
                icon: Icons.badge_outlined,
                title: 'Your ID card is not issued yet',
                body: 'The student ID card is issued after your first paid enrollment '
                    'in a course or test series.',
                action: FilledButton(
                  onPressed: () => context.go('/test-series'),
                  child: const Text('Explore test series'),
                ),
              );
            }
            return _CardView(data: d, theme: theme, onTheme: (t) => setState(() => _theme = t));
          },
        ),
      ),
    );
  }
}

class _CardView extends ConsumerWidget {
  const _CardView({required this.data, required this.theme, required this.onTheme});
  final Map<String, dynamic> data;
  final String theme;
  final ValueChanged<String> onTheme;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final image = ref.watch(idCardImageProvider(theme));
    final textPrimary = AppTheme.textPrimaryOf(context);
    final status = (data['status'] ?? '').toString();
    final active = status == 'ACTIVE';
    final programs = (data['programs'] is List) ? data['programs'] as List : const [];
    final verifyUrl = data['verifyUrl']?.toString();

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.lg, AppSpacing.lg, AppSpacing.xxl),
      children: [
        // Light / Dark card switch
        Center(
          child: SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: 'light', label: Text('Light'), icon: Icon(Icons.light_mode_outlined, size: 16)),
              ButtonSegment(value: 'dark', label: Text('Dark'), icon: Icon(Icons.dark_mode_outlined, size: 16)),
            ],
            selected: {theme},
            showSelectedIcon: false,
            onSelectionChanged: (s) => onTheme(s.first),
          ),
        ),
        const SizedBox(height: AppSpacing.lg),
        Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 360),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(AppRadius.lg),
              child: image.when(
                loading: () => const AspectRatio(
                  aspectRatio: 0.63,
                  child: Center(child: CircularProgressIndicator()),
                ),
                error: (e, _) => AspectRatio(
                  aspectRatio: 0.63,
                  child: Center(
                    child: Text('Could not create the card picture.\n$e',
                        textAlign: TextAlign.center,
                        style: const TextStyle(color: AppTheme.textMuted, fontSize: AppFontSize.caption)),
                  ),
                ),
                data: (bytes) => Image.memory(bytes, fit: BoxFit.contain),
              ),
            ),
          ),
        ),
        const SizedBox(height: 20),

        // Details
        Container(
          decoration: BoxDecoration(
            color: AppTheme.cardBgOf(context),
            borderRadius: BorderRadius.circular(AppRadius.lg),
            border: Border.all(color: AppTheme.borderOf(context)),
          ),
          child: Column(
            children: [
              _Row(label: 'Name', value: (data['name'] ?? '').toString()),
              _Row(label: 'Roll number', value: (data['rollNumber'] ?? 'Being allotted').toString()),
              _Row(
                label: 'Status',
                valueWidget: Container(
                  padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.xs),
                  decoration: BoxDecoration(
                    color: (active ? const Color(0xFF10B981) : AppTheme.error).withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(AppRadius.pill),
                  ),
                  child: Text(active ? 'Active' : 'Expired',
                      style: TextStyle(
                          fontSize: AppFontSize.caption,
                          fontWeight: FontWeight.w700,
                          color: active ? const Color(0xFF10B981) : AppTheme.error)),
                ),
              ),
              if (data['validTill'] != null)
                _Row(label: 'Valid till', value: _date(data['validTill'].toString()), last: true),
            ],
          ),
        ),

        if (programs.isNotEmpty) ...[
          const SizedBox(height: 20),
          Text('Enrolled programs', style: AppText.sectionTitle.copyWith(color: textPrimary)),
          const SizedBox(height: AppSpacing.md),
          ...programs.whereType<Map>().map((p) {
            final on = p['active'] == true;
            return Container(
              margin: const EdgeInsets.only(bottom: AppSpacing.sm),
              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.md),
              decoration: BoxDecoration(
                color: AppTheme.cardBgOf(context),
                borderRadius: BorderRadius.circular(AppRadius.card),
                border: Border.all(color: AppTheme.borderOf(context)),
              ),
              child: Row(
                children: [
                  Icon(on ? Icons.check_circle_rounded : Icons.history_rounded,
                      size: 18, color: on ? const Color(0xFF10B981) : AppTheme.textMuted),
                  const SizedBox(width: AppSpacing.md),
                  Expanded(
                    child: Text((p['title'] ?? p['name'] ?? 'Program').toString(),
                        style: AppText.cardTitle.copyWith(color: textPrimary)),
                  ),
                  if (p['validTill'] != null)
                    Text(_date(p['validTill'].toString()),
                        style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted)),
                ],
              ),
            );
          }),
        ],

        if (verifyUrl != null && verifyUrl.isNotEmpty) ...[
          const SizedBox(height: AppSpacing.lg),
          OutlinedButton.icon(
            onPressed: () async {
              await Clipboard.setData(ClipboardData(text: verifyUrl));
              if (context.mounted) {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Verification link copied')),
                );
              }
            },
            icon: const Icon(Icons.link_rounded, size: 18),
            label: const Text('Copy verification link'),
          ),
          const SizedBox(height: AppSpacing.sm),
          const Text(
            'Anyone can scan the QR on the card or open this link to check that your card is genuine.',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted),
          ),
        ],
        const SizedBox(height: AppSpacing.sm),
        const Text(
          'Your profile photo is used on the card. Change it from your profile.',
          textAlign: TextAlign.center,
          style: TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted),
        ),
      ],
    );
  }

  static String _date(String iso) {
    final d = DateTime.tryParse(iso);
    if (d == null) return iso;
    const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    final l = d.toLocal();
    return '${l.day.toString().padLeft(2, '0')} ${m[l.month - 1]} ${l.year}';
  }
}

class _Row extends StatelessWidget {
  const _Row({required this.label, this.value, this.valueWidget, this.last = false});
  final String label;
  final String? value;
  final Widget? valueWidget;
  final bool last;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.md),
      decoration: BoxDecoration(
        border: last ? null : Border(bottom: BorderSide(color: AppTheme.borderOf(context))),
      ),
      child: Row(
        children: [
          Text(label, style: const TextStyle(fontSize: AppFontSize.body, color: AppTheme.textMuted)),
          const Spacer(),
          valueWidget ??
              Text(value ?? '',
                  style: AppText.cardTitle.copyWith(color: AppTheme.textPrimaryOf(context))),
        ],
      ),
    );
  }
}

class _Message extends StatelessWidget {
  const _Message({required this.icon, required this.title, required this.body, this.action});
  final IconData icon;
  final String title;
  final String body;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(AppSpacing.xxl, 80, AppSpacing.xxl, AppSpacing.xxl),
      children: [
        Icon(icon, size: 48, color: AppTheme.textMuted),
        const SizedBox(height: AppSpacing.lg),
        Text(title,
            textAlign: TextAlign.center,
            style: AppText.sectionTitle.copyWith(color: AppTheme.textPrimaryOf(context))),
        const SizedBox(height: AppSpacing.sm),
        Text(body,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: AppFontSize.body, color: AppTheme.textMuted)),
        if (action != null) ...[const SizedBox(height: 20), Center(child: action!)],
      ],
    );
  }
}
