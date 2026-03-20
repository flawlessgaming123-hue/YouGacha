/**
 * YouTube URL parsing utilities — shared Edge Function module.
 */
export function extractVideoId(rawUrl: string): string | null {
  let url: URL;
  try { url = new URL(rawUrl.trim()); } catch { return null; }
  const host = url.hostname.replace(/^(www\.|m\.)/, '');
  if (host !== 'youtube.com' && host !== 'youtu.be') return null;
  if (host === 'youtu.be') {
    const id = url.pathname.slice(1).split('/')[0];
    return isValidVideoId(id ?? '') ? (id ?? null) : null;
  }
  const pathMatch = url.pathname.match(/^\/(shorts|embed)\/([A-Za-z0-9_-]{11})/);
  if (pathMatch) return pathMatch[2] ?? null;
  const v = url.searchParams.get('v');
  if (v && isValidVideoId(v)) return v;
  return null;
}

export function isValidVideoId(id: string): boolean {
  return /^[A-Za-z0-9_-]{11}$/.test(id);
}
