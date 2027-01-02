import 'dart:async';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:razorpay_flutter/razorpay_flutter.dart';
import 'package:url_launcher/url_launcher.dart';
import '../core/services/installment_service.dart';
import '../core/theme/app_theme.dart';
import '../providers/auth_provider.dart';

/// Opens Razorpay for an installment order and confirms it on the server.
/// Completes with the receipt number, or throws a message the student can read.
class InstallmentPayer {
  InstallmentPayer(this._ref);
  final WidgetRef _ref;
  Razorpay? _rzp;
  Completer<String>? _pending;

  static bool get supported => !kIsWeb;

  Future<String> pay(Map<String, dynamic> order) {
    if (!supported) {
      return Future.error('Online payment works in the Android / iOS app or on the website.');
    }
    final auth = _ref.read(authStateProvider);
    final completer = Completer<String>();
    _pending = completer;
    _rzp?.clear();
    _rzp = Razorpay()
      ..on(Razorpay.EVENT_PAYMENT_SUCCESS, (PaymentSuccessResponse r) async {
        try {
          final receipt = await _ref.read(installmentServiceProvider).verify(
                orderId: r.orderId ?? order['orderId'].toString(),
                paymentId: r.paymentId ?? '',
                signature: r.signature ?? '',
              );
          if (!completer.isCompleted) completer.complete(receipt);
        } catch (e) {
          if (!completer.isCompleted) {
            completer.completeError(
                'Payment could not be confirmed. If money was deducted it will update on its own shortly. ($e)');
          }
        }
      })
      ..on(Razorpay.EVENT_PAYMENT_ERROR, (PaymentFailureResponse r) {
        if (!completer.isCompleted) completer.completeError(r.message ?? 'Payment was cancelled or failed.');
      })
      ..on(Razorpay.EVENT_EXTERNAL_WALLET, (ExternalWalletResponse r) {
        if (!completer.isCompleted) completer.completeError('Please complete the payment with UPI or card.');
      });
    _rzp!.open({
      'key': order['key'],
      'amount': order['amount'],
      'currency': order['currency'] ?? 'INR',
      'name': 'Final Attempt',
      'description': '${order['title'] ?? 'Program'} — installment',
      'order_id': order['orderId'],
      'prefill': {
        'name': auth.userName ?? '',
        'email': auth.userEmail ?? '',
        'contact': auth.userMobile ?? '',
      },
      'theme': {'color': '#1E3A8A'},
    });
    return completer.future;
  }

  void dispose() {
    _rzp?.clear();
    if (_pending != null && !_pending!.isCompleted) _pending!.completeError('Closed');
  }
}

/// "Pay in monthly installments" card for a course or test series page.
/// Shows nothing when the item has no installment option.
class InstallmentOptionCard extends ConsumerStatefulWidget {
  const InstallmentOptionCard({super.key, required this.itemId, this.onEnrolled});
  final String itemId;
  final VoidCallback? onEnrolled;

  @override
  ConsumerState<InstallmentOptionCard> createState() => _InstallmentOptionCardState();
}

class _InstallmentOptionCardState extends ConsumerState<InstallmentOptionCard> {
  bool _open = false;
  bool _agreed = false;
  bool _busy = false;
  String? _error;
  String? _doneReceipt;
  late final InstallmentPayer _payer = InstallmentPayer(ref);

  @override
  void dispose() {
    _payer.dispose();
    super.dispose();
  }

