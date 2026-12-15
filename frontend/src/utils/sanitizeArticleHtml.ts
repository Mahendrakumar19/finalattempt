import DOMPurify from 'dompurify';

const VIDEO_HOSTS = new Set(['www.youtube.com', 'youtube.com', 'www.youtube-nocookie.com', 'player.vimeo.com']);

function isVideoEmbed(src: string): boolean {
  try {
    const url = new URL(src, 'https://finalattemptias.com');
    return url.protocol === 'https:' && VIDEO_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

let hooksReady = false;
function addHooks() {
  if (hooksReady) return;
  hooksReady = true;
  DOMPurify.addHook('uponSanitizeElement', (node, data) => {
    if (data.tagName === 'iframe' && !isVideoEmbed((node as Element).getAttribute('src') || '')) node.parentNode?.removeChild(node);
  });
  DOMPurify.addHook('afterSanitizeAttributes', node => {
    if (node.getAttribute('target') === '_blank') node.setAttribute('rel', 'noopener noreferrer');
  });
}

/**
 * Article HTML comes from the editor, pasted pages and AI tools. Remove anything that can run code or
 * collect input (scripts, event handlers, forms) and keep the layout: tables, figures, SVG, inline
 * styles and video embeds.
 */
export function sanitizeArticleHtml(html: string): string {
  if (!html || typeof window === 'undefined') return html;
  addHooks();
  return DOMPurify.sanitize(html, {
    ADD_TAGS: ['iframe'],
    ADD_ATTR: ['target', 'allow', 'allowfullscreen', 'frameborder'],
    FORBID_TAGS: ['form', 'input', 'button', 'select', 'textarea', 'fieldset'],
  });
}
