'use client';

import { useParams } from 'next/navigation';

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const hi = useParams<{ lang: string }>()?.lang === 'hi';
  return (
    <main id="main" className="wrap" style={{ padding: '60px 18px' }}>
      <div className="article">
        <h1>{hi ? 'कुछ गड़बड़ हो गई' : 'Something went wrong'}</h1>
        <p className="lede">{hi ? 'यह पृष्ठ लोड नहीं हो सका। कृपया थोड़ी देर बाद फिर कोशिश करें।' : 'We could not load this page. Please try again in a moment.'}</p>
        <p><button className="btn" type="button" onClick={() => reset()}>{hi ? 'फिर कोशिश करें' : 'Try again'}</button></p>
      </div>
    </main>
  );
}