  Future<void> _start(Map<String, dynamic> quote) async {
    if (!ref.read(authStateProvider).isLoggedIn) {
      context.push('/login');
      return;
    }
    if (!InstallmentPayer.supported) {
      setState(() => _error = 'Online payment works in the Android / iOS app or on the website.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final svc = ref.read(installmentServiceProvider);
      final r = await svc.startPlan(widget.itemId, quote['policyVersion'].toString());
      final receipt = await _payer.pay(r.order);
      if (!mounted) return;
      setState(() => _doneReceipt = receipt);
      ref.invalidate(myInstallmentPlansProvider);
      ref.invalidate(myReceiptsProvider);
      widget.onEnrolled?.call();
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final quoteAsync = ref.watch(installmentQuoteProvider(widget.itemId));
    final quote = quoteAsync.valueOrNull;
    if (quote == null) return const SizedBox.shrink();

    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = AppTheme.primaryOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);
    final schedule = (quote['schedule'] is List) ? (quote['schedule'] as List).whereType<Map>().toList() : <Map>[];
    final months = quote['months'] ?? schedule.length;
    final first = schedule.isNotEmpty ? schedule.first['amountPaise'] as num? : null;
    final graceDays = quote['graceDays'] ?? 7;

    return Container(
      margin: const EdgeInsets.only(top: AppSpacing.lg),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF0F1A33) : const Color(0xFFEFF4FF),
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(color: accent.withValues(alpha: 0.25)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          InkWell(
            borderRadius: BorderRadius.circular(AppRadius.lg),
            onTap: () => setState(() => _open = !_open),
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: Row(
                children: [
                  Container(
                    width: AppSize.iconBox,
                    height: AppSize.iconBox,
                    decoration: BoxDecoration(
                      color: accent.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(AppRadius.md),
                    ),
                    child: Icon(Icons.calendar_month_rounded, color: accent, size: 22),
                  ),
                  const SizedBox(width: AppSpacing.md),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Pay in $months monthly installments',
                            style: AppText.cardTitle.copyWith(color: textPrimary)),
                        const SizedBox(height: AppSpacing.xs),
                        Text(
                          first != null
                              ? 'Start today with ${rupeesFromPaise(first)} · No extra charge'
                              : 'No extra charge',
                          style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted),
                        ),
                      ],
                    ),
                  ),
                  Icon(_open ? Icons.expand_less_rounded : Icons.expand_more_rounded, color: accent),
                ],
              ),
            ),
          ),
          if (_open) ...[
            Divider(height: 1, color: accent.withValues(alpha: 0.2)),
            Padding(
              padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.md, AppSpacing.lg, AppSpacing.lg),
              child: _doneReceipt != null
                  ? _Done(receipt: _doneReceipt!)
                  : Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        ...schedule.map((r) {
                          final seq = r['seqNo'];
                          return Padding(
                            padding: const EdgeInsets.symmetric(vertical: AppSpacing.xs),
                            child: Row(
                              children: [
                                SizedBox(
                                  width: 72,
                                  child: Text('Kist #$seq',
                                      style: const TextStyle(fontSize: AppFontSize.body, color: AppTheme.textMuted)),
                                ),
                                Expanded(
                                  child: Text(seq == 1 ? 'Today' : shortDate(r['dueDate']?.toString()),
                                      style: TextStyle(fontSize: AppFontSize.body, color: textPrimary)),
                                ),
                                Text(rupeesFromPaise(r['amountPaise'] as num?),
                                    style: TextStyle(
                                        fontSize: AppFontSize.body, fontWeight: FontWeight.w700, color: textPrimary)),
                              ],
                            ),
                          );
                        }),
                        const SizedBox(height: AppSpacing.xs),
                        Row(
                          children: [
                            const Expanded(
                              child: Text('Total', style: TextStyle(fontSize: AppFontSize.body, color: AppTheme.textMuted)),
                            ),
                            Text(rupeesFromPaise(quote['fullPricePaise'] as num?),
                                style: AppText.cardTitle.copyWith(color: textPrimary)),
                          ],
                        ),
                        const SizedBox(height: AppSpacing.md),
                        InkWell(
                          onTap: () => setState(() => _agreed = !_agreed),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              SizedBox(
                                width: AppSpacing.xl,
                                height: AppSpacing.xl,
                                child: Checkbox(
                                  value: _agreed,
                                  onChanged: (v) => setState(() => _agreed = v ?? false),
                                  activeColor: AppTheme.primaryBlue,
                                ),
                              ),
                              const SizedBox(width: AppSpacing.md),
                              Expanded(
                                child: Text(
                                  'I understand that if an installment is not paid within $graceDays days of its due date, '
                                  'access to the program (videos, PDFs, live classes, tests) pauses, and opens again as soon '
                                  'as I pay. My progress stays safe.',
                                  style: const TextStyle(fontSize: AppFontSize.caption, height: 1.4, color: AppTheme.textMuted),
                                ),
                              ),
                            ],
                          ),
                        ),
                        Align(
                          alignment: Alignment.centerLeft,
                          child: TextButton(
                            onPressed: () => launchUrl(Uri.parse('https://finalattemptias.com/refund-policy'),
                                mode: LaunchMode.externalApplication),
                            child: const Text('Refund policy & terms', style: TextStyle(fontSize: AppFontSize.caption)),
                          ),
                        ),
                        if (_error != null) ...[
                          Container(
                            padding: const EdgeInsets.all(AppSpacing.md),
                            decoration: BoxDecoration(
                              color: AppTheme.error.withValues(alpha: 0.1),
                              borderRadius: BorderRadius.circular(AppRadius.md),
                            ),
                            child: Text(_error!, style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.error)),
                          ),
                          const SizedBox(height: AppSpacing.md),
                        ],
                        SizedBox(
                          height: AppSize.button,
                          child: ElevatedButton(
                            onPressed: (!_agreed || _busy) ? null : () => _start(quote),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: AppTheme.primaryBlue,
                              foregroundColor: Colors.white,
                              disabledBackgroundColor: AppTheme.primaryBlue.withValues(alpha: 0.4),
                              disabledForegroundColor: Colors.white70,
                              elevation: 0,
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
                            ),
                            child: _busy
                                ? const SizedBox(
                                    width: 20,
                                    height: 20,
                                    child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white))
                                : Text(first != null
                                    ? 'Pay first installment ${rupeesFromPaise(first)}'
                                    : 'Start installment plan'),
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

class _Done extends StatelessWidget {
  const _Done({required this.receipt});
  final String receipt;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Icon(Icons.check_circle_rounded, color: Color(0xFF10B981), size: 36),
        const SizedBox(height: AppSpacing.sm),
        Text('First installment paid. You are enrolled!',
            textAlign: TextAlign.center,
            style: AppText.cardTitle.copyWith(color: AppTheme.textPrimaryOf(context))),
        if (receipt.isNotEmpty) ...[
          const SizedBox(height: AppSpacing.xs),
          Text('Receipt: $receipt',
              textAlign: TextAlign.center, style: const TextStyle(fontSize: AppFontSize.caption, color: AppTheme.textMuted)),
        ],
        const SizedBox(height: AppSpacing.md),
        OutlinedButton(
          onPressed: () => context.push('/student/payments'),
          child: const Text('See installments & receipts'),
        ),
      ],
    );
  }
}
