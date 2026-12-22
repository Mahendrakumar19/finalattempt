# App redesign plan (Flutter)

Total: 30 screens + 4 sheets/modals. Theme: `lib/core/theme/app_theme.dart`. Shared widgets: `lib/widgets/`.

## Screenshot kaise lenge (sasta tareeka)
- `flutter run -d web-server --web-port 5555` chalao, phir built-in browser ko 390x844 (phone) size par set karke har route kholo.
- Har screen ke liye 2 shots: light + dark (jahan dark mode hai), aur empty/loading state jahan data na ho.
- Files: `design/screens/<nn>-<route>.png` (example: `01-splash.png`).
- Login wale screens ke liye ek test student account chahiye (seed file se).

## Order (phase-wise)
Pehle foundation, phir sabse zyada use hone wale screens.

### Phase 0 – Design system (sab screens isi par chalenge)
- Colors, fonts, spacing, radius, shadows `app_theme.dart` me tokens ke roop me.
- Common components: button, card, `course_card`, `swipeable_package_card`, `app_shell` (bottom nav), `top_header_actions`, `loading_shimmer`, `app_toast`, `apple_sheet`.

### Phase 1 – Entry + Home (first impression)
| # | Screen | Route | File |
|---|---|---|---|
| 1 | Splash | /splash | splash/splash_screen.dart |
| 2 | Login | /login | auth/login_screen.dart |
| 3 | Register | /register | auth/register_screen.dart |
| 4 | Home | / | home/home_screen.dart (1814 lines, split karna hai) |
| 5 | Explore | /explore | explore/explore_screen.dart |
| – | Global search, Notifications (modals) | – | widgets/global_search_modal.dart, notifications_modal.dart |

### Phase 2 – Paisa wale flows (purchase / enroll)
| # | Screen | Route | File |
|---|---|---|---|
| 6 | Courses list | /courses | courses/courses_screen.dart |
| 7 | Course detail | /courses/:id | courses/course_detail_screen.dart |
| 8 | Test series catalog | /test-series | test_series/test_series_catalog_screen.dart |
| 9 | Test series detail | /test-series/:id | test_series/test_series_detail_screen.dart (1537 lines) |

### Phase 3 – Student area
| # | Screen | Route | File |
|---|---|---|---|
| 10 | Dashboard | /student/dashboard | student/dashboard_screen.dart (1662 lines) |
| 11 | Profile | /student/profile | student/profile_screen.dart |
| 12 | Course viewer | (from dashboard) | student/course_viewer_screen.dart |
| – | Mains upload (modal) | – | student/upload_mains_modal.dart |

### Phase 4 – Test lena
| # | Screen | Route | File |
|---|---|---|---|
| 13 | Instructions | /test/:id/instructions | test_series/test_instructions_screen.dart |
| 14 | Test player | /test/:id/attempt | test_series/test_player_screen.dart (+ live_camera_proctor_widget) |
| 15 | Result | (after submit) | test_series/test_result_screen.dart |

### Phase 5 – Content / padhai
| # | Screen | Route | File |
|---|---|---|---|
| 16 | Current affairs | /current-affairs | current_affairs/current_affairs_screen.dart |
| 17 | CA article | /current-affairs/article/:slug | current_affairs/ca_article_screen.dart |
| 18 | Blog | /blog | blog/blog_screen.dart |
| 19 | Blog detail | /blog/:id | blog/blog_detail_screen.dart |
| 20 | PYQ | /pyq | pyq/pyq_screen.dart |
| 21 | Syllabus & strategy | /syllabus-strategy | syllabus_strategy/syllabus_strategy_screen.dart |
| 22 | Chat | /chat | chat/chat_screen.dart |

### Phase 6 – Downloads (ek hi template se 5 screens)
| # | Screen | Route |
|---|---|---|
| 23 | FA publications | /downloads/fa-publication |
| 24 | NCERT books | /downloads/ncert |
| 25 | Toppers copies | /downloads/toppers-copies |
| 26 | Useful documents | /downloads/useful-documents |
| 27 | Value added mains | /downloads/value-added-mains |

### Phase 7 – Info pages
| # | Screen | Route |
|---|---|---|
| 28 | About | /about |
| 29 | Achievers | /achievers |
| 30 | Faculty | /faculty |

## Har screen ke liye checklist
1. Screenshot (pehle wala) lo.
2. Problems note karo: spacing, font size, contrast, tap target < 48px, empty/error/loading state, chhoti screen par overflow.
3. Naya design banao, phir code update karo.
4. "After" screenshot lo aur pehle wale se compare karo.

## Notes
- Downloads ke 5 screens ek common list/grid widget me merge ho sakte hain, jisse kaam kam hoga.
- Home, dashboard, test series detail aur test player 950–1800 lines ki files hain. Redesign se pehle inhe chhote widgets me todna sasta padega.
- `FEATURE_PARITY_AUDIT.md` dekh lena, taaki web me jo screens hain par app me nahi, wo bhi list me aa jayein.
