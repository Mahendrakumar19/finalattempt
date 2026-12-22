import { prisma } from '../prisma';

export interface QuizAccessResult {
  allowed: boolean;
  source: string;
  reason: string;
  entitlementId?: string;
  seriesId?: string;
  quizId: string;
}

/** The built-in packages, smallest first. Any other plan code is an extra package of one series. */
export const PACKAGE_TIERS = ['MINI', 'HALF', 'FULL', 'COMPLETE'];

/** Whether an extra package covers a test: the tests picked for it, else its range of test numbers. */
export function extraPackageCovers(
  plan: { included_quiz_ids?: string | null; sequence_start_number: number; sequence_end_number: number },
  quizId: string,
  testNumber: number | null | undefined,
  lastNumber: number = plan.sequence_end_number
): boolean {
  let picked: unknown = null;
  try { picked = JSON.parse(plan.included_quiz_ids || 'null'); } catch (_) {}
  if (Array.isArray(picked) && picked.length > 0) return picked.includes(quizId);
  return testNumber != null && testNumber >= plan.sequence_start_number && testNumber <= lastNumber;
}

/** Whether one purchase (package or single test) opens a test. `plan` is the package as saved by the admin. */
function purchaseCovers(ent: any, plan: any, quizId: string, testNumber: number | null | undefined): boolean {
  const type = ent.entitlement_type;
  if (type === 'COMPLETE') return true;
  if (type === 'INDIVIDUAL_TEST') return ent.quiz_id === quizId;
  if (type === 'LEGACY_ENROLLMENT') return false; // these students have an enrollment, which is checked on its own
  if (!PACKAGE_TIERS.includes(type)) {
    return Boolean(plan) && extraPackageCovers(plan, quizId, testNumber, ent.snapshot_max_sequence ?? undefined);
  }
  try {
    const picked = JSON.parse(plan?.included_quiz_ids || 'null');
    if (Array.isArray(picked) && picked.includes(quizId)) return true;
  } catch (_) {}
  const cap = ent.snapshot_max_sequence ?? ent.max_sequence_number ?? (type === 'FULL' ? 30 : type === 'HALF' ? 20 : 10);
  return testNumber != null && testNumber <= cap;
}

