import { Request, Response } from 'express';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

export type LeadType = 'Supply' | 'Demand' | 'SaaS';

export interface SubscriptionLinks {
  url: string;
  label?: string;
  platform?: string;
}

export interface NormalizedLead {
  lead_type: LeadType;
  source_name: string;
  source_url: string;
  title: string;
  organization_or_author: string;
  country_or_location: string;
  contact_info: string;
  summary: string;
  raw_fingerprint: string;
}

export interface SourceDiag {
  source: string;
  leadType: LeadType;
  rawCount: number;
  keptCount: number;
  insertedCount: number;
  duplicateCount: number;
  error?: string;
}

export interface PipelineResult {
  leads: NormalizedLead[];
  diagnostics: SourceDiag[];
  totalInserted: number;
  totalDuplicates: number;
}

export const DEFAULT_HEADERS: Record<string, string> = {
  'User-Agent': 'OpportunityHubLeadCollector/1.0 (+https://opportunityhub.app)',
  Accept: 'application/json, application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
};

const EDUCATOR_ROLE_KEYWORDS = [
  'teacher',
  'tutor',
  'coach',
  'instructor',
  'trainer',
  'mentor',
  'educator',
  'curriculum',
  'language',
  'arabic',
  'quran',
  'english',
  'math',
  'science',
  'coding',
  'workshop',
  'course',
  'writer',
  'translator',
];

const BLOCKED_PLATFORM_DOMAINS = [
  'indeed.com',
  'upwork.com',
  'fiverr.com',
  'freelancer.com',
  'glassdoor.com',
  'facebook.com/groups',
];

const DEMAND_INTENT_PHRASES = [
  '[hiring]',
  'looking for a',
  'looking for an',
  'looking for someone',
  'need a tutor',
  'need a teacher',
  'need a coach',
  'need an instructor',
  'need a writer',
  'seeking a tutor',
  'seeking a teacher',
  'seeking a coach',
  'seeking an instructor',
  'recommendations for',
  'anyone recommend',
  'want to hire',
  'hiring a tutor',
  'hiring a teacher',
  'hiring a coach',
];

const EXCLUDE_DEMAND_NOISE = [
  '[for hire]',
  'for hire:',
  'offering tutoring',
  'i am a tutor',
  'hire me',
];

const SCAM_OR_NOISE_PATTERNS = [
  /registration fee/i,
  /pay to apply/i,
  /whatsapp only.*earn/i,
  /dm me fast/i,
  /100% guaranteed income/i,
];

/**
 * Fetches JSON safely with timeout and content validation.
 * Never throws on HTML 403/429/503 responses.
 */
export async function safeFetchJson<T = any>(
  url: string,
  options: RequestInit = {},
  timeoutMs = 12000
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        ...DEFAULT_HEADERS,
        ...(options.headers || {}),
      },
      signal: controller.signal,
    });

    const rawText = await res.text();
    if (!res.ok) {
      return {
        ok: false,
        error: `HTTP ${res.status} from ${url}: ${rawText.slice(0, 120).replace(/\s+/g, ' ')}`,
      };
    }

    const trimmed = rawText.trim();
    if (!trimmed || trimmed.startsWith('<')) {
      return {
        ok: false,
        error: `Non-JSON response from ${url}: ${trimmed.slice(0, 120).replace(/\s+/g, ' ')}`,
      };
    }

    const parsed = JSON.parse(trimmed) as T;
    return { ok: true, data: parsed };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.name === 'AbortError' ? `Timeout after ${timeoutMs}ms: ${url}` : err?.message || String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches XML/RSS or text safely with timeout.
 */
export async function safeFetchText(
  url: string,
  options: RequestInit = {},
  timeoutMs = 12000
): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        ...DEFAULT_HEADERS,
        ...(options.headers || {}),
      },
      signal: controller.signal,
    });

    const rawText = await res.text();
    if (!res.ok) {
      return {
        ok: false,
        error: `HTTP ${res.status} from ${url}: ${rawText.slice(0, 120).replace(/\s+/g, ' ')}`,
      };
    }

    return { ok: true, text: rawText };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.name === 'AbortError' ? `Timeout after ${timeoutMs}ms: ${url}` : err?.message || String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

export function getSupabaseClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY/SUPABASE_ANON_KEY');
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

