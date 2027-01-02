import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/services/installment_service.dart';
import '../../core/theme/app_theme.dart';
import '../../widgets/installment_checkout.dart';

/// Installment plans (with Pay now) and every payment receipt.
class PaymentsScreen extends ConsumerStatefulWidget {
  const PaymentsScreen({super.key});

  @override
  ConsumerState<PaymentsScreen> createState() => _PaymentsScreenState();
}

class _PaymentsScreenState extends ConsumerState<PaymentsScreen> {
  late final InstallmentPayer _payer = InstallmentPayer(ref);
  String? _payingPlan;

  @override
  void dispose() {
    _payer.dispose();
    super.dispose();
  }

  void _toast(String msg, {bool ok = true}) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(msg),
      backgroundColor: ok ? const Color(0xFF10B981) : AppTheme.error,
    ));
  }

  Future<void> _payNow(String planId) async {
    if (!InstallmentPayer.supported) {
      _toast('Online payment works in the Android / iOS app or on the website.', ok: false);
      return;
    }
    setState(() => _payingPlan = planId);
    try {
      final order = await ref.read(installmentServiceProvider).createOrder(planId);
      final receipt = await _payer.pay(order);
      _toast(receipt.isEmpty ? 'Payment received.' : 'Payment received. Receipt $receipt');
      ref.invalidate(myInstallmentPlansProvider);
      ref.invalidate(myReceiptsProvider);
    } catch (e) {
      if (mounted) _toast(e.toString(), ok: false);
    } finally {
      if (mounted) setState(() => _payingPlan = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final plans = ref.watch(myInstallmentPlansProvider);
    final receipts = ref.watch(myReceiptsProvider);
    final textPrimary = AppTheme.textPrimaryOf(context);

    return Scaffold(
      backgroundColor: AppTheme.bgOf(context),
      appBar: AppBar(
        backgroundColor: AppTheme.cardBgOf(context),
        elevation: 0.5,
        scrolledUnderElevation: 0.5,
        title: Text('Payments & Receipts', style: AppText.headerTitle.copyWith(color: textPrimary)),
        leading: IconButton(
          icon: Icon(Icons.arrow_back_ios_new, size: 18, color: textPrimary),
          onPressed: () => context.canPop() ? context.pop() : context.go('/student/profile'),
        ),
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(myInstallmentPlansProvider);
          ref.invalidate(myReceiptsProvider);
          await Future.wait([
            ref.read(myInstallmentPlansProvider.future).catchError((_) => <Map<String, dynamic>>[]),
            ref.read(myReceiptsProvider.future).catchError((_) => <Map<String, dynamic>>[]),
          ]);
        },
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.lg, AppSpacing.lg, AppSpacing.xxl),
          children: [
            // ── Installment plans ──
            ...plans.when(
              loading: () => [const _Loading()],
              error: (e, _) => [_ErrorBox(message: e.toString())],
              data: (list) => list.isEmpty
                  ? const <Widget>[]
                  : [
                      Text('Installment plans', style: AppText.sectionTitle.copyWith(color: textPrimary)),
                      const SizedBox(height: AppSpacing.md),
                      ...list.map((p) => _PlanCard(
                            plan: p,
                            paying: _payingPlan == p['id'].toString(),
                            onPay: () => _payNow(p['id'].toString()),
                          )),
                      const SizedBox(height: AppSpacing.md),
                    ],
            ),

            // ── Receipts ──
            Text('Receipts', style: AppText.sectionTitle.copyWith(color: textPrimary)),
            const SizedBox(height: AppSpacing.md),
            ...receipts.when(
              loading: () => [const _Loading()],
              error: (e, _) => [_ErrorBox(message: e.toString())],
              data: (list) => list.isEmpty
                  ? [
                      const _EmptyBox(
                        icon: Icons.receipt_long_outlined,
                        text: 'No receipts yet. A receipt is made for every paid purchase.',
                      ),
                    ]
                  : [
                      Container(
                        decoration: BoxDecoration(
                          color: AppTheme.cardBgOf(context),
                          borderRadius: BorderRadius.circular(AppRadius.lg),
                          border: Border.all(color: AppTheme.borderOf(context)),
                        ),
                        child: Column(
                          children: [
                            for (var i = 0; i < list.length; i++) ...[
                              if (i > 0) Divider(height: 1, indent: 64, color: AppTheme.borderOf(context)),
                              _ReceiptTile(r: list[i]),
                            ],
                          ],
                        ),
                      ),
                    ],
            ),
          ],
        ),
      ),
    );
  }
}

class _PlanCard extends StatelessWidget {
  const _PlanCard({required this.plan, required this.paying, required this.onPay});
  final Map<String, dynamic> plan;
  final bool paying;
  final VoidCallback onPay;

  static const _statusText = {
    'pending_first': ('Waiting for first payment', Color(0xFFF59E0B)),
    'active': ('Active', Color(0xFF10B981)),
    'completed': ('Fully paid', Color(0xFF10B981)),
    'suspended': ('Access paused', Color(0xFFEF4444)),
    'cancelled': ('Cancelled', Color(0xFF64748B)),
  };

