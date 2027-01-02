import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../core/theme/app_theme.dart';

class GlobalSearchModal extends StatefulWidget {
  const GlobalSearchModal({super.key});

  static void show(BuildContext context) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => const GlobalSearchModal(),
    );
  }

  @override
  State<GlobalSearchModal> createState() => _GlobalSearchModalState();
}

class _GlobalSearchModalState extends State<GlobalSearchModal> {
  final TextEditingController _controller = TextEditingController();
  String _query = '';
  String _activeFilter = 'All';

  final List<String> _filters = const ['All', 'Mock Tests', 'Current Affairs', 'PYQs', 'Courses'];
  final List<String> _recentSearches = const ['70th BPSC Prelims', 'BPSC Mains GS Paper', 'Bihar Special Current Affairs', '69th BPSC PYQs'];

  final List<Map<String, String>> _allMockItems = const [
    {
      'title': '70th BPSC Prelims Full Mock Test 01',
      'category': 'Mock Tests',
      'sub': '150 Qs • 120 Mins • Bilingual',
      'route': '/test-series',
    },
    {
      'title': 'Daily Current Affairs — Today\'s Bihar Digest',
      'category': 'Current Affairs',
      'sub': 'Exam Relevant Daily Digest with Notes',
      'route': '/current-affairs',
    },
    {
      'title': '69th BPSC Prelims Official Question Paper',
      'category': 'PYQs',
      'sub': 'Official Answer Key & Explanations',
      'route': '/pyq',
    },
    {
      'title': 'BPSC GS Foundation Course & Video Lectures',
      'category': 'Courses',
      'sub': 'Targeted Complete Exam Prep',
      'route': '/courses',
    },
  ];

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final bg = AppTheme.cardBgOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);
    final borderCol = AppTheme.borderOf(context);

    final results = _allMockItems.where((item) {
      final matchesFilter = _activeFilter == 'All' || item['category'] == _activeFilter;
      final matchesQuery = _query.isEmpty ||
          item['title']!.toLowerCase().contains(_query.toLowerCase()) ||
          item['sub']!.toLowerCase().contains(_query.toLowerCase());
      return matchesFilter && matchesQuery;
    }).toList();

    return Container(
      height: MediaQuery.of(context).size.height * 0.85,
      decoration: BoxDecoration(
        color: bg,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
      ),
      child: Column(
        children: [
          // Top drag handle & header
          Padding(
            padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.md, AppSpacing.lg, AppSpacing.sm),
            child: Column(
              children: [
                Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: Colors.grey.shade400,
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
                const SizedBox(height: AppSpacing.md),
                Row(
                  children: [
                    Expanded(
                      child: Container(
                        height: 48,
                        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
                        decoration: BoxDecoration(
                          color: Theme.of(context).brightness == Brightness.dark
                              ? const Color(0xFF1E293B)
                              : const Color(0xFFF1F5F9),
                          borderRadius: BorderRadius.circular(AppRadius.md),
                          border: Border.all(color: borderCol),
                        ),
                        child: Row(
                          children: [
                            const Icon(Icons.search, size: 20, color: AppTheme.primaryBlue),
                            const SizedBox(width: AppSpacing.md),
                            Expanded(
                              child: TextField(
                                controller: _controller,
                                autofocus: true,
                                onChanged: (val) {
                                  setState(() {
                                    _query = val.trim();
                                  });
                                },
                                style: TextStyle(fontSize: AppFontSize.body, color: textPrimary),
                                decoration: const InputDecoration(
                                  hintText: 'Search mock tests, current affairs, PYQs...',
                                  hintStyle: TextStyle(fontSize: AppFontSize.body, color: AppTheme.textMuted),
                                  border: InputBorder.none,
                                  isDense: true,
                                ),
                              ),
                            ),
                            if (_query.isNotEmpty)
                              IconButton(
                                icon: const Icon(Icons.clear, size: 18, color: AppTheme.textMuted),
                                onPressed: () {
                                  _controller.clear();
                                  setState(() {
                                    _query = '';
                                  });
                                },
                              ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(width: AppSpacing.md),
                    TextButton(
                      onPressed: () => Navigator.of(context).pop(),
                      child: const Text('Cancel', style: TextStyle(color: AppTheme.primaryBlue, fontWeight: FontWeight.bold)),
                    ),
                  ],
                ),
                const SizedBox(height: AppSpacing.md),

                // Filter horizontal tags
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  physics: const BouncingScrollPhysics(),
                  child: Row(
                    children: _filters.map((f) {
                      final isSelected = _activeFilter == f;
                      return Padding(
                        padding: const EdgeInsets.only(right: AppSpacing.sm),
                        child: ChoiceChip(
                          label: Text(f),
                          selected: isSelected,
                          onSelected: (_) {
                            setState(() {
                              _activeFilter = f;
                            });
                          },
                          selectedColor: AppTheme.primaryBlue,
                          backgroundColor: Theme.of(context).brightness == Brightness.dark
                              ? const Color(0xFF1E293B)
                              : const Color(0xFFF1F5F9),
                          labelStyle: TextStyle(
                            fontSize: AppFontSize.caption,
                            fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
                            color: isSelected ? Colors.white : AppTheme.textPrimaryOf(context),
                          ),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.sheet)),
                        ),
                      );
                    }).toList(),
                  ),
                ),
              ],
            ),
          ),

          Divider(height: 1, color: borderCol),

          // Search Body Content
          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(AppSpacing.lg),
              physics: const BouncingScrollPhysics(),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Recent Searches Pills (shown when query is empty)
                  if (_query.isEmpty) ...[
                    Text(
                      'Popular Searches',
                      style: TextStyle(fontSize: AppFontSize.body, fontWeight: FontWeight.bold, color: textPrimary),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: _recentSearches.map((s) {
                        return InkWell(
                          onTap: () {
                            _controller.text = s;
                            setState(() {
                              _query = s;
                            });
                          },
                          borderRadius: BorderRadius.circular(AppRadius.card),
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.sm),
                            decoration: BoxDecoration(
                              color: AppTheme.primaryBlue.withValues(alpha: 0.06),
                              borderRadius: BorderRadius.circular(AppRadius.card),
                              border: Border.all(color: AppTheme.primaryBlue.withValues(alpha: 0.15)),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const Icon(Icons.history_rounded, size: 14, color: AppTheme.primaryBlue),
                                const SizedBox(width: AppSpacing.sm),
                                Text(
                                  s,
                                  style: const TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w600, color: AppTheme.primaryBlue),
                                ),
                              ],
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 20),
                  ],

                  // Search Results List
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        _query.isEmpty ? 'Recommended Results' : 'Search Results (${results.length})',
                        style: TextStyle(fontSize: AppFontSize.body, fontWeight: FontWeight.bold, color: textPrimary),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.md),

                  if (results.isEmpty)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 36),
                      child: Center(
                        child: Column(
                          children: [
                            const Icon(Icons.search_off_rounded, size: 40, color: AppTheme.textMuted),
                            const SizedBox(height: AppSpacing.sm),
                            Text(
                              'No results found for "$_query"',
                              style: AppText.cardTitle.copyWith(color: AppTheme.textMuted),
                            ),
                          ],
                        ),
                      ),
                    )
                  else
                    ListView.separated(
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      itemCount: results.length,
                      separatorBuilder: (_, __) => Divider(height: 1, color: borderCol),
                      itemBuilder: (context, i) {
                        final res = results[i];
                        return Material(
                          color: Colors.transparent,
                          child: ListTile(
                            contentPadding: const EdgeInsets.symmetric(vertical: AppSpacing.xs, horizontal: AppSpacing.xs),
                            onTap: () {
                              Navigator.of(context).pop();
                              context.push(res['route']!);
                            },
                            leading: Container(
                              padding: const EdgeInsets.all(AppSpacing.sm),
                              decoration: BoxDecoration(
                                color: AppTheme.primaryBlue.withValues(alpha: 0.08),
                                borderRadius: BorderRadius.circular(AppRadius.md),
                              ),
                              child: Icon(Icons.arrow_outward_rounded, color: AppTheme.primaryOf(context), size: 18),
                            ),
                            title: Text(
                              res['title']!,
                              style: AppText.cardTitle.copyWith(color: textPrimary),
                            ),
                            subtitle: Text(
                              '${res['category']} • ${res['sub']}',
                              style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted),
                            ),
                            trailing: const Icon(Icons.chevron_right_rounded, color: AppTheme.textMuted, size: 20),
                          ),
                        );
                      },
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
