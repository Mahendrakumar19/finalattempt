import { prisma } from '../prisma';

export interface QuizAccessResult {
  allowed: boolean;
  source: string;
  reason: string;
  entitlementId?: string;
  seriesId?: string;
  quizId: string;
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

      // 1b. Auto-detect sequence number if null/undefined
      let seqNo = quiz.sequence_number;

      if (seqNo === null || seqNo === undefined) {
        try {
          const seriesQuizzes = await prisma.lms_quizzes.findMany({
            where: { courseId: { in: seriesIdList } },
            select: { id: true, createdAt: true },
            orderBy: { createdAt: 'asc' }
          });
          const idx = seriesQuizzes.findIndex(q => q.id === quizId);
          if (idx >= 0) seqNo = idx + 1;
        } catch (_) {}
      }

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

      // Check FULL, HALF, and MINI package entitlements (Checking included_quiz_ids OR sequence numbers)
      seqNo = seqNo ?? quiz.sequence_number;

      // Fetch package plans if needed for included_quiz_ids check
      const seriesPlans = await (prisma as any).test_series_plans.findMany({
        where: { series_id: { in: seriesIdList }, is_active: true }
      }).catch(() => []);

      for (const pType of ['FULL', 'HALF', 'MINI'] as const) {
        const ent = entitlements.find(e => e.entitlement_type === pType);
        if (ent) {
          const matchingPlan = seriesPlans.find((p: any) => p.plan_code === pType);
          let isQuizIncluded = false;

          if (matchingPlan && matchingPlan.included_quiz_ids) {
            try {
              const includedArray = JSON.parse(matchingPlan.included_quiz_ids);
              if (Array.isArray(includedArray) && includedArray.includes(quizId)) {
                isQuizIncluded = true;
              }
            } catch (_) {}
          }

          const cap = ent.snapshot_max_sequence ?? ent.max_sequence_number ?? (pType === 'FULL' ? 30 : pType === 'HALF' ? 20 : 10);
          if (isQuizIncluded || (seqNo !== null && seqNo !== undefined && seqNo <= cap)) {
            return {
              allowed: true,
              source: pType,
              reason: `${pType} Package entitlement grants access to quiz '${quizId}' (Seq #${seqNo || 'custom'}).`,
              entitlementId: ent.id,
              seriesId,
              quizId
            };
          }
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