  @override
  Widget build(BuildContext context) {
    final textPrimary = AppTheme.textPrimaryOf(context);
    final total = (plan['totalAmount'] as num?) ?? 0;
    final paid = ((plan['paid'] as num?) ?? 0) + ((plan['waived'] as num?) ?? 0);
    final balance = (plan['balance'] as num?) ?? 0;
    final progress = total > 0 ? (paid / total).clamp(0.0, 1.0).toDouble() : 0.0;
    final status = _statusText[plan['status']] ?? (plan['status'].toString(), const Color(0xFF64748B));
    final next = plan['nextDue'] is Map ? plan['nextDue'] as Map : null;
    final overdue = ((next?['overdueDays'] as num?) ?? 0) > 0;
    final installments =
        (plan['installments'] is List) ? (plan['installments'] as List).whereType<Map>().toList() : <Map>[];

    return Container(
      margin: const EdgeInsets.only(bottom: AppSpacing.md),
      padding: const EdgeInsets.all(AppSpacing.lg),
      decoration: BoxDecoration(
        color: AppTheme.cardBgOf(context),
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(color: overdue ? AppTheme.error.withValues(alpha: 0.5) : AppTheme.borderOf(context)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Text((plan['itemTitle'] ?? 'Program').toString(),
                    style: AppText.cardTitle.copyWith(color: textPrimary)),
              ),
              const SizedBox(width: AppSpacing.sm),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                decoration: BoxDecoration(
                  color: status.$2.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(AppRadius.pill),
                ),
                child: Text(status.$1,
                    style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w700, color: status.$2)),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          ClipRRect(
            borderRadius: BorderRadius.circular(AppRadius.pill),
            child: LinearProgressIndicator(
              value: progress,
              minHeight: 8,
              backgroundColor: AppTheme.borderOf(context),
              valueColor: const AlwaysStoppedAnimation(Color(0xFF10B981)),
            ),
          ),
          const SizedBox(height: AppSpacing.sm),
          Row(
            children: [
              Text('Paid ${rupeesFromPaise(paid)}',
                  style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted)),
              const Spacer(),
              Text('of ${rupeesFromPaise(total)}',
                  style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted)),
            ],
          ),
          if (plan['suspension'] is Map) ...[
            const SizedBox(height: AppSpacing.md),
            Container(
              padding: const EdgeInsets.all(AppSpacing.md),
              decoration: BoxDecoration(
                color: AppTheme.error.withValues(alpha: 0.1),
                borderRadius: BorderRadius.circular(AppRadius.md),
              ),
              child: const Text(
                'Access is paused because an installment is overdue. Pay now and it opens again right away.',
                style: TextStyle(fontSize: AppFontSize.caption, color: AppTheme.error),
              ),
            ),
          ],
          if (next != null && balance > 0) ...[
            const SizedBox(height: AppSpacing.md),
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Next: Kist #${next['seqNo']}',
                          style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted)),
                      const SizedBox(height: AppSpacing.xs),
                      Text(
                        '${rupeesFromPaise(next['amountDue'] as num?)} · '
                        '${overdue ? '${next['overdueDays']} days overdue' : 'due ${shortDate(next['dueDate']?.toString())}'}',
                        style: TextStyle(
                          fontSize: AppFontSize.body,
                          fontWeight: FontWeight.w700,
                          color: overdue ? AppTheme.error : textPrimary,
                        ),
                      ),
                    ],
                  ),
                ),
                SizedBox(
                  height: AppSize.buttonSm,
                  child: FilledButton(
                    onPressed: paying ? null : onPay,
                    style: FilledButton.styleFrom(
                      backgroundColor: overdue ? AppTheme.error : AppTheme.primaryBlue,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.pill)),
                    ),
                    child: paying
                        ? const SizedBox(
                            width: AppSpacing.lg,
                            height: AppSpacing.lg,
                            child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                        : const Text('Pay now'),
                  ),
                ),
              ],
            ),
          ],
          if (installments.isNotEmpty)
            Theme(
              data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
              child: ExpansionTile(
                tilePadding: EdgeInsets.zero,
                childrenPadding: EdgeInsets.zero,
                title: Text('All ${installments.length} installments',
                    style: TextStyle(fontSize: AppFontSize.body, fontWeight: FontWeight.w600, color: AppTheme.primaryOf(context))),
                children: installments.map((i) {
                  final st = i['status']?.toString() ?? '';
                  final (label, color) = switch (st) {
                    'paid' => ('Paid', const Color(0xFF10B981)),
                    'partial' => ('Part paid', const Color(0xFFF59E0B)),
                    'waived' => ('Waived', const Color(0xFF64748B)),
                    'cancelled' => ('Cancelled', const Color(0xFF64748B)),
                    _ => ('Due', AppTheme.textMuted),
                  };
                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
                    child: Row(
                      children: [
                        SizedBox(
                          width: 64,
                          child: Text('#${i['seqNo']}',
                              style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted)),
                        ),
                        Expanded(
                          child: Text(shortDate(i['dueDate']?.toString()),
                              style: TextStyle(fontSize: AppFontSize.caption, color: textPrimary)),
                        ),
                        Text(rupeesFromPaise(i['amount'] as num?),
                            style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w600, color: textPrimary)),
                        const SizedBox(width: AppSpacing.md),
                        SizedBox(
                          width: 64,
                          child: Text(label,
                              textAlign: TextAlign.right,
                              style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w700, color: color)),
                        ),
                      ],
                    ),
                  );
                }).toList(),
              ),
            ),
        ],
      ),
    );
  }
}

