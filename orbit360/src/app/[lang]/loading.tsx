import { OrbitMark } from '@/components/OrbitMark';

// Shown while a page's data is on its way (the orbit mark from the brand, as in the approved splash)
export default function Loading() {
  return (
    <div className="splash" role="status" aria-live="polite">
      <OrbitMark id="ld" size={120} book />
      <span className="wordmark big">orbit<span>360</span></span>
      <span className="splash-bar" aria-hidden="true"><i /></span>
      <span className="sr-only">Loading…</span>
    </div>
  );
}
