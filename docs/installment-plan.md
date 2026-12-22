# Installment Payment + Course Access System — Inspection aur Plan

> Status: **sirf plan hai, abhi kuch build nahi hua.** Spec ke section 14 ke hisaab se pehle inspection aur plan; aapke "haan" ke baad hi code shuru hoga.
> Date: 22 Dec 2026

---

## 0. Ek nazar mein (TL;DR)

- Razorpay ka existing flow (test series + publications + full course payment) **waisa hi rahega**. Installments uske bagal mein ek naya, alag flow hoga jo wahi Razorpay account aur wahi webhook URL use karega.
- Course access aaj `lms_enrollments` se khulta hai (`lmsDB.isEnrolled`). Suspension ke liye enrollment **delete nahi karenge**. `lms_enrollments` par ek `accessStatus` column (`active` / `suspended`) lagega, aur saare access checks ise dekhenge. Progress (`lms_progress`, `course_progress`) ko kabhi touch nahi karenge.
- Naye tables: `installment_plans`, `installments`, `payments` + `payment_allocations` (koi bhi amount, online/offline ledger), `receipt_counters`, `user_notifications`, `razorpay_webhook_events`, `reminder_log`, `access_suspensions`. Admin audit ke liye **pehle se bani** `admin_audit_logs` table hi reuse hogi.
- Reminders aaj sirf **email (Zoho SMTP)** se ja sakte hain, kyunki wahi already set up hai. WhatsApp/SMS ka koi provider abhi code mein nahi hai (OTP mein bhi SMS sirf console par log hota hai). Isliye WhatsApp ke liye aapka decision chahiye (section 7).
- Inspection mein kuch **pehle se maujood security gaps** mile (section 1.7). Ye installment kaam se alag hain, lekin installment flow inhe copy nahi karega.

---

## 0.1 Aapke decisions (22 Dec 2026) — inke hisaab se plan update hua

| Sawal | Aapka jawab | Plan mein kya badla |
|---|---|---|
| Scope | **Sab mein** installment flow | Courses **aur** test series dono (section 2.9). Books/publications mein nahi, kyunki wo physical product hai aur ek baar ship hota hai. |
| Extra fee | **Nahi** | Total = price, bas months mein bata hua (₹10,000 → 3,333 / 3,333 / 3,334). |
| 7 din baad | **Sab band** | Lessons, videos, PDFs, live class, us course/series ke tests, course chat room: sab band (section 3.7). Sirf general "support" chat khula rahega, taaki student payment ke liye contact kar sake. Progress fir bhi safe. |
| Reminder | **User aur admin dono ko** | Student: email + website/app ke andar notification. Admin: admin panel mein notification + roz ka summary (Telegram/email) (section 3.8). |
| Cash students | Cash dene wale students ke liye bhi installment; admin unka account banaye, unhe bhi reminders mile | Haan, ho sakta hai. Poora design section 8 mein. |
| Amount | Admin manual amount daal sake, student jitna bhi de, online/offline kisi bhi method se, sab track ho | Kist ki jagah **payment ledger** (section 2.3): koi bhi amount, sabse purani baki kist par apne-aap lagta hai. Email hamesha zaroori. Receipt number abhi, design baad mein. |
| Razorpay | "Connect karke check karo" | Jo check hua wo section 1.8 mein. Dashboard ka webhook page dekhne ke liye aapka Razorpay login chahiye. |

---

## 1. Aaj kya hai (code padh kar mila)

### 1.1 Stack
- **Frontend:** `frontend/`, Next.js `16.2.9`, React `19.2.4`, Tailwind. Checkout client components mein hai (`'use client'`). Docs `frontend/node_modules/next/dist/docs/` mein hain; maine `01-app/02-guides` (scripts, forms, data-security, self-hosting) dekhe. Plan mein koi naya Next.js feature nahi chahiye: wahi client-component + `fetch` pattern use hoga jo aaj chal raha hai.
- **Backend:** `backend/`, Express + MySQL (`mysql2` pool + Prisma `5.13`), `npm run build` = `prisma generate && tsc`, start = `node dist/backend/server.js`.
- **Schema kaise banta hai:** koi Prisma migrations folder nahi hai. Tables `db.ts` ke startup bootstrap mein `CREATE TABLE IF NOT EXISTS` / `ALTER TABLE ... ADD COLUMN` se bante hain (lagbhag 57 jagah). `lms_enrollments.expiresAt` jaise kuch columns DB mein hain par `schema.prisma` mein **nahi**. Isliye **`prisma db push` kabhi mat chalana**: wo aise columns drop kar sakta hai.

### 1.2 Razorpay integration (3 alag flows)

| Flow | File | Kya karta hai |
|---|---|---|
| Course / full test series | `backend/routes/payments.ts` → `/api/payments/create-order`, `/api/payments/verify`, `/api/payments/webhook` (aur `/api/create-order`, `/api/verify-payment` alias, kyunki router `/api` par bhi mount hai) | Server-side price (`getItemPricePaise`), order `notes` mein `courseId` + `userId`. Verify: HMAC signature + Razorpay se order/payment fetch karke amount/item/user match. Phir `grantCourseAccessAtomic()` ek Prisma transaction mein `lms_enrollments` (paid) + `user_entitlements` (FULL) banata hai. |
| Test series packages | `backend/routes/testSeriesPurchase.ts` (mounted `/api/test-series-purchase` aur `/api/test-series/purchase`) + `services/testSeriesOrderService.ts` | `orders` + `order_items` tables, `idempotency_key` unique, `gateway_order_id` unique. `fulfillOrder()` status `PAID` check karke entitlements deta hai. Webhook: `/webhooks/razorpay`, `timingSafeEqual` signature check. |
| Publications (books) | `payments.ts` → `/create-publication-order`, `/verify-publication-order` | `db.saveBookOrder`, phir shipping email. |

- Razorpay client: `backend/services/razorpay.ts` (production mein keys na hon to startup par throw).
- Raw body: `server.ts:105` mein 4 webhook paths (`/api/test-series-purchase/webhooks/razorpay`, `/api/test-series/purchase/webhooks/razorpay`, `/api/webhooks/razorpay`, `/api/payments/webhook`) par `express.raw()` lagta hai, taaki HMAC sahi bane.
- Frontend: `frontend/src/utils/loadRazorpay.ts` (checkout.js script load karta hai). Use karne wale: `app/courses/[id]/EnrollmentCard.tsx` (course checkout), `app/test-series/program/[slug]/page.tsx`, `components/BookCheckoutModal.tsx`, `components/PublicationCheckoutModal.tsx`. API calls `@/services/auth` ke `createRazorpayOrder` / `verifyRazorpayPayment` se.
- Note: task brief mein `db.createTestSeriesOrder` ka naam tha, par wo function code mein **nahi mila**. Test series orders `TestSeriesOrderService.createOrder()` banata hai.

### 1.3 Student auth
- `backend/middleware/auth.ts`: `authenticate` (Bearer header ya `accessToken` httpOnly cookie, JWT verify), `optionalAuth`, `isStaffRequest`.
- `backend/middleware/role.ts`: `requireRole(...)`, `requireAdmin`, `requireCounselor`, `requireStudent`, etc. Admin / superadmin / `admin-master` sab roles bypass karte hain.
- `routes/lms.ts` mein `authenticateAdminLms` alag helper hai (admin LMS routes ke liye).

### 1.4 Course access / entitlements
- **Course ka main gate:** `lmsDB.isEnrolled(userId, courseId)` (`db.ts:6054`). Ye `lms_enrollments` (id/slug matching, `expiresAt IS NULL OR > NOW()`) aur `user_entitlements` (`status='ACTIVE'`, `expires_at`) dono dekhta hai.
  - Use hota hai: curriculum (`GET /api/lms/courses/:id/sections`, locked lessons ke video URLs chhupata hai), `GET /api/lms/enrollments/check/:courseId`, quizzes access (`lms.ts:1036+`), aur `db.ts` mein kai jagah (total ~20 call sites: `db.ts` 9, `lms.ts` 9, `payments.ts` 1, `entitlementService.ts` 2).
- **`services/entitlementService.ts`:** test-series quiz access (`hasQuizAccess`, `hasSeriesAccess`). Ye Prisma se `lms_enrollments.findFirst` karta hai **bina expiry check ke**, isliye suspension check ko yahan bhi lagana padega.
- **Tables:** `lms_courses` (`fee`, `discountedFee`, `duration` = **free text** jaise "6 Months", `NULL` bhi ho sakta hai), `lms_enrollments` (unique `userId+courseId`, `paymentStatus` enum `pending/paid/free`, `expiresAt`), `user_entitlements` (status `ACTIVE/EXPIRED/REVOKED/SUPERSEDED`), `orders`, `order_items`, `test_series_plans`.
- **Admin revoke aaj:** `DELETE /api/lms/admin/enrollments` enrollment row **delete** kar deta hai. Progress alag table (`lms_progress`) mein hai, isliye bachi rehti hai. Lekin installment suspension ke liye delete nahi, flag chahiye.
- **Progress:** `lms_progress` (unique `userId+lessonId`), `course_progress`. Inhe kabhi delete/update nahi karna.

