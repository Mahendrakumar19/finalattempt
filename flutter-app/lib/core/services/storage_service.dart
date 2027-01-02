import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'token_reader.dart';

final storageServiceProvider = Provider<StorageService>((ref) {
  throw UnimplementedError('Override in ProviderScope');
});

final sharedPreferencesProvider = FutureProvider<SharedPreferences>((ref) async {
  return SharedPreferences.getInstance();
});

class StorageService {
  final SharedPreferences _prefs;

  StorageService(this._prefs);

  SharedPreferences get prefs => _prefs;

  static const _keyToken = 'auth_token';
  static const _keyRefreshToken = 'refresh_token';
  static const _keyUserId = 'user_id';
  static const _keyUserName = 'user_name';
  static const _keyUserEmail = 'user_email';
  static const _keyUserRole = 'user_role';
  static const _keyUserMobile = 'user_mobile';
  static const _keyTargetExam = 'user_target_exam';
  static const _keyAvatarUrl = 'user_avatar_url';

  Future<void> saveToken(String token) async {
    await _prefs.setString(_keyToken, token);
  }

  Future<String?> getToken() async {
    final webToken = getWebToken();
    if (webToken != null && webToken.isNotEmpty) {
      return webToken;
    }
    return _prefs.getString(_keyToken);
  }

  Future<void> saveRefreshToken(String token) async {
    await _prefs.setString(_keyRefreshToken, token);
  }

  Future<String?> getRefreshToken() async => _prefs.getString(_keyRefreshToken);

  Future<void> saveUserSession({
    required String userId,
    required String name,
    required String email,
    required String role,
    String? mobile,
  }) async {
    await _prefs.setString(_keyUserId, userId);
    await _prefs.setString(_keyUserName, name);
    await _prefs.setString(_keyUserEmail, email);
    await _prefs.setString(_keyUserRole, role);
    if (mobile != null && mobile.isNotEmpty) {
      await _prefs.setString(_keyUserMobile, mobile);
    }
  }

  Future<void> saveUserProfile({
    required String name,
    String? mobile,
    String? targetExam,
  }) async {
    await _prefs.setString(_keyUserName, name);
    if (mobile != null) await _prefs.setString(_keyUserMobile, mobile);
    if (targetExam != null) await _prefs.setString(_keyTargetExam, targetExam);
  }

  /// Saves whatever the server says about the user (used after /auth/me and profile saves).
  Future<void> saveServerProfile(Map<String, dynamic> u) async {
    String? str(dynamic v) => v?.toString();
    final name = str(u['fullName'] ?? u['name']);
    if (name != null && name.isNotEmpty) await _prefs.setString(_keyUserName, name);
    final email = str(u['email']);
    if (email != null && email.isNotEmpty) await _prefs.setString(_keyUserEmail, email);
    final role = str(u['role']);
    if (role != null && role.isNotEmpty) await _prefs.setString(_keyUserRole, role);
    final id = str(u['id']);
    if (id != null && id.isNotEmpty) await _prefs.setString(_keyUserId, id);
    final mobile = str(u['mobile']);
    if (mobile != null && mobile.isNotEmpty) await _prefs.setString(_keyUserMobile, mobile);
    final exam = str(u['targetExam']);
    if (exam != null && exam.isNotEmpty) await _prefs.setString(_keyTargetExam, exam);
    if (u.containsKey('avatarUrl')) {
      final avatar = str(u['avatarUrl']);
      if (avatar != null && avatar.isNotEmpty) {
        await _prefs.setString(_keyAvatarUrl, avatar);
      } else {
        await _prefs.remove(_keyAvatarUrl);
      }
    }
  }

  String? getAvatarUrl() => _prefs.getString(_keyAvatarUrl);
  String? getUserId() => _prefs.getString(_keyUserId);
  String? getUserName() => _prefs.getString(_keyUserName);
  String? getUserEmail() => _prefs.getString(_keyUserEmail);
  String? getUserRole() => _prefs.getString(_keyUserRole);
  String? getUserMobile() => _prefs.getString(_keyUserMobile);
  String? getTargetExam() => _prefs.getString(_keyTargetExam);
  String getLanguage() => _prefs.getString('app_language_preference') ?? 'en';

  bool isLoggedIn() {
    final webToken = getWebToken();
    if (webToken != null && webToken.isNotEmpty) {
      return true;
    }
    final token = _prefs.getString(_keyToken);
    return token != null && token.isNotEmpty;
  }

  Future<void> clearSession() async {
    await _prefs.remove(_keyToken);
    await _prefs.remove(_keyRefreshToken);
    await _prefs.remove(_keyUserId);
    await _prefs.remove(_keyUserName);
    await _prefs.remove(_keyUserEmail);
    await _prefs.remove(_keyUserRole);
    await _prefs.remove(_keyUserMobile);
    await _prefs.remove(_keyTargetExam);
    await _prefs.remove(_keyAvatarUrl);
  }
}
