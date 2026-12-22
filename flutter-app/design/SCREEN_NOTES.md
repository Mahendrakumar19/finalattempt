# Screen-by-screen design notes (before redesign)

Screenshots: `design/screens/`. Taken 2026-12-23 at 390×844 (phone), light mode, from the web build against the live API.

## Problems that repeat everywhere (fix once in Phase 0)
1. **Header is different on almost every screen.** Some screens have back + title + theme + bell + language + avatar (Courses, Profile, PYQ). Others have only a title (Blog, Achievers, Faculty) or only back + title (Toppers, About). Make one `AppHeader` widget.
2. **Titles get cut off** because the 4 action icons take the space: "Online Cour…", "Test Series …", "Student P…", "Previous Ye…", "Syllabus & …", "Mentorship…", "Hello, …". Put only the title + one action on inner screens; keep the full action set on Home only.
3. **Bottom nav shows on some inner screens and not others.** Missing on Course detail, Dashboard, Profile, Blog, PYQ, Downloads, About. Decide: tabs (Home, Tests, Mentorship, Explore, Search) always show nav; pushed detail screens never do.
4. **Two language switches** on Current Affairs (ENG/हिंदी chips + EN globe). Keep one.
5. **Empty states are plain** (grey icon + one line). Achievers and Faculty show a fully blank page with no message, no back button and no loader.
6. Cream background + white cards + navy/blue + many accent colours (pink, green, orange, purple). Needs a fixed token set.

## Per screen
| # | Screen | File | What's wrong |
|---|---|---|---|
| 02 | Login | 02-login.jpg | Big empty gap between heading and form; form floats mid-screen. Footer tagline + blue line add nothing. No OTP login. |
| 03 | Register | 03-register.jpg | 5 fields + checkbox on one screen; button falls below the fold on small phones. "Target Exam" has a floating label while others don't. No +91 prefix. |
| 04 | Home | 04-home-*.jpg | Greeting truncated ("Good Morning…"). 9 quick-action tiles in a 3×3 grid all look the same weight; labels are tiny all-caps. Banner carousel text is unreadable at phone size (it's a poster image). Test series card titles get cut off. |
| 05 | Explore | 05-explore.jpg | Good structure (grouped list). Hindi row mixes scripts. Long list; could use a search at top. |
| 06 | Courses | 06-courses.jpg | Cards show only image + "Mains" + "0 enrolled": **no course title, no price**. "0 enrolled" hurts trust; hide when 0. Filter chips in 2 rows take a lot of space. |
| 07 | Course detail | 07-course-detail.jpg | Subtitle text is dark on dark blue (invisible). Page is almost empty below "About this course": no syllabus, faculty, schedule, FAQs. Enroll button is inside the hero, not sticky at the bottom. |
| 08 | Test series catalog | 08-test-series-catalog.jpg | "₹0 Validity" is a broken label (should be "Free" / validity days). Card is very tall; only 1.5 cards fit on screen. |
| 09 | Test series detail | 09-test-series-detail.jpg | Catalog says "10 Mocks" but detail shows "All Tests (0) – No tests found". **Check: data or a bug.** Empty state should still show the package overview instead. |
| 10 | Dashboard | 10-dashboard.jpg | Name truncated ("Hello, …"). Top tabs scroll off screen ("Mains Subm…"). Two progress bars at 0% look broken; hide or show "Not started". |
| 11 | Profile | 11-profile.jpg | Shows internal User ID to students. Each field in its own card makes the page very long. Edit button styled as a grey card, not a button. |
| 16 | Current affairs | 16-current-affairs.jpg | Empty white box inside the hero card (search field with no placeholder?). Double language switch. Month picker takes a full row. |
| 18 | Blog | 18-blog.jpg | No back button, no header actions, no bottom nav — looks like a different app. Category label colour is the same orange for every category. |
| 20 | PYQ | 20-pyq.jpg | Clean. Title truncated. Folder icons are generic. |
| 21 | Syllabus & strategy | 21-syllabus-strategy.jpg | Big navy "Download PDF" button repeated on every card is heavy; use an icon button. Description cut mid-sentence. |
| 22 | Chat | 22-chat.jpg | Sent bubbles show the student's email as a message (looks like test data, check). No day separators; timestamps tiny. Header title truncated. |
| 23 | FA publications | 23-fa-publications.jpg | Placeholder book icons instead of covers. Pink theme differs from the rest of the app. |
| 24 | NCERT | 24-ncert.jpg | **Bug: shows "Explore &rarr;"**: HTML entity printed as text. Each subject uses a different colour; fine, but too many. |
| 25 | Toppers copies | 25-toppers-copies.jpg | Empty, and the empty state is plain. Search bar shown even with no data. |
| 28 | About | 28-about.jpg | Almost empty: only logo + address. No about text, contact, map, socials. |
| 29 | Achievers | 29-achievers.jpg | **Blank page.** No back button, no loader, no empty message. |
| 30 | Faculty | 30-faculty.jpg | **Blank page.** Same as Achievers. |

## Not captured yet
- Splash (too fast), Useful documents, Value added mains, CA article, Blog detail, Course viewer, Test instructions / player / result (need a test started), modals (search, notifications, mains upload).

## Quick bugs found (fixed 2026-12-23, not committed)
- [x] NCERT `&rarr;` shown as text → now `→`.
- [x] Achievers and Faculty blank → live API returns `[]`; both now show an "coming soon" empty state (new `widgets/empty_state.dart`). Faculty name was also white on a white card.
- [x] Course card title invisible (white on white) and no price → title dark, price/FREE shown, enrolled count hidden when 0.
- [x] Course detail faint line under title (grey "0 enrolled" on dark blue) → white text, hidden when 0.
- [x] "₹0 Validity" → "FREE · 180 days access" / "₹X · N days access".
- [ ] Test series "10 Mocks" but 0 tests: **data, not a bug.** `totalTests` is typed by admin; live has 0 published quizzes for "72nd BPSC Prelims Free Full Length" and both BPSC Mains (MDP) series. Publish the tests in admin, or make the catalog count real quizzes.
