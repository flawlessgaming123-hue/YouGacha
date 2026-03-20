/**
 * YouTube URL parsing utilities.
 * Pure functions — no I/O, compatible with both Node.js and Deno.
 */

/**
 * Extracts the YouTube video_id from any of the common URL formats:
 *   https://www.youtube.com/watch?v=VIDEO_ID
 *   https://youtu.be/VIDEO_ID
 *   https://www.youtube.com/shorts/VIDEO_ID
 *   https://m.youtube.com/watch?v=VIDEO_ID
 *   https://youtube.com/embed/VIDEO_ID
 *
 * Returns null if the URL is not a recognisable YouTube video URL.
 */
export function extractVideoId(rawUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^(www\.|m\.)/, '');
  if (host !== 'youtube.com' && host !== 'youtu.be') return null;

  // youtu.be/<id>
  if (host === 'youtu.be') {
    const id = url.pathname.slice(1).split('/')[0];
    return isValidVideoId(id) ? id : null;
  }

  // youtube.com/shorts/<id>  or  youtube.com/embed/<id>
  const pathMatch = url.pathname.match(/^\/(shorts|embed)\/([A-Za-z0-9_-]{11})/);
  if (pathMatch) return pathMatch[2] ?? null;

  // youtube.com/watch?v=<id>
  const v = url.searchParams.get('v');
  if (v && isValidVideoId(v)) return v;

  return null;
}

/**
 * YouTube video IDs are exactly 11 characters (base64url alphabet).
 */
export function isValidVideoId(id: string): boolean {
  return /^[A-Za-z0-9_-]{11}$/.test(id);
}