export class EntitlementService {
  /**
   * Canonical Backend Quiz Access Check Algorithm
   * 
   * Evaluation Hierarchy:
   * 1. If Quiz is Free (isPublished / isFree metadata) -> ALLOW
   * 2. Check Legacy Enrollment (lms_enrollments with paymentStatus='paid') -> ALLOW (LEGACY)
   * 3. Check ACTIVE FULL entitlement for user on seriesId -> ALLOW (FULL)
   * 4. Check ACTIVE HALF entitlement AND quiz.sequence_number <= HALF.snapshot_max_sequence -> ALLOW (HALF)
   * 5. Check ACTIVE MINI entitlement AND quiz.sequence_number <= MINI.snapshot_max_sequence -> ALLOW (MINI)
   * 6. Check ACTIVE INDIVIDUAL_TEST entitlement for quizId -> ALLOW (INDIVIDUAL)
   * 7. Otherwise -> DENY
   */
  static async hasQuizAccess(userId: string, quizId: string): Promise<QuizAccessResult> {
    try {
      // 1. Fetch Quiz & Series Details (Unified Store Aware)
      let quiz: any = null;
      try {
        const { lmsDB } = await import('../db');
        quiz = await lmsDB.getQuizById(quizId);
      } catch (_) {}
      if (!quiz) {
        quiz = await prisma.lms_quizzes.findUnique({
          where: { id: quizId }
        });
      }

      if (!quiz) {
        return {
          allowed: false,
          source: 'NONE',
          reason: 'QUIZ_NOT_FOUND',
          quizId
        };
      }

      const primarySeriesId = quiz.courseId;

      // 1a. Resolve all candidate series IDs (Primary ID & Slug) for robust matching
      const seriesIds = new Set<string>();
      if (primarySeriesId) {
        seriesIds.add(primarySeriesId);
        try {
          const courseObj = await prisma.lms_courses.findFirst({
            where: { OR: [{ id: primarySeriesId }, { slug: primarySeriesId }] }
          });
          if (courseObj) {
            if (courseObj.id) seriesIds.add(courseObj.id);
            if (courseObj.slug) seriesIds.add(courseObj.slug);
          }
        } catch (_) {}
        try {
          const { lmsDB } = await import('../db');
          const ts = await lmsDB.getTestSeriesById(primarySeriesId);
          if (ts) {
            if (ts.id) seriesIds.add(ts.id);
            if (ts.slug) seriesIds.add(ts.slug);
          }
          const crs = await lmsDB.getCourseById(primarySeriesId);
          if (crs) {
            if (crs.id) seriesIds.add(crs.id);
            if (crs.slug) seriesIds.add(crs.slug);
          }
        } catch (_) {}
      }
      const seriesIdList = Array.from(seriesIds);
      const seriesId = primarySeriesId;

      // 1b. The test's number in its series, the same one the test lists show
      const { lmsDB } = await import('../db');
      const seqNo: number | null = (await lmsDB.getTestSequenceNumber(quiz)) ?? quiz.sequence_number ?? null;

      // Free Demo Test Policy: First N tests (default 1, configurable in CMS) in any test series are always free
      let prelimsFreeCount = 1;
      try {
        const { db } = await import('../db');
        const siteSettings = await db.getSettings();
        const ff = (siteSettings?.featureFlags || {}) as Record<string, any>;
        if (ff.prelimsFreeTestsCount !== undefined) {
          prelimsFreeCount = Math.max(0, Number(ff.prelimsFreeTestsCount));
        }
      } catch (_) {}

      if (quiz.isFree || (seqNo !== null && seqNo !== undefined && seqNo <= prelimsFreeCount) || seqNo === 0) {
        return {
          allowed: true,
          source: 'FREE_DEMO',
          reason: `Free demo test (First ${prelimsFreeCount} tests free per CMS policy).`,
          seriesId,
          quizId
        };
      }

      // Check if test series has active paid plans configured; only allow free practice if series price itself is 0
      const plansDelegate = (prisma as any).test_series_plans;
      if (plansDelegate) {
        try {
          const activePlans = await plansDelegate.findMany({
            where: { series_id: { in: seriesIdList }, is_active: true }
          });
          if (!activePlans || activePlans.length === 0) {
            const { lmsDB } = await import('../db');
            const ts = await lmsDB.getTestSeriesById(seriesId);
            const effectivePrice = ts
              ? (Number(ts.discountedPrice) > 0 ? Number(ts.discountedPrice) : Number(ts.price || 0))
              : null;
            if (effectivePrice === 0) {
              return {
                allowed: true,
                source: 'FREE_PRACTICE_SERIES',
                reason: 'Test series is configured as free (₹0) with no paid plans.',
                seriesId,
                quizId
              };
            }
          }
        } catch (_) {}
      }

      // 2. Check Enrollment Compatibility (lms_enrollments for paid or admin manual enrollments)
      const legacyEnrollment = await prisma.lms_enrollments.findFirst({
        where: {
          userId,
          courseId: { in: [...seriesIdList, 'all'] }
        }
      });

      // An enrollment paused for an overdue installment does not open anything.
      const { lmsDB: lmsForSuspension } = await import('../db');
      if (legacyEnrollment && await lmsForSuspension.isEnrollmentSuspended(userId, [...seriesIdList, 'all'])) {
        return { allowed: false, source: 'SUSPENDED', reason: 'ACCESS_SUSPENDED: installment overdue.', seriesId, quizId };
      }

      if (legacyEnrollment) {
        return {
          allowed: true,
          source: 'ENROLLMENT',
          reason: 'Valid series enrollment or admin assignment grants full access.',
          entitlementId: legacyEnrollment.id,
          seriesId,
          quizId
        };
      }

      // 3. Fetch Active Entitlements for User on Series (fail closed if table unavailable)
      const userEntitlementsDelegate = (prisma as any).user_entitlements;
      if (!userEntitlementsDelegate) {
        return { allowed: false, source: 'DENIED', reason: 'Entitlement verification unavailable.', seriesId, quizId };
      }

      const entitlements: any[] = await userEntitlementsDelegate.findMany({
        where: {
          user_id: userId,
          series_id: { in: [...seriesIdList, 'all'] },
          status: 'ACTIVE'
        }
      });

      // Check COMPLETE Entitlement (All tests unlocked)
      const completeEntitlement = entitlements.find(e => e.entitlement_type === 'COMPLETE');
      if (completeEntitlement) {
        return {
          allowed: true,
          source: 'COMPLETE',
          reason: 'Complete Test Series package entitlement.',
          entitlementId: completeEntitlement.id,
          seriesId,
          quizId
        };
      }

      // Check the other packages. Their saved plans hold the picked tests, also when no longer on sale.
      const seriesPlans = await (prisma as any).test_series_plans.findMany({
        where: { series_id: { in: seriesIdList } }
      }).catch(() => []);

      for (const ent of entitlements.filter(e => e.entitlement_type !== 'INDIVIDUAL_TEST')) {
        const plan = seriesPlans.find((p: any) => p.plan_code === ent.entitlement_type);
        if (purchaseCovers(ent, plan, quizId, seqNo)) {
          return {
            allowed: true,
            source: ent.entitlement_type,
            reason: `Package '${ent.entitlement_type}' includes quiz '${quizId}' (Seq #${seqNo || 'custom'}).`,
            entitlementId: ent.id,
            seriesId,
            quizId
          };
        }
      }

      // Check INDIVIDUAL_TEST Entitlement
      const individualEntitlement = entitlements.find(
        e => e.entitlement_type === 'INDIVIDUAL_TEST' && e.quiz_id === quizId
      );

      if (individualEntitlement) {
        return {
          allowed: true,
          source: 'INDIVIDUAL_TEST',
          reason: 'Standalone individual test entitlement.',
          entitlementId: individualEntitlement.id,
          seriesId,
          quizId
        };
      }

      // DENY Access
      return {
        allowed: false,
        source: 'NONE',
        reason: 'No active package or individual test entitlement covers this quiz.',
        seriesId,
        quizId
      };
    } catch (error: any) {
      console.error('[EntitlementService] Error checking quiz access:', error);
      return {
        allowed: false,
        source: 'ERROR',
        reason: `Access check failed: ${error.message}`,
        quizId
      };
    }
  }

