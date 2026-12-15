export function isAllowedExternalRaUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return host === 'retroachievements.org' || host.endsWith('.retroachievements.org');
  } catch {
    return false;
  }
}

export function isAllowedOfficialNewsUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;

  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' &&
      !parsed.username &&
      !parsed.password &&
      Boolean(parsed.hostname)
    );
  } catch {
    return false;
  }
}

export function sanitizeExternalImageUrl(
  rawUrl: string,
  mediaBase = 'https://media.retroachievements.org'
): string {
  const clean = String(rawUrl || '')
    .trim()
    .replace(/&amp;/g, '&')
    .replace(/["'()\\\r\n]/g, '');
  if (!clean) return '';

  if (clean.startsWith('data:image/')) {
    return clean;
  }

  let candidate = clean;
  if (candidate.startsWith('//')) {
    candidate = `https:${candidate}`;
  } else if (candidate.startsWith('/')) {
    candidate = `https://retroachievements.org${candidate}`;
  } else if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
    candidate = `${mediaBase.replace(/\/+$/, '')}/${candidate.replace(/^\/+/, '')}`;
  }

  try {
    const parsed = new URL(candidate);
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname.toLowerCase() === 'retroachievements.org' ||
        parsed.hostname.toLowerCase().endsWith('.retroachievements.org'))
    ) {
      parsed.protocol = 'https:';
    }
    return parsed.protocol === 'https:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}
