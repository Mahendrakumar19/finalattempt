'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle, ShieldAlert } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { checkEnrollment, createRazorpayOrder, enrollFree, verifyRazorpayPayment } from '@/services/auth';
import { loadRazorpay } from '@/utils/loadRazorpay';
import InstallmentOption from '@/components/lms/InstallmentOption';

interface EnrollmentCardProps {
  courseId: string;
  fee: string;
  originalPrice?: number | string | null;
  discount?: string | null;
}

export default function EnrollmentCard({ courseId, fee, originalPrice, discount }: EnrollmentCardProps) {
  const { user, accessToken, isAuthenticated } = useAuth();
  const router = useRouter();
  const [isEnrolled, setIsEnrolled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [buying, setBuying] = useState(false);
  const [error, setError] = useState('');
  const [suspended, setSuspended] = useState(false);

  // A course is free when its fee has no positive amount (e.g. 0, '₹0', 'Free')
  const feeAmount = parseInt(String(fee ?? '').replace(/[^\d]/g, ''), 10);
  const isFreeCourse = !feeAmount || isNaN(feeAmount);

  useEffect(() => {
    if (!isAuthenticated || !accessToken) {
      const timer = setTimeout(() => setLoading(false), 0);
      return () => clearTimeout(timer);
    }

    const check = async () => {
      try {
        const res = await checkEnrollment(courseId, accessToken);
        if (res.success && res.data) {
          setIsEnrolled(res.data.enrolled);
          setSuspended(Boolean((res.data as { suspended?: boolean }).suspended));
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    check();
  }, [courseId, isAuthenticated, accessToken]);

  const handleEnrollment = async () => {
    if (!isAuthenticated || !accessToken) {
      // Redirect to login page and redirect back after login
      router.push(`/auth/login/student?redirect=/courses/${courseId}`);
      return;
    }

    setError('');
    setBuying(true);

    if (isFreeCourse) {
      try {
        const res = await enrollFree(courseId, accessToken);
        const msg = String(res.error || '').toLowerCase();
        if (!res.success && !msg.includes('already')) {
          throw new Error(res.error || 'Failed to enroll in this free course.');
        }
        setIsEnrolled(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to enroll in this free course.');
      } finally {
        setBuying(false);
      }
      return;
    }

    try {
      // 1. Create order on backend
      const res = await createRazorpayOrder(courseId, accessToken);
      if (!res.success || !res.data) {
        throw new Error(res.error || 'Failed to initiate purchase.');
      }

      const orderData = res.data;

      // 2. Load SDK script
      const scriptLoaded = await loadRazorpay();
      if (!scriptLoaded) {
        throw new Error('Razorpay SDK failed to load. Are you connected to the internet?');
      }

      // 3. Open Razorpay payment gateway
      const options = {
        key: orderData.key,
        amount: orderData.amount,
        currency: orderData.currency,
        name: 'Final Attempt Publication',
        description: 'BPSC Course Enrollment Payment',
        image: 'https://finalattemptias.com/favicon.png',
        order_id: orderData.id,
        handler: async (response: { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }) => {
          try {
            setBuying(true);
            const verificationPayload = {
              razorpayPaymentId: response.razorpay_payment_id,
              razorpayOrderId: response.razorpay_order_id,
              razorpaySignature: response.razorpay_signature,
              courseId,
            };

            const verificationRes = await verifyRazorpayPayment(verificationPayload, accessToken);
            if (verificationRes.success) {
              setIsEnrolled(true);
              router.push(`/student/course/${courseId}`);
            } else {
              setError(verificationRes.error || 'Payment validation failed.');
            }
          } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Signature verification process failed.');
          } finally {
            setBuying(false);
          }
        },
        prefill: {
          name: user?.fullName || '',
          email: user?.email || '',
          contact: user?.mobile || '',
        },
        theme: {
          color: '#1e3a8a',
        },
        modal: {
          ondismiss: () => {
            setBuying(false);
          }
        }
      };

      const razorpayInstance = new (window as unknown as { Razorpay: new (options: unknown) => { open: () => void } }).Razorpay(options);
      razorpayInstance.open();

    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Payment flow crashed.');
      setBuying(false);
    }
  };

  if (loading) {
    return (
      <div className="w-full flex items-center justify-center p-6 bg-slate-50 border border-slate-100 rounded-3xl animate-pulse">
        <div className="h-6 w-32 bg-slate-200 rounded"></div>
      </div>
    );
  }

  if (suspended) {
    return (
      <div className="space-y-4">
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex gap-3 text-amber-900 text-xs font-semibold">
          <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p>Access ruka hua hai: kist baki hai</p>
            <p className="text-[10px] text-amber-700 mt-0.5 font-medium">Payment karte hi access wapas khul jayega. Aapka progress safe hai.</p>
          </div>
        </div>
        <Link
          href="/student/dashboard#installments"
          className="w-full inline-flex items-center justify-center px-4 py-3 bg-brand-primary text-white font-bold rounded-xl text-xs hover:bg-slate-800 transition-colors shadow-md text-center"
        >
          Pay Now
        </Link>
      </div>
    );
  }

  if (isEnrolled) {
    return (
      <div className="space-y-4">
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex gap-3 text-emerald-800 text-xs font-semibold">
          <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          <div>
            <p>Enrolled Successfully</p>
            <p className="text-[10px] text-emerald-600 mt-0.5 font-medium">You have lifetime access to this batch.</p>
          </div>
        </div>
        <Link
          href={`/student/course/${courseId}`}
          className="w-full inline-flex items-center justify-center px-4 py-3 bg-brand-primary text-white font-bold rounded-xl text-xs hover:bg-slate-800 transition-colors shadow-md text-center"
        >
          Go to Student Portal
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Course Fees</span>
          <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-black uppercase border border-emerald-500/20">
            {isFreeCourse ? 'FREE ENROLLMENT' : discount || (() => {
              const numFee = parseInt(String(fee).replace(/[^\d]/g, ''), 10);
              const numOrig = originalPrice ? parseInt(String(originalPrice).replace(/[^\d]/g, ''), 10) : (numFee ? Math.round(numFee * 1.6) : null);
              if (numFee && numOrig && numOrig > numFee) {
                const pct = Math.round(((numOrig - numFee) / numOrig) * 100);
                return `LIMITED TIME OFFER • ${pct}% OFF`;
              }
              return 'LIMITED TIME OFFER • 37% OFF';
            })()}
          </span>
        </div>
        <div className="flex items-baseline gap-2.5">
          <span className="text-3xl font-black text-slate-900 dark:text-white">
            {isFreeCourse ? 'FREE' : (() => {
              const strFee = String(fee).trim();
              if (strFee.startsWith('₹')) return strFee;
              const numFee = parseInt(strFee.replace(/[^\d]/g, ''), 10);
              if (numFee && !isNaN(numFee)) {
                return `₹${numFee.toLocaleString('en-IN')}`;
              }
              return strFee;
            })()}
          </span>
          {(() => {
            const numFee = parseInt(String(fee).replace(/[^\d]/g, ''), 10);
            const numOrig = originalPrice ? parseInt(String(originalPrice).replace(/[^\d]/g, ''), 10) : (numFee ? Math.round(numFee * 1.6) : null);
            if (numOrig && !isNaN(numOrig)) {
              return (
                <span className="text-base text-slate-400 font-bold line-through">
                  ₹{numOrig.toLocaleString('en-IN')}
                </span>
              );
            }
            return null;
          })()}
          <span className="text-xs text-slate-400 font-medium">Bilingual material included</span>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-50/90 border border-red-200 rounded-2xl flex gap-2 text-red-700 text-xs">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="space-y-3">
        <button
          onClick={handleEnrollment}
          disabled={buying}
          className="w-full inline-flex items-center justify-center px-4 py-3 bg-brand-secondary text-white font-bold rounded-xl text-xs hover:bg-blue-800 transition-colors shadow-md shadow-blue-500/10 text-center disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {buying ? (
            <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
          ) : isAuthenticated ? (
            isFreeCourse ? 'Enroll Free' : 'Enroll Now via UPI / Card'
          ) : (
            'Login to Enroll'
          )}
        </button>
        {!isFreeCourse && (
          <InstallmentOption
            itemId={courseId}
            accessToken={accessToken}
            isAuthenticated={isAuthenticated}
            user={user}
            loginHref={`/auth/login/student?redirect=/courses/${courseId}`}
            onEnrolled={() => setIsEnrolled(true)}
          />
        )}
        <Link
          href="/contact?enquiry=general"
          className="w-full inline-flex items-center justify-center px-4 py-3 bg-slate-50 text-slate-700 font-bold border border-slate-200 rounded-xl text-xs hover:bg-slate-100 transition-colors text-center"
        >
          Request Call Back
        </Link>
      </div>
    </div>
  );
}
