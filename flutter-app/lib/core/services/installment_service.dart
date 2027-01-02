import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'api_service.dart';

/// Student side of /api/installments and /api/receipts (same API the website uses).
/// All amounts from the server are in paise.
final installmentServiceProvider = Provider<InstallmentService>((ref) {
  return InstallmentService(ref.read(apiServiceProvider));
});

/// The student's installment plans.
final myInstallmentPlansProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) {
  return ref.read(installmentServiceProvider).myPlans();
});

/// Every receipt of the student (full payments, test series, installments).
final myReceiptsProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) {
  return ref.read(installmentServiceProvider).myReceipts();
});

/// Installment offer for one course / test series, or null when it is not offered.
final installmentQuoteProvider =
    FutureProvider.autoDispose.family<Map<String, dynamic>?, String>((ref, itemId) {
  return ref.read(installmentServiceProvider).quote(itemId);
});

class InstallmentService {
  InstallmentService(this._api);
  final ApiService _api;

  Map<String, dynamic> _ok(dynamic res) {
    if (res is Map && res['success'] == true) {
      return {'data': res['data']};
    }
    throw (res is Map && res['error'] != null) ? res['error'].toString() : 'Something went wrong. Please try again.';
  }

  Future<Map<String, dynamic>?> quote(String itemId) async {
    try {
      final d = _ok(await _api.get('/installments/quote/${Uri.encodeComponent(itemId)}'))['data'];
      if (d is Map && d['installmentsOffered'] == true) return Map<String, dynamic>.from(d);
    } catch (_) {}
    return null;
  }

  /// Creates the plan and the Razorpay order for the first installment.
  Future<({String planId, Map<String, dynamic> order})> startPlan(String itemId, String policyVersion) async {
    final d = _ok(await _api.post('/installments/plans', data: {
      'itemId': itemId,
      'acceptPolicy': true,
      'policyVersion': policyVersion,
    }))['data'] as Map;
    return (planId: d['planId'].toString(), order: Map<String, dynamic>.from(d['order'] as Map));
  }

  /// Razorpay order for the next due amount (or a custom amount in rupees).
  Future<Map<String, dynamic>> createOrder(String planId, {double? amountRupees}) async {
    final d = _ok(await _api.post('/installments/plans/$planId/order',
        data: amountRupees != null ? {'amount': amountRupees} : <String, dynamic>{}))['data'];
    return Map<String, dynamic>.from(d as Map);
  }

  /// Confirms a Razorpay payment on the server. Returns the receipt number.
  Future<String> verify({required String orderId, required String paymentId, required String signature}) async {
    final d = _ok(await _api.post('/installments/verify', data: {
      'razorpay_order_id': orderId,
      'razorpay_payment_id': paymentId,
      'razorpay_signature': signature,
    }))['data'];
    return (d is Map ? d['receiptNo'] : null)?.toString() ?? '';
  }

  Future<List<Map<String, dynamic>>> myPlans() async {
    final d = _ok(await _api.get('/installments/me'))['data'];
    return (d is List) ? d.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList() : [];
  }

  Future<List<Map<String, dynamic>>> myReceipts() async {
    final d = _ok(await _api.get('/receipts/my'))['data'];
    return (d is List) ? d.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList() : [];
  }

  /// Receipt picture (PNG) by receipt number.
  Future<Uint8List> receiptPng(String receiptNumber) async {
    final data = await _api.get(
      '/receipts/${Uri.encodeComponent(receiptNumber)}.png',
      options: Options(responseType: ResponseType.bytes),
    );
    return Uint8List.fromList(List<int>.from(data as List));
  }
}

/// ₹ from paise, Indian grouping (₹1,23,456).
String rupeesFromPaise(num? paise) {
  final r = (paise ?? 0) / 100;
  final whole = r.truncate();
  final s = whole.toString();
  String grouped;
  if (s.length <= 3) {
    grouped = s;
  } else {
    final last3 = s.substring(s.length - 3);
    var rest = s.substring(0, s.length - 3);
    final parts = <String>[];
    while (rest.length > 2) {
      parts.insert(0, rest.substring(rest.length - 2));
      rest = rest.substring(0, rest.length - 2);
    }
    if (rest.isNotEmpty) parts.insert(0, rest);
    grouped = '${parts.join(',')},$last3';
  }
  final paisePart = ((r - whole) * 100).round();
  return paisePart == 0 ? '₹$grouped' : '₹$grouped.${paisePart.toString().padLeft(2, '0')}';
}

/// "12 Jan 2027" from "2027-01-12" or an ISO time.
String shortDate(String? ymd) {
  if (ymd == null || ymd.isEmpty) return '—';
  final d = DateTime.tryParse(ymd);
  if (d == null) return ymd;
  const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  final l = ymd.length == 10 ? d : d.toLocal();
  return '${l.day} ${m[l.month - 1]} ${l.year}';
}