### 1.5 Notifications
- **Email:** `services/email.ts`, nodemailer + Zoho SMTP (`smtp.zoho.in`, env `ZOHO_EMAIL` / `ZOHO_PASSWORD`). Startup par `verifyEmailConnection()`. Reminder emails ke liye ready.
- **Admin alerts:** `services/alertService.ts`, Telegram bot (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`) + generic `NOTIFICATION_WEBHOOK_URL`. `notifyPaymentSuccess` already hai. Admin ko "X students suspended today" jaisa summary yahin se bhej sakte hain. (Local `.env` mein ye Telegram keys nahi hain; VPS par hain ya nahi, aap confirm karein.)
- **WhatsApp / SMS:** koi provider integrate nahi hai. `routes/auth.ts:298` par comment hai "log to console until MSG91 is wired up". `settings.whatsappLink` sirf ek contact link hai, API nahi.

### 1.6 Cron / scheduled jobs
- Koi cron library nahi. `server.ts` ke `httpServer.listen` callback mein `setInterval` jobs chalte hain: YouTube sync (30 min), Daily Quiz autogen (`DAILY_QUIZ_AUTOGEN=off` se band), Places in News (`PLACE_IN_NEWS_AUTOGEN=off`), Hindi translation warm-up.
- Ye in-process hain, yaani agar pm2 ko cluster mode mein 2 instances par chalaya to job do baar chalega. Installment cron ko isse bachana hai (section 3.5).

### 1.7 Inspection mein mile pehle se maujood gaps (installment se alag, follow-up)
Ye abhi chhede nahi gaye. Inhe alag task mein theek karna chahiye:
1. **`/api/test-series/purchase/order/verify`**: signature tabhi check hota hai jab `razorpaySignature` bheja jaye. Bina signature bheje `fulfillOrder` chal jata hai. Matlab koi bhi logged-in user apne `CREATED` order ko bina payment ke `PAID` kar sakta hai.
2. **Razorpay fail hone par fake order:** `payments.ts` aur `testSeriesPurchase.ts` mein `razorpay.orders.create` fail ho to `order_ts_*` / `order_sim_*` id ban jati hai. `/order/verify` mein `order_sim_` par signature skip hota hai, **production mein bhi**. Point 1 ke saath mila kar ye free access ka raasta hai.
3. **Hardcoded secret fallback** (`'4ViOK1...'`) `testSeriesPurchase.ts` aur `verify-publication-order` mein. Brief ke mutabik ise aap khud rotate/hatayenge; installment code ise kabhi use nahi karega.
4. **`/api/payments/webhook`** mein event dedupe nahi hai. `grantCourseAccessAtomic` `findFirst`-then-`create` karta hai, isliye do parallel webhooks race kar sakte hain (enrollment unique key bachati hai, entitlement row duplicate ban sakti hai).
5. **`fulfillOrder`** order row ko lock (`SELECT ... FOR UPDATE`) nahi karta. Verify + webhook ek saath aaye to entitlements do baar ban sakti hain.
6. `verify-publication-order` amount ko client body se leta hai, server se nahi.

### 1.8 Razorpay connection check (22 Dec 2026)
Sirf read-only checks kiye; koi order/payment nahi banaya, koi setting nahi badli.
- **Local `backend/.env` ki keys:** `rzp_test_...` (test mode) hain, aur ye wahi pair hai jo code mein hardcoded fallback hai. Razorpay API ne in par **`401 Authentication failed`** diya, yaani ye test keys ab valid nahi hain (revoke/regenerate ho chuki hain). Local par Razorpay test karne ke liye nayi **test mode** keys dashboard se banani padengi.
- **Live keys** VPS ke `.env` mein honi chahiye; wahan se check nahi kar sakta (VPS access nahi hai). VPS par ye chala kar dekh sakte hain ki key `rzp_live_` hai ya `rzp_test_` (secret print nahi hoga):
  `cd backend && node -e "require('dotenv').config(); console.log((process.env.RAZORPAY_KEY_ID||'').slice(0,9), !!process.env.RAZORPAY_WEBHOOK_SECRET)"`
- **`RAZORPAY_WEBHOOK_SECRET`** local `.env` mein set **nahi** hai. Code tab `RAZORPAY_KEY_SECRET` ko webhook secret maan leta hai, jo tabhi chalega jab dashboard mein webhook secret bhi wahi daala gaya ho. VPS par confirm karna hai.
- **Live site par webhook routes** (bina signature POST karke dekha, sirf error aana chahiye tha):
  - `https://finalattemptias.com/api/payments/webhook` → `Missing Razorpay webhook signature` ✔ (route zinda hai)
  - `https://finalattemptias.com/api/test-series-purchase/webhooks/razorpay` → `Missing Razorpay signature header` ✔
  - `https://finalattemptias.com/api/webhooks/razorpay` → **`Cannot POST`** ✘. `server.ts:105` mein is path ko raw body milta hai, lekin koi router mount nahi hai. Agar Razorpay dashboard mein yahi URL laga hai to aaj **saare webhooks fail** ho rahe hain.
- **Dashboard webhook page (aapke screenshot se, 22 Dec):** "You have not setup any webhook". Yaani Razorpay account mein **koi webhook bana hi nahi hai**.
  - Matlab aaj course aur test series ka access **sirf browser wale verify** se khulta hai. Student ne pay kiya aur verify se pehle tab band ho gaya ya net chala gaya, to paisa kat jayega lekin access nahi khulega. Use admin ko manually dena padega.
  - Installments ke liye webhook **zaroori** hai: reminder ke baad student kabhi bhi pay karega, aur auto-restore webhook ke bina bharosemand nahi hoga.
  - Razorpay mein webhooks Test mode aur Live mode mein **alag-alag** hote hain. Screenshot mein mode nahi dikh raha; dono mode mein check karna hai.
- **Abhi webhook add karne mein ek dikkat:** code mein do alag webhook handler hain. Test series wala handler (`/api/test-series-purchase/webhooks/razorpay`) jab koi course payment pehchaan nahi pata, to `404` lautata hai. Razorpay `404` ko failure maanta hai, baar-baar retry karta hai, aur lagatar fail hone par webhook ko **apne-aap disable** kar deta hai. Isliye dono URL ek saath add karna theek nahi.
- **Recommendation:**
  1. Installment build ke pehle step mein ek hi dispatcher URL banayenge (section 3.3): `https://finalattemptias.com/api/payments/webhook`. Ye course, test series aur installment teeno payments sambhalega, aur unknown payment par `200` lautayega.
  2. Wo deploy hone ke baad aap dashboard mein **Live mode** mein webhook add karein: URL upar wala; events `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`; ek naya strong secret.
  3. Wahi secret VPS ke `backend/.env` mein `RAZORPAY_WEBHOOK_SECRET` mein daal kar `pm2 restart <backend> --update-env`.
  4. Razorpay ka "test webhook" bhej kar dekhein ki status `200` aaye.
  - Agar build se pehle hi course payments ko safe karna hai, to abhi sirf `https://finalattemptias.com/api/payments/webhook` add kar sakte hain (secret VPS `.env` mein daal kar). Ye route unknown payments par bhi `200` deta hai. Test series wala URL abhi **mat** add karna.
- **Update (22 Dec):** aapne dashboard mein webhook add kar diya hai. Main use dekh nahi paya (mera Chrome Razorpay mein logged in nahi hai), isliye URL, events, mode aur VPS par secret, ye chaaron baatein aapki taraf se confirm karni hain (section 7, sawal 1).
- **Update 2 (22 Dec):** `RAZORPAY_WEBHOOK_SECRET` VPS par set aur backend restart. Check: sahi secret se signed dummy event par live `/api/payments/webhook` ne `200` diya, galat signature par `400`. Secret server par sahi hai. Dashboard ka URL/mode/events abhi bhi aapko dekhne hain, aur pehli asli payment ke baad Razorpay Deliveries mein `200` dekhna hai.

---

## 2. Database changes

Sab amounts **paise (INT/BIGINT)** mein; dates IST ke hisaab se `DATE` (due date) aur `DATETIME(3)` (events). Engine InnoDB, utf8mb4. Bootstrap pattern wahi hoga jo `db.ts` mein hai (`CREATE TABLE IF NOT EXISTS`). Sath mein ek SQL file `backend/migrations/2027_01_installments.sql` bhi hogi taaki VPS par backup ke baad haath se chala sakein, aur `schema.prisma` mein models (sirf typing ke liye; `db push` nahi).

### 2.1 `installment_plans` — ek student + ek course = ek plan
```sql
CREATE TABLE IF NOT EXISTS installment_plans (
  id               VARCHAR(36)  NOT NULL PRIMARY KEY,
  user_id          VARCHAR(36)  NOT NULL,
  item_type        ENUM('course','test_series') NOT NULL,
  course_id        VARCHAR(100) NOT NULL,          -- lms_courses.id / TestSeries.id (canonical id, slug nahi)
  ts_order_id      VARCHAR(36)  NULL,              -- test series ke liye: orders.id (kaunsa package/cart)
  enrollment_id    VARCHAR(36)  NULL,              -- lms_enrollments.id, pehli kist ke baad
  total_amount     INT          NOT NULL,          -- paise, purchase ke waqt ki price (snapshot)
  installment_count TINYINT     NOT NULL,          -- = course months
  start_date       DATE         NOT NULL,          -- pehli kist ki date (IST)
  status           ENUM('pending_first','active','completed','suspended','cancelled') NOT NULL DEFAULT 'pending_first',
  policy_version   VARCHAR(20)  NOT NULL,          -- jo policy student ne accept ki
  policy_accepted_at DATETIME(3) NOT NULL,
  policy_accepted_ip VARCHAR(64) NULL,
  created_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  open_key         VARCHAR(150) GENERATED ALWAYS AS (IF(status IN ('pending_first','active','suspended'), CONCAT(user_id,':',course_id), NULL)) STORED,
  UNIQUE KEY uq_plan_open (open_key),              -- ek course par ek hi chalu plan
  KEY idx_plan_user (user_id),
  KEY idx_plan_course_status (course_id, status)
);
```
`open_key` ka trick: MySQL mein multiple `NULL` unique key ko nahi todte, to completed/cancelled plans jitne bhi hon, chalu plan ek hi rahega. (MySQL 5.7+/MariaDB 10.2+ chahiye; VPS ka version confirm karna hai. Agar purana hai to ye check app code mein `SELECT ... FOR UPDATE` se karenge.)

### 2.2 `installments` — har mahine ki kist
```sql
CREATE TABLE IF NOT EXISTS installments (
  id              VARCHAR(36) NOT NULL PRIMARY KEY,
  plan_id         VARCHAR(36) NOT NULL,
  seq_no          TINYINT     NOT NULL,            -- 1..N
  amount          INT         NOT NULL,            -- paise
  due_date        DATE        NOT NULL,            -- IST date
  paid_amount     INT         NOT NULL DEFAULT 0,  -- paise; payment_allocations ka total (cache, ledger se dobara ban sakta hai)
  status          ENUM('due','partial','paid','waived','cancelled') NOT NULL DEFAULT 'due',
  paid_at         DATETIME(3) NULL,                -- jab paid_amount >= amount hua
  original_due_date DATE      NULL,                -- admin ne date badli ho to purani
  created_at      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_inst_plan_seq (plan_id, seq_no),
  KEY idx_inst_due (status, due_date),             -- cron isi index se chalega
  CONSTRAINT fk_inst_plan FOREIGN KEY (plan_id) REFERENCES installment_plans(id) ON DELETE RESTRICT
);
```
"Overdue" alag status nahi hai. Wo `status IN ('due','partial') AND due_date < today` se nikalta hai, taaki status aur date kabhi out of sync na hon. Kist tabhi `paid` jab `paid_amount >= amount`; kam aaya to `partial` (aur reminder/suspension ke liye wo abhi bhi baki ginti hai).

### 2.3 `payments` + `payment_allocations` — har paisa ka ledger (online + offline, koi bhi amount)
Aapka decision: **student jitna bhi de, jis bhi method se, sab track ho.** Isliye payment kist se seedha nahi judta. Pehle payment ledger mein aata hai, phir system use sabse purani baki kist par **allocate** karta hai.

```sql
CREATE TABLE IF NOT EXISTS payments (
  id                  VARCHAR(36)  NOT NULL PRIMARY KEY,
  plan_id             VARCHAR(36)  NOT NULL,
  user_id             VARCHAR(36)  NOT NULL,
  amount              INT          NOT NULL,       -- paise; jo asal mein mila (koi bhi amount, > 0)
  currency            CHAR(3)      NOT NULL DEFAULT 'INR',
  method              ENUM('razorpay','cash','upi_direct','bank_transfer','cheque','other') NOT NULL,
  status              ENUM('created','captured','failed','refunded','voided') NOT NULL DEFAULT 'created',
  razorpay_order_id   VARCHAR(64)  NULL,
  razorpay_payment_id VARCHAR(64)  NULL,
  reference_no        VARCHAR(100) NULL,           -- UPI UTR / cheque no. / bank ref (offline)
  receipt_no          VARCHAR(30)  NULL,           -- hamara receipt number (auto), receipt design baad mein
  collected_by        VARCHAR(36)  NULL,           -- admin id (offline entry); online mein NULL
  received_on         DATE         NULL,           -- offline: jis din paisa mila (entry baad mein ho sakti hai)
  note                VARCHAR(500) NULL,
  source              ENUM('checkout_verify','webhook','admin_entry') NULL,
  failure_reason      VARCHAR(255) NULL,
  voided_at           DATETIME(3)  NULL,
  voided_by           VARCHAR(36)  NULL,
  void_reason         VARCHAR(255) NULL,
  created_at          DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  captured_at         DATETIME(3)  NULL,
  UNIQUE KEY uq_pay_rzp_order (razorpay_order_id),     -- NULL kai ho sakte hain (offline)
  UNIQUE KEY uq_pay_rzp_payment (razorpay_payment_id), -- same online payment do baar nahi
  UNIQUE KEY uq_pay_receipt (receipt_no),              -- receipt number do baar nahi
  UNIQUE KEY uq_pay_reference (method, reference_no),  -- same UTR/cheque do baar entry nahi
  KEY idx_pay_plan (plan_id, status),
  KEY idx_pay_day (method, received_on)                -- daily cash report
);

CREATE TABLE IF NOT EXISTS payment_allocations (
  id             BIGINT      NOT NULL AUTO_INCREMENT PRIMARY KEY,
  payment_id     VARCHAR(36) NOT NULL,
  installment_id VARCHAR(36) NOT NULL,
  amount         INT         NOT NULL,             -- paise, is kist par kitna laga
  created_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_alloc (payment_id, installment_id),
  KEY idx_alloc_inst (installment_id)
);
```
- **Allocation rule:** payment pehle sabse purani baki kist mein jaata hai, bacha hua agli mein, phir agli. Jaise kist ₹3,333 / ₹3,333 / ₹3,334:
  - Student ne ₹2,000 diya → kist 1 `partial` (₹2,000 / ₹3,333).
  - Phir ₹5,000 diya → kist 1 ke baki ₹1,333 + kist 2 ke ₹3,333 + ₹334 kist 3 mein. Kist 1 aur 2 `paid`, kist 3 `partial`.
- **Plan ka total kabhi paar nahi:** ek plan mein total captured ≤ plan ka total. Zyada amount (online ya offline) reject, ya admin ke liye "₹X zyada hai" warning aur entry rok di jati hai.
- **Hamesha hisaab mil jayega:** `installments.paid_amount` = us kist ki allocations ka total; plan ka "baki" = total − saare captured (non-voided) payments. Nightly check dono ko compare karega aur farak ho to admin ko alert.
- **Void:** galat entry delete nahi hoti. `status='voided'`, uski allocations hata kar dobara allocate (re-run), aur access dobara check (zaroorat ho to suspend).

### 2.4 `razorpay_webhook_events` — webhook retries/duplicates ke liye
```sql
CREATE TABLE IF NOT EXISTS razorpay_webhook_events (
  event_id     VARCHAR(64)  NOT NULL PRIMARY KEY,  -- header x-razorpay-event-id
  event_type   VARCHAR(50)  NOT NULL,
  entity_id    VARCHAR(64)  NULL,                  -- payment/order id
  received_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  processed_at DATETIME(3)  NULL,
  result       VARCHAR(50)  NULL                   -- processed / ignored / error
);
```

### 2.5 `reminder_log` — ek reminder ek hi baar
```sql
CREATE TABLE IF NOT EXISTS reminder_log (
  id             BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
  installment_id VARCHAR(36)  NOT NULL,
  reminder_type  ENUM('D_MINUS_5','D_MINUS_1','D_DUE','D_PLUS_2','D_PLUS_5','SUSPENDED','RESTORED','MANUAL') NOT NULL,
  channel        ENUM('email','whatsapp','sms','in_app','admin') NOT NULL,   -- in_app = student ka notification, admin = admin panel
  due_date_snapshot DATE      NOT NULL,            -- admin ne date badli to naye cycle ke reminders phir jayenge
  status         ENUM('sent','failed','skipped') NOT NULL,
  error          VARCHAR(255) NULL,
  sent_at        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_reminder (installment_id, reminder_type, channel, due_date_snapshot)
);
```
Cron pehle row `INSERT` karta hai (unique key = lock), phir bhejta hai, phir status update karta hai. Do instance ek saath chalein to bhi ek hi email jayega. (`MANUAL` type ke liye `due_date_snapshot` mein bhejne ki date daalenge taaki admin din mein ek baar resend kar sake.)

### 2.6 `access_suspensions` — suspension ka history
```sql
CREATE TABLE IF NOT EXISTS access_suspensions (
  id             VARCHAR(36)  NOT NULL PRIMARY KEY,
  user_id        VARCHAR(36)  NOT NULL,
  course_id      VARCHAR(100) NOT NULL,
  plan_id        VARCHAR(36)  NULL,
  installment_id VARCHAR(36)  NULL,                -- kis kist ki wajah se
  reason         ENUM('installment_overdue','admin_manual') NOT NULL,
  suspended_at   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  suspended_by   VARCHAR(36)  NULL,                -- NULL = system/cron
  restored_at    DATETIME(3)  NULL,
  restored_by    VARCHAR(36)  NULL,
  restore_reason ENUM('payment','admin_manual','waiver') NULL,
  open_key       VARCHAR(150) GENERATED ALWAYS AS (IF(restored_at IS NULL, CONCAT(user_id,':',course_id), NULL)) STORED,
  UNIQUE KEY uq_susp_open (open_key),              -- ek course par ek hi khuli suspension
  KEY idx_susp_user (user_id)
);
```

### 2.7 `lms_enrollments` par naye columns (access ka asli gate)
```sql
ALTER TABLE lms_enrollments ADD COLUMN accessStatus ENUM('active','suspended') NOT NULL DEFAULT 'active';
ALTER TABLE lms_enrollments ADD COLUMN suspendedAt DATETIME NULL;
ALTER TABLE lms_enrollments ADD COLUMN installmentPlanId VARCHAR(36) NULL;
```
Default `active` hai, isliye aaj ke saare enrolled students par koi asar nahi. `paymentStatus` enum (`pending/paid/free`) ko nahi chhedenge; installment wale students `paid` hi rahenge (pehli kist ke baad), aur `amountPaid` har kist ke baad badhega.

### 2.8 `lms_courses` par naya column
```sql
ALTER TABLE lms_courses ADD COLUMN installmentMonths TINYINT NULL;   -- NULL/0/1 = installment option nahi
```
`duration` free text hai ("6 Months", "Unlimited", NULL), isliye uspe bharosa nahi. Admin course editor mein ek field "Installments (months)" hogi. Agar khali hai to "6 Months" jaise text se suggestion denge, lekin save admin hi karega.

### 2.9 Test series ke liye (aapne "sab mein" bola)
- `TestSeries` par bhi `installmentMonths TINYINT NULL` column (iska `duration` bhi free text hai; `validityDays` default 180 hai).
- Test series ka checkout cart/package wala hai (`orders` + `order_items`). Installment chunne par:
  - `orders` row wahi banegi jo aaj banti hai (server-side cart price), `net_amount` = poora package price.
  - `installment_plans` usse `ts_order_id` se judega, `item_type='test_series'`, schedule `net_amount` par banega.
  - Pehli kist ke baad wahi entitlements milenge jo full payment par milte (`user_entitlements` + `lms_enrollments`), `source_order_id` ke saath.
- **Suspension test series mein:** `EntitlementStatus` enum mein naya value `SUSPENDED`. Aaj ke saare test series checks (`entitlementService`, `isEnrolled`) `status = 'ACTIVE'` dekhte hain, isliye `SUSPENDED` hote hi tests apne-aap band ho jayenge. Saath mein `lms_enrollments.accessStatus='suspended'` bhi (kyunki enrollment check pehle hota hai). Restore par dono wapas `ACTIVE`/`active`. Quiz attempts aur results kabhi delete nahi honge.
- Upgrade (MINI → FULL) installment par nahi hoga jab tak purana plan poora na ho; upgrade full payment se hi (simple rakhne ke liye).
- Single test (₹ chhoti amount) par installment option nahi dikhega: sirf jahan `installmentMonths >= 2` aur amount ≥ ₹500 (ye limit aap badal sakte hain).

### 2.10 `user_notifications` — student aur admin ke in-app reminders
Aaj ki `app_notifications` table broadcast ke liye hai (sabke liye ek row, `isRead` bhi sabka ek). Per-user reminder ke liye nayi table:
```sql
CREATE TABLE IF NOT EXISTS user_notifications (
  id           VARCHAR(36)  NOT NULL PRIMARY KEY,
  user_id      VARCHAR(36)  NULL,                 -- student ke liye; admin notifications mein NULL
  audience     ENUM('student','admin') NOT NULL,
  type         VARCHAR(40)  NOT NULL,             -- INSTALLMENT_DUE_SOON, INSTALLMENT_OVERDUE, ACCESS_SUSPENDED, ACCESS_RESTORED, PAYMENT_RECEIVED
  title        VARCHAR(255) NOT NULL,
  message      TEXT         NOT NULL,
  action_url   VARCHAR(500) NULL,                 -- jaise /student/dashboard#installments
  ref_id       VARCHAR(36)  NULL,                 -- installment / plan id
  read_at      DATETIME(3)  NULL,                 -- admin ke liye: koi bhi admin padhe to read
  created_at   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_un_user (user_id, read_at),
  KEY idx_un_admin (audience, read_at, created_at)
);
```
`reminder_log` mein `channel` ke values `in_app` (student) aur `admin` jodenge, taaki dono ke reminders bhi ek hi baar jayein.

### 2.11 Audit log
Pehle se bani `admin_audit_logs` table (`id, admin_id, action, entity_type, entity_id, series_id, old_value, new_value, created_at`) reuse hogi. Sirf `services/auditLogService.ts` ke TypeScript `action` / `entityType` union mein naye values jodne hain: `INSTALLMENT_MARK_PAID_OFFLINE`, `INSTALLMENT_DUE_DATE_CHANGE`, `INSTALLMENT_WAIVE`, `ACCESS_SUSPEND_MANUAL`, `ACCESS_RESTORE_MANUAL`, `INSTALLMENT_PLAN_CANCEL`, `REMINDER_RESEND`, aur entity `INSTALLMENT` / `INSTALLMENT_PLAN`. `series_id` column mein `course_id` jayega. Nayi table nahi chahiye.

---

## 3. Backend logic

Naye files (proposed):
- `backend/services/installmentService.ts` — schedule, order, payment apply, suspend/restore.
- `backend/services/installmentReminders.ts` — email templates + bhejna.
- `backend/jobs/installmentCron.ts` — daily job.
- `backend/routes/installments.ts` — student + admin APIs, `/api/installments` par mount.
- `backend/services/razorpayWebhookRouter.ts` — shared webhook dispatcher (section 3.3).

### 3.1 Schedule generation
```ts
// amounts rupees mein (spec ke hisaab se), store paise mein
function buildSchedule(totalRupees: number, months: number, startDateIst: Date) {
  const base = Math.floor(totalRupees / months);
  const last = totalRupees - base * (months - 1);           // remainder aakhri kist mein
  return Array.from({ length: months }, (_, i) => ({
    seqNo: i + 1,
    amountPaise: (i === months - 1 ? last : base) * 100,
    dueDate: addMonthsClamped(startDateIst, i),              // 31 Jan + 1 mahina = 28/29 Feb
  }));
}
```
- ₹10,000 / 3 = **3,333 / 3,333 / 3,334** ✔. Total hamesha price ke barabar (`sum == total` ka assert + unit test).
- Price mein paise hon (jaise ₹9,999.50) to yahi formula paise mein chalega.
- Price **server se** aayegi (`getItemPricePaise` jaisa logic, `discountedFee` > `fee`), client se kabhi nahi. Plan banate waqt ye snapshot ho jayegi; baad mein admin course ki price badle to chalu plans par asar nahi.
- Kist 1 ki due date = aaj (checkout par hi bharni hai). Kist k ki = start + (k−1) mahine.
- `months < 2` ho to installment option band (sirf full payment).

### 3.2 Checkout + har kist ka Razorpay order
**Pehli kist (enroll ke waqt):**
1. `POST /api/installments/plans` (`authenticate`), body `{ courseId, policyVersion, acceptPolicy: true }`.
   - Check: course mein `installmentMonths >= 2`, student already enrolled nahi, koi chalu plan nahi (`uq_plan_open`).
   - Transaction mein `installment_plans` (status `pending_first`) + saari `installments` rows banti hain.
   - Agar same course ka `pending_first` plan pehle se hai (student ne popup band kar diya tha) to wahi lauta do, naya mat banao.
2. Response ke saath kist 1 ka order bhi banta hai (neeche wala step 3).

**Koi bhi kist (Pay Now):**
3. `POST /api/installments/plans/:planId/order` (`authenticate`), body `{ amount? }`:
   - Plan is user ka ho. Default amount = sabse purani baki kist ka baki hissa. Student chahe to **apni amount** bhi daal sakta hai (min ₹100, max = plan ka poora baki), section 2.3 ke allocation rule se lagegi.
   - Agar is plan ka same amount wala `created` payment pichhle 30 min mein bana hai, to wahi `razorpay_order_id` lauta do (double-click / refresh par naya order nahi).
   - Warna `razorpay.orders.create({ amount, currency:'INR', receipt: 'inst_<id>', notes: { kind:'installment', installmentId, planId, userId, courseId } })` aur `payments` row (`method='razorpay'`, `created`).
   - **Razorpay fail ho to 502 error.** Koi fake/`order_sim_` fallback nahi (gap 1.7.2 copy nahi karenge).
4. Frontend wahi `loadRazorpay()` + checkout.js kholta hai.

**Verify (browser se):**
5. `POST /api/installments/verify` (`authenticate`), body `{ razorpay_order_id, razorpay_payment_id, razorpay_signature }`:
   - Signature **hamesha zaroori**: `HMAC_SHA256(order_id + '|' + payment_id, RAZORPAY_KEY_SECRET)`, `crypto.timingSafeEqual` se compare. Secret env se hi; na ho to 500, koi hardcoded fallback nahi.
   - `payments` mein `razorpay_order_id` mile, uska `user_id` = logged-in user.
   - `razorpay.payments.fetch(payment_id)` se confirm: `order_id` match, `status` `captured` (ya `authorized` → capture), `amount == payments.amount`.
   - Phir `recordPayment(...)` (3.4).

### 3.3 Webhook (retry/duplicate safe)
- Razorpay dashboard mein ek hi webhook URL configured hoga (aaj kaunsa hai, ye confirm karna hai: section 7). Usi route ke andar ek **dispatcher** lagega: `notes.kind === 'installment'` → installment handler; warna aaj ka purana code bilkul waisa hi chalega. Isse dashboard mein kuch nahi badalna padega.
- Steps:
  1. Raw body par HMAC (`RAZORPAY_WEBHOOK_SECRET`), `timingSafeEqual` (length pehle check karke, warna `timingSafeEqual` throw karta hai).
  2. `INSERT INTO razorpay_webhook_events (event_id, ...)` header `x-razorpay-event-id` se. Duplicate key error aaye → turant `200 OK` (already processed). Razorpay retry yahin ruk jate hain.
  3. `payment.captured` / `order.paid` → `recordPayment(...)` with `source='webhook'`.
  4. `payment.failed` → payment `failed` + `failure_reason` (kist `due` hi rahegi).
  5. `processed_at`, `result` update. Error aaye to 500 lautao taaki Razorpay retry kare, aur event row delete karo (ya `result='error'` rakh kar retry allow karo).
- Verify aur webhook dono aa jayein (aam baat hai) to bhi kist ek hi baar paid hogi, kyunki dono ek hi function se guzarte hain (3.4).

### 3.4 `recordPayment` + `allocate` — idempotent core (online aur offline dono)
Online (verify/webhook) aur offline (admin entry) dono isi ek function se guzarte hain. Ek MySQL transaction mein:
```sql
SELECT * FROM installment_plans WHERE id = ? FOR UPDATE;      -- ek plan par ek waqt mein ek hi payment
-- online: SELECT * FROM payments WHERE razorpay_order_id = ? FOR UPDATE;
--         status already 'captured' → return {alreadyApplied:true}
-- offline: INSERT INTO payments (... method, receipt_no, reference_no, collected_by ...);
--          duplicate receipt/UTR → unique key error → "ye entry pehle se hai"
UPDATE payments SET status='captured', razorpay_payment_id=?, captured_at=NOW(3), source=? WHERE id=? AND status='created';
-- allocate: baki kist (seq_no order mein) FOR UPDATE, har ek par min(baki, bacha amount)
INSERT INTO payment_allocations (payment_id, installment_id, amount) VALUES ...;
UPDATE installments SET paid_amount = paid_amount + ?, status = IF(paid_amount + ? >= amount,'paid','partial'), paid_at = IF(...,NOW(3),NULL) WHERE id = ?;
```
Phir usi transaction mein:
- **Pehli payment (koi bhi amount):** plan `active`, access chalu: `lms_enrollments` (`paymentStatus='paid'`, `installmentPlanId`, `accessStatus='active'`), test series mein entitlements bhi (section 2.9). Kya pehli kist poori bharni zaroori hai access ke liye? Default: **haan, kist 1 poori**; admin chahe to "abhi access do" override kar sakta hai (audit log ke saath).
- **Har payment:** `lms_enrollments.amountPaid` = plan ka total captured.
- **Restore check (3.6).**
- Plan ka poora paisa aa gaya → plan `completed`.

Transaction ke baad (bahar): student ko "₹X mila, baki ₹Y" email + in-app, admin ko in-app; Telegram `notifyPaymentSuccess`. Email fail ho to bhi payment safe hai.

Unique keys (`uq_pay_rzp_payment`, `uq_pay_receipt`, `uq_pay_reference`, `uq_alloc`, `uq_inst_plan_seq`) aakhri suraksha hain: app logic mein galti ho to bhi DB duplicate nahi hone dega.

### 3.5 Cron jobs (reminders + suspension)
**Kab chalega:** din mein ek baar 9:00 AM IST ka logic, lekin `setInterval` har 30 min check karega ki "aaj ka run hua ya nahi" (server restart ho to bhi miss nahi hoga). Pattern wahi jo Daily Quiz agent mein hai.

**Default OFF:** `INSTALLMENT_CRON=on` ho tabhi chalega. Aaj ke jobs default ON hain aur `=off` se band hote hain. Lekin local `backend/.env` remote (shayad production) DB ki taraf point karta hai, to galti se laptop se students ko suspend ya email nahi hone chahiye. Isliye ye job ulta: sirf VPS ke env mein `on`.

**Ek hi baar chalna:** MySQL `SELECT GET_LOCK('installment_cron', 0)` se. Lock na mile to skip (doosra instance chala raha hai). Upar se `reminder_log` ki unique key.

**Har run (today = IST date):**

| Kab | Kya | Channel |
|---|---|---|
| due − 5 din | "5 din mein kist due hai" | Student: email + in-app. Admin: daily summary mein "is hafte due" |
| due − 1 din | "kal due hai" | Student: email + in-app |
| due date | "aaj due hai, Pay Now" | Student: email + in-app. Admin: "aaj due" list |
| due + 2 din | "2 din overdue, 5 din grace bacha" | Student: email + in-app. Admin: in-app "overdue" alert |
| due + 5 din | "**2 din mein access band hoga**" | Student: email + in-app. Admin: in-app + Telegram ("2 din mein suspend honge") |
| due + 7 din | **suspend (sab band)** | Student: email + in-app "access ruka". Admin: in-app + Telegram |
| payment par | "kist mil gayi" / "access wapas chalu" | Student: email + in-app. Admin: in-app (aur Telegram jaisa aaj hota hai) |

WhatsApp abhi nahi (provider nahi hai); jab chahiye, channel `whatsapp` isi table mein jud jayega.

- Query: `SELECT ... FROM installments i JOIN installment_plans p ... WHERE i.status IN ('due','partial') AND p.status IN ('active','suspended') AND i.due_date BETWEEN today-7 AND today+5`.
- Har reminder "on or after" logic par: server 2 din band raha ho to bhi bacha hua reminder jayega, lekin purana (jaise −5 jab aaj −1 hai) skip hoga, taaki ek din mein 3 email na jayein.
- **Suspension (due + 7, kist poori nahi bhari, partial bhi):** ek transaction mein
  - `lms_enrollments.accessStatus='suspended'`, `suspendedAt=NOW()`
  - `access_suspensions` row (`reason='installment_overdue'`)
  - plan `status='suspended'`
  - `lms_progress`, `course_progress`, quiz attempts **kabhi touch nahi**.
- Har run ka summary log + Telegram (`N reminders, M suspended, K failed`).

### 3.6 Payment par automatic restore
`recordPayment` ke andar, allocation ke baad:
- Agar is plan ki koi aur kist `due`/`partial` aur `due_date + 7 <= today` (yaani abhi bhi grace ke bahar) **nahi** bachi, aur suspension `installment_overdue` ki thi (admin manual suspension nahi):
  - `lms_enrollments.accessStatus='active'`, `suspendedAt=NULL`
  - `access_suspensions.restored_at=NOW(3)`, `restore_reason='payment'`
  - plan `active`
  - "access wapas chalu" email (`reminder_log` type `RESTORED`).
- Student ka progress waisa hi milega kyunki wo kabhi delete hua hi nahi.
- Admin manual suspension payment se apne-aap nahi khulegi; wo admin hi kholega.

### 3.7 Access checks mein suspension lagana
Saare gates ek jagah se guzrein, isliye:
- `lmsDB.isEnrolled`: enrollment query mein `AND (e.accessStatus IS NULL OR e.accessStatus = 'active')`. (Agar column nahi mila to purana fallback; `db.ts` ka existing self-heal pattern.)
- `entitlementService.hasQuizAccess` aur `hasSeriesAccess`: Prisma `findFirst` ki jagah raw query / naya helper `isEnrollmentActive()`.
- Curriculum API (`/courses/:id/sections`) aur `GET /enrollments/check/:courseId`: suspended ho to `{ enrolled: true, suspended: true, installmentId, amount }` lautayein, taaki frontend "Access suspended, ₹X bharo" dikhaye (404/403 jaisa confusing na lage).
- `/api/lms/progress` (POST): suspended student progress save na kar paye (403 `ACCESS_SUSPENDED`), lekin GET chalta rahe taaki dashboard par % dikhe.
- **Aapka decision: 7 din baad sab band.** Isliye ye sab bhi isi helper se guzrenge:
  - Lessons ke video / PDF / live meeting URL (curriculum API already `enrolled` par URL chhupata hai, suspended = not enrolled).
  - Live class: `liveMeetingUrl` / `playbackHlsUrl` / `recordingUrl` (wahi curriculum API).
  - Test series ke tests aur attempt submit (`entitlementService` + `SUSPENDED` entitlement, section 2.9).
  - Course ka chat room (`lms_chat_rooms.courseId` wale rooms): `canUseRoom` mein check. Mentorship chat aaj enrollment check nahi karta, to wahan naya check lagega.
  - Course ki downloads / study material (agar enrollment se gate hain).
- **Khula rahega:** login, student dashboard, progress/score dekhna, invoices, **Pay Now**, aur general support chat (`support_<userId>` room), taaki student payment kar sake ya madad maang sake.

### 3.8 Reminders: student aur admin dono ko
- **Student:** har reminder par (1) email (Zoho SMTP, Hindi + English) aur (2) in-app notification (`user_notifications`, `audience='student'`). Dashboard mein bell icon + unread count; click par `/student/dashboard#installments`. Mobile app (Flutter) baad mein isi API se dikha sakta hai.
- **Admin:**
  - Admin panel mein notification bell (`user_notifications`, `audience='admin'`): kaun overdue hua, kaun 2 din mein suspend hoga, kaun suspend hua, kisne payment kiya.
  - Roz subah ek **summary** (aaj due, overdue, kal suspend honge, aaj suspend hue, kal ka collection) Telegram par (`alertService`, already hai) aur admin email par (`ZOHO_EMAIL` ya jo email aap batayein).
- Dono `reminder_log` se dedupe hote hain, to cron do baar chale tab bhi ek hi notification.
- APIs: `GET /api/notifications/me`, `POST /api/notifications/me/:id/read`, `GET /api/installments/admin/notifications`, `POST .../read`.

### 3.9 APIs (summary)

**Student** (`authenticate`):
- `GET /api/installments/quote/:courseId` → full price + installment schedule preview (dates/amounts). Checkout par dikhane ke liye.
- `POST /api/installments/plans` → plan + kist 1 ka order.
- `POST /api/installments/:id/order` → Pay Now order.
- `POST /api/installments/verify`
- `GET /api/installments/me` → mere saare plans, kist, next due, status, suspension.

**Admin** (`authenticate, requireAdmin`; read-only list `requireCounselor` ko bhi de sakte hain):
- `GET /api/installments/admin/plans?status=&courseId=&overdue=&q=` (pagination)
- `GET /api/installments/admin/plans/:id` (kist + transactions + reminders + suspensions + audit)
- `POST /api/installments/admin/plans/:id/payments` `{ amount, method, receivedOn, referenceNo?, note }` (offline, koi bhi amount; receipt no. auto)
- `POST /api/installments/admin/payments/:id/void` `{ reason }`
- `GET /api/installments/admin/payments?method=&from=&to=` (daily/monthly collection report, CSV export)
- `POST /api/installments/admin/installments/:id/due-date` `{ newDate, note }`
- `POST /api/installments/admin/installments/:id/waive` `{ note }`
- `POST /api/installments/admin/plans/:id/suspend` / `/restore` `{ note }`
- `POST /api/installments/admin/installments/:id/remind` (manual reminder)
- `POST /api/installments/admin/plans/:id/cancel` `{ note }`
- `GET /api/installments/admin/audit?planId=`
- Har write action `admin_audit_logs` mein `old_value`/`new_value` JSON ke saath. `note` zaroori.

Validation `zod` se (jaisa `payments.ts` mein hai). Rate limit already `/api/` par hai.

---

## 4. Frontend changes

Sab client components (`'use client'`), existing `useAuth`, `@/services/auth` style API helpers, `loadRazorpay`. Next.js 16 mein yahan koi naya API nahi chahiye. `useSearchParams` wale pages pehle se `Suspense` mein hain (student dashboard), wahi rakhna hai.

### 4.1 Checkout: `app/courses/[id]/EnrollmentCard.tsx`
- Course mein `installmentMonths >= 2` ho to do option (radio cards):
  - **Full payment ₹X**: aaj ka flow bilkul same.
  - **N monthly installments**: `GET /api/installments/quote/:courseId` se table (Kist 1: ₹3,333 aaj, Kist 2: ₹3,333 22 Jan, Kist 3: ₹3,334 22 Feb).
- Installment chunne par **policy consent checkbox** (bina tick button disabled): "Main samajhta/samajhti hoon ki due date ke 7 din baad tak kist na bharne par course access ruk jayega, aur bharte hi wapas chalu ho jayega. Progress safe rahega." + link `/refund-policy` aur `/terms#installments`.
- Button "Pay ₹3,333 & Enroll" → `POST /plans` → Razorpay → `POST /verify` → `/student/course/[id]`.
- Naya helper functions `services/installments.ts` mein.
- `app/terms/page.tsx` / `app/refund-policy/page.tsx` mein "Installment policy" section (text aap approve karenge). `policyVersion` (jaise `2027-01`) isi text se juda rahega.
- Hindi/English: existing `LocaleContext` / `useTranslation` mein keys.

### 4.2 Student dashboard: installment section
- Naya component `frontend/src/components/lms/MyInstallments.tsx`, `app/student/dashboard/page.tsx` mein `MyPackages` ke paas.
- Har plan: course naam, progress bar (2/3 kist paid), next due date + amount, status badge (On track / Due soon / Overdue X din / Suspended).
- **Pay Now**: default amount = abhi ki baki kist; "dusri amount" option bhi (min ₹100, max poora baki) → order → Razorpay → verify → list refresh.
- **Payment history**: har payment (online/cash/UPI), date, amount, receipt no., kaunsi kist mein laga.
- Expand karne par saari kist ki table + paid wali par receipt download (existing `generateTaxInvoicePdf` reuse).
- Dashboard ke top par banner jab koi kist 5 din mein due ho ya overdue ho.
- `app/student/course/[id]`: suspended ho to lessons ki jagah ek lock screen: "Kist #2 (₹3,333) 9 din se baki hai, access ruka hua hai. Aapka progress safe hai." + Pay Now. Payment ke turant baad page wapas khul jaye.

### 4.2a Test series checkout: `app/test-series/program/[slug]/page.tsx`
- Package/cart choose karne ke baad, agar series mein `installmentMonths >= 2` hai, wahi "Full / Installments" choice + consent checkbox. Baaki flow 4.1 jaisa; backend par `orders` + `installment_plans` (section 2.9).
- Suspended student ko test kholne par lock screen + Pay Now.

### 4.2b Notification bell (student + admin)
- `components/NotificationBell.tsx`: student portal shell (`StudentPortalShell`) ke header mein aur admin panel ke header mein. Unread count, list, mark-as-read.

### 4.3 Admin: installment management
- `app/admin/page.tsx` ke `AdminTab` union mein `'Installments'` tab; content alag component `frontend/src/components/admin/InstallmentsAdmin.tsx` mein (7,600 line wali page file mein aur code nahi bharenge; `SeriesPdfAdmin` jaisa pattern).
- **List:** filters (course, status, overdue, suspended, due this week), search (naam/email/mobile), summary cards (aaj due, overdue, suspended, is mahine collected).
- **Plan detail drawer:** kist table, transactions (Razorpay ids), reminders log, suspension history, audit trail.
- **Actions:** Payment add karo (koi bhi amount, method, date, reference), Due date badlo, Waive, Suspend/Restore manually, Reminder bhejo, Plan cancel. Har action par confirm dialog + note field.
- **Audit log view:** kis admin ne kab kya badla (old → new).
- Course editor (`app/admin/courses/[courseId]/page.tsx`) aur test series editor (`app/admin/test-series/[testSeriesId]/page.tsx`): "Installments (months)" number field.

---

## 5. Deployment steps (VPS, pm2 + nginx)

> Kuch bhi chalane se pehle production DB ka **backup**. Local machine se ye SQL **nahi** chalani (local `.env` remote DB par point karta hai).

1. **Backup:**
   `mysqldump -u <user> -p <db> > ~/backups/pre-installments-$(date +%F).sql`
2. **Code:**
   `cd <repo> && git pull`
3. **DB migration (ek baar, haath se, VPS par):**
   `mysql --force -u <user> -p <db> < backend/migrations/2027_01_installments.sql`
   (`--force` isliye ki dobara chalane par "Duplicate column" wali ALTER lines skip ho jayein; local MariaDB par pehli baar aur dobara, dono baar test kiya.) Jab tak ye SQL nahi chalegi, saare `/api/installments` endpoints `503 INSTALLMENTS_NOT_READY` denge aur baaki site pehle jaisi chalegi. **`prisma db push` nahi chalana.**
4. **Backend build:**
   `cd backend && npm ci && npm run build`
5. **Frontend build:**
   `cd ../frontend && npm ci && npm run build`
6. **Env (VPS `backend/.env`):**
   - `RAZORPAY_WEBHOOK_SECRET` set hai, confirm karein (warna code `RAZORPAY_KEY_SECRET` par gir jata hai).
   - `INSTALLMENT_CRON=on` **sirf VPS par** (reminders + daily summary + 7-din wala suspension).
   - `INSTALLMENT_SUSPEND=off` pehle hafte ke liye (reminders jaayenge, access band nahi hoga). Ek hafta dekh kar ye line hata do (default = suspension ON).
   - `INSTALLMENT_ADMIN_EMAIL=<admin ka email>` (daily summary; na ho to `ZOHO_EMAIL` par jayegi).
   - Agar WhatsApp chuna: provider ki keys.
7. **Restart:**
   `pm2 restart <backend-app> --update-env` aur `pm2 restart <frontend-app> --update-env`, phir `pm2 save`.
8. **Cron:** in-process hai, restart ke saath chal jayega. `pm2 logs <backend-app> | grep Installment` se pehla run dekhein. Agar pm2 cluster mode (`instances > 1`) mein hai to bhi `GET_LOCK` ek hi run hone dega. (Alternative: alag pm2 process `pm2 start dist/backend/jobs/installmentCron.js --name fa-installment-cron --cron-restart "0 9 * * *" --no-autorestart`; main server mein `INSTALLMENT_CRON` off. Dono mein se ek chunna hai; mera recommendation in-process wala, kyunki pattern pehle se hai.)
9. **Razorpay dashboard:** webhook events mein `payment.captured`, `order.paid`, `payment.failed` ON hon. URL wahi jo aaj hai.
10. **Smoke test (live, chhoti amount):** ek test course ₹3 / 3 months banao, khud enroll karo, pehli kist bharo, DB mein `installments`, `payments`, `payment_allocations` dekho, ek offline partial payment add karke allocation check karo, admin se due date pichhe karke suspend/restore check karo, phir course hata do.

**Rollout order (phases):**
- Phase 1: DB + backend service + student checkout + verify/webhook + `isEnrolled` change (cron off).
- Phase 2: student dashboard + admin panel.
- Phase 3: cron on (pehle sirf reminders, ek hafta dekh kar suspension on: `INSTALLMENT_SUSPEND=on` alag flag).
- Phase 4 (optional): WhatsApp.

**Testing (bina live DB ke):** schedule math ke unit tests; Razorpay **test mode keys** ke saath **local MySQL** par end-to-end (`USE_LOCAL_DB` / alag `DATABASE_URL`). Kabhi bhi remote DB par test scripts nahi. Webhook ke liye Razorpay test webhook + duplicate event dobara bhej kar check ki kist ek hi baar paid hui.

---

## 6. Risks / dhyan dene wali baatein
- **Access gate kai jagah hai** (~20 call sites). Agar koi chhoot gaya to suspended student wahan se content dekh lega. Isliye ek helper `isEnrollmentActive()` banakar sab ko usse route karenge, aur ek checklist test.
- **Timezone:** due dates IST mein. Server UTC par ho sakta hai; saari "aaj" calculation `Asia/Kolkata` se (jaisa `server.ts` ke Places-in-News job mein hai).
- **Mahine ke aakhri din:** 31 tareekh se start → agle mahine clamp (28/29/30).
- **Price change:** plan snapshot leta hai, chalu students par asar nahi.
- **Refund / partial refund:** Razorpay `refund.processed` webhook ko abhi sirf log karenge; access policy aap batayein.
- **Email deliverability:** Zoho ki daily sending limit hoti hai; bahut students ho to batch/throttle.

---

## 7. Open questions

**Jawab mil gaye (22 Dec):** scope = courses + test series; extra fee nahi; 7 din baad sab band; reminders student + admin dono ko. (Section 0.1.)

**Abhi bhi baaki:**
1. **Razorpay webhook:** aapne add kar diya (22 Dec). Confirm karna hai: URL `/api/payments/webhook` hai (test series wala nahi), Live mode mein hai, events sahi hain, aur wahi secret VPS par `RAZORPAY_WEBHOOK_SECRET` mein hai. Pehle: koi webhook set nahi tha (section 1.8). Kya abhi build se pehle `/api/payments/webhook` add karna hai, ya installment build ke saath ek dispatcher URL add karein? (Mera suggestion: build ke saath, lekin course payments ke liye abhi bhi add kar sakte hain.) Live mode mein bhi check karna hai ki wahan bhi khali hai.
2. **VPS par keys:** `RAZORPAY_KEY_ID` live (`rzp_live_`) hai? `RAZORPAY_WEBHOOK_SECRET` set hai? (Section 1.8 wala command VPS par chala dein.)
3. **Local testing ke liye nayi Razorpay test keys:** local ki test keys Razorpay reject kar raha hai. Dashboard (Test Mode) se nayi test keys bana kar local `.env` mein daalni hongi. Ye aapko karna hoga.
4. **Installment months:** naya field `installmentMonths` admin har course/series mein bharega (mera recommendation), theek hai?
5. **Pehli kist:** checkout par hi bharni hogi (mera assumption), theek hai?
6. **Suspend ke baad kitne din?** Hamesha "bharo aur khol lo", ya X din baad plan cancel?
7. **Advance payment:** baaki saari kist ek saath bharne ka option chahiye?
8. **Admin email:** roz ka summary kis email par jaye? Telegram already set hai VPS par?
9. **pm2:** backend ek instance hai ya cluster? App ke naam?
10. **Policy text:** main draft karun, aap approve karein?
11. **Counselor role:** "mark paid offline" counselor bhi kar sake?
12. **Section 1.7 ke security gaps** pehle alag task mein theek karein? (Mera suggestion: haan.)

---

## 8. Cash / offline students: admin account banaye, koi bhi amount, poora tracking

**Haan, ye add ho sakta hai.** Aapke decisions (22 Dec):
- Admin **manual amount** daal sake: jitna student de, utna hi entry. Partial bhi chalega.
- Student ka **email hamesha hoga** (admin form mein zaroori field).
- **Receipt** dena hai; number system abhi banega, receipt ka design baad mein.
- Payment **online ya offline, kisi bhi method** se ho, sab system mein track ho.

Code mein jo mila:
- Admin ke paas aaj **naya student account banane ka option nahi** hai. Course/test series editor ka "Add Student Manually" sirf pehle se registered student ko search karke enroll karta hai (`POST /api/lms/admin/enrollments`).
- `users.email` NOT NULL + unique hai (aapka "email hamesha hoga" isse match karta hai); `mobile` optional + unique.
- Password reset email OTP se hota hai (`/api/auth/forgot-password` → `/reset-password`). Admin-created student isi se password set karega.

### 8.1 Flow
1. **Admin → Installments → "Add student (offline)":** naam, email (zaroori), mobile, course/test series, plan (full ya N kist).
   - Email/mobile se student pehle se mila → wahi account, naya nahi.
   - Naya ho to account (`role=student`, bina password) + **welcome email**: "account ban gaya, is OTP se password set karein" (existing reset-OTP flow).
2. **Schedule:** wahi formula (section 3.1), koi extra fee nahi. Admin start date badal sakta hai (reason + audit log).
3. **Payment add karna (admin):** amount (**koi bhi**), method (cash / UPI direct / bank transfer / cheque / other), received date, reference (UTR/cheque no.), note. System:
   - receipt number auto deta hai (jaise `FA-2027-000123`, sab methods ke liye ek hi series),
   - amount ko sabse purani baki kist par allocate karta hai (section 2.3),
   - kist 1 poori hote hi access chalu.
4. **Student khud bhi online de sakta hai** dashboard se: baki kist ya apni amount. Online aur offline dono ek hi ledger mein.
5. **Reminders same:** student ko email + in-app ("₹X baki hai, due date Y"), admin ko in-app + daily summary. Offline students ke liye summary mein list: "aaj collect karna hai" (naam, mobile, baki amount).
6. **7 din baad suspension** aur payment par restore: same rules; offline entry se bhi turant restore.

### 8.2 Database mein extra
- Payments ka ledger section 2.3 (`payments` + `payment_allocations`) mein hai, isi mein `method`, `receipt_no`, `reference_no`, `collected_by`, `received_on`, void fields.
- `installment_plans`: `payment_mode ENUM('online','offline','mixed')` (sirf filter ke liye, payments se nikalta hai), `created_by VARCHAR(36) NULL` (admin id), `consent_method ENUM('online_checkbox','paper_signed')`, `consent_doc_url TEXT NULL`.
- `receipt_counters` (year, last_no) row lock ke saath, taaki receipt number lagatar aur kabhi duplicate na ho.
- `users`: `accountSource ENUM('self','admin_offline') DEFAULT 'self'`, `createdBy VARCHAR(36) NULL`.

### 8.3 Poora tracking (aapki main demand)
Har student / plan ke liye admin ek jagah dekh sakega:
- Total fee, ab tak mila, baki, agli due date, status (on track / partial / overdue / suspended).
- **Har payment ki line:** date, amount, method, reference, receipt no., kisne entry ki, kaunsi kist mein kitna laga, void hua to kisne aur kyun.
- **Reports:** aaj/hafte/mahine ka collection method-wise (cash kitna, UPI kitna, Razorpay kitna), CSV export; kisne kitna cash liya (shaam ka hisaab).
- **Audit log:** har entry, void, date change, waive, manual suspend/restore `admin_audit_logs` mein old → new value ke saath.
- **Online payments ka milan:** Razorpay ke captured payments roz ledger se match (cron), farak ho to admin alert.

### 8.4 Safety
- Plan ke total se zyada entry nahi hogi.
- Same receipt no. / same UTR do baar nahi (unique keys).
- Galat entry **void** hogi, delete nahi; void ke baad allocation dobara aur access dobara check.
- Offline entry `admin` karega; `counselor` ko dena hai ya nahi, aap batayein (open question 11).

### 8.5 Screens
- Admin Installments tab: **"Add student (offline)"**, plan detail mein **"Add payment"**, **"Void"**, payment history, **"Receipt"** (abhi simple PDF/print, design aane par badlega).
- Reports tab: collection by method/date, CSV.
- Student dashboard: wahi installment section, saath mein payment history aur receipts.

### 8.6 Ab bhi baaki sawal
1. Access ke liye **pehli kist poori** chahiye (mera default), ya pehli koi bhi payment par access de dein?
2. Receipt number ka format theek hai (`FA-2027-000123`)? Ya pehle se koi series chal rahi hai jahan se continue karna hai?

---

## 9. Kya bana (23 Dec 2026) — code ready, deploy baki

Koi commit nahi kiya, live DB par kuch nahi chalaya. Saari jaankari upar ke sections ke hisaab se hai.

**Backend (naye files)**
- `backend/migrations/2027_01_installments.sql`: saari tables + ALTERs.
- `backend/services/installmentMath.ts`: schedule (poore rupaye, bacha hua aakhri kist mein), allocation, reminder stages, 7-din grace.
- `backend/services/installmentService.ts`: plan, online order/verify (signature hamesha check), webhook, offline payment (koi bhi amount), void, due date, waive, suspend/restore, override, cancel, reports, receipt data, audit log.
- `backend/services/installmentNotify.ts`: student email + in-app, admin in-app + Telegram + daily summary email.
- `backend/jobs/installmentCron.ts`: har 30 min (9 baje IST ke baad din mein ek baar), `GET_LOCK` ke saath.
- `backend/routes/installments.ts`: `/api/installments/...` student + admin endpoints.
- Tests: `scripts/test_installment_math.ts` (math) aur `scripts/test_installment_flow.ts` (poora flow, **sirf local DB** par; remote host dekhte hi khud ruk jata hai).

**Backend (purani files mein chhote badlav)**
- `server.ts`: router mount + cron start.
- `routes/payments.ts`: webhook mein `notes.kind === 'installment'` wale events installment service ko; `/verify` installment order ko mana karta hai (warna ek kist par poora access mil jata).
- `routes/testSeriesPurchase.ts`: installment webhook events skip.
- `db.ts`: `isEnrolled` ab `accessStatus = 'active'` bhi dekhta hai (column ho tabhi); `isEnrollmentSuspended()`.
- `services/entitlementService.ts`: suspended student ko quiz/series access nahi.
- `routes/lms.ts`: `/enrollments/check/:courseId` ab `suspended` bhi batata hai.
- `services/email.ts` (`sendSimpleEmail`), `services/alertService.ts` (`notifyAdminText`), `schema.prisma` (`SUSPENDED` enum value).

**Frontend**
- `src/services/installments.ts`: API + Razorpay helper.
- `src/components/lms/InstallmentOption.tsx`: checkout par "N monthly installments" option, schedule table, policy checkbox, pehli kist ka payment. Course page (`EnrollmentCard.tsx`) aur test-series program page par laga hai; sirf tab dikhta hai jab us course mein installment months set hon.
- `EnrollmentCard.tsx`: suspended student ko "Access ruka hua hai" + Pay Now.
- `src/components/lms/MyInstallments.tsx`: student dashboard par plans, progress, agli kist, Pay Now, "dusri amount", saari kist, payment history, receipt (print / PDF save), notifications.
- `src/components/admin/InstallmentsAdmin.tsx`: admin panel ka naya **Installments** tab: summary cards (aaj due, overdue, suspended, is mahine collection, kul baki), filters, plan drawer (payment add, void, due date, waive, reminder, suspend/restore, access override, cancel, reminders + audit history), offline student enrol, collections report + CSV, har course/test series ke installment months.

**Kya test hua**
- Backend aur frontend `tsc --noEmit`: dono saaf. Naye frontend files par eslint: saaf.
- Math tests pass.
- Poora flow ek **local, alag MariaDB** (port 3399, scratch data) par chala: migration (pehli baar aur `--force` ke saath dobara), offline student banana, aadhi payment (access nahi), pehli kist poori (access ON), 6 din overdue (access ON), 8 din overdue (suspend), overdue rehte admin restore mana, payment se restore, void se dobara suspend, due date aage karne se restore, waive, poori payment = completed, duplicate UTR mana, overpayment mana, completed course par naya plan mana, receipt, reports, daily job (reminder in-app sent, email bina SMTP ke `failed` log), same din dobara job = koi duplicate nahi, unknown webhook order safe.
- Isi test se ek bug mila aur theek kiya: poora paid plan ke baad wahi course dobara installment par khareeda ja sakta tha.

**Kya test nahi hua**
- Razorpay online payment (test keys revoked hain) aur asli webhook se installment payment. Live par ₹3 wala smoke test (section 5, step 10) zaroor karein.
- Browser mein UI ka visual check (local backend + remote DB nahi chala sakte the).
- Fail hua reminder email agle run par dobara nahi jata (in-app notification phir bhi jata hai). Zarurat ho to baad mein retry jod sakte hain.
- Pichhli date se offline plan banane par (jaise 40 din pehle), agar kist 2 bhi 7 din se zyada purani ho to pehli kist poori hote hi access turant suspend dikhega. Ye rule ke hisaab se sahi hai; admin due date aage kar sakta hai.

**Abhi bhi khule sawal:** pehli kist poori hone par hi access (abhi haan, admin override ke saath); receipt number format (`FA-INST-YYYY-000001`) aur design; kya counselor cash record kar sake (abhi sirf admin); support chat suspension mein khula rahega; doosre session ka `receiptService` (`FA-RCPT-`) se jodna.

### 9.1 Per-student kist ki ginti (23 Dec 2026)
- **Naya plan:** Admin → Installments → "Add student (offline)" mein "Kitni kist" field hai. Default course ki setting hai, lekin har student ke liye 2–36 kuch bhi rakh sakte hain. Course mein installment band ho tab bhi admin kisi student ko installment de sakta hai. Student khud ginti nahi chun sakta.
- **Chalta plan:** plan drawer mein "Kist ki ginti badlo" (jaise 2 → 3). Jo kist paid/waived hain wo waise hi rehti hain. Baki poori amount nayi kiston mein baraabar bantti hai, aur jo paisa pehle aa chuka hai (aadhi kist ka bhi) wo naye schedule par apne-aap lag jata hai. Agli kist ki date chun sakte hain (khali = pehli baki kist ki date). Total fees nahi badalti. Reason zaroori hai, aur pehle/baad ka poora schedule audit log mein jata hai.
- API: `POST /api/installments/admin/plans/:planId/reschedule` {installmentCount, firstDueDate?, note}; `POST /admin/enrol` mein `installmentCount`.
- Isi kaam mein ek purana bug theek hua: waive hui kist par pehle se jama paisa kisi aur payment ke void hone par hat jata tha, jisse baki amount kam dikhta tha.
- Local DB par test hua: enrol par 3 kist, unpaid plan dobara 5 mein, student khud ginti nahi chun sakta, bina default wale course par admin se 2 kist, 4→3 (aadhi kist ka paisa sahi jagah), 3→6 nayi date ke saath, kam se kam ginti ka check, waive + void ke baad hisaab barabar.

## 10. Kya **nahi** kiya gaya
- Koi commit nahi, live/remote DB par koi query ya migration nahi.
- Razorpay secret fallback ko chhua nahi (wo aapka kaam hai).
