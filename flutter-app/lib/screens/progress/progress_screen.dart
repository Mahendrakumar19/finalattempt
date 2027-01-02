import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/services/progress_service.dart';
import '../../core/theme/app_theme.dart';

const _fire = Color(0xFFF97316);
const _green = Color(0xFF10B981);

/// Planner links point at website paths; this maps them to app screens.
String? appPathFor(String? link) {
  switch (link) {
    case '/daily-quiz':
      return '/test/daily-quiz-today/instructions';
    case '/current-affairs':
    case '/test-series':
    case '/pyq':
    case '/student/dashboard':
      return link;
    default:
      return null;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Small strip for Home: streak · weekly rank · today's plan
// ═══════════════════════════════════════════════════════════════════════════

class ProgressStrip extends ConsumerWidget {
  const ProgressStrip({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final streak = ref.watch(streakProvider).valueOrNull;
    final board = ref.watch(leaderboardProvider('week')).valueOrNull;
    final planner = ref.watch(plannerProvider).valueOrNull;
    final textPrimary = AppTheme.textPrimaryOf(context);

    final current = (streak?['current'] as num?)?.toInt() ?? 0;
    final todayDone = streak?['todayDone'] == true;
    final me = board?['me'] is Map ? board!['me'] as Map : null;
    final plan = planner?['plan'] is Map ? planner!['plan'] as Map : null;
    final today = (plan?['days'] is List && (plan!['days'] as List).isNotEmpty) ? (plan['days'] as List).first as Map : null;
    final tasks = (today?['tasks'] is List) ? (today!['tasks'] as List).whereType<Map>().toList() : <Map>[];
    final doneCount = tasks.where((t) => t['done'] == true).length;

    Widget cell(IconData icon, Color color, String value, String label) => Expanded(
          child: Row(
            children: [
              Icon(icon, size: 20, color: color),
              const SizedBox(width: AppSpacing.sm),
              Flexible(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(value,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: AppText.cardTitle.copyWith(color: textPrimary, fontSize: AppFontSize.body)),
                    Text(label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted)),
                  ],
                ),
              ),
            ],
          ),
        );

    return Material(
      color: AppTheme.cardBgOf(context),
      borderRadius: BorderRadius.circular(AppRadius.lg),
      child: InkWell(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        onTap: () => context.push('/progress'),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.md),
          child: Row(
            children: [
              cell(Icons.local_fire_department_rounded, current > 0 ? _fire : AppTheme.textMuted,
                  '$current day${current == 1 ? '' : 's'}', todayDone ? 'Streak ✓' : 'Streak'),
              cell(Icons.emoji_events_rounded, const Color(0xFFF59E0B),
                  me != null ? '#${me['rank']}' : '—', 'This week'),
              cell(Icons.checklist_rounded, AppTheme.primaryOf(context),
                  plan == null ? 'Plan' : '$doneCount/${tasks.length}', plan == null ? 'Make one' : 'Today'),
              const Icon(Icons.chevron_right_rounded, color: AppTheme.textMuted),
            ],
          ),
        ),
      ),
    );
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// My Progress: streak calendar + leaderboard + planner link
// ═══════════════════════════════════════════════════════════════════════════

class ProgressScreen extends ConsumerStatefulWidget {
  const ProgressScreen({super.key});

  @override
  ConsumerState<ProgressScreen> createState() => _ProgressScreenState();
}

class _ProgressScreenState extends ConsumerState<ProgressScreen> {
  String _period = 'week';

