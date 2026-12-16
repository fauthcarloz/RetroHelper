import {
  getActiveClaims,
  getClaims,
  getGameInfoAndUserProgress,
  type AuthObject,
} from '@retroachievements/api';
import type { LocalDatabase } from '../db/database';
import type { FavoriteGameItem, NewsItem } from '../../src/shared/types';
import { sanitizeExternalImageUrl } from '../security/urlSafety';

export const RA_MEDIA_BASE = 'https://media.retroachievements.org';

export function makeRetroCoverSvg(bg1: string, bg2: string, accent: string, label: string): string {
  const safe = label.slice(0, 4).toUpperCase();
  return `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bg1}"/>
          <stop offset="100%" stop-color="${bg2}"/>
        </linearGradient>
      </defs>
      <rect width="96" height="96" rx="16" fill="url(#g)"/>
      <rect x="7" y="7" width="82" height="82" rx="11" fill="none" stroke="${accent}" stroke-opacity="0.35" stroke-width="2"/>
      <circle cx="48" cy="38" r="15" fill="${accent}" fill-opacity="0.18"/>
      <path d="M38 38h20M48 28v20" stroke="${accent}" stroke-width="3.5" stroke-linecap="round"/>
      <text x="48" y="74" text-anchor="middle" fill="#f3f7f5" font-family="ui-monospace,Consolas,monospace" font-weight="700" font-size="15">${safe}</text>
    </svg>`
  )}`;
}

export const DEMO_SOTN_COVER = makeRetroCoverSvg('#261d3a', '#131722', '#52e09d', 'PS1');
export const DEMO_SNES_COVER = makeRetroCoverSvg('#232946', '#141824', '#7dd3fc', 'SNES');
export const DEMO_PS2_COVER = makeRetroCoverSvg('#182848', '#0f172a', '#60a5fa', 'PS2');
export const DEMO_GBA_COVER = makeRetroCoverSvg('#1e3a34', '#111d1b', '#52e09d', 'GBA');
export const DEMO_AOTW_COVER = makeRetroCoverSvg('#3a2a14', '#1b1610', '#eec34e', 'RA');

export const DEMO_BADGE_PHOTO = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <rect width="64" height="64" fill="#181226"/>
    <rect x="4" y="4" width="56" height="56" fill="#231938"/>
    <circle cx="32" cy="28" r="15" fill="#166534" opacity="0.55"/>
    <circle cx="32" cy="28" r="11" fill="#22c55e"/>
    <circle cx="28" cy="24" r="4" fill="#bbf7d0"/>
    <rect x="12" y="38" width="16" height="10" rx="3" fill="none" stroke="#facc15" stroke-width="3"/>
    <rect x="36" y="38" width="16" height="10" rx="3" fill="none" stroke="#facc15" stroke-width="3"/>
    <line x1="28" y1="43" x2="36" y2="43" stroke="#facc15" stroke-width="3"/>
  </svg>`
)}`;

export function parseRaTimestamp(ts: string | undefined): number {
  if (!ts) return 0;
  const trimmed = ts.trim();
  const sqlLike = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}$/;
  const normalized = sqlLike.test(trimmed) ? `${trimmed.replace(' ', 'T')}Z` : trimmed;
  const parsed = Date.parse(normalized);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function daysSinceRaTimestamp(ts: string | undefined): number {
  const parsed = parseRaTimestamp(ts);
  if (!parsed) return 0;
  return Math.max(0, Math.floor((Date.now() - parsed) / 86_400_000));
}

export function formatRelativeRaDate(ts: string | undefined): string {
  if (!ts) return 'Recente';
  const days = daysSinceRaTimestamp(ts);
  if (days === 0) return 'Hoje';
  if (days === 1) return 'Ontem';
  return `há ${days}d`;
}

export function formatLastPlayedLabel(ts: string | undefined, longDays = false): string {
  const days = daysSinceRaTimestamp(ts);
  if (days === 0) return 'Jogado hoje';
  if (days === 1) return 'Jogado ontem';
  return longDays ? `Última sessão há ${days} dias` : `há ${days}d`;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeImageUrl(rawUrl: string): string {
  return sanitizeExternalImageUrl(rawUrl, RA_MEDIA_BASE);
}

function setCappedMap<K, V>(map: Map<K, V>, key: K, value: V, maxSize = 200): void {
  if (map.size >= maxSize && !map.has(key)) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, value);
}

export class RaNewsService {
  private readonly db: LocalDatabase;
  private readonly newsImageCache = new Map<string, string>();
  private readonly gameMetaCache = new Map<
    number,
    { achievementsCount: number; pointsTotal: number }
  >();

  constructor(db: LocalDatabase) {
    this.db = db;
  }

  private async fetchOgImage(pageUrl: string): Promise<string | null> {
    const cached = this.newsImageCache.get(pageUrl);
    if (cached) return cached;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(pageUrl, {
        signal: controller.signal,
        headers: { 'User-Agent': 'RetroHelper/1.0' },
      });
      if (!res.ok) return null;
      const html = await res.text();
      const match =
        html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ??
        html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ??
        html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);

      if (match?.[1]) {
        const normalized = normalizeImageUrl(match[1]);
        if (normalized) {
          setCappedMap(this.newsImageCache, pageUrl, normalized);
          return normalized;
        }
      }
    } catch {
      // Silent fallback
    } finally {
      clearTimeout(timer);
    }
    return null;
  }

  public async fetchOfficialRaNews(): Promise<NewsItem[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    let xml = '';
    try {
      const res = await fetch('https://retroachievements.org/rss-news', {
        signal: controller.signal,
        headers: { 'User-Agent': 'RetroHelper/1.0' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      xml = await res.text();
    } finally {
      clearTimeout(timer);
    }
    const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
    const parsedEntries: Array<{
      newsId: string;
      title: string;
      url: string;
      iconUrl: string;
      rawDate: string;
      summary: string;
    }> = [];

    for (const block of itemMatches) {
      if (parsedEntries.length >= 5) break;

      const getTag = (tag: string) => {
        const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
        return m ? m[1].trim() : '';
      };

      const rawTitle = getTag('title');
      const rawLink = getTag('link');
      const rawDesc = getTag('description');
      const rawDate = getTag('pubDate');
      const rawGuid = getTag('guid') || rawLink || rawTitle;

      const title = decodeXmlEntities(rawTitle);
      if (!title) continue;

      const unescapedDesc = rawDesc
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&');

      const imgMatch =
        block.match(/<enclosure[^>]+url=["']([^"']+)["']/i) ??
        block.match(/<media:content[^>]+url=["']([^"']+)["']/i) ??
        block.match(/<media:thumbnail[^>]+url=["']([^"']+)["']/i) ??
        unescapedDesc.match(/<img[^>]+src=["']([^"']+)["']/i);

      const url = rawLink.startsWith('http') ? rawLink : 'https://retroachievements.org';
      const iconUrl = imgMatch?.[1] ? normalizeImageUrl(imgMatch[1]) : '';
      const summary = decodeXmlEntities(rawDesc) || 'Comunicado oficial do RetroAchievements.';

      parsedEntries.push({
        newsId: `official-${rawGuid}`,
        title,
        url,
        iconUrl,
        rawDate,
        summary,
      });
    }

    // Fetch missing og:image thumbnails in parallel
    const resolvedIcons = await Promise.all(
      parsedEntries.map(async (entry) => {
        if (entry.iconUrl) return entry.iconUrl;
        if (entry.url.startsWith('http')) {
          return (await this.fetchOgImage(entry.url)) || DEMO_AOTW_COVER;
        }
        return DEMO_AOTW_COVER;
      })
    );

    return parsedEntries.map((entry, idx) => ({
      id: entry.newsId,
      section: 'official' as const,
      title: entry.title,
      consoleName: 'RA',
      tag: 'Oficial',
      tagTone: 'accent' as const,
      iconUrl: resolvedIcons[idx],
      url: entry.url,
      dateLabel: formatRelativeRaDate(entry.rawDate),
      sortTs: parseRaTimestamp(entry.rawDate),
      summary: entry.summary,
      unread: !this.db.isNewsRead(entry.newsId),
    }));
  }

  public async fetchCompletedClaimsAndNewSets(
    auth: AuthObject,
    username: string
  ): Promise<{
    newSets: NewsItem[];
    completedClaims: Awaited<ReturnType<typeof getClaims>>;
  }> {
    const completedClaims = await getClaims(auth, { claimKind: 'completed' });
    const oneWeekAgoTs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const newSetClaims = completedClaims
      .filter((claim) => Number(claim.setType) === 0)
      .filter((claim) => {
        const ts = parseRaTimestamp(claim.updated || claim.created);
        return ts > 0 && ts >= oneWeekAgoTs;
      })
      .sort(
        (a, b) =>
          parseRaTimestamp(b.updated || b.created) - parseRaTimestamp(a.updated || a.created)
      );

    // Enrich up to 6 newest sets concurrently
    await Promise.allSettled(
      newSetClaims.slice(0, 6).map(async (claim) => {
        const gid = Number(claim.gameId);
        if (this.gameMetaCache.has(gid)) return;

        const info = await getGameInfoAndUserProgress(auth, {
          gameId: gid,
          username,
        });
        const rawAchs = Object.values(info.achievements ?? {});
        const achievementsCount = Number(info.numAchievements) || rawAchs.length;
        const pointsTotal = rawAchs.reduce((acc, a) => acc + (Number(a.points) || 0), 0);
        if (achievementsCount > 0) {
          setCappedMap(this.gameMetaCache, gid, { achievementsCount, pointsTotal });
        }
      })
    );

    const newSets: NewsItem[] = newSetClaims.map((claim) => {
      const gid = Number(claim.gameId);
      const meta = this.gameMetaCache.get(gid);
      const dateRaw = claim.updated || claim.created;
      const newsId = `new-set-${claim.id}-${dateRaw}`;

      return {
        id: newsId,
        section: 'new_sets' as const,
        title: claim.gameTitle,
        consoleName: claim.consoleName,
        tag: 'Novo set',
        tagTone: 'accent' as const,
        iconUrl: claim.gameIcon ? `${RA_MEDIA_BASE}${claim.gameIcon}` : DEMO_SNES_COVER,
        url: `https://retroachievements.org/game/${gid}`,
        developer: claim.user,
        dateLabel: formatRelativeRaDate(dateRaw),
        sortTs: parseRaTimestamp(dateRaw),
        achievementsCount: meta?.achievementsCount ?? null,
        pointsTotal: meta?.pointsTotal ?? null,
        isRevision: false,
        summary: `Novo set publicado por ${claim.user}.`,
        unread: !this.db.isNewsRead(newsId),
      };
    });

    return { newSets, completedClaims };
  }

  public async fetchActiveClaims(auth: AuthObject) {
    return getActiveClaims(auth);
  }

  public mapPlayedRevisionNews(
    completedClaims: Awaited<ReturnType<typeof getClaims>>,
    activeClaims: Awaited<ReturnType<typeof getActiveClaims>>,
    playedGameIds: Set<number>
  ): NewsItem[] {
    if (playedGameIds.size === 0) return [];

    const items: NewsItem[] = [];
    const seenGameClaim = new Set<string>();

    for (const claim of completedClaims) {
      const gid = Number(claim.gameId);
      if (Number(claim.setType) !== 1 || !playedGameIds.has(gid)) continue;
      const dateRaw = claim.updated || claim.created;
      const key = `done-${gid}-${claim.id}`;
      if (seenGameClaim.has(key)) continue;
      seenGameClaim.add(key);

      const newsId = `played-rev-done-${claim.id}-${dateRaw}`;
      items.push({
        id: newsId,
        section: 'played_revisions',
        title: claim.gameTitle,
        consoleName: claim.consoleName,
        tag: 'Revisado',
        tagTone: 'amber',
        iconUrl: claim.gameIcon ? `${RA_MEDIA_BASE}${claim.gameIcon}` : DEMO_SNES_COVER,
        url: `https://retroachievements.org/game/${gid}`,
        developer: claim.user,
        dateLabel: formatRelativeRaDate(dateRaw),
        sortTs: parseRaTimestamp(dateRaw),
        statusLabel: 'Revisão publicada',
        isRevision: true,
        summary: `Revisão publicada por ${claim.user}.`,
        unread: !this.db.isNewsRead(newsId),
      });
    }

    for (const claim of activeClaims) {
      const gid = Number(claim.gameId);
      if (Number(claim.setType) !== 1 || !playedGameIds.has(gid)) continue;
      const key = `wip-${gid}-${claim.id}`;
      if (seenGameClaim.has(key)) continue;
      seenGameClaim.add(key);

      const newsId = `played-rev-wip-${claim.id}`;
      items.push({
        id: newsId,
        section: 'played_revisions',
        title: claim.gameTitle,
        consoleName: claim.consoleName,
        tag: 'Em revisão',
        tagTone: 'amber',
        iconUrl: claim.gameIcon ? `${RA_MEDIA_BASE}${claim.gameIcon}` : DEMO_PS2_COVER,
        url: `https://retroachievements.org/game/${gid}`,
        developer: claim.user,
        dateLabel: formatRelativeRaDate(claim.created),
        sortTs: parseRaTimestamp(claim.created),
        statusLabel: 'Revisão em andamento',
        isRevision: true,
        summary: `Revisão em andamento por ${claim.user}.`,
        unread: !this.db.isNewsRead(newsId),
      });
    }

    return items.sort((a, b) => (b.sortTs ?? 0) - (a.sortTs ?? 0)).slice(0, 10);
  }

  public mapFavoriteWipNews(
    activeClaims: Awaited<ReturnType<typeof getActiveClaims>>,
    favoritesById: Map<number, FavoriteGameItem>
  ): NewsItem[] {
    const favWipClaims = activeClaims
      .filter((claim) => favoritesById.has(Number(claim.gameId)))
      .sort((a, b) => parseRaTimestamp(b.created) - parseRaTimestamp(a.created));

    return favWipClaims.map((claim) => {
      const gid = Number(claim.gameId);
      const fav = favoritesById.get(gid);
      const isRev = Number(claim.setType) === 1;
      const newsId = `fav-wip-${claim.id}`;
      const statusLabel = isRev ? 'Revisão em andamento' : 'Novo set em andamento';

      return {
        id: newsId,
        section: 'favorite_wip' as const,
        title: claim.gameTitle,
        consoleName: claim.consoleName,
        tag: isRev ? 'Revisão' : 'Em desenvolvimento',
        tagTone: 'amber' as const,
        iconUrl: claim.gameIcon
          ? `${RA_MEDIA_BASE}${claim.gameIcon}`
          : fav?.iconUrl || DEMO_PS2_COVER,
        url: `https://retroachievements.org/game/${gid}`,
        developer: claim.user,
        dateLabel: formatRelativeRaDate(claim.created),
        sortTs: parseRaTimestamp(claim.created),
        achievementsCount: fav && fav.totalAchievements > 0 ? fav.totalAchievements : null,
        pointsTotal: fav && fav.pointsTotal > 0 ? fav.pointsTotal : null,
        statusLabel,
        isRevision: isRev,
        summary: `${statusLabel} por ${claim.user}.`,
        unread: !this.db.isNewsRead(newsId),
      };
    });
  }
}
