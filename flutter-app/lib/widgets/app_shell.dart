import '../core/theme/app_theme.dart';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter/services.dart';
import 'package:flutter/physics.dart';
import 'package:go_router/go_router.dart';
import '../providers/chat_provider.dart';
import 'apple_pressable.dart';
import '../core/localization/app_localizations.dart';
import '../widgets/global_search_modal.dart';

class AppShell extends ConsumerStatefulWidget {
  final Widget child;
  const AppShell({super.key, required this.child});

  @override
  ConsumerState<AppShell> createState() => _AppShellState();
}

class _AppShellState extends ConsumerState<AppShell> {
  final ValueNotifier<bool> _isCompactNotifier = ValueNotifier<bool>(false);
  BuildContext? _lastScrollContext;
  String? _lastLoc;

  // The shell's own GoRouterState keeps the tab's location even after
  // context.push() opens a detail page on top, so the dock used to stay up
  // and cover sticky Buy/Enroll bars. Read the top-most route instead and
  // rebuild whenever the router changes.
  GoRouterDelegate? _delegate;

  void _onRouteChanged() {
    if (mounted) setState(() {});
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final d = GoRouter.of(context).routerDelegate;
    if (!identical(d, _delegate)) {
      _delegate?.removeListener(_onRouteChanged);
      _delegate = d..addListener(_onRouteChanged);
    }
  }

  void _scrollActiveTabToTop() {
    final ctx = _lastScrollContext;
    if (ctx == null || !ctx.mounted) return;
    final position = Scrollable.maybeOf(ctx)?.position;
    if (position == null || position.pixels <= 0) return;
    position.animateTo(0,
        duration: const Duration(milliseconds: 450),
        curve: Curves.easeOutCubic);
    _isCompactNotifier.value = false;
  }

