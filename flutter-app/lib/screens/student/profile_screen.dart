import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/services/storage_service.dart';
import '../../core/theme/app_theme.dart';
import '../../providers/auth_provider.dart';
import '../../widgets/top_header_actions.dart';

class StudentProfileScreen extends ConsumerWidget {
  const StudentProfileScreen({super.key});

  void _showEditProfileModal(BuildContext context, WidgetRef ref, StorageService storage) {
    final nameCtrl = TextEditingController(text: storage.getUserName() ?? '');
    final mobileCtrl = TextEditingController(text: storage.getUserMobile() ?? '');
    String selectedExam = storage.getTargetExam() ?? 'BPSC';
    final examsList = ['BPSC', 'BSSC', 'UPSC', 'Bihar Daroga', 'STET', 'SSC', 'Banking', 'Other'];
    // Keep an exam set on the website (e.g. a batch name) instead of silently replacing it
    if (!examsList.contains(selectedExam)) examsList.insert(0, selectedExam);

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Consumer(
        builder: (ctx, ref, _) {
          final isDark = Theme.of(ctx).brightness == Brightness.dark;
          return Padding(
            padding: EdgeInsets.only(
              bottom: MediaQuery.of(ctx).viewInsets.bottom,
            ),
            child: Container(
              padding: const EdgeInsets.all(AppSpacing.xl),
              decoration: BoxDecoration(
                color: AppTheme.cardBgOf(ctx),
                borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
              ),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Center(
                      child: Container(
                        width: 36,
                        height: 4,
                        decoration: BoxDecoration(
                          color: Colors.grey.shade400,
                          borderRadius: BorderRadius.circular(4),
                        ),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.lg),
                    Row(
                      children: [
                        Icon(Icons.edit_note_rounded, color: AppTheme.primaryOf(context), size: 24),
                        const SizedBox(width: AppSpacing.md),
                        Text(
                          'Edit Profile Details',
                          style: AppText.headerTitle.copyWith(),
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    const Text(
                      'Update your profile information and target exam settings.',
                      style: TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted),
                    ),
                    const SizedBox(height: 20),

                    // Full Name
                    TextFormField(
                      controller: nameCtrl,
                      style: TextStyle(fontSize: AppFontSize.body, color: AppTheme.textPrimaryOf(ctx)),
                      decoration: InputDecoration(
                        labelText: 'Full Name',
                        prefixIcon: Icon(Icons.person_outline_rounded, size: 20, color: AppTheme.primaryOf(context)),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
                        filled: true,
                        fillColor: isDark ? const Color(0xFF1E293B) : const Color(0xFFF8FAFC),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.lg),

                    // Phone / Mobile
                    TextFormField(
                      controller: mobileCtrl,
                      keyboardType: TextInputType.phone,
                      style: TextStyle(fontSize: AppFontSize.body, color: AppTheme.textPrimaryOf(ctx)),
                      decoration: InputDecoration(
                        labelText: 'Mobile Number',
                        prefixIcon: Icon(Icons.phone_outlined, size: 20, color: AppTheme.primaryOf(context)),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
                        filled: true,
                        fillColor: isDark ? const Color(0xFF1E293B) : const Color(0xFFF8FAFC),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.lg),

                    // Target Exam Dropdown
                    DropdownButtonFormField<String>(
                      initialValue: selectedExam,
                      style: TextStyle(fontSize: AppFontSize.body, color: AppTheme.textPrimaryOf(ctx)),
                      dropdownColor: AppTheme.cardBgOf(ctx),
                      decoration: InputDecoration(
                        labelText: 'Target Exam',
                        prefixIcon: Icon(Icons.school_outlined, size: 20, color: AppTheme.primaryOf(context)),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
                        filled: true,
                        fillColor: isDark ? const Color(0xFF1E293B) : const Color(0xFFF8FAFC),
                      ),
                      items: examsList.map((e) => DropdownMenuItem(value: e, child: Text(e))).toList(),
                      onChanged: (val) {
                        if (val != null) selectedExam = val;
                      },
                    ),
                    const SizedBox(height: AppSpacing.xl),

                    // Save CTA Button
                    SizedBox(
                      width: double.infinity,
                      height: AppSpacing.xxxl,
                      child: ElevatedButton.icon(
                        onPressed: () async {
                          final newName = nameCtrl.text.trim();
                          if (newName.isEmpty) return;

                          final error = await ref.read(authStateProvider.notifier).updateProfile(
                            name: newName,
                            mobile: mobileCtrl.text.trim(),
                            targetExam: selectedExam,
                          );

                          if (!ctx.mounted) return;
                          if (error == null) Navigator.of(ctx).pop();
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(
                              content: Text(error ?? 'Profile saved. It will show on the website too.'),
                              backgroundColor: error == null ? Colors.green : AppTheme.error,
                              duration: const Duration(seconds: 3),
                            ),
                          );
                        },
                        icon: const Icon(Icons.check_circle_rounded, size: 18),
                        label: Text('Save Profile Details', style: AppText.cardTitle.copyWith()),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppTheme.primaryBlue,
                          foregroundColor: Colors.white,
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
                        ),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final storage = ref.watch(storageServiceProvider);
    final authState = ref.watch(authStateProvider);
    final userName = authState.userName ?? storage.getUserName() ?? 'Aspirant';
    final userEmail = storage.getUserEmail() ?? 'student@finalattempt.com';
    final userRole = storage.getUserRole() ?? 'student';
    final userMobile = authState.userMobile ?? storage.getUserMobile() ?? 'Not updated';
    final targetExam = authState.targetExam ?? storage.getTargetExam() ?? 'BPSC';

    final cardBg = AppTheme.cardBgOf(context);
    final borderCol = AppTheme.borderOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Scaffold(
      backgroundColor: AppTheme.bgOf(context),
      appBar: AppBar(
        backgroundColor: cardBg,
        elevation: 0.5,
        scrolledUnderElevation: 0.5,
        title: Text(
          'Student Profile',
          style: TextStyle(color: textPrimary, fontSize: AppFontSize.title, fontWeight: FontWeight.bold),
        ),
        leading: IconButton(
          icon: Icon(Icons.arrow_back_ios_new, size: 18, color: textPrimary),
          onPressed: () {
            if (Navigator.of(context).canPop()) {
              context.pop();
            } else {
              context.go('/');
            }
          },
        ),
        actions: const [
          TopHeaderActions(compact: true),
          SizedBox(width: AppSpacing.sm),
        ],
      ),
      body: Stack(
        children: [
          Positioned(
            top: -60,
            right: -60,
            child: Container(
              width: 220,
              height: 220,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: isDark ? const Color(0xFF1E293B) : const Color(0xFFE8F1FF),
              ),
            ),
          ),
          SingleChildScrollView(
            physics: const BouncingScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.lg, AppSpacing.lg, AppSpacing.xl),
            child: Column(
              children: [
                // Profile Avatar & Header Card
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(AppSpacing.lg),
                  decoration: BoxDecoration(
                    color: cardBg,
                    borderRadius: BorderRadius.circular(AppRadius.sheet),
                    border: Border.all(color: borderCol),
                  ),
                  child: Column(
                    children: [
                      _ProfileAvatar(name: userName, url: authState.avatarUrl),
                      const SizedBox(height: AppSpacing.lg),
                      Text(
                        userName,
                        style: AppText.title.copyWith(
                          color: textPrimary,
                        ),
                      ),
                      const SizedBox(height: AppSpacing.xs),
                      Text(
                        userEmail,
                        style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted),
                      ),
                      const SizedBox(height: AppSpacing.md),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.xs),
                            decoration: BoxDecoration(
                              color: AppTheme.primaryOf(context).withValues(alpha: 0.1),
                              borderRadius: BorderRadius.circular(AppRadius.sheet),
                              border: Border.all(color: AppTheme.primaryOf(context).withValues(alpha: 0.2)),
                            ),
                            child: Text(
                              userRole.toUpperCase(),
                              style: TextStyle(
                                fontSize: AppFontSize.caption,
                                fontWeight: FontWeight.bold,
                                color: AppTheme.primaryOf(context),
                                letterSpacing: 0.5,
                              ),
                            ),
                          ),
                          const SizedBox(width: AppSpacing.sm),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.xs),
                            decoration: BoxDecoration(
                              color: const Color(0xFF10B981).withValues(alpha: 0.1),
                              borderRadius: BorderRadius.circular(AppRadius.sheet),
                              border: Border.all(color: const Color(0xFF10B981).withValues(alpha: 0.2)),
                            ),
                            child: Text(
                              'TARGET: $targetExam',
                              style: const TextStyle(
                                fontSize: AppFontSize.caption,
                                fontWeight: FontWeight.bold,
                                color: Color(0xFF10B981),
                                letterSpacing: 0.5,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),

                const SizedBox(height: 20),

                // Edit Profile CTA Tile
                InkWell(
                  onTap: () => _showEditProfileModal(context, ref, storage),
                  borderRadius: BorderRadius.circular(AppRadius.card),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.lg),
                    decoration: BoxDecoration(
                      color: AppTheme.primaryOf(context).withValues(alpha: 0.08),
                      borderRadius: BorderRadius.circular(AppRadius.card),
                      border: Border.all(color: AppTheme.primaryOf(context).withValues(alpha: 0.25)),
                    ),
                    child: Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(AppSpacing.sm),
                          decoration: const BoxDecoration(
                            color: AppTheme.primaryBlue,
                            shape: BoxShape.circle,
                          ),
                          child: const Icon(Icons.edit_outlined, color: Colors.white, size: 18),
                        ),
                        const SizedBox(width: AppSpacing.lg),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Edit Profile Details',
                                style: AppText.cardTitle.copyWith(
                                  color: AppTheme.primaryOf(context),
                                ),
                              ),
                              const SizedBox(height: AppSpacing.xs),
                              const Text(
                                'Update full name, phone number & target exam',
                                style: TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted),
                              ),
                            ],
                          ),
                        ),
                        Icon(Icons.arrow_forward_ios_rounded, size: 14, color: AppTheme.primaryOf(context)),
                      ],
                    ),
                  ),
                ),

                const SizedBox(height: AppSpacing.md),

                // Installments & receipts
                InkWell(
                  onTap: () => context.push('/student/payments'),
                  borderRadius: BorderRadius.circular(AppRadius.card),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.lg),
                    decoration: BoxDecoration(
                      color: cardBg,
                      borderRadius: BorderRadius.circular(AppRadius.card),
                      border: Border.all(color: borderCol),
                    ),
                    child: Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(AppSpacing.sm),
                          decoration: BoxDecoration(
                            color: const Color(0xFF10B981).withValues(alpha: 0.15),
                            shape: BoxShape.circle,
                          ),
                          child: const Icon(Icons.receipt_long_outlined, color: Color(0xFF10B981), size: 18),
                        ),
                        const SizedBox(width: AppSpacing.lg),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('Payments & Receipts',
                                  style: AppText.cardTitle.copyWith(color: textPrimary)),
                              const SizedBox(height: AppSpacing.xs),
                              const Text(
                                'Installments, pay next due amount, download receipts',
                                style: TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted),
                              ),
                            ],
                          ),
                        ),
                        const Icon(Icons.arrow_forward_ios_rounded, size: 14, color: AppTheme.textMuted),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: AppSpacing.md),

                // Student ID card
                InkWell(
                  onTap: () => context.push('/student/id-card'),
                  borderRadius: BorderRadius.circular(AppRadius.card),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.lg),
                    decoration: BoxDecoration(
                      color: cardBg,
                      borderRadius: BorderRadius.circular(AppRadius.card),
                      border: Border.all(color: borderCol),
                    ),
                    child: Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(AppSpacing.sm),
                          decoration: BoxDecoration(
                            color: AppTheme.accentGold.withValues(alpha: 0.15),
                            shape: BoxShape.circle,
                          ),
                          child: const Icon(Icons.badge_outlined, color: AppTheme.accentGold, size: 18),
                        ),
                        const SizedBox(width: AppSpacing.lg),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('My Student ID Card',
                                  style: AppText.cardTitle.copyWith(color: textPrimary)),
                              const SizedBox(height: AppSpacing.xs),
                              const Text(
                                'Roll number, QR verification and your enrolled programs',
                                style: TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted),
                              ),
                            ],
                          ),
                        ),
                        const Icon(Icons.arrow_forward_ios_rounded, size: 14, color: AppTheme.textMuted),
                      ],
                    ),
                  ),
                ),

                const SizedBox(height: 20),

                // Account Information Section
                Align(
                  alignment: Alignment.centerLeft,
                  child: Text(
                    'Account Information',
                    style: AppText.sectionTitle.copyWith(
                      color: textPrimary,
                    ),
                  ),
                ),
                const SizedBox(height: AppSpacing.md),

                // One grouped card instead of six separate ones. Internal IDs stay out of the student view.
                Container(
                  decoration: BoxDecoration(
                    color: AppTheme.cardBgOf(context),
                    borderRadius: BorderRadius.circular(AppRadius.lg),
                    border: Border.all(color: AppTheme.borderOf(context)),
                  ),
                  child: Column(
                    children: [
                      _ProfileDetailCard(icon: Icons.person_outline_rounded, label: 'Full Name', value: userName),
                      Divider(height: 1, indent: 56, color: AppTheme.borderOf(context)),
                      _ProfileDetailCard(icon: Icons.email_outlined, label: 'Email Address', value: userEmail),
                      Divider(height: 1, indent: 56, color: AppTheme.borderOf(context)),
                      _ProfileDetailCard(icon: Icons.phone_outlined, label: 'Mobile Number', value: userMobile),
                      Divider(height: 1, indent: 56, color: AppTheme.borderOf(context)),
                      _ProfileDetailCard(icon: Icons.school_outlined, label: 'Target Exam', value: targetExam),
                    ],
                  ),
                ),

                const SizedBox(height: AppSpacing.xl),

                // Sign Out Button
                SizedBox(
                  width: double.infinity,
                  height: AppSpacing.xxxl,
                  child: OutlinedButton.icon(
                    onPressed: () async {
                      await ref.read(authStateProvider.notifier).logout();
                      if (context.mounted) {
                        context.go('/');
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('Logged out successfully')),
                        );
                      }
                    },
                    icon: const Icon(Icons.logout_rounded, color: Colors.red, size: 18),
                    label: const Text(
                      'Sign Out of Account',
                      style: TextStyle(color: Colors.red, fontSize: AppFontSize.body, fontWeight: FontWeight.bold),
                    ),
                    style: OutlinedButton.styleFrom(
                      side: BorderSide(color: Colors.red.shade300),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.card)),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _ProfileDetailCard extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;

  const _ProfileDetailCard({
    required this.icon,
    required this.label,
    required this.value,
  });

  @override
  Widget build(BuildContext context) {
    final textPrimary = AppTheme.textPrimaryOf(context);

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.md),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(AppSpacing.sm),
            decoration: BoxDecoration(
              color: AppTheme.primaryOf(context).withValues(alpha: 0.08),
              borderRadius: BorderRadius.circular(AppRadius.md),
            ),
            child: Icon(icon, size: 18, color: AppTheme.primaryOf(context)),
          ),
          const SizedBox(width: AppSpacing.lg),
          Expanded(
            child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label,
                style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted, fontWeight: FontWeight.w500),
              ),
              const SizedBox(height: AppSpacing.xs),
              Text(
                value,
                style: TextStyle(
                  fontSize: AppFontSize.body,
                  fontWeight: FontWeight.bold,
                  color: textPrimary,
                ),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ),
          ),
        ],
      ),
    );
  }
}