  @override
  Widget build(BuildContext context) {
    final textPrimary = AppTheme.textPrimaryOf(context);
    final streak = ref.watch(streakProvider);
    final board = ref.watch(leaderboardProvider(_period));

    return Scaffold(
      backgroundColor: AppTheme.bgOf(context),
      appBar: _appBar(context, 'My Progress'),
      body: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(streakProvider);
          ref.invalidate(leaderboardProvider);
          ref.invalidate(plannerProvider);
        },
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.lg, AppSpacing.lg, AppSpacing.xxl),
          children: [
            streak.when(
              loading: () => const _Loader(height: 172),
              error: (e, _) => _Error(message: e.toString()),
              data: (s) => _StreakCard(data: s),
            ),
            const SizedBox(height: AppSpacing.md),
            _PlannerLinkCard(),
            const SizedBox(height: 20),
            Row(
              children: [
                Expanded(child: Text('Leaderboard', style: AppText.sectionTitle.copyWith(color: textPrimary))),
                SegmentedButton<String>(
                  segments: const [
                    ButtonSegment(value: 'week', label: Text('This week')),
                    ButtonSegment(value: 'all', label: Text('All time')),
                  ],
                  selected: {_period},
                  showSelectedIcon: false,
                  style: const ButtonStyle(visualDensity: VisualDensity.compact),
                  onSelectionChanged: (v) => setState(() => _period = v.first),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.sm),
            const Text(
              '10 points for every test or daily quiz you finish, plus up to 10 for your score.',
              style: TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted),
            ),
            const SizedBox(height: AppSpacing.md),
            board.when(
              loading: () => const _Loader(height: 200),
              error: (e, _) => _Error(message: e.toString()),
              data: (b) => _Leaderboard(data: b),
            ),
          ],
        ),
      ),
    );
  }
}

PreferredSizeWidget _appBar(BuildContext context, String title) {
  final textPrimary = AppTheme.textPrimaryOf(context);
  return AppBar(
    backgroundColor: AppTheme.cardBgOf(context),
    elevation: 0.5,
    scrolledUnderElevation: 0.5,
    title: Text(title, style: AppText.headerTitle.copyWith(color: textPrimary)),
    leading: IconButton(
      icon: Icon(Icons.arrow_back_ios_new, size: 18, color: textPrimary),
      onPressed: () => context.canPop() ? context.pop() : context.go('/'),
    ),
  );
}

class _StreakCard extends StatelessWidget {
  const _StreakCard({required this.data});
  final Map<String, dynamic> data;

  @override
  Widget build(BuildContext context) {
    final current = (data['current'] as num?)?.toInt() ?? 0;
    final best = (data['best'] as num?)?.toInt() ?? 0;
    final total = (data['totalActiveDays'] as num?)?.toInt() ?? 0;
    final todayDone = data['todayDone'] == true;
    final last30 = (data['last30'] is List) ? (data['last30'] as List).whereType<Map>().toList() : <Map>[];
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Container(
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: isDark
              ? const [Color(0xFF3B1D0A), Color(0xFF1A1208)]
              : const [Color(0xFFFFF4E8), Color(0xFFFFE9D2)],
        ),
        borderRadius: BorderRadius.circular(AppRadius.lg),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.local_fire_department_rounded, color: _fire, size: 40),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('$current-day streak',
                        style: AppText.title.copyWith(color: AppTheme.textPrimaryOf(context))),
                    Text(
                      todayDone
                          ? 'Today is done. Come back tomorrow!'
                          : current > 0
                              ? 'Finish a quiz or a plan task today to keep it'
                              : 'Finish a quiz or a plan task today to start',
                      style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.lg),
          // Last 30 days
          LayoutBuilder(builder: (context, c) {
            final size = ((c.maxWidth - 9 * 4) / 15).clamp(8.0, 22.0);
            return Wrap(
              spacing: 4,
              runSpacing: 4,
              children: last30.map((d) {
                final n = (d['count'] as num?)?.toInt() ?? 0;
                final color = n == 0
                    ? (isDark ? Colors.white12 : Colors.black.withValues(alpha: 0.07))
                    : _fire.withValues(alpha: n >= 3 ? 1 : n == 2 ? 0.75 : 0.5);
                return Tooltip(
                  message: '${d['date']}: $n',
                  child: Container(
                    width: size,
                    height: size,
                    decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(4)),
                  ),
                );
              }).toList(),
            );
          }),
          const SizedBox(height: AppSpacing.sm),
          const Text('Last 30 days', style: TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted)),
          const SizedBox(height: AppSpacing.md),
          Row(
            children: [
              _MiniStat(label: 'Best streak', value: '$best days'),
              const SizedBox(width: AppSpacing.md),
              _MiniStat(label: 'Active days', value: '$total'),
            ],
          ),
        ],
      ),
    );
  }
}

class _MiniStat extends StatelessWidget {
  const _MiniStat({required this.label, required this.value});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Expanded(
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.sm),
          decoration: BoxDecoration(
            color: AppTheme.cardBgOf(context).withValues(alpha: 0.7),
            borderRadius: BorderRadius.circular(AppRadius.md),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(value, style: AppText.cardTitle.copyWith(color: AppTheme.textPrimaryOf(context))),
              Text(label, style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted)),
            ],
          ),
        ),
      );
}