  /** Whether a student holds the whole series, not only some of its tests. */
  static async hasSeriesAccess(userId: string, series: { id: string; slug?: string | null }): Promise<boolean> {
    const ids = [series.id, series.slug, 'all'].filter((id): id is string => Boolean(id));
    const enrollment = await prisma.lms_enrollments.findFirst({ where: { userId, courseId: { in: ids } } });
    if (enrollment) {
      const { lmsDB } = await import('../db');
      if (!(await lmsDB.isEnrollmentSuspended(userId, ids))) return true;
    }
    const entitlements: any[] = await (prisma as any).user_entitlements.findMany({
      where: { user_id: userId, series_id: { in: ids }, status: 'ACTIVE' }
    });
    return entitlements.some(e => ['COMPLETE', 'FULL', 'LEGACY_ENROLLMENT'].includes(e.entitlement_type)
      && (!e.expires_at || new Date(e.expires_at) > new Date()));
  }

  /** The student's packages and single purchases, each with the ids of the tests it opens */
  private static async getPurchases(userId: string) {
    const entitlements: any[] = await this.getUserEntitlements(userId);
    const seriesIds = Array.from(new Set(entitlements.map(e => String(e.series_id))));
    if (seriesIds.length === 0) return [];
    const { lmsDB } = await import('../db');
    const plans = await prisma.test_series_plans.findMany({ where: { series_id: { in: seriesIds } } });
    const tests = new Map(await Promise.all(seriesIds.map(async id => [id, await lmsDB.getQuizzesByCourseId(id)] as const)));
    return entitlements.map(entitlement => {
      const seriesId = String(entitlement.series_id);
      const plan = plans.find(p => p.series_id === seriesId && p.plan_code === entitlement.entitlement_type);
      const testIds: string[] = tests.get(seriesId)!
        .filter(test => purchaseCovers(entitlement, plan, test.id, test.sequence_number))
        .map(test => test.id);
      return { entitlement, seriesId, plan, testIds };
    });
  }

  /** Ids of all tests that the student's packages and single purchases open */
  static async getPurchasedQuizIds(userId: string): Promise<string[]> {
    return Array.from(new Set((await this.getPurchases(userId)).flatMap(p => p.testIds)));
  }

  /** What the student bought, one entry per package; the single tests of a series are one entry together */
  static async getPurchasedPackages(userId: string) {
    const { db } = await import('../db');
    const entries = new Map<string, any>();
    for (const { entitlement, seriesId, plan, testIds } of await this.getPurchases(userId)) {
      const type = entitlement.entitlement_type;
      const key = `${seriesId}:${type}`;
      const existing = entries.get(key);
      if (existing) {
        existing.testCount = new Set([...existing.testIds, ...testIds]).size;
        existing.testIds.push(...testIds);
        continue;
      }
      const series = await db.getTestSeriesBySlugOrId(seriesId);
      if (!series) continue; // the series was deleted
      entries.set(key, {
        id: key,
        seriesId: series.id,
        seriesSlug: series.slug || null,
        seriesTitle: series.title,
        category: series.category || '',
        type,
        title: plan?.title || null,
        testIds: [...testIds],
        testCount: testIds.length,
        purchasedAt: entitlement.granted_at
      });
    }
    return Array.from(entries.values()).map(({ testIds, ...entry }) => entry);
  }

  static async getUserEntitlements(userId: string, seriesId?: string) {
    try {
      const userEntitlementsDelegate = (prisma as any).user_entitlements;
      if (!userEntitlementsDelegate) return [];
      return await userEntitlementsDelegate.findMany({
        where: {
          user_id: userId,
          ...(seriesId ? { series_id: seriesId } : {}),
          status: 'ACTIVE'
        },
        orderBy: { granted_at: 'desc' }
      });
    } catch (err: any) {
      console.warn('[EntitlementService] findMany fallback query due to:', err?.message);
      try {
        const query = seriesId
          ? `SELECT * FROM user_entitlements WHERE user_id = ? AND series_id = ? AND status = 'ACTIVE' AND entitlement_type != '' ORDER BY granted_at DESC`
          : `SELECT * FROM user_entitlements WHERE user_id = ? AND status = 'ACTIVE' AND entitlement_type != '' ORDER BY granted_at DESC`;
        const raw: any[] = seriesId
          ? await prisma.$queryRawUnsafe(query, userId, seriesId)
          : await prisma.$queryRawUnsafe(query, userId);
        return (raw || []).filter(e => e.entitlement_type);
      } catch (fallbackErr) {
        console.error('[EntitlementService] Fallback query failed:', fallbackErr);
        return [];
      }
    }
  }
}