/// Profile photo with a camera button. The photo is saved on the server,
/// so it also shows on the website and on the student ID card.
class _ProfileAvatar extends ConsumerStatefulWidget {
  const _ProfileAvatar({required this.name, required this.url});
  final String name;
  final String? url;

  @override
  ConsumerState<_ProfileAvatar> createState() => _ProfileAvatarState();
}

class _ProfileAvatarState extends ConsumerState<_ProfileAvatar> {
  bool _uploading = false;

  static String _absolute(String url) =>
      url.startsWith('/') ? 'https://finalattemptias.com$url' : url;

  Future<void> _pick() async {
    final result = await FilePicker.pickFiles(
      type: FileType.custom,
      allowedExtensions: const ['jpg', 'jpeg', 'png', 'webp'],
      withData: true,
    );
    if (result == null || result.files.isEmpty) return;
    final file = result.files.first;
    final bytes = file.bytes;
    if (bytes == null) return;
    if (bytes.length > 5 * 1024 * 1024) {
      _toast('Please choose a photo under 5 MB.', ok: false);
      return;
    }
    setState(() => _uploading = true);
    final error = await ref.read(authStateProvider.notifier).uploadAvatar(bytes, file.name);
    if (!mounted) return;
    setState(() => _uploading = false);
    _toast(error ?? 'Profile photo updated.', ok: error == null);
  }