class _PlannerLinkCard extends ConsumerWidget {
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final planner = ref.watch(plannerProvider).valueOrNull;
    final plan = planner?['plan'] is Map ? planner!['plan'] as Map : null;
    final accent = AppTheme.primaryOf(context);
    return Material(
      color: AppTheme.cardBgOf(context),
      borderRadius: BorderRadius.circular(AppRadius.lg),
      child: InkWell(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        onTap: () => context.push('/planner'),
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: Row(
            children: [
              Container(
                width: AppSize.iconBox,
                height: AppSize.iconBox,
                decoration: BoxDecoration(
                  color: accent.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(AppRadius.md),
                ),
                child: Icon(Icons.event_note_rounded, color: accent),
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(plan == null ? 'Make my study plan' : 'Study planner · ${plan['exam']}',
                        style: AppText.cardTitle.copyWith(color: AppTheme.textPrimaryOf(context))),
                    const SizedBox(height: AppSpacing.xs),
                    Text(
                      plan == null
                          ? 'Tell us your exam date, get a day-by-day plan'
                          : '${plan['daysLeft']} days left · ${plan['days'] is List && (plan['days'] as List).isNotEmpty ? (plan['days'] as List).first['phase'] : ''}',
                      style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted),
                    ),
                  ],
                ),
              ),
              const Icon(Icons.chevron_right_rounded, color: AppTheme.textMuted),
            ],
          ),
        ),
      ),
    );
  }
}

class _Leaderboard extends StatelessWidget {
  const _Leaderboard({required this.data});
  final Map<String, dynamic> data;

  @override
  Widget build(BuildContext context) {
    final rows = (data['rows'] is List) ? (data['rows'] as List).whereType<Map>().toList() : <Map>[];
    final me = data['me'] is Map ? data['me'] as Map : null;
    final meInTop = rows.any((r) => r['isMe'] == true);
    if (rows.isEmpty) {
      return const _Empty(text: 'No one has scored points yet. Finish a quiz and be the first!');
    }
    return Container(
      decoration: BoxDecoration(
        color: AppTheme.cardBgOf(context),
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(color: AppTheme.borderOf(context)),
      ),
      child: Column(
        children: [
          for (var i = 0; i < rows.length; i++) ...[
            if (i > 0) Divider(height: 1, color: AppTheme.borderOf(context)),
            _RankRow(row: rows[i]),
          ],
          if (me != null && !meInTop) ...[
            Divider(height: 1, color: AppTheme.borderOf(context)),
            _RankRow(row: me),
          ],
        ],
      ),
    );
  }
}

class _RankRow extends StatelessWidget {
  const _RankRow({required this.row});
  final Map row;

  @override
  Widget build(BuildContext context) {
    final rank = (row['rank'] as num?)?.toInt() ?? 0;
    final isMe = row['isMe'] == true;
    final medal = switch (rank) { 1 => const Color(0xFFF59E0B), 2 => const Color(0xFF94A3B8), 3 => const Color(0xFFB45309), _ => null };
    final accent = AppTheme.primaryOf(context);
    final avatar = row['avatarUrl']?.toString();
    final name = (row['name'] ?? 'Student').toString();
    return Container(
      color: isMe ? accent.withValues(alpha: 0.08) : null,
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.md),
      child: Row(
        children: [
          SizedBox(
            width: 36,
            child: medal != null
                ? Icon(Icons.workspace_premium_rounded, color: medal, size: 22)
                : Text('#$rank', style: const TextStyle(fontWeight: FontWeight.w700, color: AppTheme.textMuted)),
          ),
          CircleAvatar(
            radius: 16,
            backgroundColor: accent.withValues(alpha: 0.15),
            foregroundImage: (avatar != null && avatar.isNotEmpty)
                ? NetworkImage(avatar.startsWith('/') ? 'https://finalattemptias.com$avatar' : avatar)
                : null,
            child: Text(name.isNotEmpty ? name[0].toUpperCase() : 'S',
                style: TextStyle(fontSize: AppFontSize.body, fontWeight: FontWeight.w800, color: accent)),
          ),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Text(isMe ? '$name (You)' : name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppText.cardTitle.copyWith(color: AppTheme.textPrimaryOf(context))),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text('${row['points']} pts',
                  style: TextStyle(fontWeight: FontWeight.w800, fontSize: AppFontSize.body, color: AppTheme.textPrimaryOf(context))),
              Text('${row['tests']} tests', style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted)),
            ],
          ),
        ],
      ),
    );
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Study planner
// ═══════════════════════════════════════════════════════════════════════════

