/**
 * Current affairs articles name only the news they were written from (PIB, All India Radio, The Hindu,
 * Indian Express...), never where a picture, map or reference page came from.
 *
 * Older automatic articles carry such lines: "· Map: TUBS / CC BY-SA 3.0, via Wikimedia Commons" at the end of
 * the Source line, "Photo: … via Wikimedia Commons" under the cover, and a "Wikipedia: …" link. A public-domain
 * picture may be shown without its credit, so only the line goes. A CC BY / BY-SA picture may not be shown
 * without one, so it goes together with its credit.
 */

/** Credits of pictures that may be shown without one */
const FREE = /public domain|\bcc0\b|\bpd\b|natural earth|final attempt/i;
/** A line under a picture that credits it (and is not a caption written by the editor) */
const CREDIT_CAPTION = /wikimedia|\bcc[ -]?by\b|^\s*(photo|map|image|picture)\s*:/i;
const WIKIPEDIA_LINK = /<a\b[^>]*href="https?:\/\/[a-z-]+\.(?:m\.)?wikipedia\.org[^"]*"[^>]*>[\s\S]*?<\/a>/gi;

function stripSourceLine(inner: string): { html: string; restricted: boolean } {
  let restricted = false;
  // Picture credits follow the news links after a middle dot: "Source: <a>PIB</a> · Map: …"
  let html = inner.replace(/\s*·\s*([^<]*)(?=<\/i>|$)/g, (_m, credit: string) => {
    if (credit.trim() && !FREE.test(credit)) restricted = true;
    return '';
  });
  html = html
    .replace(WIKIPEDIA_LINK, '')
    .replace(/(,\s*){2,}/g, ', ')
    .replace(/:\s*,\s*/g, ': ')
    .replace(/,\s*(?=<\/i>|$)/g, '');
  return { html, restricted };
}

export function stripMediaCredits(html: string): string {
  if (!html || !/fa-source|image-wrap-container|figcaption|wikipedia\.org|wikimedia/i.test(html)) return html;
  let restricted = false;

  let out = html.replace(/<p class="fa-source">([\s\S]*?)<\/p>/g, (_m, inner: string) => {
    const line = stripSourceLine(inner);
    if (line.restricted) restricted = true;
    // nothing left but the "Source:" label
    return /<a\b/i.test(line.html) ? `<p class="fa-source">${line.html}</p>` : '';
  });
  // The map or photo beside the first section is the one the Source line credited
  if (restricted) out = out.replace(/<figure class="fa-pic">[\s\S]*?<\/figure>/g, '');

  // A map or photo with its credit as the caption
  out = out.replace(/<figure\b([^>]*)>([\s\S]*?)<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>\s*<\/figure>/gi,
    (whole, attrs: string, body: string, caption: string) => {
      const text = caption.replace(/<[^>]+>/g, '');
      if (!CREDIT_CAPTION.test(text)) return whole;
      return FREE.test(text) ? `<figure${attrs}>${body}</figure>` : '';
    });

  // Cover image with its credit underneath
  out = out.replace(
    /(<div class="image-wrap-container"[^>]*>\s*<img\b[^>]*>)\s*<p\b[^>]*>([^<]*)<\/p>(\s*<\/div>)/gi,
    (whole, start: string, caption: string, end: string) => {
      if (!CREDIT_CAPTION.test(caption)) return whole;
      return FREE.test(caption) ? `${start}${end}` : '';
    },
  );
  return out;
}