  void _toast(String msg, {required bool ok}) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(msg),
      backgroundColor: ok ? Colors.green : AppTheme.error,
    ));
  }

  @override
  Widget build(BuildContext context) {
    final initial = widget.name.isNotEmpty ? widget.name[0].toUpperCase() : 'U';
    final url = widget.url;
    final fallback = Center(
      child: Text(initial,
          style: const TextStyle(fontSize: AppFontSize.display, fontWeight: FontWeight.w900, color: Colors.white)),
    );
    return Semantics(
      button: true,
      label: 'Change profile photo',
      child: GestureDetector(
        onTap: _uploading ? null : _pick,
        child: SizedBox(
          width: 96,
          height: 96,
          child: Stack(
            children: [
              ClipOval(
                child: Container(
                  width: 92,
                  height: 92,
                  color: AppTheme.primaryBlue,
                  child: (url == null || url.isEmpty)
                      ? fallback
                      : Image.network(
                          _absolute(url),
                          fit: BoxFit.cover,
                          width: 92,
                          height: 92,
                          errorBuilder: (_, __, ___) => fallback,
                        ),
                ),
              ),
              if (_uploading)
                ClipOval(
                  child: Container(
                    width: 92,
                    height: 92,
                    color: Colors.black45,
                    alignment: Alignment.center,
                    child: const SizedBox(
                      width: 28,
                      height: 28,
                      child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white),
                    ),
                  ),
                ),
              Positioned(
                right: 0,
                bottom: 0,
                child: Container(
                  width: AppSpacing.xxl,
                  height: AppSpacing.xxl,
                  decoration: BoxDecoration(
                    color: AppTheme.accentGold,
                    shape: BoxShape.circle,
                    border: Border.all(color: AppTheme.cardBgOf(context), width: AppSpacing.xs),
                  ),
                  child: const Icon(Icons.photo_camera_rounded, size: 15, color: Colors.white),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