class PlannerScreen extends ConsumerWidget {
  const PlannerScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final planner = ref.watch(plannerProvider);
    return Scaffold(
      backgroundColor: AppTheme.bgOf(context),
      appBar: _appBar(context, 'Study Planner'),
      body: planner.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Padding(padding: const EdgeInsets.all(AppSpacing.lg), child: _Error(message: e.toString())),
        data: (d) {
          final exams = (d['exams'] is List) ? (d['exams'] as List).map((e) => e.toString()).toList() : ['BPSC'];
          final plan = d['plan'] is Map ? Map<String, dynamic>.from(d['plan'] as Map) : null;
          if (plan == null) return _PlanSetup(exams: exams);
          return _PlanView(plan: plan, exams: exams);
        },
      ),
    );
  }
}

class _PlanSetup extends ConsumerStatefulWidget {
  const _PlanSetup({required this.exams, this.initial, this.onDone});
  final List<String> exams;
  final Map<String, dynamic>? initial;
  final VoidCallback? onDone;

  @override
  ConsumerState<_PlanSetup> createState() => _PlanSetupState();
}

class _PlanSetupState extends ConsumerState<_PlanSetup> {
  late String _exam = (widget.initial?['exam'] ?? widget.exams.first).toString();
  late DateTime? _date = DateTime.tryParse(widget.initial?['examDate']?.toString() ?? '');
  late double _hours = ((widget.initial?['hoursPerDay'] as num?) ?? 4).toDouble();
  bool _saving = false;
  String? _error;

  Future<void> _pickDate() async {
    final now = DateTime.now();
    final d = await showDatePicker(
      context: context,
      initialDate: _date ?? now.add(const Duration(days: 120)),
      firstDate: now.add(const Duration(days: 1)),
      lastDate: now.add(const Duration(days: 730)),
      helpText: 'Your exam (Prelims) date',
    );
    if (d != null) setState(() => _date = d);
  }

  Future<void> _save() async {
    if (_date == null) {
      setState(() => _error = 'Please choose your exam date.');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final ymd = '${_date!.year}-${_date!.month.toString().padLeft(2, '0')}-${_date!.day.toString().padLeft(2, '0')}';
      await ref.read(progressServiceProvider).savePlan(exam: _exam, examDate: ymd, hoursPerDay: _hours.round());
      ref.invalidate(plannerProvider);
      widget.onDone?.call();
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final textPrimary = AppTheme.textPrimaryOf(context);
    final accent = AppTheme.primaryOf(context);
    return ListView(
      padding: const EdgeInsets.fromLTRB(AppSpacing.lg, 20, AppSpacing.lg, AppSpacing.xxl),
      children: [
        if (widget.initial == null) ...[
          Icon(Icons.event_note_rounded, size: 44, color: accent),
          const SizedBox(height: AppSpacing.md),
          Text('Your day-by-day study plan',
              textAlign: TextAlign.center, style: AppText.title.copyWith(color: textPrimary)),
          const SizedBox(height: AppSpacing.sm),
          const Text(
            'Choose your exam and date. We split the whole syllabus into daily tasks, with revision and mock tests near the exam.',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: AppFontSize.body, color: AppTheme.textMuted, height: 1.4),
          ),
          const SizedBox(height: AppSpacing.xl),
        ],
        Text('Exam', style: AppText.cardTitle.copyWith(color: textPrimary)),
        const SizedBox(height: AppSpacing.sm),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: widget.exams
              .map((e) => ChoiceChip(
                    label: Text(e),
                    selected: _exam == e,
                    onSelected: (_) => setState(() => _exam = e),
                  ))
              .toList(),
        ),
        const SizedBox(height: 20),
        Text('Exam date', style: AppText.cardTitle.copyWith(color: textPrimary)),
        const SizedBox(height: AppSpacing.sm),
        OutlinedButton.icon(
          onPressed: _pickDate,
          icon: const Icon(Icons.calendar_today_rounded, size: 18),
          label: Text(_date == null
              ? 'Choose date'
              : '${_date!.day} ${const ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][_date!.month - 1]} ${_date!.year}'),
          style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(AppSize.button)),
        ),
        const SizedBox(height: 20),
        Text('Study hours per day: ${_hours.round()}', style: AppText.cardTitle.copyWith(color: textPrimary)),
        Slider(value: _hours, min: 1, max: 10, divisions: 9, label: '${_hours.round()} h', onChanged: (v) => setState(() => _hours = v)),
        if (_error != null) ...[_Error(message: _error!), const SizedBox(height: AppSpacing.md)],
        const SizedBox(height: AppSpacing.sm),
        SizedBox(
          height: AppSize.button,
          child: FilledButton(
            onPressed: _saving ? null : _save,
            style: FilledButton.styleFrom(backgroundColor: AppTheme.primaryBlue),
            child: _saving
                ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white))
                : Text(widget.initial == null ? 'Make my plan' : 'Save changes'),
          ),
        ),
      ],
    );
  }
}