export function stripHtml(html: string | undefined | null): string {
  if (!html) return '';
  return html
    .replace(/<!\[CDATA\[|\]\]>/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractXmlTag(block: string, tag: string): string {
  const escapedTag = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = block.match(new RegExp(`<${escapedTag}[^>]*>([\\s\\S]*?)<\\/${escapedTag}>`, 'i'));
  if (!match) return '';
  return match[1].replace(/^<!\[CDATA\[|\]\]>$/g, '').trim();
}

export function isBlockedUrl(url: string | undefined | null): boolean {
  if (!url) return true;
  const lower = url.toLowerCase();
  return BLOCKED_PLATFORM_DOMAINS.some((domain) => lower.includes(domain));
}

export function matchesEducatorRole(text: string): boolean {
  const lower = text.toLowerCase();
  return EDUCATOR_ROLE_KEYWORDS.some((kw) => lower.includes(kw));
}

export function isNoisyOrScam(text: string): boolean {
  return SCAM_OR_NOISE_PATTERNS.some((rx) => rx.test(text));
}

export function hasExplicitRequestIntent(text: string): boolean {
  const lower = text.toLowerCase();
  if (EXCLUDE_DEMAND_NOISE.some((bad) => lower.includes(bad))) {
    return false;
  }
  const hasPhrase = DEMAND_INTENT_PHRASES.some((phrase) => lower.includes(phrase));
  const hasSubject =
    matchesEducatorRole(lower) ||
    lower.includes('freelancer') ||
    lower.includes('lesson');
  return hasPhrase && hasSubject;
}

export function extractDirectContact(text: string, fallbackUrl: string): string {
  const emailMatch = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  if (emailMatch) return emailMatch[0];
  const urlMatch = text.match(/https?:\/\/[^\s)>"']+/i);
  if (urlMatch && !isBlockedUrl(urlMatch[0])) return urlMatch[0];
  return fallbackUrl;
}
async function fetchHimalayasSupply(): Promise<{ leads: NormalizedLead[]; diag: SourceDiag }> {
  const res = await safeFetchJson<any>(
    'https://himalayas.app/jobs/api/search?q=teacher&ai_training=hide&limit=50'
  );
  if (!res.ok) {
    return {
      leads: [],
      diag: {
        source: 'Himalayas',
        leadType: 'Supply',
        rawCount: 0,
        keptCount: 0,
        insertedCount: 0,
        duplicateCount: 0,
        error: res.error,
      },
    };
  }

  const rawJobs: any[] = Array.isArray(res.data?.jobs) ? res.data.jobs : [];
  const leads: NormalizedLead[] = [];

  for (const j of rawJobs) {
    const sourceUrl = String(
      j?.applicationLink || (j?.guid ? `https://himalayas.app/jobs/${j.guid}` : '')
    ).trim();
    const desc = stripHtml(j?.description);
    const excerpt = stripHtml(j?.excerpt);
    const title = String(j?.title || '').trim();
    const blob = `${title} ${excerpt} ${desc}`;

    if (!sourceUrl || isBlockedUrl(sourceUrl) || isNoisyOrScam(blob) || !matchesEducatorRole(blob)) {
      continue;
    }

    const locArray = Array.isArray(j?.locationRestrictions) ? j.locationRestrictions : [];
    const location = locArray.length > 0 ? locArray.join(', ') : 'Global / Remote';

    leads.push({
      lead_type: 'Supply',
      source_name: 'Himalayas',
      source_url: sourceUrl,
      title: title || 'Educator Role',
      organization_or_author: String(j?.companyName || 'Organization').trim(),
      country_or_location: location,
      contact_info: extractDirectContact(desc, sourceUrl),
      summary: (excerpt || desc).slice(0, 280),
      raw_fingerprint: `Supply|Himalayas|${sourceUrl}|${title}`,
    });
  }

  return {
    leads,
    diag: {
      source: 'Himalayas',
      leadType: 'Supply',
      rawCount: rawJobs.length,
      keptCount: leads.length,
      insertedCount: 0,
      duplicateCount: 0,
    },
  };
}

async function fetchArbeitnowSupply(): Promise<{ leads: NormalizedLead[]; diag: SourceDiag }> {
  const res = await safeFetchJson<any>('https://www.arbeitnow.com/api/job-board-api?page=1');
  if (!res.ok) {
    return {
      leads: [],
      diag: {
        source: 'Arbeitnow',
        leadType: 'Supply',
        rawCount: 0,
        keptCount: 0,
        insertedCount: 0,
        duplicateCount: 0,
        error: res.error,
      },
    };
  }

  const rawJobs: any[] = Array.isArray(res.data?.data) ? res.data.data : [];
  const leads: NormalizedLead[] = [];

  for (const j of rawJobs) {
    const sourceUrl = String(j?.url || '').trim();
    const title = String(j?.title || '').trim();
    const org = String(j?.company_name || 'Employer').trim();
    const desc = stripHtml(j?.description);
    const blob = `${title} ${org} ${desc}`;

    if (!sourceUrl || isBlockedUrl(sourceUrl) || isNoisyOrScam(blob) || !matchesEducatorRole(blob)) {
      continue;
    }

    const loc = j?.location || (j?.remote ? 'Remote / Europe' : 'Europe');
    leads.push({
      lead_type: 'Supply',
      source_name: 'Arbeitnow',
      source_url: sourceUrl,
      title: title || 'Teaching / Coaching Role',
      organization_or_author: org,
      country_or_location: String(loc).trim(),
      contact_info: extractDirectContact(desc, sourceUrl),
      summary: desc.slice(0, 280),
      raw_fingerprint: `Supply|Arbeitnow|${sourceUrl}|${title}`,
    });
  }

  return {
    leads,
    diag: {
      source: 'Arbeitnow',
      leadType: 'Supply',
      rawCount: rawJobs.length,
      keptCount: leads.length,
      insertedCount: 0,
      duplicateCount: 0,
    },
  };
}

async function fetchRemotiveSupply(): Promise<{ leads: NormalizedLead[]; diag: SourceDiag }> {
  const res = await safeFetchJson<any>('https://remotive.com/api/remote-jobs?limit=100');
  if (!res.ok) {
    return {
      leads: [],
      diag: {
        source: 'Remotive',
        leadType: 'Supply',
        rawCount: 0,
        keptCount: 0,
        insertedCount: 0,
        duplicateCount: 0,
        error: res.error,
      },
    };
  }

  const rawJobs: any[] = Array.isArray(res.data?.jobs) ? res.data.jobs : [];
  const leads: NormalizedLead[] = [];

  for (const j of rawJobs) {
    const sourceUrl = String(j?.url || '').trim();
    const title = String(j?.title || '').trim();
    const desc = stripHtml(j?.description);
    const blob = `${title} ${j?.category || ''} ${desc}`;

    if (!sourceUrl || isBlockedUrl(sourceUrl) || isNoisyOrScam(blob) || !matchesEducatorRole(blob)) {
      continue;
    }

    leads.push({
      lead_type: 'Supply',
      source_name: 'Remotive',
      source_url: sourceUrl,
      title: title || 'Remote Educator',
      organization_or_author: String(j?.company_name || 'Company').trim(),
      country_or_location: String(j?.candidate_required_location || 'Global / Remote').trim(),
      contact_info: extractDirectContact(desc, sourceUrl),
      summary: desc.slice(0, 280),
      raw_fingerprint: `Supply|Remotive|${sourceUrl}|${title}`,
    });
  }

  return {
    leads,
    diag: {
      source: 'Remotive',
      leadType: 'Supply',
      rawCount: rawJobs.length,
      keptCount: leads.length,
      insertedCount: 0,
      duplicateCount: 0,
    },
  };
}

async function fetchRemoteOkSupply(): Promise<{ leads: NormalizedLead[]; diag: SourceDiag }> {
  const res = await safeFetchJson<any>('https://remoteok.com/api');
  if (!res.ok) {
    return {
      leads: [],
      diag: {
        source: 'Remote OK',
        leadType: 'Supply',
        rawCount: 0,
        keptCount: 0,
        insertedCount: 0,
        duplicateCount: 0,
        error: res.error,
      },
    };
  }

  // Index 0 on Remote OK is a legal/metadata object; keep only items with `position`
  const rawJobs: any[] = Array.isArray(res.data)
    ? res.data.filter((item) => item && typeof item === 'object' && item.position)
    : [];
  const leads: NormalizedLead[] = [];

  for (const j of rawJobs) {
    const sourceUrl = String(j?.url || (j?.slug ? `https://remoteok.com/l/${j.slug}` : '')).trim();
    const title = String(j?.position || '').trim();
    const desc = stripHtml(j?.description);
    const tags = Array.isArray(j?.tags) ? j.tags.join(' ') : '';
    const blob = `${title} ${tags} ${desc}`;

    if (!sourceUrl || isBlockedUrl(sourceUrl) || isNoisyOrScam(blob) || !matchesEducatorRole(blob)) {
      continue;
    }

    leads.push({
      lead_type: 'Supply',
      source_name: 'Remote OK',
      source_url: sourceUrl,
      title,
      organization_or_author: String(j?.company || 'Company').trim(),
      country_or_location: String(j?.location || 'Global / Remote').trim(),
      contact_info: extractDirectContact(desc, sourceUrl),
      summary: desc.slice(0, 280),
      raw_fingerprint: `Supply|Remote OK|${sourceUrl}|${title}`,
    });
  }

  return {
    leads,
    diag: {
      source: 'Remote OK',
      leadType: 'Supply',
      rawCount: rawJobs.length,
      keptCount: leads.length,
      insertedCount: 0,
      duplicateCount: 0,
    },
  };
}

async function fetchWeWorkRemotelySupply(): Promise<{ leads: NormalizedLead[]; diag: SourceDiag }> {
  const res = await safeFetchText('https://weworkremotely.com/remote-jobs.rss');
  if (!res.ok) {
    return {
      leads: [],
      diag: {
        source: 'We Work Remotely',
        leadType: 'Supply',
        rawCount: 0,
        keptCount: 0,
        insertedCount: 0,
        duplicateCount: 0,
        error: res.error,
      },
    };
  }

  const itemMatches = res.text.match(/<item>[\s\S]*?<\/item>/gi) || [];
  const leads: NormalizedLead[] = [];

  for (const rawItem of itemMatches) {
    const rawTitle = stripHtml(extractXmlTag(rawItem, 'title'));
    const link = stripHtml(extractXmlTag(rawItem, 'link'));
    const region = stripHtml(extractXmlTag(rawItem, 'region')) || 'Global / Remote';
    const desc = stripHtml(extractXmlTag(rawItem, 'description'));
    const blob = `${rawTitle} ${desc}`;

    if (!link || isBlockedUrl(link) || isNoisyOrScam(blob) || !matchesEducatorRole(blob)) {
      continue;
    }

    const [companyPart, ...roleParts] = rawTitle.split(':');
    const org = roleParts.length > 0 ? companyPart.trim() : 'We Work Remotely Employer';
    const roleTitle = roleParts.length > 0 ? roleParts.join(':').trim() : rawTitle;

    leads.push({
      lead_type: 'Supply',
      source_name: 'We Work Remotely',
      source_url: link,
      title: roleTitle || 'Remote Role',
      organization_or_author: org,
      country_or_location: region,
      contact_info: extractDirectContact(desc, link),
      summary: desc.slice(0, 280),
      raw_fingerprint: `Supply|We Work Remotely|${link}|${roleTitle}`,
    });
  }

  return {
    leads,
    diag: {
      source: 'We Work Remotely',
      leadType: 'Supply',
      rawCount: itemMatches.length,
      keptCount: leads.length,
      insertedCount: 0,
      duplicateCount: 0,
    },
  };
}

async function fetchWorkingNomadsSupply(): Promise<{ leads: NormalizedLead[]; diag: SourceDiag }> {
  const res = await safeFetchJson<any>('https://www.workingnomads.com/api/exposed_jobs/');
  if (!res.ok) {
    return {
      leads: [],
      diag: {
        source: 'Working Nomads',
        leadType: 'Supply',
        rawCount: 0,
        keptCount: 0,
        insertedCount: 0,
        duplicateCount: 0,
        error: res.error,
      },
    };
  }

  const rawJobs: any[] = Array.isArray(res.data) ? res.data : [];
  const leads: NormalizedLead[] = [];

  for (const j of rawJobs) {
    const sourceUrl = String(j?.url || '').trim();
    const title = String(j?.title || '').trim();
    const desc = stripHtml(j?.description);
    const blob = `${title} ${j?.category_name || ''} ${desc}`;

    if (!sourceUrl || isBlockedUrl(sourceUrl) || isNoisyOrScam(blob) || !matchesEducatorRole(blob)) {
      continue;
    }

    leads.push({
      lead_type: 'Supply',
      source_name: 'Working Nomads',
      source_url: sourceUrl,
      title: title || 'Remote Role',
      organization_or_author: String(j?.company_name || 'Company').trim(),
      country_or_location: String(j?.location || 'Global / Remote').trim(),
      contact_info: extractDirectContact(desc, sourceUrl),
      summary: desc.slice(0, 280),
      raw_fingerprint: `Supply|Working Nomads|${sourceUrl}|${title}`,
    });
  }

  return {
    leads,
    diag: {
      source: 'Working Nomads',
      leadType: 'Supply',
      rawCount: rawJobs.length,
      keptCount: leads.length,
      insertedCount: 0,
      duplicateCount: 0,
    },
  };
}

export async function fetchSupplyLeads(): Promise<{
  leads: NormalizedLead[];
  diags: SourceDiag[];
}> {
  const results = await Promise.all([
    fetchRemoteOkSupply(),
    fetchWeWorkRemotelySupply(),
    fetchArbeitnowSupply(),
    fetchWorkingNomadsSupply(),
    fetchHimalayasSupply(),
    fetchRemotiveSupply(),
  ]);

  return {
    leads: results.flatMap((r) => r.leads),
    diags: results.map((r) => r.diag),
  };
  }
export interface RawDemandCandidate {
  sourceName: string;
  sourceUrl: string;
  titleOrText: string;
  authorOrRequester?: string;
  location?: string;
  contactHint?: string;
}

const TARGET_DEMAND_SUBREDDITS = [
  'forhire',
  'HireaWriter',
  'tutor',
  'Teachers',
  'learn_arabic',
  'languagelearning',
];

async function getRedditOAuthToken(): Promise<string | null> {
  const clientId = process.env.REDDIT_CLIENT_ID;
  const clientSecret = process.env.REDDIT_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;

  const authHeader = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const res = await safeFetchJson<any>('https://www.reddit.com/api/v1/access_token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authHeader}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });

  if (!res.ok || !res.data?.access_token) return null;
  return String(res.data.access_token);
}

async function fetchRedditDemandCandidates(): Promise<{
  candidates: RawDemandCandidate[];
  rawCount: number;
  mode: string;
  error?: string;
}> {
  const candidates: RawDemandCandidate[] = [];
  let rawCount = 0;

  // 1. Try Reddit OAuth API first if credentials are configured
  const token = await getRedditOAuthToken();
  if (token) {
    const joinedSubs = TARGET_DEMAND_SUBREDDITS.join('+');
    const oauthUrl = `https://oauth.reddit.com/r/${joinedSubs}/new?limit=50`;
    const res = await safeFetchJson<any>(oauthUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (res.ok) {
      const children: any[] = Array.isArray(res.data?.data?.children) ? res.data.data.children : [];
      rawCount += children.length;

      for (const child of children) {
        const post = child?.data;
        if (!post) continue;
        const permalink = post.permalink
          ? `https://www.reddit.com${post.permalink}`
          : String(post.url || '').trim();
        const combinedText = `${post.title || ''} ${post.selftext || ''}`.trim();

        candidates.push({
          sourceName: `Reddit (${post.subreddit_name_prefixed || 'r/demand'})`,
          sourceUrl: permalink,
          titleOrText: combinedText,
          authorOrRequester: post.author ? `u/${post.author}` : 'Reddit User',
          location: 'Global / Online',
          contactHint: permalink,
        });
      }

      return { candidates, rawCount, mode: 'oauth' };
    }
  }

  // 2. Fallback: Public Subreddit Atom/RSS Feeds (no HTML-as-JSON crash)
  const errors: string[] = [];
  for (const sub of TARGET_DEMAND_SUBREDDITS) {
    const rssUrl = `https://www.reddit.com/r/${sub}/new/.rss?limit=25`;
    const rssRes = await safeFetchText(rssUrl);
    if (!rssRes.ok) {
      errors.push(`r/${sub}: ${rssRes.error}`);
      continue;
    }

    const entries = rssRes.text.match(/<entry>[\s\S]*?<\/entry>/gi) || [];
    rawCount += entries.length;

    for (const entry of entries) {
      const title = stripHtml(extractXmlTag(entry, 'title'));
      const content = stripHtml(extractXmlTag(entry, 'content'));
      const authorBlock = extractXmlTag(entry, 'author');
      const authorName = stripHtml(extractXmlTag(authorBlock, 'name')) || 'Reddit User';
      const linkMatch = entry.match(/<link[^>]+href="([^"]+)"/i);
      const link = linkMatch ? linkMatch[1].trim() : '';

      candidates.push({
        sourceName: `Reddit (r/${sub})`,
        sourceUrl: link,
        titleOrText: `${title} ${content}`.trim(),
        authorOrRequester: authorName,
        location: 'Global / Online',
        contactHint: link,
      });
    }
  }

  return {
    candidates,
    rawCount,
    mode: 'rss-fallback',
    error: errors.length === TARGET_DEMAND_SUBREDDITS.length ? errors.join(' | ') : undefined,
  };
}

async function fetchGoogleAlertsRssCandidates(
  alertRssUrls: string[]
): Promise<{ candidates: RawDemandCandidate[]; rawCount: number; errors: string[] }> {
  const candidates: RawDemandCandidate[] = [];
  const errors: string[] = [];
  let rawCount = 0;

  for (const feedUrl of alertRssUrls) {
    const res = await safeFetchText(feedUrl);
    if (!res.ok) {
      errors.push(res.error);
      continue;
    }

    // Google Alerts RSS uses Atom <entry> blocks
    const entries = res.text.match(/<entry>[\s\S]*?<\/entry>/gi) || [];
    rawCount += entries.length;

    for (const entry of entries) {
      const title = stripHtml(extractXmlTag(entry, 'title'));
      const content = stripHtml(extractXmlTag(entry, 'content'));
      const linkMatch = entry.match(/<link[^>]+href="([^"]+)"/i);
      let rawLink = linkMatch ? linkMatch[1].trim() : '';

      // Unwrap Google redirect URL (?url=...) if present
      if (rawLink.includes('google.com/url?')) {
        try {
          const parsedUrl = new URL(rawLink);
          const actualTarget = parsedUrl.searchParams.get('url') || parsedUrl.searchParams.get('q');
          if (actualTarget) rawLink = actualTarget;
        } catch {
          // Keep original link if URL parsing fails
        }
      }

      candidates.push({
        sourceName: 'Google Alerts RSS',
        sourceUrl: rawLink,
        titleOrText: `${title} ${content}`.trim(),
        authorOrRequester: 'Web Requester',
        location: 'Global / Online',
        contactHint: rawLink,
      });
    }
  }

  return { candidates, rawCount, errors };
}

export async function fetchDemandLeads(
  externalCandidates: RawDemandCandidate[] = [],
  googleAlertRssUrls: string[] = []
): Promise<{
  leads: NormalizedLead[];
  diags: SourceDiag[];
}> {
  const envAlerts = (process.env.GOOGLE_ALERTS_RSS_URLS || '')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);
  const allAlertUrls = Array.from(new Set([...envAlerts, ...googleAlertRssUrls]));

  const [redditRes, alertsRes] = await Promise.all([
    fetchRedditDemandCandidates(),
    allAlertUrls.length > 0
      ? fetchGoogleAlertsRssCandidates(allAlertUrls)
      : Promise.resolve({ candidates: [], rawCount: 0, errors: [] }),
  ]);

  const allCandidates: RawDemandCandidate[] = [
    ...externalCandidates,
    ...redditRes.candidates,
    ...alertsRes.candidates,
  ];

  const leads: NormalizedLead[] = [];

  for (const item of allCandidates) {
    const cleanText = stripHtml(item.titleOrText);
    const sourceUrl = String(item.sourceUrl || '').trim();

    if (
      !sourceUrl ||
      isBlockedUrl(sourceUrl) ||
      isNoisyOrScam(cleanText) ||
      !hasExplicitRequestIntent(cleanText)
    ) {
      continue;
    }

    leads.push({
      lead_type: 'Demand',
      source_name: item.sourceName || 'Community Request Feed',
      source_url: sourceUrl,
      title: cleanText.slice(0, 120),
      organization_or_author: (item.authorOrRequester || 'Requester').trim(),
      country_or_location: (item.location || 'Global / Remote').trim(),
      contact_info: item.contactHint || extractDirectContact(cleanText, sourceUrl),
      summary: cleanText.slice(0, 280),
      raw_fingerprint: `Demand|${item.sourceName}|${sourceUrl}|${cleanText.slice(0, 80)}`,
    });
  }

  const diags: SourceDiag[] = [
    {
      source: `Reddit (${redditRes.mode})`,
      leadType: 'Demand',
      rawCount: redditRes.rawCount + externalCandidates.length,
      keptCount: leads.filter((l) => l.source_name !== 'Google Alerts RSS').length,
      insertedCount: 0,
      duplicateCount: 0,
      error: redditRes.error,
    },
  ];

  if (allAlertUrls.length > 0) {
    diags.push({
      source: 'Google Alerts RSS',
      leadType: 'Demand',
      rawCount: alertsRes.rawCount,
      keptCount: leads.filter((l) => l.source_name === 'Google Alerts RSS').length,
      insertedCount: 0,
      duplicateCount: 0,
      error: alertsRes.errors.length > 0 ? alertsRes.errors.join(' | ') : undefined,
    });
  }

  return { leads, diags };
    }
export interface CreatorRssFeed {
  name: string;
  url: string;
}

const DEFAULT_SAAS_RSS_FEEDS: CreatorRssFeed[] = [
  { name: 'Medium Education', url: 'https://medium.com/feed/tag/education' },
  { name: 'Medium Coaching', url: 'https://medium.com/feed/tag/coaching' },
  { name: 'Medium Language Learning', url: 'https://medium.com/feed/tag/language-learning' },
];

async function fetchDevToSaas(): Promise<{ leads: NormalizedLead[]; diag: SourceDiag }> {
  const tags = ['teaching', 'education', 'career', 'mentorship', 'productivity'];
  const tagResults = await Promise.all(
    tags.map((tag) =>
      safeFetchJson<any[]>(`https://dev.to/api/articles?tag=${encodeURIComponent(tag)}&per_page=30`)
    )
  );

  const rawArticles: any[] = [];
  const errors: string[] = [];

  for (const res of tagResults) {
    if (res.ok && Array.isArray(res.data)) {
      rawArticles.push(...res.data);
    } else if (!res.ok) {
      errors.push(res.error);
    }
  }

  const leads: NormalizedLead[] = [];
  for (const art of rawArticles) {
    const sourceUrl = String(art?.url || '').trim();
    const user = art?.user || {};
    const creatorName = String(user?.name || user?.username || 'Educator / Creator').trim();
    const tagsStr = Array.isArray(art?.tag_list) ? art.tag_list.join(' ') : '';
    const desc = stripHtml(art?.description);
    const title = String(art?.title || '').trim();
    const blob = `${title} ${desc} ${tagsStr} ${creatorName}`;

    if (!sourceUrl || isBlockedUrl(sourceUrl) || isNoisyOrScam(blob) || !matchesEducatorRole(blob)) {
      continue;
    }

    const personalSite =
      typeof user?.website_url === 'string' &&
      user.website_url.trim().startsWith('http') &&
      !isBlockedUrl(user.website_url)
        ? user.website_url.trim()
        : '';

    const contactInfo =
      personalSite || (user?.username ? `https://dev.to/${user.username}` : sourceUrl);

    leads.push({
      lead_type: 'SaaS',
      source_name: 'DEV.to',
      source_url: sourceUrl,
      title: `${creatorName} — ${title || 'Educational Content'}`.slice(0, 140),
      organization_or_author: creatorName,
      country_or_location: 'Global / Remote',
      contact_info: contactInfo,
      summary: (desc || title).slice(0, 280),
      raw_fingerprint: `SaaS|DEV.to|${user?.username || creatorName}|${sourceUrl}`,
    });
  }

  return {
    leads,
    diag: {
      source: 'DEV.to',
      leadType: 'SaaS',
      rawCount: rawArticles.length,
      keptCount: leads.length,
      insertedCount: 0,
      duplicateCount: 0,
      error: errors.length === tags.length ? errors[0] : undefined,
    },
  };
}

async function fetchSingleCreatorRss(
  feed: CreatorRssFeed
): Promise<{ leads: NormalizedLead[]; diag: SourceDiag }> {
  const res = await safeFetchText(feed.url);
  if (!res.ok) {
    return {
      leads: [],
      diag: {
        source: feed.name,
        leadType: 'SaaS',
        rawCount: 0,
        keptCount: 0,
        insertedCount: 0,
        duplicateCount: 0,
        error: res.error,
      },
    };
  }

  // Support both RSS <item> and Atom <entry> formats (Medium, Substack, WordPress, Ghost)
  const isAtom = !/<item>/i.test(res.text) && /<entry>/i.test(res.text);
  const blocks = isAtom
    ? res.text.match(/<entry>[\s\S]*?<\/entry>/gi) || []
    : res.text.match(/<item>[\s\S]*?<\/item>/gi) || [];

  const leads: NormalizedLead[] = [];

  for (const block of blocks) {
    const title = stripHtml(extractXmlTag(block, 'title'));
    let link = '';
    if (isAtom) {
      const linkMatch = block.match(/<link[^>]+href="([^"]+)"/i);
      link = linkMatch ? linkMatch[1].trim() : '';
    } else {
      link = stripHtml(extractXmlTag(block, 'link'));
    }

    const authorRaw = isAtom
      ? extractXmlTag(extractXmlTag(block, 'author'), 'name')
      : extractXmlTag(block, 'dc:creator') || extractXmlTag(block, 'author');
    const creator = stripHtml(authorRaw) || feed.name;

    const content = stripHtml(
      extractXmlTag(block, 'content:encoded') ||
        extractXmlTag(block, 'content') ||
        extractXmlTag(block, 'description')
    );

    const blob = `${title} ${creator} ${content}`;
    if (!link || isBlockedUrl(link) || isNoisyOrScam(blob) || !matchesEducatorRole(blob)) {
      continue;
    }

    leads.push({
      lead_type: 'SaaS',
      source_name: feed.name,
      source_url: link,
      title: `${creator} — ${title}`.slice(0, 140),
      organization_or_author: creator,
      country_or_location: 'Global / Remote',
      contact_info: extractDirectContact(content, link),
      summary: content.slice(0, 280),
      raw_fingerprint: `SaaS|${feed.name}|${creator}|${link}`,
    });
  }

  return {
    leads,
    diag: {
      source: feed.name,
      leadType: 'SaaS',
      rawCount: blocks.length,
      keptCount: leads.length,
      insertedCount: 0,
      duplicateCount: 0,
    },
  };
}

/**
 * Optional Google Programmable Search (Custom Search JSON API) for discovering
 * personal educator/coach websites and public LinkedIn profiles safely.
 * Requires GOOGLE_CSE_API_KEY and GOOGLE_CSE_ID in .env; skips cleanly if unset.
 */
async function fetchGoogleCseSaas(): Promise<{ leads: NormalizedLead[]; diag: SourceDiag } | null> {
  const apiKey = process.env.GOOGLE_CSE_API_KEY;
  const cx = process.env.GOOGLE_CSE_ID;
  if (!apiKey || !cx) return null;

  const queries = [
    '"online tutor" OR "language coach" "book a call" OR "contact"',
    'site:substack.com "language learning" OR "teaching" OR "coaching"',
    'site:linkedin.com/in "online tutor" OR "language teacher" OR "life coach"',
  ];

  const leads: NormalizedLead[] = [];
  let rawCount = 0;
  const errors: string[] = [];

  for (const q of queries) {
    const endpoint = `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(
      apiKey
    )}&cx=${encodeURIComponent(cx)}&q=${encodeURIComponent(q)}&num=10`;

    const res = await safeFetchJson<any>(endpoint);
    if (!res.ok) {
      errors.push(res.error);
      continue;
    }

    const items: any[] = Array.isArray(res.data?.items) ? res.data.items : [];
    rawCount += items.length;

    for (const item of items) {
      const link = String(item?.link || '').trim();
      const title = stripHtml(item?.title);
      const snippet = stripHtml(item?.snippet);
      const blob = `${title} ${snippet}`;

      if (!link || isBlockedUrl(link) || isNoisyOrScam(blob) || !matchesEducatorRole(blob)) {
        continue;
      }

      const sourceLabel = link.includes('linkedin.com')
        ? 'LinkedIn (via Google CSE)'
        : 'Personal Website (via Google CSE)';

      leads.push({
        lead_type: 'SaaS',
        source_name: sourceLabel,
        source_url: link,
        title: title.slice(0, 140) || 'Educator / Coach Profile',
        organization_or_author: String(item?.displayLink || 'Independent Educator').trim(),
        country_or_location: 'Global / Remote',
        contact_info: extractDirectContact(snippet, link),
        summary: snippet.slice(0, 280),
        raw_fingerprint: `SaaS|GoogleCSE|${link}`,
      });
    }
  }

  return {
    leads,
    diag: {
      source: 'Google CSE (Websites & LinkedIn)',
      leadType: 'SaaS',
      rawCount,
      keptCount: leads.length,
      insertedCount: 0,
      duplicateCount: 0,
      error: errors.length === queries.length ? errors[0] : undefined,
    },
  };
}

export async function fetchSaasLeads(
  extraCreatorFeeds: CreatorRssFeed[] = []
): Promise<{
  leads: NormalizedLead[];
  diags: SourceDiag[];
}> {
  const envSubstackUrls = (process.env.SAAS_CREATOR_RSS_URLS || '')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean)
    .map((url, idx) => ({ name: `Creator RSS #${idx + 1}`, url }));

  const allRssFeeds = [...DEFAULT_SAAS_RSS_FEEDS, ...envSubstackUrls, ...extraCreatorFeeds];

  const [devRes, rssResults, cseRes] = await Promise.all([
    fetchDevToSaas(),
    Promise.all(allRssFeeds.map((f) => fetchSingleCreatorRss(f))),
    fetchGoogleCseSaas(),
  ]);

  const leads = [
    ...devRes.leads,
    ...rssResults.flatMap((r) => r.leads),
    ...(cseRes ? cseRes.leads : []),
  ];

  const diags = [
    devRes.diag,
    ...rssResults.map((r) => r.diag),
    ...(cseRes ? [cseRes.diag] : []),
  ];

  return { leads, diags };
      }