  @override
  void dispose() {
    _delegate?.removeListener(_onRouteChanged);
    _isCompactNotifier.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final loc = ref.watch(appLocalizationsProvider);
    final matchedLoc = GoRouter.of(context).state.matchedLocation;
    final isDark = Theme.of(context).brightness == Brightness.dark;

    // Active tab index matching
    int selectedIdx = 0;
    if (matchedLoc.startsWith('/test-series')) {
      selectedIdx = 1;
    } else if (matchedLoc.startsWith('/chat')) {
      selectedIdx = 2;
    } else if (matchedLoc.startsWith('/explore') ||
        matchedLoc.startsWith('/current-affairs')) {
      selectedIdx = 3;
    } else {
      selectedIdx = 0;
    }

    // Every tab opens with the full dock; a collapsed dock must not carry over.
    if (_lastLoc != matchedLoc) {
      _lastLoc = matchedLoc;
      _lastScrollContext = null;
      if (_isCompactNotifier.value) {
        WidgetsBinding.instance
            .addPostFrameCallback((_) => _isCompactNotifier.value = false);
      }
    }
    // Chat jumps to its newest message on open; that is not the user scrolling,
    // so the dock stays full there (like Messages on iOS).
    final allowCompact = !matchedLoc.startsWith('/chat');

    // Bottom nav shows only on the tab roots. Every pushed screen (details, lists opened
    // from Home/Explore, articles, downloads) gets the full height and its own back button.
    const tabRoots = {'/', '/test-series', '/chat', '/explore'};
    final hideBottomNav = !tabRoots.contains(matchedLoc);

    if (hideBottomNav) {
      return Scaffold(
        body: RepaintBoundary(
          child: widget.child,
        ),
      );
    }

    final viewInsetsBottom = MediaQuery.of(context).viewInsets.bottom;
    final isKeyboardOpen = viewInsetsBottom > 0;

    return Scaffold(
      extendBody: true,
      body: NotificationListener<ScrollNotification>(
        onNotification: (notification) {
          if (notification.depth == 0 &&
              notification.metrics.axis == Axis.vertical) {
            _lastScrollContext = notification.context;
          }
          if (allowCompact &&
              notification is ScrollUpdateNotification &&
              notification.depth == 0) {
            final delta = notification.scrollDelta ?? 0;
            if (delta > 3 &&
                !_isCompactNotifier.value &&
                notification.metrics.pixels > 30) {
              _isCompactNotifier.value = true;
            } else if (delta < -3 && _isCompactNotifier.value) {
              _isCompactNotifier.value = false;
            } else if (notification.metrics.pixels <= 10 &&
                _isCompactNotifier.value) {
              _isCompactNotifier.value = false;
            }
          }
          return false;
        },
        child: Stack(
          children: [
            // RepaintBoundary isolates child page from dock rebuilds & repaint flashes
            Positioned.fill(
              child: RepaintBoundary(
                child: widget.child,
              ),
            ),
            if (!isKeyboardOpen)
              Positioned(
                left: 0,
                right: 0,
                bottom: 8,
                child: SafeArea(
                  top: false,
                  child: Center(
                    child: RepaintBoundary(
                      child: ValueListenableBuilder<bool>(
                        valueListenable: _isCompactNotifier,
                        builder: (context, isCompact, _) {
                          return _LiquidGlassDock(
                            selectedIdx: selectedIdx,
                            chatUnread: ref
                                    .watch(chatUnreadCountProvider)
                                    .valueOrNull ??
                                0,
                            onReselect: _scrollActiveTabToTop,
                            onExpand: () => _isCompactNotifier.value = false,
                            isDark: isDark,
                            isCompact: isCompact,
                            loc: loc,
                          );
                        },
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
}

/// iOS 26-style dock: a glass tab group plus a separate round search button.
/// While scrolling down (isCompact) the group shrinks to just the active tab;
/// tapping it (or scrolling up) brings all tabs back.
class _LiquidGlassDock extends StatelessWidget {
  final int selectedIdx;
  final bool isDark;
  final bool isCompact;
  final AppLocalizations loc;
  final int chatUnread;
  final VoidCallback onReselect;
  final VoidCallback onExpand;

  const _LiquidGlassDock({
    required this.selectedIdx,
    required this.chatUnread,
    required this.onReselect,
    required this.onExpand,
    required this.isDark,
    required this.isCompact,
    required this.loc,
  });

  static const _gap = 10.0;
  static const _collapsedWidth = 116.0;

  @override
  Widget build(BuildContext context) {
    final systemTextStyle = AppTheme.fontApple(
        fontSize: AppFontSize.caption,
        fontWeight: FontWeight.w600,
        letterSpacing: -0.15,
        height: 1.15,
        color: Colors.white);
    final height = isCompact ? 54.0 : 62.0;

    return LayoutBuilder(builder: (context, constraints) {
      final total = (constraints.maxWidth - 32).clamp(0.0, 460.0);
      final groupWidth = isCompact ? _collapsedWidth : total - height - _gap;
      return SizedBox(
        width: total,
        height: height,
        child: DefaultTextStyle(
          style: systemTextStyle,
          child: Row(
            children: [
              AnimatedContainer(
                duration: _springDuration,
                curve: _spring,
                width: groupWidth,
                height: height,
                child: _glass(
                  radius: height / 2,
                  child: AnimatedSwitcher(
                    duration: const Duration(milliseconds: 320),
                    switchInCurve: _spring,
                    switchOutCurve: Curves.easeOut,
                    transitionBuilder: (child, anim) => FadeTransition(
                      opacity: anim,
                      child: ScaleTransition(
                          scale: Tween(begin: 0.92, end: 1.0).animate(anim),
                          child: child),
                    ),
                    child:
                        isCompact ? _collapsedTab(context) : _allTabs(context),
                  ),
                ),
              ),
              const Spacer(),
              _searchButton(context, height),
            ],
          ),
        ),
      );
    });
  }

  Widget _glass({required double radius, required Widget child}) {
    final borderRadius = BorderRadius.circular(radius);
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: borderRadius,
        boxShadow: [
          // Single soft lift, kept light to match the flat Style A cards.
          BoxShadow(
            color: isDark
                ? Colors.black.withValues(alpha: 0.45)
                : const Color(0xFF0F172A).withValues(alpha: 0.12),
            blurRadius: 28,
            offset: const Offset(0, 10),
          ),
          BoxShadow(
            color: isDark
                ? Colors.black.withValues(alpha: 0.25)
                : const Color(0xFF0F172A).withValues(alpha: 0.06),
            blurRadius: 4,
            offset: const Offset(0, 1),
          ),
        ],
      ),
      child: ClipRRect(
        borderRadius: borderRadius,
        child: BackdropFilter(
          filter: ui.ImageFilter.blur(sigmaX: 24, sigmaY: 24),
          child: DecoratedBox(
            decoration: BoxDecoration(
              borderRadius: borderRadius,
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: isDark
                    ? [
                        const Color(0xFF293548).withValues(alpha: 0.78),
                        const Color(0xFF111827).withValues(alpha: 0.90)
                      ]
                    // Mostly opaque in light mode so the dock stays readable over white cards.
                    : [
                        Colors.white.withValues(alpha: 0.94),
                        const Color(0xFFF8FAFC).withValues(alpha: 0.90)
                      ],
              ),
              border: Border.all(
                color: isDark
                    ? Colors.white.withValues(alpha: 0.14)
                    : const Color(0xFF0F172A).withValues(alpha: 0.08),
                width: 0.8,
              ),
            ),
            child: child,
          ),
        ),
      ),
    );
  }

  List<_DockTab> get _tabs => [
        (
          icon: Icons.home_outlined,
          activeIcon: Icons.home_rounded,
          label: loc.tr('home'),
          route: '/',
          badge: 0
        ),
        (
          icon: Icons.assignment_outlined,
          activeIcon: Icons.assignment_rounded,
          label: 'Tests',
          route: '/test-series',
          badge: 0
        ),
        (
          icon: Icons.chat_bubble_outline_rounded,
          activeIcon: Icons.chat_bubble_rounded,
          label: 'Mentorship',
          route: '/chat',
          badge: chatUnread
        ),
        (
          icon: Icons.explore_outlined,
          activeIcon: Icons.explore_rounded,
          label: 'Explore',
          route: '/explore',
          badge: 0
        ),
      ];

  Widget _collapsedTab(BuildContext context) {
    final t = _tabs[selectedIdx.clamp(0, 3)];
    return _NavItem(
      key: const ValueKey('collapsed'),
      width: _collapsedWidth,
      icon: t.icon,
      activeIcon: t.activeIcon,
      label: t.label,
      badge: t.badge,
      isSelected: true,
      isCompact: true,
      onTap: onExpand,
    );
  }

  Widget _allTabs(BuildContext context) {
    return _TabGroup(
      key: const ValueKey('expanded'),
      tabs: _tabs,
      selectedIdx: selectedIdx,
      isDark: isDark,
      onReselect: onReselect,
    );
  }

  Widget _searchButton(BuildContext context, double size) {
    final color = isDark ? const Color(0xFFFFFFFF) : const Color(0xFF0F172A);
    return AnimatedContainer(
      duration: _springDuration,
      curve: _spring,
      width: size,
      height: size,
      child: _glass(
        radius: size / 2,
        child: Semantics(
          button: true,
          label: 'Search',
          child: ApplePressable(
            scaleDown: 0.86,
            onTap: () {
              HapticFeedback.selectionClick();
              GlobalSearchModal.show(context);
            },
            child: Center(
                child: Icon(Icons.search_rounded, size: 22, color: color)),
          ),
        ),
      ),
    );
  }
}

const _springDuration = Duration(milliseconds: 600);
const _spring = _SpringCurve();
final _lensSpring =
    SpringDescription.withDampingRatio(mass: 1, stiffness: 260, ratio: 0.72);

/// iOS-like spring as a Curve: fast start, soft settle, a touch of overshoot.
class _SpringCurve extends Curve {
  const _SpringCurve();

  @override
  double transformInternal(double t) {
    final sim = SpringSimulation(
      SpringDescription.withDampingRatio(mass: 1, stiffness: 170, ratio: 0.74),
      0,
      1,
      0,
    );
    return sim.x(t * 0.6);
  }
}

typedef _DockTab = ({
  IconData icon,
  IconData activeIcon,
  String label,
  String route,
  int badge
});

/// The 4-tab glass group. The selection lens moves on a spring and can be
/// dragged across tabs (it grows slightly while held, like Liquid Glass).
class _TabGroup extends StatefulWidget {
  final List<_DockTab> tabs;
  final int selectedIdx;
  final bool isDark;
  final VoidCallback onReselect;

  const _TabGroup({
    super.key,
    required this.tabs,
    required this.selectedIdx,
    required this.isDark,
    required this.onReselect,
  });

  @override
  State<_TabGroup> createState() => _TabGroupState();
}

class _TabGroupState extends State<_TabGroup>
    with SingleTickerProviderStateMixin {
  late final AnimationController _lens = AnimationController.unbounded(
      vsync: this, value: widget.selectedIdx.toDouble());
  bool _dragging = false;
  int _hoverIdx = -1;

  int get _last => widget.tabs.length - 1;

  void _springTo(double target, {double velocity = 0}) {
    _lens.animateWith(
        SpringSimulation(_lensSpring, _lens.value, target, velocity));
  }

  @override
  void didUpdateWidget(covariant _TabGroup old) {
    super.didUpdateWidget(old);
    if (!_dragging && old.selectedIdx != widget.selectedIdx) {
      _springTo(widget.selectedIdx.toDouble());
    }
  }

  @override
  void dispose() {
    _lens.dispose();
    super.dispose();
  }

  void _select(int i) {
    if (i == widget.selectedIdx) {
      widget.onReselect();
    } else {
      context.go(widget.tabs[i].route);
    }
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(builder: (context, constraints) {
      // Equal slots (like the iOS tab bar) so the lens keeps one shape on
      // every tab; long labels shrink to fit via FittedBox.
      final widths = [
        for (var i = 0; i < widget.tabs.length; i++)
          constraints.maxWidth / widget.tabs.length
      ];
      final lefts = <double>[0];
      for (var i = 0; i < widths.length - 1; i++) {
        lefts.add(lefts[i] + widths[i]);
      }
      final itemWidth = constraints.maxWidth / widget.tabs.length;
      // Fractional lens position -> left edge and width, blending neighbours.
      double lerpAt(List<double> v, double pos) {
        final i = pos.floor().clamp(0, _last);
        final j = pos.ceil().clamp(0, _last);
        return v[i] + (v[j] - v[i]) * (pos - i);
      }

      double toIndex(double dx) {
        for (var i = 0; i < widths.length; i++) {
          final mid = lefts[i] + widths[i] / 2;
          if (dx < mid) {
            if (i == 0) return 0;
            final prevMid = lefts[i - 1] + widths[i - 1] / 2;
            return (i - 1) + (dx - prevMid) / (mid - prevMid);
          }
        }
        return _last.toDouble();
      }

      return GestureDetector(
        behavior: HitTestBehavior.translucent,
        onHorizontalDragStart: (d) {
          setState(() => _dragging = true);
          _lens.stop();
          _lens.value = toIndex(d.localPosition.dx);
          _hoverIdx = _lens.value.round();
          HapticFeedback.lightImpact();
        },
        onHorizontalDragUpdate: (d) {
          _lens.value = toIndex(d.localPosition.dx);
          final idx = _lens.value.round();
          if (idx != _hoverIdx) {
            _hoverIdx = idx;
            HapticFeedback.selectionClick();
          }
        },
        onHorizontalDragEnd: (d) {
          final target = _lens.value.round();
          setState(() => _dragging = false);
          _springTo(target.toDouble(),
              velocity: d.primaryVelocity == null
                  ? 0
                  : d.primaryVelocity! / itemWidth);
          if (target != widget.selectedIdx) {
            context.go(widget.tabs[target].route);
          }
        },
        child: AnimatedBuilder(
          animation: _lens,
          builder: (context, _) {
            final pos = _lens.value;
            final liveIdx = _dragging ? pos.round() : widget.selectedIdx;
            // Lens stretches a little in the direction of travel, then relaxes.
            final stretch = 1 + ((pos - pos.roundToDouble()).abs() * 0.18);
            return Stack(
              children: [
                Positioned(
                  left: lerpAt(lefts, pos),
                  top: 5,
                  bottom: 5,
                  width: lerpAt(widths, pos),
                  child: AnimatedScale(
                    scale: _dragging ? 1.1 : 1.0,
                    duration: const Duration(milliseconds: 260),
                    curve: _spring,
                    child: Transform.scale(
                      scaleX: stretch,
                      child: Container(
                        margin: const EdgeInsets.symmetric(horizontal: AppSpacing.xs),
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(AppRadius.pill),
                          color: widget.isDark
                              ? Colors.white
                                  .withValues(alpha: _dragging ? 0.22 : 0.15)
                              : AppTheme.primaryBlue
                                  .withValues(alpha: _dragging ? 0.16 : 0.10),
                        ),
                      ),
                    ),
                  ),
                ),
                Row(
                  children: [
                    for (var i = 0; i < widget.tabs.length; i++)
                      _NavItem(
                        width: widths[i],
                        icon: widget.tabs[i].icon,
                        activeIcon: widget.tabs[i].activeIcon,
                        label: widget.tabs[i].label,
                        badge: widget.tabs[i].badge,
                        isSelected: liveIdx == i,
                        isCompact: false,
                        onTap: () => _select(i),
                      ),
                  ],
                ),
              ],
            );
          },
        ),
      );
    });
  }
}

class _NavItem extends StatelessWidget {
  final double width;
  final IconData icon;
  final IconData activeIcon;
  final String label;
  final bool isSelected;
  final bool isCompact;
  final VoidCallback onTap;
  final int badge;

  const _NavItem({
    super.key,
    this.badge = 0,
    required this.width,
    required this.icon,
    required this.activeIcon,
    required this.label,
    required this.isSelected,
    required this.isCompact,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    // Unified high-contrast text & icon colors tailored for light and dark crystal backgrounds
    final activeColor =
        isDark ? const Color(0xFFFFFFFF) : AppTheme.primaryBlue;
    // Dark theme: white text and icons (unselected slightly softer) for a clean glass look.
    final unselectedColor =
        isDark ? Colors.white.withValues(alpha: 0.70) : const Color(0xFF64748B);
    final textColor = isSelected ? activeColor : unselectedColor;

    return SizedBox(
      width: width,
      child: ApplePressable(
        // iOS tab feel: icon dips on press, selection tick on release.
        scaleDown: 0.86,
        onTap: () {
          HapticFeedback.selectionClick();
          onTap();
        },
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            AnimatedScale(
              duration: const Duration(milliseconds: 250),
              curve: Curves.easeOutCubic,
              scale: isCompact ? 0.95 : 1.0,
              child: Badge(
                isLabelVisible: badge > 0,
                label: Text(badge > 9 ? '9+' : '$badge',
                    style: const TextStyle(
                        fontSize: AppFontSize.caption, fontWeight: FontWeight.w700)),
                backgroundColor: const Color(0xFFDC2626),
                largeSize: 20,
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.xs),
                offset: const Offset(8, -4),
                child: Icon(
                  isSelected ? activeIcon : icon,
                  size: isCompact ? 19.5 : 21,
                  color: textColor,
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.xs),
            AnimatedDefaultTextStyle(
              duration: const Duration(milliseconds: 250),
              curve: Curves.easeOutCubic,
              style: DefaultTextStyle.of(context).style.copyWith(
                    color: textColor,
                    fontSize: isCompact ? AppFontSize.caption : AppFontSize.caption,
                    fontWeight: FontWeight.w600,
                    letterSpacing: -0.15,
                  ),
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