class _PlanView extends ConsumerStatefulWidget {
  const _PlanView({required this.plan, required this.exams});
  final Map<String, dynamic> plan;
  final List<String> exams;

  @override
  ConsumerState<_PlanView> createState() => _PlanViewState();
}

class _PlanViewState extends ConsumerState<_PlanView> {
  final Map<String, bool> _local = {};

  Future<void> _toggle(String id, bool done) async {
    setState(() => _local[id] = done);
    try {
      await ref.read(progressServiceProvider).setTaskDone(id, done);
      ref.invalidate(streakProvider);
    } catch (e) {
      if (!mounted) return;
      setState(() => _local.remove(id));
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: AppTheme.error));
    }
  }

  void _edit() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppTheme.bgOf(context),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.sheet))),
      builder: (ctx) => FractionallySizedBox(
        heightFactor: 0.75,
        child: Column(
          children: [
            Expanded(
              child: _PlanSetup(exams: widget.exams, initial: widget.plan, onDone: () => Navigator.of(ctx).pop()),
            ),
            TextButton.icon(
              onPressed: () async {
                Navigator.of(ctx).pop();
                await ref.read(progressServiceProvider).deletePlan();
                ref.invalidate(plannerProvider);
              },
              icon: const Icon(Icons.delete_outline_rounded, color: AppTheme.error),
              label: const Text('Delete plan', style: TextStyle(color: AppTheme.error)),
            ),
            const SizedBox(height: AppSpacing.lg),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final plan = widget.plan;
    final days = (plan['days'] is List) ? (plan['days'] as List).whereType<Map>().toList() : <Map>[];
    final textPrimary = AppTheme.textPrimaryOf(context);
    final accent = AppTheme.primaryOf(context);
    const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const mo = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    return RefreshIndicator(
      onRefresh: () async => ref.invalidate(plannerProvider),
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.lg, AppSpacing.lg, AppSpacing.xxl),
        children: [
          Container(
            padding: const EdgeInsets.all(AppSpacing.lg),
            decoration: BoxDecoration(
              gradient: const LinearGradient(colors: [Color(0xFF1E3A8A), Color(0xFF0F172A)]),
              borderRadius: BorderRadius.circular(AppRadius.lg),
            ),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('${plan['exam']} · ${plan['hoursPerDay']} h/day',
                          style: const TextStyle(color: Colors.white70, fontSize: AppFontSize.caption)),
                      const SizedBox(height: AppSpacing.xs),
                      Text('${plan['daysLeft']} days left',
                          style: AppText.title.copyWith(color: Colors.white)),
                      const SizedBox(height: AppSpacing.xs),
                      Text(days.isNotEmpty ? 'Phase: ${days.first['phase']}' : '',
                          style: const TextStyle(color: Colors.white70, fontSize: AppFontSize.caption)),
                    ],
                  ),
                ),
                IconButton.filledTonal(
                  onPressed: _edit,
                  icon: const Icon(Icons.tune_rounded),
                  tooltip: 'Change plan',
                ),
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.lg),
          for (var i = 0; i < days.length; i++) ...[
            Builder(builder: (context) {
              final day = days[i];
              final date = DateTime.tryParse(day['date'].toString());
              final tasks = (day['tasks'] is List) ? (day['tasks'] as List).whereType<Map>().toList() : <Map>[];
              final label = i == 0
                  ? 'Today'
                  : i == 1
                      ? 'Tomorrow'
                      : date != null
                          ? '${wd[date.weekday - 1]}, ${date.day} ${mo[date.month - 1]}'
                          : day['date'].toString();
              final doneCount = tasks.where((t) => _local[t['id']] ?? t['done'] == true).length;
              return Padding(
                padding: const EdgeInsets.only(bottom: AppSpacing.lg),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Text(label, style: AppText.sectionTitle.copyWith(color: textPrimary)),
                        const Spacer(),
                        if (tasks.isNotEmpty)
                          Text('$doneCount/${tasks.length} done',
                              style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w600, color: doneCount == tasks.length ? _green : AppTheme.textMuted)),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    Container(
                      decoration: BoxDecoration(
                        color: AppTheme.cardBgOf(context),
                        borderRadius: BorderRadius.circular(AppRadius.lg),
                        border: Border.all(color: AppTheme.borderOf(context)),
                      ),
                      child: Column(
                        children: [
                          for (var j = 0; j < tasks.length; j++) ...[
                            if (j > 0) Divider(height: 1, indent: 52, color: AppTheme.borderOf(context)),
                            _TaskRow(
                              task: tasks[j],
                              done: _local[tasks[j]['id']] ?? tasks[j]['done'] == true,
                              canTick: i == 0,
                              accent: accent,
                              onChanged: (v) => _toggle(tasks[j]['id'].toString(), v),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                ),
              );
            }),
          ],
        ],
      ),
    );
  }
}