export function deduplicateInMemory(leads: NormalizedLead[]): NormalizedLead[] {
  const seenFingerprints = new Set<string>();
  const seenUrls = new Set<string>();
  const unique: NormalizedLead[] = [];

  for (const lead of leads) {
    const fpKey = lead.raw_fingerprint.toLowerCase().trim();
    const urlKey = lead.source_url.toLowerCase().trim();

    if (seenFingerprints.has(fpKey) || (urlKey && seenUrls.has(urlKey))) {
      continue;
    }

    seenFingerprints.add(fpKey);
    if (urlKey) seenUrls.add(urlKey);
    unique.push(lead);
  }

  return unique;
}

function findMatchingDiag(lead: NormalizedLead, diags: SourceDiag[]): SourceDiag | undefined {
  // Exact match first (e.g. "Supply:Remote OK" or "SaaS:DEV.to")
  const exact = diags.find(
    (d) => d.leadType === lead.lead_type && d.source.toLowerCase() === lead.source_name.toLowerCase()
  );
  if (exact) return exact;

  // Reddit Demand sub-sources (e.g. "Reddit (r/tutor)" -> "Reddit (rss-fallback)" or "Reddit (oauth)")
  if (lead.lead_type === 'Demand' && lead.source_name.startsWith('Reddit')) {
    return diags.find((d) => d.leadType === 'Demand' && d.source.startsWith('Reddit'));
  }

  return diags.find((d) => d.leadType === lead.lead_type);
}

