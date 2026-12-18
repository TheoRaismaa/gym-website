/** Accepts any https link. Returns null for anything else, so a pasted script can never become a link. */
export function cleanVideoUrl(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    return url.protocol === 'https:' && url.href.length <= 500 ? url.href : null;
  } catch {
    return null;
  }
}

/** The address of TikTok's official player, for full TikTok video links only. */
export function tiktokPlayerUrl(raw: string): string | null {
  const clean = cleanVideoUrl(raw);
  if (!clean) return null;
  const url = new URL(clean);
  if (url.hostname !== 'tiktok.com' && !url.hostname.endsWith('.tiktok.com')) return null;
  const id = url.pathname.match(/\/video\/(\d+)/)?.[1];
  return id ? `https://www.tiktok.com/player/v1/${id}` : null;
}