class _TaskRow extends StatelessWidget {
  const _TaskRow({required this.task, required this.done, required this.canTick, required this.accent, required this.onChanged});
  final Map task;
  final bool done;
  final bool canTick;
  final Color accent;
  final ValueChanged<bool> onChanged;

  static const _icons = {
    'study': Icons.menu_book_rounded,
    'revision': Icons.replay_rounded,
    'current_affairs': Icons.newspaper_rounded,
    'quiz': Icons.local_fire_department_rounded,
    'mock': Icons.timer_rounded,
    'answer_writing': Icons.edit_note_rounded,
  };

  @override
  Widget build(BuildContext context) {
    final path = appPathFor(task['link']?.toString());
    return InkWell(
      onTap: path == null ? null : () => context.push(path),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(AppSpacing.xs, AppSpacing.sm, AppSpacing.md, AppSpacing.sm),
        child: Row(
          children: [
            Checkbox(
              value: done,
              onChanged: canTick ? (v) => onChanged(v ?? false) : null,
              activeColor: _green,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
            ),
            Icon(_icons[task['type']] ?? Icons.task_alt_rounded, size: 18, color: accent),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    task['title'].toString(),
                    style: AppText.cardTitle.copyWith(
                      color: done ? AppTheme.textMuted : AppTheme.textPrimaryOf(context),
                      decoration: done ? TextDecoration.lineThrough : null,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xs),
                  Text('${task['minutes']} min · ${task['detail']}',
                      style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted)),
                ],
              ),
            ),
            if (path != null) const Icon(Icons.chevron_right_rounded, size: 18, color: AppTheme.textMuted),
          ],
        ),
      ),
    );
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Test analysis (rank, percentile, subjects) for the result screen
// ═══════════════════════════════════════════════════════════════════════════

class TestAnalysisCard extends ConsumerWidget {
  const TestAnalysisCard({super.key, required this.quizId});
  final String quizId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final a = ref.watch(testAnalysisProvider(quizId));
    return a.when(
      loading: () => const _Loader(height: 120),
      error: (e, _) => const SizedBox.shrink(),
      data: (d) => _AnalysisBody(d: d),
    );
  }
}

class _AnalysisBody extends StatelessWidget {
  const _AnalysisBody({required this.d});
  final Map<String, dynamic> d;

  String _num(dynamic v) {
    final n = (v as num?)?.toDouble() ?? 0;
    return n == n.roundToDouble() ? n.toInt().toString() : n.toStringAsFixed(2);
  }

  String _mins(dynamic secs) {
    final s = (secs as num?)?.toInt() ?? 0;
    return s >= 60 ? '${s ~/ 60}m ${s % 60}s' : '${s}s';
  }