export async function saveLeadsToSupabase(
  supabase: SupabaseClient,
  leads: NormalizedLead[],
  diags: SourceDiag[]
): Promise<{
  totalInserted: number;
  totalDuplicates: number;
  dbErrors: string[];
}> {
  let totalInserted = 0;
  let totalDuplicates = 0;
  const dbErrors: string[] = [];

  for (const lead of leads) {
    const matchedDiag = findMatchingDiag(lead, diags);

    const { error } = await supabase.from('leads').insert(lead);

    if (!error) {
      totalInserted += 1;
      if (matchedDiag) matchedDiag.insertedCount += 1;
      continue;
    }

    // PostgreSQL unique_violation (23505) across any unique constraint on `leads`
    if (error.code === '23505') {
      totalDuplicates += 1;
      if (matchedDiag) matchedDiag.duplicateCount += 1;
      continue;
    }

    // Record unexpected DB error without crashing the whole API response
    const msg = `[${lead.source_name} | ${lead.lead_type}] (${error.code || 'DB_ERR'}): ${error.message}`;
    if (dbErrors.length < 10 && !dbErrors.includes(msg)) {
      dbErrors.push(msg);
    }
    if (matchedDiag && !matchedDiag.error) {
      matchedDiag.error = error.message;
    }
  }

  return { totalInserted, totalDuplicates, dbErrors };
  }
