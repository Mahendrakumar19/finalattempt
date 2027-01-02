import 'dart:io';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:file_picker/file_picker.dart';
import 'package:url_launcher/url_launcher_string.dart';
import 'package:cached_network_image/cached_network_image.dart';
import '../../providers/auth_provider.dart';
import '../../providers/chat_provider.dart';
import '../../core/services/chat_service.dart';
import '../../core/theme/app_theme.dart';

class ChatScreen extends ConsumerStatefulWidget {
  const ChatScreen({super.key});

  @override
  ConsumerState<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends ConsumerState<ChatScreen> {
  final TextEditingController _inputController = TextEditingController();
  final ScrollController _scrollController = ScrollController();
  String? _editingMsgId;
  bool _isUploading = false;

  late final ProviderContainer _container =
      ProviderScope.containerOf(context, listen: false);

  @override
  void initState() {
    super.initState();
    // Opening chat clears the Mentorship badge on the dock.
    WidgetsBinding.instance
        .addPostFrameCallback((_) => markChatSeen(_container));
    // Send button lights up only when there is something to send.
    _inputController.addListener(() {
      final has = _inputController.text.trim().isNotEmpty;
      if (has != _hasText) setState(() => _hasText = has);
    });
  }

  bool _hasText = false;
  bool _didInitialScroll = false;

  /// Open on the newest message. Runs after layout, then once more in case
  /// fonts or images changed the list height.
  void _jumpToLatest() {
    void jump() {
      if (_scrollController.hasClients) {
        _scrollController.jumpTo(_scrollController.position.maxScrollExtent);
      }
    }
    WidgetsBinding.instance.addPostFrameCallback((_) {
      jump();
      Future.delayed(const Duration(milliseconds: 350), jump);
    });
  }

  @override
  void dispose() {
    // Replies read while here should not show as unread after leaving.
    markChatSeen(_container);
    _inputController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  void _scrollToBottom() {
    if (_scrollController.hasClients) {
      _scrollController.animateTo(
        _scrollController.position.maxScrollExtent,
        duration: const Duration(milliseconds: 250),
        curve: Curves.easeOut,
      );
    }
  }

  Future<void> _pickAndSendFile() async {
    try {
      final result = await FilePicker.pickFiles(
        type: FileType.custom,
        allowedExtensions: [
          'jpg',
          'jpeg',
          'png',
          'webp',
          'pdf',
          'doc',
          'docx',
          'txt',
          'zip'
        ],
        withData: true,
      );

      if (result == null || result.files.isEmpty) return;
      final file = result.files.first;
      final fileName = file.name;
      List<int>? bytes = file.bytes;

      if (bytes == null && file.path != null && !kIsWeb) {
        bytes = await File(file.path!).readAsBytes();
      }

      if (bytes == null || bytes.isEmpty) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Could not read file data')),
          );
        }
        return;
      }

      setState(() {
        _isUploading = true;
      });

      final success = await ref.read(chatProvider.notifier).sendFile(
            bytes,
            fileName,
            caption: _inputController.text.trim().isNotEmpty
                ? _inputController.text.trim()
                : null,
          );

      if (mounted) {
        if (success) {
          _inputController.clear();
          Future.delayed(const Duration(milliseconds: 100), _scrollToBottom);
        } else {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
                content: Text('Failed to upload file. Please try again.')),
          );
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error selecting file: $e')),
        );
      }
    } finally {
      if (mounted) {
        setState(() {
          _isUploading = false;
        });
      }
    }
  }

  void _handleSend() {
    final text = _inputController.text.trim();
    if (text.isEmpty) return;

    if (_editingMsgId != null) {
      ref.read(chatProvider.notifier).editMessage(_editingMsgId!, text);
      setState(() {
        _editingMsgId = null;
      });
    } else {
      ref.read(chatProvider.notifier).sendMessage(text);
    }

    _inputController.clear();
    Future.delayed(const Duration(milliseconds: 100), _scrollToBottom);
  }

  String _dayKey(String iso) {
    final dt = DateTime.tryParse(iso)?.toLocal();
    return dt == null ? '' : '${dt.year}-${dt.month}-${dt.day}';
  }

  String _dayLabel(String iso) {
    final dt = DateTime.tryParse(iso)?.toLocal();
    if (dt == null) return '';
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final d = DateTime(dt.year, dt.month, dt.day);
    final diff = today.difference(d).inDays;
    if (diff == 0) return 'Today';
    if (diff == 1) return 'Yesterday';
    const months = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec'
    ];
    return '${dt.day} ${months[dt.month - 1]}${dt.year == now.year ? '' : ' ${dt.year}'}';
  }

  static const _starters = [
    'How should I start BPSC Prelims?',
    'Which test series is right for me?',
    'Can you review my answer writing?',
  ];

  static const _groupGap = Duration(minutes: 5);

  bool _sameGroup(ChatMessageModel a, ChatMessageModel b) {
    if (a.senderId != b.senderId ||
        _dayKey(a.createdAt) != _dayKey(b.createdAt)) {
      return false;
    }
    final ta = DateTime.tryParse(a.createdAt),
        tb = DateTime.tryParse(b.createdAt);
    if (ta == null || tb == null) return true;
    return tb.difference(ta).abs() < _groupGap;
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authStateProvider);
    final chatState = ref.watch(chatProvider);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final primaryCol = AppTheme.primaryOf(context);
    final cardBg = AppTheme.cardBgOf(context);
    final borderCol = AppTheme.borderOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);
    final muted = AppTheme.textMutedOf(context);
    final myId = authState.userId ?? 'guest-user';

    ref.listen(chatProvider, (previous, next) {
      if (previous?.messages.length != next.messages.length) {
        Future.delayed(const Duration(milliseconds: 150), _scrollToBottom);
      }
    });

    final canType = !chatState.isBlocked && !_isUploading;
    if (!_didInitialScroll && !chatState.isLoading && chatState.messages.isNotEmpty) {
      _didInitialScroll = true;
      _jumpToLatest();
    }

    return Scaffold(
      backgroundColor: AppTheme.bgOf(context),
      appBar: AppBar(
        backgroundColor: cardBg,
        elevation: 0,
        scrolledUnderElevation: 0,
        titleSpacing: 0,
        shape: Border(bottom: BorderSide(color: borderCol)),
        leading: IconButton(
          tooltip: 'Back',
          icon: Icon(Icons.arrow_back_ios_new_rounded,
              size: 18, color: textPrimary),
          onPressed: () =>
              Navigator.of(context).canPop() ? context.pop() : context.go('/'),
        ),
        title: Row(
          children: [
            Stack(
              clipBehavior: Clip.none,
              children: [
                Container(
                  width: AppSize.iconBox,
                  height: AppSize.iconBox,
                  decoration: BoxDecoration(
                      color: primaryCol.withValues(alpha: 0.12),
                      shape: BoxShape.circle),
                  child: Icon(Icons.support_agent_rounded,
                      color: primaryCol, size: 22),
                ),
                Positioned(
                  right: -1,
                  bottom: -1,
                  child: AnimatedContainer(
                    duration: const Duration(milliseconds: 300),
                    width: 12,
                    height: 12,
                    decoration: BoxDecoration(
                      color: chatState.isConnected
                          ? const Color(0xFF10B981)
                          : const Color(0xFFF59E0B),
                      shape: BoxShape.circle,
                      border: Border.all(color: cardBg, width: 2),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text('Mentorship',
                      style: AppText.headerTitle.copyWith(color: textPrimary)),
                  const SizedBox(height: 1),
                  Text(
                    chatState.isConnected ? 'Mentors online' : 'Connecting…',
                    style: AppText.caption.copyWith(
                      color: chatState.isConnected
                          ? const Color(0xFF10B981)
                          : muted,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
      body: Column(
        children: [
          if (chatState.isBlocked)
            Container(
              width: double.infinity,
              margin: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.md, AppSpacing.lg, 0),
              padding: const EdgeInsets.all(AppSpacing.md),
              decoration: BoxDecoration(
                color: const Color(0xFFDC2626).withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(AppRadius.md),
                border: Border.all(
                    color: const Color(0xFFDC2626).withValues(alpha: 0.3)),
              ),
              child: Row(
                children: [
                  const Icon(Icons.block_rounded,
                      color: Color(0xFFDC2626), size: 18),
                  const SizedBox(width: AppSpacing.sm),
                  Expanded(
                    child: Text(
                      'Messaging is turned off for your account. Contact support to fix this.',
                      style: AppText.caption
                          .copyWith(color: const Color(0xFFB91C1C)),
                    ),
                  ),
                ],
              ),
            ),

          Expanded(
            child: chatState.isLoading
                ? Center(
                    child: CircularProgressIndicator(
                        color: primaryCol, strokeWidth: 2))
                : chatState.messages.isEmpty
                    ? _buildEmpty(context, canType)
                    : ListView.builder(
                        controller: _scrollController,
                        padding: const EdgeInsets.fromLTRB(AppSpacing.md, AppSpacing.sm, AppSpacing.md, AppSpacing.lg),
                        itemCount: chatState.messages.length + 1,
                        itemBuilder: (context, idx) {
                          if (idx == 0) return _introNote(context);
                          final i = idx - 1;
                          final msgs = chatState.messages;
                          final msg = msgs[i];
                          final isSelf = msg.senderId == myId;
                          final showDay = i == 0 ||
                              _dayKey(msgs[i - 1].createdAt) !=
                                  _dayKey(msg.createdAt);
                          final first = i == 0 || !_sameGroup(msgs[i - 1], msg);
                          final last = i == msgs.length - 1 ||
                              !_sameGroup(msg, msgs[i + 1]);

                          final bubble = _ChatMessageBubble(
                            msg: msg,
                            isSelf: isSelf,
                            isFirstInGroup: first,
                            isLastInGroup: last,
                            onEdit: () => setState(() {
                              _editingMsgId = msg.id;
                              _inputController.text = msg.messageText;
                            }),
                            onDelete: () => ref
                                .read(chatProvider.notifier)
                                .deleteMessage(msg.id),
                          );
                          if (!showDay) return bubble;
                          return Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Center(
                                child: Container(
                                  margin: const EdgeInsets.symmetric(
                                      vertical: AppSpacing.md),
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: AppSpacing.md,
                                      vertical: AppSpacing.xs),
                                  decoration: BoxDecoration(
                                    color: isDark
                                        ? Colors.white.withValues(alpha: 0.08)
                                        : Colors.black.withValues(alpha: 0.05),
                                    borderRadius:
                                        BorderRadius.circular(AppRadius.pill),
                                  ),
                                  child: Text(_dayLabel(msg.createdAt),
                                      style:
                                          AppText.label.copyWith(color: muted)),
                                ),
                              ),
                              bubble,
                            ],
                          );
                        },
                      ),
          ),

          // Composer: attach, pill field, send. Sits above the floating dock.
          Container(
            margin: const EdgeInsets.only(bottom: 84),
            padding: const EdgeInsets.fromLTRB(AppSpacing.md, AppSpacing.sm, AppSpacing.md, AppSpacing.sm),
            decoration: BoxDecoration(
              color: cardBg,
              border: Border(top: BorderSide(color: borderCol)),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (_editingMsgId != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                    child: Row(
                      children: [
                        Icon(Icons.edit_rounded, size: 14, color: primaryCol),
                        const SizedBox(width: AppSpacing.sm),
                        Expanded(
                            child: Text('Editing message',
                                style: AppText.caption
                                    .copyWith(color: primaryCol))),
                        InkWell(
                          onTap: () => setState(() {
                            _editingMsgId = null;
                            _inputController.clear();
                          }),
                          child:
                              Icon(Icons.close_rounded, size: 18, color: muted),
                        ),
                      ],
                    ),
                  ),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    IconButton(
                      tooltip: 'Attach file',
                      onPressed: canType ? _pickAndSendFile : null,
                      icon: _isUploading
                          ? SizedBox(
                              width: 20,
                              height: 20,
                              child: CircularProgressIndicator(
                                  strokeWidth: 2, color: primaryCol))
                          : Icon(Icons.add_circle_outline_rounded,
                              color: primaryCol, size: 26),
                    ),
                    Expanded(
                      child: Container(
                        padding: const EdgeInsets.only(left: AppSpacing.lg, right: AppSpacing.xs),
                        decoration: BoxDecoration(
                          color: isDark
                              ? Colors.white.withValues(alpha: 0.06)
                              : AppTheme.bgOf(context),
                          borderRadius: BorderRadius.circular(24),
                          border: Border.all(color: borderCol),
                        ),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _inputController,
                                enabled: canType,
                                minLines: 1,
                                maxLines: 4,
                                textInputAction: TextInputAction.send,
                                onSubmitted: (_) => _handleSend(),
                                style:
                                    AppText.body.copyWith(color: textPrimary),
                                decoration: InputDecoration(
                                  isDense: true,
                                  filled: false,
                                  hintText: chatState.isBlocked
                                      ? 'Messaging is off'
                                      : _isUploading
                                          ? 'Uploading file…'
                                          : 'Message your mentor',
                                  hintStyle:
                                      AppText.body.copyWith(color: muted),
                                  border: InputBorder.none,
                                  enabledBorder: InputBorder.none,
                                  focusedBorder: InputBorder.none,
                                  disabledBorder: InputBorder.none,
                                  contentPadding:
                                      const EdgeInsets.symmetric(vertical: AppSpacing.md),
                                ),
                              ),
                            ),
                            Padding(
                              padding: const EdgeInsets.only(bottom: AppSpacing.xs),
                              child: AnimatedScale(
                                scale: _hasText ? 1 : 0.85,
                                duration: const Duration(milliseconds: 180),
                                child: Material(
                                  color: _hasText && canType
                                      ? primaryCol
                                      : borderCol,
                                  shape: const CircleBorder(),
                                  child: InkWell(
                                    customBorder: const CircleBorder(),
                                    onTap: _hasText && canType
                                        ? _handleSend
                                        : null,
                                    child: SizedBox(
                                      width: AppSize.iconBoxSm,
                                      height: AppSize.iconBoxSm,
                                      child: Icon(
                                        _editingMsgId != null
                                            ? Icons.check_rounded
                                            : Icons.arrow_upward_rounded,
                                        size: 18,
                                        color: _hasText && canType
                                            ? (isDark
                                                ? Colors.black
                                                : Colors.white)
                                            : muted,
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _introNote(BuildContext context) {
    final muted = AppTheme.textMutedOf(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(AppSpacing.xl, AppSpacing.sm, AppSpacing.xl, AppSpacing.xs),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(Icons.lock_outline_rounded, size: 13, color: muted),
          const SizedBox(width: AppSpacing.sm),
          Flexible(
            child: Text(
              'Private chat with Final Attempt mentors. Ask anything about your prep.',
              textAlign: TextAlign.center,
              style: AppText.caption.copyWith(color: muted),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildEmpty(BuildContext context, bool canType) {
    final primaryCol = AppTheme.primaryOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);
    final muted = AppTheme.textMutedOf(context);
    return ListView(
      padding: const EdgeInsets.fromLTRB(AppSpacing.xl, AppSpacing.xxxl, AppSpacing.xl, AppSpacing.xl),
      children: [
        Center(
          child: Container(
            width: 72,
            height: 72,
            decoration: BoxDecoration(
                color: primaryCol.withValues(alpha: 0.10),
                shape: BoxShape.circle),
            child: Icon(Icons.forum_outlined, color: primaryCol, size: 34),
          ),
        ),
        const SizedBox(height: AppSpacing.lg),
        Text('Ask your first doubt',
            textAlign: TextAlign.center,
            style: AppText.sectionTitle.copyWith(color: textPrimary)),
        const SizedBox(height: AppSpacing.sm),
        Text(
          'Mentors reply here. You can also send a photo or PDF of your answer.',
          textAlign: TextAlign.center,
          style: AppText.body.copyWith(color: muted),
        ),
        const SizedBox(height: AppSpacing.xl),
        for (final q in _starters)
          Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.sm),
            child: OutlinedButton(
              onPressed: canType ? () => _inputController.text = q : null,
              style: OutlinedButton.styleFrom(
                alignment: Alignment.centerLeft,
                padding:
                    const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.md),
                side: BorderSide(color: AppTheme.borderOf(context)),
                backgroundColor: AppTheme.cardBgOf(context),
                shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(AppRadius.card)),
              ),
              child: Text(q, style: AppText.body.copyWith(color: textPrimary)),
            ),
          ),
      ],
    );
  }
}

class _ChatMessageBubble extends StatelessWidget {
  final ChatMessageModel msg;
  final bool isSelf;
  final bool isFirstInGroup;
  final bool isLastInGroup;
  final VoidCallback onEdit;
  final VoidCallback onDelete;

  const _ChatMessageBubble({
    required this.msg,
    required this.isSelf,
    required this.isFirstInGroup,
    required this.isLastInGroup,
    required this.onEdit,
    required this.onDelete,
  });

  bool _isImageFile(String? url, String? name) {
    final t = (url ?? name ?? '').toLowerCase();
    return t.endsWith('.png') ||
        t.endsWith('.jpg') ||
        t.endsWith('.jpeg') ||
        t.endsWith('.webp') ||
        t.endsWith('.gif');
  }

  Future<void> _open(String url) async {
    if (await canLaunchUrlString(url)) {
      await launchUrlString(url, mode: LaunchMode.externalApplication);
    }
  }

  void _showActions(BuildContext context) {
    showModalBottomSheet(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (msg.fileUrl == null || msg.fileUrl!.isEmpty)
              ListTile(
                leading: const Icon(Icons.edit_outlined),
                title: const Text('Edit'),
                onTap: () {
                  Navigator.pop(ctx);
                  onEdit();
                },
              ),
            ListTile(
              leading: const Icon(Icons.delete_outline_rounded,
                  color: Color(0xFFDC2626)),
              title: const Text('Delete',
                  style: TextStyle(color: Color(0xFFDC2626))),
              onTap: () {
                Navigator.pop(ctx);
                onDelete();
              },
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final primaryCol = AppTheme.primaryOf(context);
    final borderCol = AppTheme.borderOf(context);
    final muted = AppTheme.textMutedOf(context);

    // Own messages: brand blue with white text (a deeper blue in dark mode).
    final bubbleCol = isSelf
        ? (isDark ? const Color(0xFF2563EB) : AppTheme.primaryBlue)
        : AppTheme.cardBgOf(context);
    final fg = isSelf ? Colors.white : AppTheme.textPrimaryOf(context);
    final fgMuted = isSelf ? Colors.white.withValues(alpha: 0.72) : muted;

    final hasFile = msg.fileUrl != null && msg.fileUrl!.isNotEmpty;
    final isImage = hasFile && _isImageFile(msg.fileUrl, msg.fileName);
    final text = msg.messageText;
    final showText = text.isNotEmpty && text != msg.fileName;

    const big = Radius.circular(20);
    const small = Radius.circular(8);
    // Tail corner only on the last bubble of a group, like iMessage.
    final radius = BorderRadius.only(
      topLeft: !isSelf && !isFirstInGroup ? small : big,
      topRight: isSelf && !isFirstInGroup ? small : big,
      bottomLeft: !isSelf && !isLastInGroup
          ? small
          : (!isSelf ? const Radius.circular(4) : big),
      bottomRight: isSelf && !isLastInGroup
          ? small
          : (isSelf ? const Radius.circular(4) : big),
    );

    final time = Text(
      '${_formatTime(msg.createdAt)}${msg.isEdited ? ' · edited' : ''}',
      style: TextStyle(fontSize: AppFontSize.caption, color: fgMuted),
    );

    Widget content;
    if (isImage) {
      content = Column(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          GestureDetector(
            onTap: () => _open(msg.fileUrl!),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: CachedNetworkImage(
                imageUrl: msg.fileUrl!,
                width: 220,
                height: 180,
                fit: BoxFit.cover,
                placeholder: (_, __) =>
                    Container(width: 220, height: 180, color: Colors.black12),
                errorWidget: (_, __, ___) => Container(
                  width: 220,
                  height: 120,
                  color: Colors.black12,
                  child: const Icon(Icons.broken_image_rounded),
                ),
              ),
            ),
          ),
          if (showText) ...[
            const SizedBox(height: AppSpacing.sm),
            Align(
                alignment: Alignment.centerLeft,
                child: Text(text, style: AppText.body.copyWith(color: fg))),
          ],
          const SizedBox(height: AppSpacing.xs),
          time,
        ],
      );
    } else if (hasFile) {
      content = Column(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          InkWell(
            onTap: () => _open(msg.fileUrl!),
            borderRadius: BorderRadius.circular(AppRadius.md),
            child: Container(
              padding: const EdgeInsets.all(AppSpacing.md),
              decoration: BoxDecoration(
                color: isSelf
                    ? Colors.white.withValues(alpha: 0.14)
                    : (isDark
                        ? Colors.white.withValues(alpha: 0.05)
                        : AppTheme.bgOf(context)),
                borderRadius: BorderRadius.circular(AppRadius.md),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.description_outlined,
                      size: 24, color: isSelf ? Colors.white : primaryCol),
                  const SizedBox(width: AppSpacing.md),
                  Flexible(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          msg.fileName ?? 'Attachment',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: AppText.cardTitle
                              .copyWith(fontSize: AppFontSize.body, color: fg),
                        ),
                        Text('Tap to open',
                            style: TextStyle(fontSize: AppFontSize.caption, color: fgMuted)),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          if (showText) ...[
            const SizedBox(height: AppSpacing.sm),
            Align(
                alignment: Alignment.centerLeft,
                child: Text(text, style: AppText.body.copyWith(color: fg))),
          ],
          const SizedBox(height: AppSpacing.xs),
          time,
        ],
      );
    } else {
      // Text with the time tucked at the end, WhatsApp-style.
      content = Wrap(
        alignment: WrapAlignment.end,
        crossAxisAlignment: WrapCrossAlignment.end,
        spacing: 8,
        runSpacing: 4,
        children: [
          Text(text, style: AppText.body.copyWith(color: fg, height: 1.35)),
          Padding(padding: const EdgeInsets.only(top: AppSpacing.xs), child: time),
        ],
      );
    }

    final maxW = MediaQuery.of(context).size.width * 0.76;
    final bubble = GestureDetector(
      onLongPress: isSelf ? () => _showActions(context) : null,
      child: Container(
        constraints: BoxConstraints(maxWidth: maxW),
        padding: isImage
            ? const EdgeInsets.all(AppSpacing.xs)
            : const EdgeInsets.fromLTRB(AppSpacing.md, AppSpacing.sm, AppSpacing.md, AppSpacing.sm),
        decoration: BoxDecoration(
          color: bubbleCol,
          borderRadius: radius,
          border: isSelf ? null : Border.all(color: borderCol),
        ),
        child: content,
      ),
    );

    return Padding(
      padding: EdgeInsets.only(top: isFirstInGroup ? AppSpacing.md : AppSpacing.xs),
      child: Row(
        mainAxisAlignment:
            isSelf ? MainAxisAlignment.end : MainAxisAlignment.start,
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          if (!isSelf) ...[
            // Avatar only next to the last bubble of a mentor's group.
            SizedBox(
              width: 28,
              child: isLastInGroup
                  ? CircleAvatar(
                      radius: 14,
                      backgroundColor: primaryCol.withValues(alpha: 0.14),
                      child: Text(
                        msg.fullName.isNotEmpty
                            ? msg.fullName[0].toUpperCase()
                            : 'M',
                        style: TextStyle(
                            fontSize: AppFontSize.caption,
                            fontWeight: FontWeight.w700,
                            color: primaryCol),
                      ),
                    )
                  : null,
            ),
            const SizedBox(width: AppSpacing.sm),
          ],
          Flexible(
            child: Column(
              crossAxisAlignment:
                  isSelf ? CrossAxisAlignment.end : CrossAxisAlignment.start,
              children: [
                if (!isSelf && isFirstInGroup)
                  Padding(
                    padding: const EdgeInsets.only(left: AppSpacing.md, bottom: AppSpacing.xs),
                    child: Text(
                      msg.fullName.isNotEmpty ? msg.fullName : 'Mentor',
                      style: AppText.label
                          .copyWith(color: primaryCol, letterSpacing: 0),
                    ),
                  ),
                bubble,
              ],
            ),
          ),
        ],
      ),
    );
  }

  String _formatTime(String iso) {
    final dt = DateTime.tryParse(iso)?.toLocal();
    if (dt == null) return '';
    final h = dt.hour % 12 == 0 ? 12 : dt.hour % 12;
    return '$h:${dt.minute.toString().padLeft(2, '0')} ${dt.hour < 12 ? 'AM' : 'PM'}';
  }
}