  @override
  Widget build(BuildContext context) {
    final textPrimary = AppTheme.textPrimaryOf(context);
    final subjects = (d['subjects'] is List) ? (d['subjects'] as List).whereType<Map>().toList() : <Map>[];
    final weak = (d['weakSubjects'] is List) ? (d['weakSubjects'] as List).map((e) => e.toString()).toList() : <String>[];

    Widget stat(String label, String value, {Color? color}) => Expanded(
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: AppSpacing.md, horizontal: AppSpacing.sm),
            decoration: BoxDecoration(
              color: AppTheme.bgOf(context),
              borderRadius: BorderRadius.circular(AppRadius.md),
            ),
            child: Column(
              children: [
                Text(value, style: AppText.cardTitle.copyWith(color: color ?? textPrimary, fontSize: AppFontSize.body)),
                const SizedBox(height: AppSpacing.xs),
                Text(label, textAlign: TextAlign.center, style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted)),
              ],
            ),
          ),
        );

    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(top: 20),
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: AppTheme.cardBgOf(context),
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(color: AppTheme.borderOf(context)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Your rank & analysis', style: AppText.sectionTitle.copyWith(color: textPrimary)),
          const SizedBox(height: AppSpacing.md),
          Row(
            children: [
              stat('Rank', '#${d['rank']} / ${d['totalParticipants']}', color: AppTheme.primaryOf(context)),
              const SizedBox(width: AppSpacing.sm),
              stat('Percentile', '${_num(d['percentile'])}%'),
              const SizedBox(width: AppSpacing.sm),
              stat('Topper', _num(d['topperScore']), color: _green),
            ],
          ),
          const SizedBox(height: AppSpacing.sm),
          Row(
            children: [
              stat('Average score', _num(d['averageScore'])),
              const SizedBox(width: AppSpacing.sm),
              stat('Your time', _mins(d['timeTakenSecs'])),
              const SizedBox(width: AppSpacing.sm),
              stat('Average time', _mins(d['averageTimeSecs'])),
            ],
          ),
          if (subjects.isNotEmpty) ...[
            const SizedBox(height: 20),
            Text('Subject-wise', style: AppText.cardTitle.copyWith(color: textPrimary)),
            const SizedBox(height: AppSpacing.md),
            ...subjects.map((s) {
              final total = (s['total'] as num?)?.toInt() ?? 0;
              final correct = (s['correct'] as num?)?.toInt() ?? 0;
              final incorrect = (s['incorrect'] as num?)?.toInt() ?? 0;
              final frac = total > 0 ? correct / total : 0.0;
              final color = frac >= 0.7 ? _green : frac >= 0.4 ? const Color(0xFFF59E0B) : AppTheme.error;
              return Padding(
                padding: const EdgeInsets.only(bottom: AppSpacing.md),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(s['subject'].toString(),
                              style: TextStyle(fontSize: AppFontSize.body, fontWeight: FontWeight.w600, color: textPrimary)),
                        ),
                        Text('$correct/$total correct · $incorrect wrong',
                            style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted)),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(AppRadius.pill),
                      child: LinearProgressIndicator(
                        value: frac.toDouble(),
                        minHeight: 8,
                        backgroundColor: AppTheme.borderOf(context),
                        valueColor: AlwaysStoppedAnimation(color),
                      ),
                    ),
                  ],
                ),
              );
            }),
          ],
          if (weak.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.sm),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(AppSpacing.md),
              decoration: BoxDecoration(
                color: AppTheme.error.withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(AppRadius.md),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Icon(Icons.trending_down_rounded, color: AppTheme.error, size: 20),
                  const SizedBox(width: AppSpacing.sm),
                  Expanded(
                    child: Text(
                      'Work on: ${weak.join(', ')}. Read the solutions of these questions and revise the topic before the next test.',
                      style: TextStyle(fontSize: AppFontSize.caption, height: 1.4, color: textPrimary),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

// ── small shared bits ──

class _Loader extends StatelessWidget {
  const _Loader({required this.height});
  final double height;
  @override
  Widget build(BuildContext context) =>
      SizedBox(height: height, child: const Center(child: CircularProgressIndicator()));
}

class _Error extends StatelessWidget {
  const _Error({required this.message});
  final String message;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          color: AppTheme.error.withValues(alpha: 0.1),
          borderRadius: BorderRadius.circular(AppRadius.md),
        ),
        child: Text(message, style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.error)),
      );
}

class _Empty extends StatelessWidget {
  const _Empty({required this.text});
  final String text;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 28, horizontal: 20),
        child: Text(text, textAlign: TextAlign.center, style: const TextStyle(fontSize: AppFontSize.body, color: AppTheme.textMuted)),
      );
}
