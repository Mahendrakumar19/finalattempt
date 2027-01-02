import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:razorpay_flutter/razorpay_flutter.dart';
import '../../providers/downloads_provider.dart';
import '../../providers/auth_provider.dart';
import '../../models/downloads_model.dart';
import '../../core/theme/app_theme.dart';
import '../../core/services/api_service.dart';
import '../../widgets/loading_shimmer.dart';
import '../../widgets/apple_pressable.dart';
import '../../widgets/apple_sheet.dart';
import '../../widgets/app_toast.dart';
import '../../widgets/empty_state.dart';
import 'package:url_launcher/url_launcher.dart';

class FaPublicationsScreen extends ConsumerStatefulWidget {
  const FaPublicationsScreen({super.key});

  @override
  ConsumerState<FaPublicationsScreen> createState() => _FaPublicationsScreenState();
}

class _FaPublicationsScreenState extends ConsumerState<FaPublicationsScreen> {
  String _searchQuery = '';
  final TextEditingController _searchController = TextEditingController();

  Razorpay? _razorpay;
  PublicationBookModel? _activePurchasingBook;
  Map<String, dynamic>? _activeShippingAddress;
  String? _pendingOrderId;
  bool _isProcessingPayment = false;

  @override
  void initState() {
    super.initState();
    if (!kIsWeb) {
      _razorpay = Razorpay();
      _razorpay?.on(Razorpay.EVENT_PAYMENT_SUCCESS, _handlePaymentSuccess);
      _razorpay?.on(Razorpay.EVENT_PAYMENT_ERROR, _handlePaymentError);
      _razorpay?.on(Razorpay.EVENT_EXTERNAL_WALLET, _handleExternalWallet);
    }
  }

  @override
  void dispose() {
    if (!kIsWeb) {
      _razorpay?.clear();
    }
    _searchController.dispose();
    super.dispose();
  }

  void _handlePaymentSuccess(PaymentSuccessResponse response) async {
    try {
      final apiService = ref.read(apiServiceProvider);
      final book = _activePurchasingBook;
      final address = _activeShippingAddress;

      await apiService.post('/payments/verify-publication-order', data: {
        'razorpayPaymentId': response.paymentId,
        'razorpayOrderId': response.orderId ?? _pendingOrderId,
        'razorpaySignature': response.signature ?? '',
        'bookTitle': book?.title ?? 'Publication Book',
        'bookId': book?.id,
        'editionYear': book?.edition,
        'language': book?.language,
        'price': book?.price ?? 0,
        'deliveryFee': 0,
        'amount': book?.price ?? 0,
        'shippingAddress': address ?? {},
      });

      if (mounted) {
        _showOrderSuccessDialog(response.paymentId ?? '');
      }
    } catch (e) {
      if (mounted) {
        AppToast.error(context, 'Payment verification failed: $e', title: 'Payment Error');
      }
    } finally {
      if (mounted) {
        setState(() {
          _isProcessingPayment = false;
          _activePurchasingBook = null;
          _activeShippingAddress = null;
          _pendingOrderId = null;
        });
      }
    }
  }

  void _handlePaymentError(PaymentFailureResponse response) {
    if (mounted) {
      setState(() => _isProcessingPayment = false);
      AppToast.error(context, response.message ?? 'Payment was cancelled or failed.', title: 'Payment Failed');
    }
  }

  void _handleExternalWallet(ExternalWalletResponse response) {
    if (mounted) {
      AppToast.info(context, 'Redirected to wallet: ${response.walletName}');
    }
  }