import { Router } from 'express';

export interface RunPipelineOptions {
  externalDemandCandidates?: RawDemandCandidate[];
  googleAlertRssUrls?: string[];
  extraCreatorFeeds?: CreatorRssFeed[];
  subscriptionLinks?: SubscriptionLinks[];
}

export async function runAllLeadPipelines(
  options: RunPipelineOptions = {}
): Promise<PipelineResult & { dbErrors: string[]; persisted: boolean }> {
  const {
    externalDemandCandidates = [],
    googleAlertRssUrls = [],
    extraCreatorFeeds = [],
    subscriptionLinks = [],
  } = options;

  const feedFromLinks: CreatorRssFeed[] = subscriptionLinks
    .filter((s) => s && typeof s.url === 'string' && s.url.trim().startsWith('http'))
    .map((s, idx) => ({
      name: s.label || s.platform || `Subscription Feed #${idx + 1}`,
      url: s.url.trim(),
    }));

  const [supplyRes, demandRes, saasRes] = await Promise.all([
    fetchSupplyLeads(),
    fetchDemandLeads(externalDemandCandidates, googleAlertRssUrls),
    fetchSaasLeads([...extraCreatorFeeds, ...feedFromLinks]),
  ]);

  const combined = [...supplyRes.leads, ...demandRes.leads, ...saasRes.leads];
  const uniqueLeads = deduplicateInMemory(combined);
  const diagnostics = [...supplyRes.diags, ...demandRes.diags, ...saasRes.diags];

  let totalInserted = 0;
  let totalDuplicates = 0;
  let dbErrors: string[] = [];
  let persisted = false;

  try {
    const supabase = getSupabaseClient();
    const saveRes = await saveLeadsToSupabase(supabase, uniqueLeads, diagnostics);
    totalInserted = saveRes.totalInserted;
    totalDuplicates = saveRes.totalDuplicates;
    dbErrors = saveRes.dbErrors;
    persisted = true;
  } catch (dbInitErr: any) {
    dbErrors.push(`Supabase client unavailable: ${dbInitErr?.message || String(dbInitErr)}`);
  }

  return {
    leads: uniqueLeads,
    diagnostics,
    totalInserted,
    totalDuplicates,
    dbErrors,
    persisted,
  };
}

