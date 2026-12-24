import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { dict, formatDate, href, isLang } from '@/lib/i18n';
import { getVideos, getSite } from '@/lib/api';
import { OrbitVideos, videosFor } from '@/components/SiteBits';
import { Header, Footer } from '@/components/Header';
import { Pager, pageParam } from '@/components/Pager';

export async function generateMetadata({ params }: PageProps<'/[lang]/videos'>): Promise<Metadata> {
  const { lang } = await params;
  if (!isLang(lang)) return {};
  const t = dict(lang);
  return { title: t.videosTitle, description: t.videosMeta, alternates: { canonical: href(lang, '/videos'), languages: { en: '/videos', hi: '/hi/videos', 'x-default': '/videos' } } };
}

/** "PT6M12S" → "6:12" */
function duration(iso?: string): string {
  const m = String(iso || '').match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return '';
  const [h, mi, s] = [Number(m[1] || 0), Number(m[2] || 0), Number(m[3] || 0)];
  return h ? `${h}:${String(mi).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${mi}:${String(s).padStart(2, '0')}`;
}

export default async function VideosPage({ params, searchParams }: PageProps<'/[lang]/videos'>) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const t = dict(lang);
  const page = pageParam((await searchParams).page);
  const [{ videos, total }, site] = await Promise.all([getVideos(page), getSite()]);
  const ours = page === 1 ? videosFor(lang, site.videos) : [];
  return (
    <>
      <Header lang={lang} path="/videos" />
      <main id="main" className="wrap stack">
        <div className="page-head"><div><h1>{t.videosTitle}</h1><p className="meta">{t.videosMeta}</p></div></div>
        {ours.length > 0 && (
          <section aria-labelledby="ours" className="stack">
            <h2 id="ours" className="rail-title">{t.ourVideos}</h2>
            <OrbitVideos lang={lang} videos={ours} />
          </section>
        )}
        {videos.length === 0 ? <p className="empty">{t.noVideos}</p> : (
          <div className="videos">
            {videos.map(v => {
              const id = encodeURIComponent(v.youtubeVideoId);
              const d = duration(v.duration);
              return (
                <a key={v.youtubeVideoId} className="video" href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noopener noreferrer" aria-label={`${v.title}, ${t.watch}`}>
                  <div className="thumb">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={v.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" />
                    {d && <span>{d}</span>}
                  </div>
                  <div className="body">
                    <h3>{v.title}</h3>
                    {v.publishedAt && <span className="meta">{formatDate(lang, String(v.publishedAt).slice(0, 10))}</span>}
                  </div>
                </a>
              );
            })}
          </div>
        )}
        <Pager lang={lang} path="/videos" page={page} total={total} limit={12} />
      </main>
      <Footer lang={lang} />
    </>
  );
}