  void _showOrderSuccessDialog(String paymentId) {
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.sheet)),
        backgroundColor: AppTheme.cardBgOf(context),
        title: Row(
          children: [
            const Icon(Icons.check_circle_rounded, color: Color(0xFF10B981), size: 28),
            const SizedBox(width: AppSpacing.md),
            Text('Order Confirmed!', style: AppText.headerTitle.copyWith()),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Your book parcel order has been successfully placed. Our team will pack and dispatch your book shortly.',
              style: TextStyle(fontSize: AppFontSize.body, height: 1.4),
            ),
            const SizedBox(height: AppSpacing.md),
            Container(
              padding: const EdgeInsets.all(AppSpacing.md),
              decoration: BoxDecoration(
                color: const Color(0xFF10B981).withValues(alpha: 0.1),
                borderRadius: BorderRadius.circular(AppRadius.md),
              ),
              child: Text(
                'Payment ID: $paymentId',
                style: const TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.bold, color: Color(0xFF047857)),
              ),
            ),
          ],
        ),
        actions: [
          ElevatedButton(
            onPressed: () => Navigator.of(ctx).pop(),
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF10B981),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
            ),
            child: const Text('Great, Done', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
          ),
        ],
      ),
    );
  }

  void _startInAppOrder(PublicationBookModel book) {
    // Free items are PDFs: open them instead of starting a paid order.
    if (book.isFree) {
      if (book.fileUrl != null) {
        launchUrl(Uri.parse(book.fileUrl!), mode: LaunchMode.externalApplication);
      }
      return;
    }
    final nameCtrl = TextEditingController();
    final phoneCtrl = TextEditingController();
    final addressCtrl = TextEditingController();
    final pincodeCtrl = TextEditingController();
    final cityCtrl = TextEditingController();
    final stateCtrl = TextEditingController(text: 'Bihar');

    final authState = ref.read(authStateProvider);
    if (authState.userName != null && authState.userName!.isNotEmpty) {
      nameCtrl.text = authState.userName!;
    }

    AppleSheet.show(
      context: context,
      initialChildSize: 0.85,
      builder: (sheetContext) {
        final textPrimary = AppTheme.textPrimaryOf(sheetContext);
        final textMuted = AppTheme.textMutedOf(sheetContext);
        final borderCol = AppTheme.borderOf(sheetContext);

        return StatefulBuilder(
          builder: (context, setSheetState) {
            return SingleChildScrollView(
              padding: EdgeInsets.fromLTRB(20, AppSpacing.sm, 20, MediaQuery.of(sheetContext).viewInsets.bottom + AppSpacing.xl),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Row(
                        children: [
                          const Icon(Icons.local_shipping_rounded, color: Color(0xFFD97706), size: 22),
                          const SizedBox(width: AppSpacing.sm),
                          Text(
                            'Delivery Details',
                            style: AppText.headerTitle.copyWith(color: textPrimary),
                          ),
                        ],
                      ),
                      IconButton(
                        icon: const Icon(Icons.close_rounded),
                        onPressed: () => Navigator.of(sheetContext).pop(),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  Text(
                    'Order: ${book.title}',
                    style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w700, color: textMuted),
                  ),
                  const SizedBox(height: AppSpacing.xs),
                  Row(
                    children: [
                      Text(
                        'Total Payable: ₹${book.price.toStringAsFixed(0)}',
                        style: AppText.sectionTitle.copyWith(color: const Color(0xFF10B981)),
                      ),
                      const SizedBox(width: AppSpacing.sm),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                        decoration: BoxDecoration(
                          color: const Color(0xFF10B981).withValues(alpha: 0.15),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: const Text('Free Shipping', style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.bold, color: Color(0xFF047857))),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.lg),
                  _buildAddressField('Full Name *', nameCtrl, Icons.person_outline, borderCol, textPrimary, textMuted),
                  const SizedBox(height: AppSpacing.md),
                  _buildAddressField('Mobile Number (for Courier Tracking) *', phoneCtrl, Icons.phone_outlined, borderCol, textPrimary, textMuted, keyboardType: TextInputType.phone),
                  const SizedBox(height: AppSpacing.md),
                  _buildAddressField('Complete House / Street Address *', addressCtrl, Icons.home_outlined, borderCol, textPrimary, textMuted, maxLines: 2),
                  const SizedBox(height: AppSpacing.md),
                  Row(
                    children: [
                      Expanded(
                        child: _buildAddressField('Pincode *', pincodeCtrl, Icons.pin_drop_outlined, borderCol, textPrimary, textMuted, keyboardType: TextInputType.number),
                      ),
                      const SizedBox(width: AppSpacing.md),
                      Expanded(
                        child: _buildAddressField('City / District *', cityCtrl, Icons.location_city_outlined, borderCol, textPrimary, textMuted),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.md),
                  _buildAddressField('State *', stateCtrl, Icons.map_outlined, borderCol, textPrimary, textMuted),
                  const SizedBox(height: 20),
                  SizedBox(
                    width: double.infinity,
                    child: ApplePressable(
                      onTap: () async {
                        if (nameCtrl.text.trim().isEmpty ||
                            phoneCtrl.text.trim().isEmpty ||
                            addressCtrl.text.trim().isEmpty ||
                            pincodeCtrl.text.trim().isEmpty ||
                            cityCtrl.text.trim().isEmpty) {
                          AppToast.error(context, 'Please fill all required delivery details.');
                          return;
                        }

                        Navigator.of(sheetContext).pop();
                        await _processBookPayment(
                          book,
                          {
                            'fullName': nameCtrl.text.trim(),
                            'mobile': phoneCtrl.text.trim(),
                            'address': addressCtrl.text.trim(),
                            'pincode': pincodeCtrl.text.trim(),
                            'city': cityCtrl.text.trim(),
                            'state': stateCtrl.text.trim(),
                          },
                        );
                      },
                      child: Container(
                        padding: const EdgeInsets.symmetric(vertical: AppSpacing.lg),
                        decoration: BoxDecoration(
                          gradient: const LinearGradient(
                            colors: [Color(0xFFD97706), Color(0xFFF59E0B)],
                          ),
                          borderRadius: BorderRadius.circular(AppRadius.card),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            const Icon(Icons.lock_outline_rounded, color: Colors.white, size: 18),
                            const SizedBox(width: AppSpacing.sm),
                            Text(
                              'Pay ₹${book.price.toStringAsFixed(0)} & Place Order',
                              style: const TextStyle(color: Colors.white, fontSize: AppFontSize.body, fontWeight: FontWeight.w800),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }

  Widget _buildAddressField(
    String label,
    TextEditingController controller,
    IconData icon,
    Color borderCol,
    Color textPrimary,
    Color textMuted, {
    TextInputType keyboardType = TextInputType.text,
    int maxLines = 1,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.bold, color: textMuted)),
        const SizedBox(height: AppSpacing.xs),
        TextField(
          controller: controller,
          keyboardType: keyboardType,
          maxLines: maxLines,
          style: TextStyle(fontSize: AppFontSize.body, color: textPrimary),
          decoration: InputDecoration(
            isDense: true,
            prefixIcon: Icon(icon, size: 18, color: textMuted),
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: BorderSide(color: borderCol)),
            enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: BorderSide(color: borderCol)),
            focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: const BorderSide(color: Color(0xFFD97706), width: 1.5)),
            contentPadding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.md),
          ),
        ),
      ],
    );
  }

  Future<void> _processBookPayment(PublicationBookModel book, Map<String, dynamic> shippingAddress) async {
    setState(() {
      _isProcessingPayment = true;
      _activePurchasingBook = book;
      _activeShippingAddress = shippingAddress;
    });

    try {
      final apiService = ref.read(apiServiceProvider);
      final authState = ref.read(authStateProvider);

      final orderRes = await apiService.post('/payments/create-publication-order', data: {
        'bookTitle': book.title,
        'price': book.price,
        'deliveryFee': 0,
      });

      final data = orderRes['data'] ?? orderRes;
      final gatewayOrderId = data['id'] ?? data['orderId'];
      _pendingOrderId = gatewayOrderId?.toString();

      final razorpayKey = data['key'] ?? 'rzp_test_TTzBxGpMqc0rAD';
      final rawAmount = data['amount'] ?? (book.price * 100).toInt();

      final options = {
        'key': razorpayKey,
        'amount': rawAmount,
        'currency': data['currency'] ?? 'INR',
        'name': 'Final Attempt Publications',
        'order_id': gatewayOrderId,
        'description': book.title,
        'prefill': {
          'name': shippingAddress['fullName'] ?? authState.userName ?? '',
          'contact': (shippingAddress['mobile']?.toString().isNotEmpty == true)
              ? shippingAddress['mobile']
              : (authState.userMobile ?? ''),
          'email': (shippingAddress['email']?.toString().isNotEmpty == true)
              ? shippingAddress['email']
              : (authState.userEmail ?? ''),
        },
        'theme': {'color': '#15803D'},
      };

      if (!kIsWeb && _razorpay != null) {
        _razorpay!.open(options);
      } else {
        final simVerify = await apiService.post('/payments/verify-publication-order', data: {
          'razorpayPaymentId': 'pay_sim_${DateTime.now().millisecondsSinceEpoch}',
          'razorpayOrderId': gatewayOrderId,
          'bookTitle': book.title,
          'bookId': book.id,
          'editionYear': book.edition,
          'language': book.language,
          'price': book.price,
          'deliveryFee': 0,
          'amount': book.price,
          'shippingAddress': shippingAddress,
        });

        if (simVerify['success'] == true) {
          if (mounted) _showOrderSuccessDialog('SIMULATED_SUCCESS');
        }
      }
    } catch (e) {
      if (mounted) {
        AppToast.error(context, 'Unable to initialize payment: $e');
        setState(() => _isProcessingPayment = false);
      }
    }
  }

  void _showTrackOrderModal() {
    final trackCtrl = TextEditingController();
    bool isSearching = false;
    List<dynamic> foundOrders = [];
    String? searchMsg;

    AppleSheet.show(
      context: context,
      initialChildSize: 0.75,
      builder: (sheetContext) {
        final textPrimary = AppTheme.textPrimaryOf(sheetContext);
        final textMuted = AppTheme.textMutedOf(sheetContext);
        final borderCol = AppTheme.borderOf(sheetContext);

        return StatefulBuilder(
          builder: (ctx, setModalState) {
            return Padding(
              padding: EdgeInsets.fromLTRB(20, AppSpacing.sm, 20, MediaQuery.of(sheetContext).viewInsets.bottom + 20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Row(
                        children: [
                          const Icon(Icons.local_shipping_rounded, color: Color(0xFFEC4899), size: 22),
                          const SizedBox(width: AppSpacing.sm),
                          Text(
                            'Track Book Order',
                            style: AppText.headerTitle.copyWith(color: textPrimary),
                          ),
                        ],
                      ),
                      IconButton(
                        icon: const Icon(Icons.close_rounded),
                        onPressed: () => Navigator.of(sheetContext).pop(),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  Text(
                    'Enter your Order ID, Payment ID, or 10-digit mobile number to track status:',
                    style: TextStyle(fontSize: AppFontSize.caption, color: textMuted),
                  ),
                  const SizedBox(height: AppSpacing.md),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: trackCtrl,
                          style: TextStyle(fontSize: AppFontSize.body, color: textPrimary),
                          decoration: InputDecoration(
                            isDense: true,
                            hintText: 'Order ID / Mobile Number',
                            hintStyle: TextStyle(fontSize: AppFontSize.caption, color: textMuted),
                            prefixIcon: Icon(Icons.search, size: 18, color: textMuted),
                            border: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: BorderSide(color: borderCol)),
                            enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: BorderSide(color: borderCol)),
                            focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(AppRadius.md), borderSide: const BorderSide(color: Color(0xFFEC4899), width: 1.5)),
                            contentPadding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.md),
                          ),
                        ),
                      ),
                      const SizedBox(width: AppSpacing.sm),
                      ElevatedButton(
                        onPressed: isSearching
                            ? null
                            : () async {
                                final q = trackCtrl.text.trim();
                                if (q.isEmpty) return;

                                setModalState(() {
                                  isSearching = true;
                                  searchMsg = null;
                                  foundOrders = [];
                                });

                                try {
                                  final api = ref.read(apiServiceProvider);
                                  final res = await api.get('/payments/track-book-order?query=$q');
                                  final data = res is Map ? (res['data'] ?? res['orders'] ?? []) : res;

                                  setModalState(() {
                                    isSearching = false;
                                    if (data is List && data.isNotEmpty) {
                                      foundOrders = data;
                                    } else {
                                      searchMsg = 'No book orders found matching "$q".';
                                    }
                                  });
                                } catch (e) {
                                  setModalState(() {
                                    isSearching = false;
                                    searchMsg = 'No active shipments found for this query.';
                                  });
                                }
                              },
                        style: ElevatedButton.styleFrom(
                          backgroundColor: const Color(0xFFEC4899),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.md)),
                          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.md),
                        ),
                        child: isSearching
                            ? const SizedBox(width: AppSpacing.lg, height: AppSpacing.lg, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                            : const Text('Track', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: AppFontSize.body)),
                      ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.lg),
                  if (searchMsg != null)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 20),
                      child: Center(
                        child: Text(searchMsg!, style: TextStyle(color: textMuted, fontSize: AppFontSize.caption)),
                      ),
                    ),
                  if (foundOrders.isNotEmpty)
                    Flexible(
                      child: ListView.separated(
                        shrinkWrap: true,
                        itemCount: foundOrders.length,
                        separatorBuilder: (_, __) => const SizedBox(height: AppSpacing.md),
                        itemBuilder: (ctx, i) {
                          final o = foundOrders[i] as Map<String, dynamic>;
                          final status = (o['deliveryStatus'] ?? o['status'] ?? 'PROCESSING').toString().toUpperCase();
                          final courier = o['courierPartner'] ?? o['courier_partner'];
                          final trackingNum = o['trackingNumber'] ?? o['tracking_number'];

                          return Container(
                            padding: const EdgeInsets.all(AppSpacing.md),
                            decoration: BoxDecoration(
                              color: AppTheme.cardBgOf(context),
                              borderRadius: BorderRadius.circular(AppRadius.md),
                              border: Border.all(color: borderCol),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                  children: [
                                    Expanded(
                                      child: Text(
                                        o['bookTitle']?.toString() ?? 'Publication Order',
                                        style: TextStyle(fontWeight: FontWeight.bold, fontSize: AppFontSize.body, color: textPrimary),
                                      ),
                                    ),
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                                      decoration: BoxDecoration(
                                        color: (status == 'DELIVERED' ? Colors.green : Colors.amber).withValues(alpha: 0.15),
                                        borderRadius: BorderRadius.circular(8),
                                      ),
                                      child: Text(
                                        status,
                                        style: TextStyle(
                                          fontSize: AppFontSize.caption,
                                          fontWeight: FontWeight.w800,
                                          color: status == 'DELIVERED' ? Colors.green : Colors.amber[800],
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: AppSpacing.sm),
                                Text(
                                  'Order ID: ${o['orderId'] ?? o['id']}',
                                  style: TextStyle(fontSize: AppFontSize.caption, color: textMuted),
                                ),
                                if (courier != null) ...[
                                  const SizedBox(height: AppSpacing.xs),
                                  Text(
                                    'Courier: $courier (AWB: ${trackingNum ?? "Pending"})',
                                    style: const TextStyle(fontSize: AppFontSize.caption, color: Color(0xFFD97706), fontWeight: FontWeight.w700),
                                  ),
                                ],
                              ],
                            ),
                          );
                        },
                      ),
                    ),
                ],
              ),
            );
          },
        );
      },
    );
  }

  void _showBookSheet(BuildContext context, PublicationBookModel book) {
    AppleSheet.show(
      context: context,
      initialChildSize: 0.65,
      builder: (sheetContext) {
        final textPrimary = AppTheme.textPrimaryOf(sheetContext);
        final textMuted = AppTheme.textMutedOf(sheetContext);

        return Padding(
          padding: const EdgeInsets.fromLTRB(20, AppSpacing.sm, 20, AppSpacing.xl),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 64,
                    height: 84,
                    decoration: BoxDecoration(
                      color: const Color(0xFFD97706).withValues(alpha: 0.1),
                      borderRadius: BorderRadius.circular(AppRadius.md),
                      border: Border.all(color: const Color(0xFFD97706).withValues(alpha: 0.25)),
                    ),
                    child: book.coverImage != null && book.coverImage!.isNotEmpty
                        ? ClipRRect(
                            borderRadius: BorderRadius.circular(AppRadius.md),
                            child: Image.network(book.coverImage!, fit: BoxFit.cover, errorBuilder: (_, __, ___) => const Icon(Icons.book_rounded, color: Color(0xFFD97706))),
                          )
                        : const Icon(Icons.book_rounded, color: Color(0xFFD97706), size: 32),
                  ),
                  const SizedBox(width: AppSpacing.lg),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          book.title,
                          style: AppText.sectionTitle.copyWith(color: textPrimary),
                        ),
                        const SizedBox(height: AppSpacing.xs),
                        if (book.author != null)
                          Text(
                            'By ${book.author}',
                            style: TextStyle(fontSize: AppFontSize.caption, color: textMuted),
                          ),
                        const SizedBox(height: AppSpacing.sm),
                        Row(
                          children: [
                            Text(
                              book.isFree ? 'FREE' : '₹${book.price.toStringAsFixed(0)}',
                              style: AppText.headerTitle.copyWith(
                                color: const Color(0xFF10B981),
                              ),
                            ),
                            if (book.mrp > book.price) ...[
                              const SizedBox(width: AppSpacing.sm),
                              Text(
                                '₹${book.mrp.toStringAsFixed(0)}',
                                style: TextStyle(
                                  fontSize: AppFontSize.body,
                                  decoration: TextDecoration.lineThrough,
                                  color: textMuted,
                                ),
                              ),
                            ],
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 20),
              if (book.description != null && book.description!.isNotEmpty) ...[
                Text(
                  'Book Overview',
                  style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.w700, color: textPrimary),
                ),
                const SizedBox(height: AppSpacing.sm),
                Text(
                  book.description!,
                  style: TextStyle(fontSize: AppFontSize.caption, color: textMuted, height: 1.4),
                ),
                const SizedBox(height: 20),
              ],
              SizedBox(
                width: double.infinity,
                child: ApplePressable(
                  onTap: () {
                    Navigator.of(sheetContext).pop();
                    _startInAppOrder(book);
                  },
                  child: Container(
                    padding: const EdgeInsets.symmetric(vertical: AppSpacing.lg),
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(
                        colors: [Color(0xFFD97706), Color(0xFFF59E0B)],
                      ),
                      borderRadius: BorderRadius.circular(AppRadius.card),
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(book.isFree ? Icons.download_rounded : Icons.shopping_bag_outlined, color: Colors.white, size: 18),
                        const SizedBox(width: AppSpacing.sm),
                        Text(
                          book.isFree ? 'Download PDF' : 'Order Official Book Copy',
                          style: const TextStyle(color: Colors.white, fontSize: AppFontSize.body, fontWeight: FontWeight.w800),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final booksAsync = ref.watch(publicationsProvider);
    final cardBg = AppTheme.cardBgOf(context);
    final textPrimary = AppTheme.textPrimaryOf(context);
    final textMuted = AppTheme.textMutedOf(context);
    final borderCol = AppTheme.borderOf(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Scaffold(
      backgroundColor: AppTheme.bgOf(context),
      appBar: AppleFrostedAppBar(
        leading: IconButton(
          icon: Icon(Icons.arrow_back_ios_new, size: 18, color: textPrimary),
          onPressed: () => Navigator.of(context).canPop() ? context.pop() : context.go('/'),
        ),
        title: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 24,
              height: 24,
              decoration: const BoxDecoration(
                shape: BoxShape.circle,
                color: Colors.white,
              ),
              child: ClipOval(
                child: Image.asset(
                  'assets/images/favicon.png',
                  fit: BoxFit.contain,
                ),
              ),
            ),
            const SizedBox(width: AppSpacing.sm),
            Text(
              'FA Publications & Books',
              style: AppText.sectionTitle.copyWith(color: textPrimary),
            ),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.local_shipping_outlined, color: Color(0xFFD97706)),
            tooltip: 'Track Order',
            onPressed: _showTrackOrderModal,
          ),
        ],
      ),
      body: Stack(
        children: [
          Column(
            children: [
              // Order Tracking & Search Banner
              Container(
                padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.md, AppSpacing.lg, AppSpacing.md),
                color: cardBg,
                child: Column(
                  children: [
                    // Track Order Quick Bar
                    ApplePressable(
                      onTap: _showTrackOrderModal,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.md),
                        decoration: BoxDecoration(
                          color: const Color(0xFFEC4899).withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(AppRadius.md),
                          border: Border.all(color: const Color(0xFFEC4899).withValues(alpha: 0.3)),
                        ),
                        child: const Row(
                          children: [
                            Icon(Icons.local_shipping_rounded, color: Color(0xFFEC4899), size: 20),
                            SizedBox(width: AppSpacing.md),
                            Expanded(
                              child: Text(
                                'Track an existing physical book parcel order',
                                style: TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.bold, color: Color(0xFFEC4899)),
                              ),
                            ),
                            Icon(Icons.arrow_forward_ios_rounded, color: Color(0xFFEC4899), size: 14),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),

                    // Search Bar
                    Container(
                      height: 44,
                      decoration: BoxDecoration(
                        color: isDark ? const Color(0xFF1E293B) : const Color(0xFFF1F5F9),
                        borderRadius: BorderRadius.circular(AppRadius.md),
                        border: Border.all(color: borderCol),
                      ),
                      child: TextField(
                        controller: _searchController,
                        onChanged: (val) => setState(() => _searchQuery = val.trim().toLowerCase()),
                        style: TextStyle(fontSize: AppFontSize.body, color: textPrimary),
                        decoration: InputDecoration(
                          hintText: 'Search publication books, notes...',
                          hintStyle: TextStyle(fontSize: AppFontSize.caption, color: textMuted),
                          prefixIcon: Icon(Icons.search, size: 18, color: textMuted),
                          suffixIcon: _searchQuery.isNotEmpty
                              ? IconButton(
                                  icon: Icon(Icons.clear, size: 16, color: textMuted),
                                  onPressed: () {
                                    _searchController.clear();
                                    setState(() => _searchQuery = '');
                                  },
                                )
                              : null,
                          border: InputBorder.none,
                          contentPadding: const EdgeInsets.symmetric(vertical: AppSpacing.md),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const Divider(height: 1),

              // Books Catalog
              Expanded(
                child: booksAsync.when(
                  loading: () => const ListSkeleton(count: 4, itemHeight: 130),
                  error: (err, _) => Center(
                    child: Text('Unable to load book catalog: $err', style: TextStyle(color: textMuted)),
                  ),
                  data: (books) {
                    if (books.isEmpty) {
                      return const EmptyState(
                        icon: Icons.menu_book_rounded,
                        title: 'Publications coming soon',
                        message: 'Our books and PDFs will be listed here.',
                      );
                    }
                    final activeBooks = books;

                    var filtered = activeBooks.where((b) {
                      if (_searchQuery.isNotEmpty) {
                        final title = b.title.toLowerCase();
                        final sub = (b.subtitle ?? '').toLowerCase();
                        return title.contains(_searchQuery) || sub.contains(_searchQuery);
                      }
                      return true;
                    }).toList();

                    return ListView.separated(
                      padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.lg, AppSpacing.lg, 140),
                      physics: const BouncingScrollPhysics(),
                      itemCount: filtered.length,
                      separatorBuilder: (_, __) => const SizedBox(height: AppSpacing.lg),
                      itemBuilder: (context, idx) {
                        final book = filtered[idx];
                        return ApplePressable(
                          onTap: () => _showBookSheet(context, book),
                          scaleDown: 0.98,
                          child: Container(
                            padding: const EdgeInsets.all(AppSpacing.lg),
                            decoration: BoxDecoration(
                              color: cardBg,
                              borderRadius: BorderRadius.circular(AppRadius.card),
                              border: Border.all(color: borderCol),
                            ),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                // Cover / Icon
                                Container(
                                  width: 76,
                                  height: 104,
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFEC4899).withValues(alpha: 0.12),
                                    borderRadius: BorderRadius.circular(AppRadius.md),
                                    border: Border.all(color: const Color(0xFFEC4899).withValues(alpha: 0.2)),
                                  ),
                                  child: book.coverImage != null
                                      ? ClipRRect(
                                          borderRadius: BorderRadius.circular(AppRadius.md),
                                          child: Image.network(
                                            book.coverImage!,
                                            fit: BoxFit.cover,
                                            errorBuilder: (_, __, ___) => const Center(
                                              child: Icon(Icons.book_rounded, color: Color(0xFFEC4899), size: 36),
                                            ),
                                          ),
                                        )
                                      : const Center(
                                          child: Icon(Icons.auto_stories_rounded, color: Color(0xFFEC4899), size: 36),
                                        ),
                                ),
                                const SizedBox(width: AppSpacing.lg),
                                // Details
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Container(
                                        padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: AppSpacing.xs),
                                        decoration: BoxDecoration(
                                          color: const Color(0xFFEC4899).withValues(alpha: 0.1),
                                          borderRadius: BorderRadius.circular(4),
                                        ),
                                        child: Text(
                                          book.edition ?? 'OFFICIAL PUBLICATION',
                                          style: const TextStyle(fontSize: AppFontSize.caption, fontWeight: FontWeight.bold, color: Color(0xFFEC4899)),
                                        ),
                                      ),
                                      const SizedBox(height: AppSpacing.xs),
                                      Text(
                                        book.title,
                                        style: TextStyle(fontSize: AppFontSize.body, fontWeight: FontWeight.bold, color: textPrimary),
                                        maxLines: 2,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                      if (book.subtitle != null) ...[
                                        const SizedBox(height: AppSpacing.xs),
                                        Text(
                                          book.subtitle!,
                                          style: TextStyle(fontSize: AppFontSize.caption, color: textMuted),
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                        ),
                                      ],
                                      const SizedBox(height: AppSpacing.md),
                                      Wrap(
                                        spacing: 8,
                                        runSpacing: 8,
                                        crossAxisAlignment: WrapCrossAlignment.center,
                                        alignment: WrapAlignment.spaceBetween,
                                        children: [
                                          Row(
                                            mainAxisSize: MainAxisSize.min,
                                            children: [
                                              Text(
                                                book.isFree ? 'FREE' : '₹${book.price.toInt()}',
                                                style: AppText.sectionTitle.copyWith(color: const Color(0xFFEC4899)),
                                              ),
                                              if (book.mrp > book.price) ...[
                                                const SizedBox(width: AppSpacing.sm),
                                                Text(
                                                  '₹${book.mrp.toInt()}',
                                                  style: TextStyle(
                                                    fontSize: AppFontSize.caption,
                                                    color: textMuted,
                                                    decoration: TextDecoration.lineThrough,
                                                  ),
                                                ),
                                              ],
                                            ],
                                          ),
                                          ApplePressable(
                                            onTap: () => _startInAppOrder(book),
                                            child: Container(
                                              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.sm),
                                              decoration: BoxDecoration(
                                                color: const Color(0xFFEC4899),
                                                borderRadius: BorderRadius.circular(AppRadius.sm),
                                              ),
                                              child: Row(
                                                mainAxisSize: MainAxisSize.min,
                                                children: [
                                                  Icon(book.isFree ? Icons.download_rounded : Icons.shopping_bag_outlined, color: Colors.white, size: 14),
                                                  const SizedBox(width: AppSpacing.xs),
                                                  Text(
                                                    book.isFree ? 'Download PDF' : 'Order Book',
                                                    style: const TextStyle(color: Colors.white, fontSize: AppFontSize.caption, fontWeight: FontWeight.bold),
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
                          ),
                        );
                      },
                    );
                  },
                ),
              ),
            ],
          ),
          if (_isProcessingPayment)
            Container(
              color: Colors.black.withValues(alpha: 0.4),
              child: const Center(
                child: CircularProgressIndicator(color: Color(0xFFD97706)),
              ),
            ),
        ],
      ),
    );
  }
}
