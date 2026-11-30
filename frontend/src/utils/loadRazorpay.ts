const RAZORPAY_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

let pending: Promise<boolean> | null = null;

/**
 * Loads Razorpay Checkout on demand (only on pages that actually open a payment).
 * Resolves true once `window.Razorpay` is available, false if the script fails.
 * Concurrent and repeat calls share one <script> tag.
 */
export function loadRazorpay(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if ((window as unknown as { Razorpay?: unknown }).Razorpay) return Promise.resolve(true);
  if (pending) return pending;

  pending = new Promise<boolean>((resolve) => {
    const script = document.createElement('script');
    script.src = RAZORPAY_SRC;
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      script.remove();
      pending = null; // allow a retry on the next click
      resolve(false);
    };
    document.body.appendChild(script);
  });
  return pending;
}