class _ReceiptTile extends StatelessWidget {
  const _ReceiptTile({required this.r});
  final Map<String, dynamic> r;

  @override
  Widget build(BuildContext context) {
    final no = (r['receiptNumber'] ?? '').toString();
    final voided = r['status']?.toString() == 'voided';
    final kind = r['kind']?.toString() ?? '';
    final nos = (r['installmentNos'] is List) ? (r['installmentNos'] as List).join(', ') : '';
    final sub = [
      shortDate(r['paidAt']?.toString()),
      if (kind == 'installment' && nos.isNotEmpty) 'Kist #$nos',
      no,
    ].join(' · ');

    return ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.xs),
      leading: Container(
        width: AppSize.iconBox,
        height: AppSize.iconBox,
        decoration: BoxDecoration(
          color: AppTheme.primaryOf(context).withValues(alpha: 0.1),
          borderRadius: BorderRadius.circular(AppRadius.md),
        ),
        child: Icon(Icons.receipt_long_rounded, color: AppTheme.primaryOf(context), size: 20),
      ),
      title: Text((r['itemTitle'] ?? 'Payment').toString(),
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: AppText.cardTitle.copyWith(color: AppTheme.textPrimaryOf(context))),
      subtitle: Text(sub, style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted)),
      trailing: Text(
        voided ? 'VOID' : rupeesFromPaise(r['amountPaise'] as num?),
        style: TextStyle(
          fontSize: AppFontSize.body,
          fontWeight: FontWeight.w800,
          color: voided ? AppTheme.error : AppTheme.textPrimaryOf(context),
        ),
      ),
      onTap: no.isEmpty ? null : () => context.push('/student/receipt/${Uri.encodeComponent(no)}'),
    );
  }
}

/// Full receipt picture, made by the server (same as the website and email).
class ReceiptScreen extends ConsumerWidget {
  const ReceiptScreen({super.key, required this.receiptNumber});
  final String receiptNumber;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final textPrimary = AppTheme.textPrimaryOf(context);
    return Scaffold(
      backgroundColor: AppTheme.bgOf(context),
      appBar: AppBar(
        backgroundColor: AppTheme.cardBgOf(context),
        elevation: 0.5,
        title: Text('Receipt', style: AppText.headerTitle.copyWith(color: textPrimary)),
        leading: IconButton(
          icon: Icon(Icons.arrow_back_ios_new, size: 18, color: textPrimary),
          onPressed: () => context.canPop() ? context.pop() : context.go('/student/payments'),
        ),
      ),
      body: FutureBuilder(
        future: ref.read(installmentServiceProvider).receiptPng(receiptNumber),
        builder: (context, snap) {
          if (snap.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snap.hasError || snap.data == null) {
            return _EmptyBox(icon: Icons.error_outline_rounded, text: 'Could not load this receipt.\n${snap.error ?? ''}');
          }
          return InteractiveViewer(
            maxScale: 4,
            child: ListView(
              padding: const EdgeInsets.all(AppSpacing.lg),
              children: [
                ClipRRect(
                  borderRadius: BorderRadius.circular(AppRadius.md),
                  child: Image.memory(snap.data!, fit: BoxFit.contain),
                ),
                const SizedBox(height: AppSpacing.md),
                Text('Receipt $receiptNumber',
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted)),
                const SizedBox(height: AppSpacing.xs),
                const Text('A copy of this receipt was also sent to your email.',
                    textAlign: TextAlign.center, style: TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted)),
              ],
            ),
          );
        },
      ),
    );
  }
}

class _Loading extends StatelessWidget {
  const _Loading();
  @override
  Widget build(BuildContext context) =>
      const Padding(padding: EdgeInsets.all(AppSpacing.xl), child: Center(child: CircularProgressIndicator()));
}

class _ErrorBox extends StatelessWidget {
  const _ErrorBox({required this.message});
  final String message;
  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: AppSpacing.md),
        padding: const EdgeInsets.all(AppSpacing.md),
        decoration: BoxDecoration(
          color: AppTheme.error.withValues(alpha: 0.1),
          borderRadius: BorderRadius.circular(AppRadius.md),
        ),
        child: Text(message, style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.error)),
      );
}

class _EmptyBox extends StatelessWidget {
  const _EmptyBox({required this.icon, required this.text});
  final IconData icon;
  final String text;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: AppSpacing.xxl, horizontal: AppSpacing.xl),
        child: Column(
          children: [
            Icon(icon, size: 40, color: AppTheme.textMuted),
            const SizedBox(height: AppSpacing.md),
            Text(text, textAlign: TextAlign.center, style: const TextStyle(fontSize: AppFontSize.body, color: AppTheme.textMuted)),
          ],
        ),
      );
}