export async function fetchLeadsHandler(req: Request, res: Response): Promise<void> {
  res.setHeader('Content-Type', 'application/json');

  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};

    const externalDemandCandidates = Array.isArray(body.demandCandidates)
      ? body.demandCandidates
      : [];
    const googleAlertRssUrls = Array.isArray(body.googleAlertRssUrls)
      ? body.googleAlertRssUrls
      : [];
    const extraCreatorFeeds = Array.isArray(body.extraCreatorFeeds)
      ? body.extraCreatorFeeds
      : [];
    const subscriptionLinks = Array.isArray(body.subscriptionLinks)
      ? body.subscriptionLinks
      : [];

    const result = await runAllLeadPipelines({
      externalDemandCandidates,
      googleAlertRssUrls,
      extraCreatorFeeds,
      subscriptionLinks,
    });

    res.status(200).json({
      ok: true,
      persisted: result.persisted,
      summary: {
        fetchedUnique: result.leads.length,
        byType: {
          Supply: result.leads.filter((l) => l.lead_type === 'Supply').length,
          Demand: result.leads.filter((l) => l.lead_type === 'Demand').length,
          SaaS: result.leads.filter((l) => l.lead_type === 'SaaS').length,
        },
        totalInserted: result.totalInserted,
        totalDuplicates: result.totalDuplicates,
      },
      diagnostics: result.diagnostics,
      ...(result.dbErrors.length > 0 ? { dbErrors: result.dbErrors } : {}),
      leads: result.leads,
    });
  } catch (err: any) {
    console.error('[fetchLeadsHandler] Unexpected error:', err);
    res.status(500).json({
      ok: false,
      error: err?.message || 'Unexpected error in lead ingestion pipeline',
    });
  }
}

export const fetchLeadsRouter = Router();
fetchLeadsRouter.post('/', fetchLeadsHandler);
fetchLeadsRouter.get('/', fetchLeadsHandler);

export const fetchLeads = fetchLeadsHandler;
export default fetchLeadsHandler;
