import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/services/storage_service.dart';
import '../core/services/auth_service.dart';

final authStateProvider = StateNotifierProvider<AuthNotifier, AuthState>((ref) {
  return AuthNotifier(
    ref.read(authServiceProvider),
    ref.read(storageServiceProvider),
  );
});

class AuthState {
  final bool isLoggedIn;
  final String? userId;
  final String? userName;
  final String? userEmail;
  final String? userRole;
  final String? userMobile;
  final String? avatarUrl;
  final String? targetExam;
  final bool isLoading;
  final String? error;

  const AuthState({
    this.isLoggedIn = false,
    this.userId,
    this.userName,
    this.userEmail,
    this.userRole,
    this.userMobile,
    this.avatarUrl,
    this.targetExam,
    this.isLoading = false,
    this.error,
  });

  AuthState copyWith({
    bool? isLoggedIn,
    String? userId,
    String? userName,
    String? userEmail,
    String? userRole,
    String? userMobile,
    String? avatarUrl,
    bool clearAvatar = false,
    String? targetExam,
    bool? isLoading,
    String? error,
  }) => AuthState(
    isLoggedIn: isLoggedIn ?? this.isLoggedIn,
    userId: userId ?? this.userId,
    userName: userName ?? this.userName,
    userEmail: userEmail ?? this.userEmail,
    userRole: userRole ?? this.userRole,
    userMobile: userMobile ?? this.userMobile,
    avatarUrl: clearAvatar ? null : (avatarUrl ?? this.avatarUrl),
    targetExam: targetExam ?? this.targetExam,
    isLoading: isLoading ?? this.isLoading,
    error: error,
  );
}

class AuthNotifier extends StateNotifier<AuthState> {
  final AuthService _authService;
  final StorageService _storage;

  AuthNotifier(this._authService, this._storage) : super(const AuthState()) {
    _init();
  }

  void _init() {
    if (_storage.isLoggedIn()) {
      _loadFromStorage(isLoggedIn: true);
      refreshProfile();
    }
  }

  void _loadFromStorage({bool? isLoggedIn, bool? isLoading}) {
    final avatar = _storage.getAvatarUrl();
    state = state.copyWith(
      isLoggedIn: isLoggedIn,
      isLoading: isLoading,
      userId: _storage.getUserId(),
      userName: _storage.getUserName(),
      userEmail: _storage.getUserEmail(),
      userRole: _storage.getUserRole(),
      userMobile: _storage.getUserMobile(),
      targetExam: _storage.getTargetExam(),
      avatarUrl: avatar,
      clearAvatar: avatar == null,
    );
  }

  /// Pulls the latest name, mobile, exam and photo from the server,
  /// so changes made on the website show up in the app too.
  Future<void> refreshProfile() async {
    final user = await _authService.fetchMe();
    if (user != null && mounted && state.isLoggedIn) _loadFromStorage();
  }

  Future<String?> login(String email, String password) async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final result = await _authService.login(email, password);
      if (result['success'] == true) {
        _loadFromStorage(isLoggedIn: true, isLoading: false);
        refreshProfile();
        return null;
      } else {
        state = state.copyWith(isLoading: false, error: result['error']);
        return result['error']?.toString() ?? 'Login failed';
      }
    } catch (e) {
      state = state.copyWith(isLoading: false, error: e.toString());
      return e.toString();
    }
  }

  Future<String?> register({
    required String fullName,
    required String mobile,
    required String email,
    required String password,
    required String targetExam,
  }) async {
    state = state.copyWith(isLoading: true, error: null);
    try {
      final result = await _authService.register(
        fullName: fullName,
        mobile: mobile,
        email: email,
        password: password,
        targetExam: targetExam,
      );
      if (result['success'] == true) {
        _loadFromStorage(isLoggedIn: true, isLoading: false);
        refreshProfile();
        return null;
      } else {
        state = state.copyWith(isLoading: false, error: result['error']);
        return result['error']?.toString() ?? 'Registration failed';
      }
    } catch (e) {
      state = state.copyWith(isLoading: false, error: e.toString());
      return e.toString();
    }
  }

  /// Saves on the server first; the phone copy is only updated when the server accepts it.
  Future<String?> updateProfile({
    required String name,
    String? mobile,
    String? targetExam,
  }) async {
    final error = await _authService.updateProfile(
      fullName: name,
      mobile: mobile,
      targetExam: targetExam,
    );
    if (error == null) _loadFromStorage();
    return error;
  }

  Future<String?> uploadAvatar(List<int> bytes, String filename) async {
    final error = await _authService.uploadAvatar(
      bytes,
      filename,
      state.userName ?? _storage.getUserName() ?? 'Student',
    );
    if (error == null) _loadFromStorage();
    return error;
  }

  Future<void> logout() async {
    await _authService.logout();
    state = const AuthState();
  }
}
