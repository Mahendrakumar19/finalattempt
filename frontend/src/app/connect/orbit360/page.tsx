'use client';

/**
 * "Login with Final Attempt" for Orbit360 (orbit360.in).
 * Orbit360 sends the visitor here with redirect_uri and state. A signed-in visitor gets a one-time
 * code from the backend and goes straight back; anyone else signs in first and comes back here.
 * The backend only issues codes for Orbit360's own callback addresses.
 */
import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

const TEXT = {
  en: {
    working: 'Signing you in to Orbit360…',
    failed: 'We could not sign you in to Orbit360.',
    expired: 'This sign-in link is not valid. Please go back to Orbit360 and choose "Sign in" again.',
    back: 'Back to Orbit360',
    retry: 'Try again',
  },
  hi: {
    working: 'Orbit360 में लॉगिन किया जा रहा है…',
    failed: 'Orbit360 में लॉगिन नहीं हो सका।',
    expired: 'यह लॉगिन लिंक मान्य नहीं है। कृपया Orbit360 पर लौटकर फिर से "लॉगिन" चुनें।',
    back: 'Orbit360 पर लौटें',
    retry: 'फिर कोशिश करें',
  },
};

async function requestCode(redirectUri: string, state: string) {
  return fetch('/api/orbit/v1/auth/code', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ redirectUri, state }),
  });
}

function Connect() {
  const params = useSearchParams();
  const router = useRouter();
  const lang = params.get('lang') === 'hi' ? 'hi' : 'en';
  const t = TEXT[lang];
  const redirectUri = params.get('redirect_uri') || '';
  const state = params.get('state') || '';
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  const run = async () => {
    setError(null);
    if (!redirectUri || !/^[A-Za-z0-9_-]{16,128}$/.test(state)) { setError(t.expired); return; }
    try {
      let res = await requestCode(redirectUri, state);
      if (res.status === 401) {
        // The access cookie may have expired: refresh once before asking the visitor to sign in
        const refreshed = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' });
        if (refreshed.ok) res = await requestCode(redirectUri, state);
      }
      if (res.status === 401) {
        const here = `/connect/orbit360?${params.toString()}`;
        router.replace(`/auth/login/student?redirect=${encodeURIComponent(here)}`);
        return;
      }
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.success || !body.data?.code) {
        setError(res.status === 400 ? t.expired : (body?.error || t.failed));
        return;
      }
      const back = new URL(body.data.redirectUri);
      back.searchParams.set('code', body.data.code);
      back.searchParams.set('state', body.data.state);
      window.location.replace(back.toString());
    } catch {
      setError(t.failed);
    }
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="min-h-[60vh] flex items-center justify-center px-4 py-16" lang={lang}>
      <div className="max-w-md w-full text-center space-y-4">
        {!error ? (
          <p className="text-lg" role="status" aria-live="polite">{t.working}</p>
        ) : (
          <>
            <p className="text-lg font-semibold" role="alert">{t.failed}</p>
            {error !== t.failed && <p className="text-base opacity-80">{error}</p>}
            <div className="flex gap-3 justify-center flex-wrap">
              <button type="button" onClick={() => void run()} className="px-4 py-2 rounded-lg border">{t.retry}</button>
              <a href="https://orbit360.in" className="px-4 py-2 rounded-lg border">{t.back}</a>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

export default function ConnectOrbit360Page() {
  return (
    <Suspense fallback={null}>
      <Connect />
    </Suspense>
  );
}
