import { createClient } from '@supabase/supabase-js';

export const DEFAULT_HEADERS = {
  'User-Agent': 'OpportunityHubLeadCollector/1.0 (+https://opportunity-hub-umber.vercel.app)',
  Accept: 'application/json, application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
};

const EDUCATOR_ROLE_KEYWORDS = [
  'teacher', 'tutor', 'coach', 'instructor', 'trainer', 'mentor', 'educator',
  'curriculum', 'language', 'arabic', 'quran', 'english', 'math', 'science',
  'coding', 'workshop', 'course', 'writer', 'translator', 'edtech', 'learning',
];

const BLOCKED_PLATFORM_DOMAINS = [
  'indeed.com', 'upwork.com', 'fiverr.com', 'freelancer.com',
  'glassdoor.com', 'facebook.com/groups',
];

const DEMAND_INTENT_PHRASES = [
  '[hiring]', 'hiring:', 'looking for a', 'looking for an', 'looking for someone',
  'need a tutor', 'need a teacher', 'need a coach', 'need an instructor',
  'need a writer', 'need help with', 'seeking a tutor', 'seeking a teacher',
  'seeking a coach', 'seeking an instructor', 'recommendations for',
  'anyone recommend', 'want to hire', 'hiring a tutor', 'hiring a teacher',
  'hiring a coach', 'looking for recommendations', 'any recommendations',
];
const EXCLUDE_DEMAND_NOISE = [
  '[for hire]', 'for hire:', 'offering tutoring', 'i am a tutor', 'hire me',
];

const SCAM_OR_NOISE_PATTERNS = [
  /registration fee/i,
  /pay to apply/i,
  /whatsapp only.*earn/i,
  /dm me fast/i,
  /100% guaranteed income/i,
];

const TARGET_DEMAND_SUBREDDITS = [
  'forhire',
  'HireaWriter',
  'tutor',
  'Teachers',
  'learn_arabic',
  'languagelearning',
  'slavelabour',
  'WorkOnline',
];

const DEFAULT_SAAS_RSS_FEEDS = [
  { name: 'Medium Education', url: 'https://medium.com/feed/tag/education' },
  { name: 'Medium Coaching', url: 'https://medium.com/feed/tag/coaching' },
  { name: 'Medium Language Learning', url: 'https://medium.com/feed/tag/language-learning' },
  { name: 'Medium Online Teaching', url: 'https://medium.com/feed/tag/online-teaching' },
];
export async function safeFetchJson(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      headers: { ...DEFAULT_HEADERS, ...(options.headers || {}) },
      signal: controller.signal,
    });
    const rawText = await res.text();
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status} from ${url}: ${rawText.slice(0, 120).replace(/\s+/g, ' ')}` };
    }
    const trimmed = rawText.trim();
    if (!trimmed || trimmed.startsWith('<')) {
      return { ok: false, error: `Non-JSON from ${url}: ${trimmed.slice(0, 120).replace(/\s+/g, ' ')}` };
    }
    return { ok: true, data: JSON.parse(trimmed) };
  } catch (err) {
    return {
      ok: false,
      error: err?.name === 'AbortError' ? `Timeout ${timeoutMs}ms: ${url}` : err?.message || String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function safeFetchText(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      headers: { ...DEFAULT_HEADERS, ...(options.headers || {}) },
      signal: controller.signal,
    });
    const rawText = await res.text();
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status} from ${url}: ${rawText.slice(0, 120).replace(/\s+/g, ' ')}` };
    }
    return { ok: true, text: rawText };
  } catch (err) {
    return {
      ok: false,
      error: err?.name === 'AbortError' ? `Timeout ${timeoutMs}ms: ${url}` : err?.message || String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

export function getSupabaseClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY/SUPABASE_ANON_KEY');
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

export function stripHtml(html) {
  if (!html) return '';
  return String(html)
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

export function extractXmlTag(block, tag) {
  const escapedTag = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = String(block).match(new RegExp(`<${escapedTag}[^>]*>([\\s\\S]*?)<\\/${escapedTag}>`, 'i'));
  return match ? match[1].replace(/^<!\[CDATA\[|\]\]>$/g, '').trim() : '';
}

export function isBlockedUrl(url) {
  if (!url) return true;
  const lower = String(url).toLowerCase();
  return BLOCKED_PLATFORM_DOMAINS.some((domain) => lower.includes(domain));
}

export function matchesEducatorRole(text) {
  const lower = String(text || '').toLowerCase();
  return EDUCATOR_ROLE_KEYWORDS.some((kw) => lower.includes(kw));
}

export function isNoisyOrScam(text) {
  return SCAM_OR_NOISE_PATTERNS.some((rx) => rx.test(String(text || '')));
}

export function hasExplicitRequestIntent(text) {
  const lower = String(text || '').toLowerCase();
  if (EXCLUDE_DEMAND_NOISE.some((bad) => lower.includes(bad))) return false;
  const hasPhrase = DEMAND_INTENT_PHRASES.some((phrase) => lower.includes(phrase));
  const hasSubject =
    matchesEducatorRole(lower) ||
    lower.includes('freelancer') ||
    lower.includes('lesson') ||
    lower.includes('client') ||
    lower.includes('software') ||
    lower.includes('tool');
  return hasPhrase && hasSubject;
}

function extractEmail(text) {
  return String(text || '').match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || null;
}

function extractDirectContactUrl(text, fallbackUrl) {
  const urlMatch = String(text || '').match(/https?:\/\/[^\s)>"']+/i);
  return urlMatch && !isBlockedUrl(urlMatch[0]) ? urlMatch[0] : fallbackUrl;
}

function makeExternalId(leadType, source, urlOrKey, title) {
  const base = `${leadType}|${source}|${urlOrKey}|${title}`.toLowerCase().trim();
  let hash = 2166136261;
  for (let i = 0; i < base.length; i += 1) {
    hash ^= base.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${String(leadType).toLowerCase()}_${(hash >>> 0).toString(36)}`;
}

function buildLeadRow(input) {
  const combined = `${input.description || ''} ${input.contact_url || ''}`;
  return {
    lead_type: input.lead_type,
    source: input.source,
    platform: input.platform,
    source_url: input.source_url,
    title: input.title,
    description: input.description,
    company: input.company ?? null,
    client_name: input.client_name ?? null,
    location: input.location || 'Global / Remote',
    country: input.country ?? null,
    contact_url: input.contact_url || extractDirectContactUrl(combined, input.source_url),
    contact_email: extractEmail(combined),
    status: 'new',
    external_id: makeExternalId(input.lead_type, input.source, input.source_url, input.title),
    raw_data: input.raw_data || {},
  };
}
async function fetchHimalayasSupply() {
  const res = await safeFetchJson(
    'https://himalayas.app/jobs/api/search?q=teacher&ai_training=hide&limit=50'
  );
  if (!res.ok) {
    return {
      leads: [],
      diag: { source: 'Himalayas', leadType: 'Supply', rawCount: 0, keptCount: 0, insertedCount: 0, duplicateCount: 0, error: res.error },
    };
  }

  const rawJobs = Array.isArray(res.data?.jobs) ? res.data.jobs : [];
  const leads = [];

  for (const j of rawJobs) {
    const sourceUrl = String(j?.applicationLink || (j?.guid ? `https://himalayas.app/jobs/${j.guid}` : '')).trim();
    const desc = stripHtml(j?.description);
    const excerpt = stripHtml(j?.excerpt);
    const title = String(j?.title || '').trim();
    const blob = `${title} ${excerpt} ${desc}`;
    if (!sourceUrl || isBlockedUrl(sourceUrl) || isNoisyOrScam(blob) || !matchesEducatorRole(blob)) continue;

    const locArray = Array.isArray(j?.locationRestrictions) ? j.locationRestrictions : [];
    leads.push(
      buildLeadRow({
        lead_type: 'Supply',
        source: 'Himalayas',
        platform: 'Himalayas',
        source_url: sourceUrl,
        title: title || 'Educator Role',
        description: (excerpt || desc).slice(0, 500),
        company: String(j?.companyName || 'Organization').trim(),
        location: locArray.length > 0 ? locArray.join(', ') : 'Global / Remote',
        country: locArray[0] ? String(locArray[0]) : null,
        contact_url: sourceUrl,
        raw_data: j,
      })
    );
  }

  return {
    leads,
    diag: { source: 'Himalayas', leadType: 'Supply', rawCount: rawJobs.length, keptCount: leads.length, insertedCount: 0, duplicateCount: 0 },
  };
}

async function fetchArbeitnowSupply() {
  const res = await safeFetchJson('https://www.arbeitnow.com/api/job-board-api?page=1');
  if (!res.ok) {
    return {
      leads: [],
      diag: { source: 'Arbeitnow', leadType: 'Supply', rawCount: 0, keptCount: 0, insertedCount: 0, duplicateCount: 0, error: res.error },
    };
  }

  const rawJobs = Array.isArray(res.data?.data) ? res.data.data : [];
  const leads = [];

  for (const j of rawJobs) {
    const sourceUrl = String(j?.url || '').trim();
    const title = String(j?.title || '').trim();
    const org = String(j?.company_name || 'Employer').trim();
    const desc = stripHtml(j?.description);
    const blob = `${title} ${org} ${desc}`;
    if (!sourceUrl || isBlockedUrl(sourceUrl) || isNoisyOrScam(blob) || !matchesEducatorRole(blob)) continue;

    leads.push(
      buildLeadRow({
        lead_type: 'Supply',
        source: 'Arbeitnow',
        platform: 'Arbeitnow',
        source_url: sourceUrl,
        title: title || 'Teaching / Coaching Role',
        description: desc.slice(0, 500),
        company: org,
        location: String(j?.location || (j?.remote ? 'Remote / Europe' : 'Europe')).trim(),
        contact_url: sourceUrl,
        raw_data: j,
      })
    );
  }

  return {
    leads,
    diag: { source: 'Arbeitnow', leadType: 'Supply', rawCount: rawJobs.length, keptCount: leads.length, insertedCount: 0, duplicateCount: 0 },
  };
}

async function fetchRemotiveSupply() {
  const res = await safeFetchJson('https://remotive.com/api/remote-jobs?limit=100');
  if (!res.ok) {
    return {
      leads: [],
      diag: { source: 'Remotive', leadType: 'Supply', rawCount: 0, keptCount: 0, insertedCount: 0, duplicateCount: 0, error: res.error },
    };
  }

  const rawJobs = Array.isArray(res.data?.jobs) ? res.data.jobs : [];
  const leads = [];

  for (const j of rawJobs) {
    const sourceUrl = String(j?.url || '').trim();
    const title = String(j?.title || '').trim();
    const desc = stripHtml(j?.description);
    const blob = `${title} ${j?.category || ''} ${desc}`;
    if (!sourceUrl || isBlockedUrl(sourceUrl) || isNoisyOrScam(blob) || !matchesEducatorRole(blob)) continue;

    leads.push(
      buildLeadRow({
        lead_type: 'Supply',
        source: 'Remotive',
        platform: 'Remotive',
        source_url: sourceUrl,
        title: title || 'Remote Educator',
        description: desc.slice(0, 500),
        company: String(j?.company_name || 'Company').trim(),
        location: String(j?.candidate_required_location || 'Global / Remote').trim(),
        contact_url: sourceUrl,
        raw_data: j,
      })
    );
  }

  return {
    leads,
    diag: { source: 'Remotive', leadType: 'Supply', rawCount: rawJobs.length, keptCount: leads.length, insertedCount: 0, duplicateCount: 0 },
  };
}

async function fetchRemoteOkSupply() {
  const res = await safeFetchJson('https://remoteok.com/api');
  if (!res.ok) {
    return {
      leads: [],
      diag: { source: 'Remote OK', leadType: 'Supply', rawCount: 0, keptCount: 0, insertedCount: 0, duplicateCount: 0, error: res.error },
    };
  }

  const rawJobs = Array.isArray(res.data)
    ? res.data.filter((item) => item && typeof item === 'object' && item.position)
    : [];
  const leads = [];

  for (const j of rawJobs) {
    const sourceUrl = String(j?.url || (j?.slug ? `https://remoteok.com/l/${j.slug}` : '')).trim();
    const title = String(j?.position || '').trim();
    const desc = stripHtml(j?.description);
    const tags = Array.isArray(j?.tags) ? j.tags.join(' ') : '';
    const blob = `${title} ${tags} ${desc}`;
    if (!sourceUrl || isBlockedUrl(sourceUrl) || isNoisyOrScam(blob) || !matchesEducatorRole(blob)) continue;

    leads.push(
      buildLeadRow({
        lead_type: 'Supply',
        source: 'Remote OK',
        platform: 'Remote OK',
        source_url: sourceUrl,
        title,
        description: desc.slice(0, 500),
        company: String(j?.company || 'Company').trim(),
        location: String(j?.location || 'Global / Remote').trim(),
        contact_url: sourceUrl,
        raw_data: j,
      })
    );
  }

  return {
    leads,
    diag: { source: 'Remote OK', leadType: 'Supply', rawCount: rawJobs.length, keptCount: leads.length, insertedCount: 0, duplicateCount: 0 },
  };
}

async function fetchWeWorkRemotelySupply() {
  const res = await safeFetchText('https://weworkremotely.com/remote-jobs.rss');
  if (!res.ok) {
    return {
      leads: [],
      diag: { source: 'We Work Remotely', leadType: 'Supply', rawCount: 0, keptCount: 0, insertedCount: 0, duplicateCount: 0, error: res.error },
    };
  }

  const itemMatches = res.text.match(/<item>[\s\S]*?<\/item>/gi) || [];
  const leads = [];

  for (const rawItem of itemMatches) {
    const rawTitle = stripHtml(extractXmlTag(rawItem, 'title'));
    const link = stripHtml(extractXmlTag(rawItem, 'link'));
    const region = stripHtml(extractXmlTag(rawItem, 'region')) || 'Global / Remote';
    const desc = stripHtml(extractXmlTag(rawItem, 'description'));
    const blob = `${rawTitle} ${desc}`;
    if (!link || isBlockedUrl(link) || isNoisyOrScam(blob) || !matchesEducatorRole(blob)) continue;

    const [companyPart, ...roleParts] = rawTitle.split(':');
    const org = roleParts.length > 0 ? companyPart.trim() : 'We Work Remotely Employer';
    const roleTitle = roleParts.length > 0 ? roleParts.join(':').trim() : rawTitle;

    leads.push(
      buildLeadRow({
        lead_type: 'Supply',
        source: 'We Work Remotely',
        platform: 'We Work Remotely',
        source_url: link,
        title: roleTitle || 'Remote Role',
        description: desc.slice(0, 500),
        company: org,
        location: region,
        contact_url: link,
        raw_data: { rawTitle, link, region },
      })
    );
  }

  return {
    leads,
    diag: { source: 'We Work Remotely', leadType: 'Supply', rawCount: itemMatches.length, keptCount: leads.length, insertedCount: 0, duplicateCount: 0 },
  };
}

async function fetchWorkingNomadsSupply() {
  const res = await safeFetchJson('https://www.workingnomads.com/api/exposed_jobs/');
  if (!res.ok) {
    return {
      leads: [],
      diag: { source: 'Working Nomads', leadType: 'Supply', rawCount: 0, keptCount: 0, insertedCount: 0, duplicateCount: 0, error: res.error },
    };
  }

  const rawJobs = Array.isArray(res.data) ? res.data : [];
  const leads = [];

  for (const j of rawJobs) {
    const sourceUrl = String(j?.url || '').trim();
    const title = String(j?.title || '').trim();
    const desc = stripHtml(j?.description);
    const blob = `${title} ${j?.category_name || ''} ${desc}`;
    if (!sourceUrl || isBlockedUrl(sourceUrl) || isNoisyOrScam(blob) || !matchesEducatorRole(blob)) continue;

    leads.push(
      buildLeadRow({
        lead_type: 'Supply',
        source: 'Working Nomads',
        platform: 'Working Nomads',
        source_url: sourceUrl,
        title: title || 'Remote Role',
        description: desc.slice(0, 500),
        company: String(j?.company_name || 'Company').trim(),
        location: String(j?.location || 'Global / Remote').trim(),
        contact_url: sourceUrl,
        raw_data: j,
      })
    );
  }

  return {
    leads,
    diag: { source: 'Working Nomads', leadType: 'Supply', rawCount: rawJobs.length, keptCount: leads.length, insertedCount: 0, duplicateCount: 0 },
  };
}

export async function fetchSupplyLeads() {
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
async function getRedditOAuthToken() {
  const clientId = process.env.REDDIT_CLIENT_ID;
  const clientSecret = process.env.REDDIT_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;

  const authHeader = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const res = await safeFetchJson('https://www.reddit.com/api/v1/access_token', {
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

async function fetchRedditDemandCandidates() {
  const candidates = [];
  let rawCount = 0;

  const token = await getRedditOAuthToken();
  if (token) {
    const joinedSubs = TARGET_DEMAND_SUBREDDITS.join('+');
    const res = await safeFetchJson(`https://oauth.reddit.com/r/${joinedSubs}/new?limit=100`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (res.ok) {
      const children = Array.isArray(res.data?.data?.children) ? res.data.data.children : [];
      rawCount += children.length;

      for (const child of children) {
        const post = child?.data;
        if (!post) continue;
        const permalink = post.permalink
          ? `https://www.reddit.com${post.permalink}`
          : String(post.url || '').trim();
        candidates.push({
          sourceName: `Reddit (${post.subreddit_name_prefixed || 'r/demand'})`,
          sourceUrl: permalink,
          titleOrText: `${post.title || ''} ${post.selftext || ''}`.trim(),
          authorOrRequester: post.author ? `u/${post.author}` : 'Reddit User',
          location: 'Global / Online',
          contactHint: permalink,
        });
      }
      return { candidates, rawCount, mode: 'oauth' };
    }
  }

  const errors = [];
  for (const sub of TARGET_DEMAND_SUBREDDITS) {
    const rssRes = await safeFetchText(`https://www.reddit.com/r/${sub}/new/.rss?limit=25`);
    if (rssRes.ok) {
      const entries = rssRes.text.match(/<entry>[\s\S]*?<\/entry>/gi) || [];
      rawCount += entries.length;

      for (const entry of entries) {
        const title = stripHtml(extractXmlTag(entry, 'title'));
        const content = stripHtml(extractXmlTag(entry, 'content'));
        const authorName = stripHtml(extractXmlTag(extractXmlTag(entry, 'author'), 'name')) || 'Reddit User';
        const link = entry.match(/<link[^>]+href="([^"]+)"/i)?.[1]?.trim() || '';

        candidates.push({
          sourceName: `Reddit (r/${sub})`,
          sourceUrl: link,
          titleOrText: `${title} ${content}`.trim(),
          authorOrRequester: authorName,
          location: 'Global / Online',
          contactHint: link,
        });
      }
      continue;
    }

    const jsonRes = await safeFetchJson(`https://www.reddit.com/r/${sub}/new.json?limit=25&raw_json=1`);
    if (jsonRes.ok) {
      const children = Array.isArray(jsonRes.data?.data?.children) ? jsonRes.data.data.children : [];
      rawCount += children.length;

      for (const child of children) {
        const post = child?.data;
        if (!post) continue;
        const permalink = post.permalink
          ? `https://www.reddit.com${post.permalink}`
          : String(post.url || '').trim();
        candidates.push({
          sourceName: `Reddit (r/${sub})`,
          sourceUrl: permalink,
          titleOrText: `${post.title || ''} ${post.selftext || ''}`.trim(),
          authorOrRequester: post.author ? `u/${post.author}` : 'Reddit User',
          location: 'Global / Online',
          contactHint: permalink,
        });
      }
    } else {
      errors.push(`r/${sub}: ${rssRes.error} | ${jsonRes.error}`);
    }
  }

  return {
    candidates,
    rawCount,
    mode: 'public-rss-json',
    error: errors.length === TARGET_DEMAND_SUBREDDITS.length ? errors[0] : undefined,
  };
}

async function fetchGoogleAlertsRssCandidates(alertRssUrls = []) {
  const candidates = [];
  const errors = [];
  let rawCount = 0;

  for (const feedUrl of alertRssUrls) {
    const res = await safeFetchText(feedUrl);
    if (!res.ok) {
      errors.push(res.error);
      continue;
    }

    const entries = res.text.match(/<entry>[\s\S]*?<\/entry>/gi) || [];
    rawCount += entries.length;

    for (const entry of entries) {
      const title = stripHtml(extractXmlTag(entry, 'title'));
      const content = stripHtml(extractXmlTag(entry, 'content'));
      let rawLink = entry.match(/<link[^>]+href="([^"]+)"/i)?.[1]?.trim() || '';

      if (rawLink.includes('google.com/url?')) {
        try {
          const parsedUrl = new URL(rawLink);
          const actualTarget = parsedUrl.searchParams.get('url') || parsedUrl.searchParams.get('q');
          if (actualTarget) rawLink = actualTarget;
        } catch {
          // Keep original link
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

export async function fetchDemandLeads(externalCandidates = [], googleAlertRssUrls = []) {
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

  const allCandidates = [...externalCandidates, ...redditRes.candidates, ...alertsRes.candidates];
  const leads = [];

  for (const item of allCandidates) {
    const cleanText = stripHtml(item.titleOrText);
    const sourceUrl = String(item.sourceUrl || '').trim();
    if (!sourceUrl || isBlockedUrl(sourceUrl) || isNoisyOrScam(cleanText) || !hasExplicitRequestIntent(cleanText)) {
      continue;
    }

    const srcName = item.sourceName || 'Community Request Feed';
    leads.push(
      buildLeadRow({
        lead_type: 'Demand',
        source: srcName,
        platform: srcName.startsWith('Reddit') ? 'Reddit' : 'Web',
        source_url: sourceUrl,
        title: cleanText.slice(0, 120) || 'Demand Request',
        description: cleanText.slice(0, 500),
        client_name: (item.authorOrRequester || 'Requester').trim(),
        location: (item.location || 'Global / Remote').trim(),
        contact_url: item.contactHint || sourceUrl,
        raw_data: item,
      })
    );
  }

  const diags = [
    {
      source: `Reddit (${redditRes.mode})`,
      leadType: 'Demand',
      rawCount: redditRes.rawCount + externalCandidates.length,
      keptCount: leads.filter((l) => l.source !== 'Google Alerts RSS').length,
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
      keptCount: leads.filter((l) => l.source === 'Google Alerts RSS').length,
      insertedCount: 0,
      duplicateCount: 0,
      error: alertsRes.errors.length > 0 ? alertsRes.errors.join(' | ') : undefined,
    });
  }

  return { leads, diags };
        }
async function fetchDevToSaas() {
  const tags = ['teaching', 'education', 'career', 'mentorship', 'productivity', 'learning'];
  const tagResults = await Promise.all(
    tags.map((tag) => safeFetchJson(`https://dev.to/api/articles?tag=${encodeURIComponent(tag)}&per_page=30`))
  );

  const rawArticles = [];
  const errors = [];
  for (const res of tagResults) {
    if (res.ok && Array.isArray(res.data)) rawArticles.push(...res.data);
    else if (!res.ok) errors.push(res.error);
  }

  const leads = [];
  for (const art of rawArticles) {
    const sourceUrl = String(art?.url || '').trim();
    const user = art?.user || {};
    const creatorName = String(user?.name || user?.username || 'Educator / Creator').trim();
    const tagsStr = Array.isArray(art?.tag_list) ? art.tag_list.join(' ') : '';
    const desc = stripHtml(art?.description);
    const title = String(art?.title || '').trim();
    const blob = `${title} ${desc} ${tagsStr} ${creatorName}`;
    if (!sourceUrl || isBlockedUrl(sourceUrl) || isNoisyOrScam(blob) || !matchesEducatorRole(blob)) continue;

    const personalSite =
      typeof user?.website_url === 'string' &&
      user.website_url.trim().startsWith('http') &&
      !isBlockedUrl(user.website_url)
        ? user.website_url.trim()
        : '';

    leads.push(
      buildLeadRow({
        lead_type: 'SaaS',
        source: 'DEV.to',
        platform: 'DEV.to',
        source_url: sourceUrl,
        title: `${creatorName} — ${title || 'Educational Content'}`.slice(0, 140),
        description: (desc || title).slice(0, 500),
        company: creatorName,
        contact_url: personalSite || (user?.username ? `https://dev.to/${user.username}` : sourceUrl),
        raw_data: art,
      })
    );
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

async function fetchSingleCreatorRss(feed) {
  const res = await safeFetchText(feed.url);
  if (!res.ok) {
    return {
      leads: [],
      diag: { source: feed.name, leadType: 'SaaS', rawCount: 0, keptCount: 0, insertedCount: 0, duplicateCount: 0, error: res.error },
    };
  }

  const isAtom = !/<item>/i.test(res.text) && /<entry>/i.test(res.text);
  const blocks = isAtom
    ? res.text.match(/<entry>[\s\S]*?<\/entry>/gi) || []
    : res.text.match(/<item>[\s\S]*?<\/item>/gi) || [];

  const leads = [];

  for (const block of blocks) {
    const title = stripHtml(extractXmlTag(block, 'title'));
    const link = isAtom
      ? block.match(/<link[^>]+href="([^"]+)"/i)?.[1]?.trim() || ''
      : stripHtml(extractXmlTag(block, 'link'));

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
    if (!link || isBlockedUrl(link) || isNoisyOrScam(blob) || !matchesEducatorRole(blob)) continue;

    leads.push(
      buildLeadRow({
        lead_type: 'SaaS',
        source: feed.name,
        platform: feed.name.includes('Medium') ? 'Medium' : 'RSS',
        source_url: link,
        title: `${creator} — ${title}`.slice(0, 140),
        description: content.slice(0, 500),
        company: creator,
        contact_url: link,
        raw_data: { title, link, creator },
      })
    );
  }

  return {
    leads,
    diag: { source: feed.name, leadType: 'SaaS', rawCount: blocks.length, keptCount: leads.length, insertedCount: 0, duplicateCount: 0 },
  };
}

async function fetchHackerNewsSaas() {
  const queries = ['tutor', 'coaching', 'language learning', 'online course'];
  const results = await Promise.all(
    queries.map((q) =>
      safeFetchJson(
        `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&tags=story&hitsPerPage=20`
      )
    )
  );

  const rawHits = [];
  const errors = [];
  for (const r of results) {
    if (r.ok && Array.isArray(r.data?.hits)) rawHits.push(...r.data.hits);
    else if (!r.ok) errors.push(r.error);
  }

  const leads = [];
  for (const hit of rawHits) {
    const title = String(hit?.title || '').trim();
    const url = String(hit?.url || (hit?.objectID ? `https://news.ycombinator.com/item?id=${hit.objectID}` : '')).trim();
    const author = String(hit?.author || 'Builder').trim();
    const blob = `${title} ${author}`;
    if (!url || isBlockedUrl(url) || isNoisyOrScam(blob) || !matchesEducatorRole(blob)) continue;

    leads.push(
      buildLeadRow({
        lead_type: 'SaaS',
        source: 'Hacker News',
        platform: 'Hacker News',
        source_url: url,
        title: `${author} — ${title}`.slice(0, 140),
        description: `HN story by ${author}: ${title}`.slice(0, 500),
        company: author,
        contact_url: url,
        raw_data: hit,
      })
    );
  }

  return {
    leads,
    diag: {
      source: 'Hacker News',
      leadType: 'SaaS',
      rawCount: rawHits.length,
      keptCount: leads.length,
      insertedCount: 0,
      duplicateCount: 0,
      error: errors.length === queries.length ? errors[0] : undefined,
    },
  };
}

async function fetchGoogleCseSaas() {
  const apiKey = process.env.GOOGLE_CSE_API_KEY;
  const cx = process.env.GOOGLE_CSE_ID;
  if (!apiKey || !cx) return null;

  const queries = [
    '"online tutor" OR "language coach" "book a call" OR "contact"',
    'site:substack.com "language learning" OR "teaching" OR "coaching"',
    'site:linkedin.com/in "online tutor" OR "language teacher" OR "life coach"',
  ];

  const leads = [];
  let rawCount = 0;
  const errors = [];

  for (const q of queries) {
    const endpoint = `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(
      apiKey
    )}&cx=${encodeURIComponent(cx)}&q=${encodeURIComponent(q)}&num=10`;

    const res = await safeFetchJson(endpoint);
    if (!res.ok) {
      errors.push(res.error);
      continue;
    }

    const items = Array.isArray(res.data?.items) ? res.data.items : [];
    rawCount += items.length;

    for (const item of items) {
      const link = String(item?.link || '').trim();
      const title = stripHtml(item?.title);
      const snippet = stripHtml(item?.snippet);
      const blob = `${title} ${snippet}`;
      if (!link || isBlockedUrl(link) || isNoisyOrScam(blob) || !matchesEducatorRole(blob)) continue;

      const isLinkedIn = link.includes('linkedin.com');
      leads.push(
        buildLeadRow({
          lead_type: 'SaaS',
          source: isLinkedIn ? 'LinkedIn (via Google CSE)' : 'Personal Website (via Google CSE)',
          platform: isLinkedIn ? 'LinkedIn' : 'Google CSE',
          source_url: link,
          title: title.slice(0, 140) || 'Educator / Coach Profile',
          description: snippet.slice(0, 500),
          company: String(item?.displayLink || 'Independent Educator').trim(),
          contact_url: link,
          raw_data: item,
        })
      );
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

export async function fetchSaasLeads(extraCreatorFeeds = []) {
  const envSubstackUrls = (process.env.SAAS_CREATOR_RSS_URLS || '')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean)
    .map((url, idx) => ({ name: `Creator RSS #${idx + 1}`, url }));

  const allRssFeeds = [...DEFAULT_SAAS_RSS_FEEDS, ...envSubstackUrls, ...extraCreatorFeeds];

  const [devRes, rssResults, hnRes, cseRes] = await Promise.all([
    fetchDevToSaas(),
    Promise.all(allRssFeeds.map((f) => fetchSingleCreatorRss(f))),
    fetchHackerNewsSaas(),
    fetchGoogleCseSaas(),
  ]);

  return {
    leads: [
      ...devRes.leads,
      ...rssResults.flatMap((r) => r.leads),
      ...hnRes.leads,
      ...(cseRes ? cseRes.leads : []),
    ],
    diags: [
      devRes.diag,
      ...rssResults.map((r) => r.diag),
      hnRes.diag,
      ...(cseRes ? [cseRes.diag] : []),
    ],
  };
  }
export function deduplicateInMemory(leads) {
  const seenIds = new Set();
  const seenUrls = new Set();
  const unique = [];

  for (const lead of leads) {
    const idKey = String(lead.external_id || '').toLowerCase().trim();
    const urlKey = String(lead.source_url || '').toLowerCase().trim();
    if (!idKey || seenIds.has(idKey) || (urlKey && seenUrls.has(urlKey))) continue;
    seenIds.add(idKey);
    if (urlKey) seenUrls.add(urlKey);
    unique.push(lead);
  }

  return unique;
}

function findMatchingDiag(lead, diags) {
  const exact = diags.find(
    (d) => d.leadType === lead.lead_type && d.source.toLowerCase() === String(lead.source || '').toLowerCase()
  );
  if (exact) return exact;

  if (lead.lead_type === 'Demand' && String(lead.source || '').startsWith('Reddit')) {
    return diags.find((d) => d.leadType === 'Demand' && d.source.startsWith('Reddit'));
  }

  return diags.find((d) => d.leadType === lead.lead_type);
}

export async function saveLeadsToSupabase(supabase, leads, diags) {
  let totalInserted = 0;
  let totalDuplicates = 0;
  const dbErrors = [];

  for (const lead of leads) {
    const matchedDiag = findMatchingDiag(lead, diags);

    const { error } = await supabase
      .from('leads')
      .upsert(lead, { onConflict: 'external_id', ignoreDuplicates: true });

    if (!error) {
      totalInserted += 1;
      if (matchedDiag) matchedDiag.insertedCount += 1;
      continue;
    }

    if (error.code === '23505') {
      totalDuplicates += 1;
      if (matchedDiag) matchedDiag.duplicateCount += 1;
      continue;
    }

    if (error.code === '42P10') {
      const insertRes = await supabase.from('leads').insert(lead);
      if (!insertRes.error) {
        totalInserted += 1;
        if (matchedDiag) matchedDiag.insertedCount += 1;
        continue;
      }
      if (insertRes.error.code === '23505') {
        totalDuplicates += 1;
        if (matchedDiag) matchedDiag.duplicateCount += 1;
        continue;
      }
      const msg = `[${lead.source} | ${lead.lead_type}] (${insertRes.error.code || 'DB_ERR'}): ${insertRes.error.message}`;
      if (dbErrors.length < 10 && !dbErrors.includes(msg)) dbErrors.push(msg);
      if (matchedDiag && !matchedDiag.error) matchedDiag.error = insertRes.error.message;
      continue;
    }

    const msg = `[${lead.source} | ${lead.lead_type}] (${error.code || 'DB_ERR'}): ${error.message}`;
    if (dbErrors.length < 10 && !dbErrors.includes(msg)) dbErrors.push(msg);
    if (matchedDiag && !matchedDiag.error) matchedDiag.error = error.message;
  }

  return { totalInserted, totalDuplicates, dbErrors };
}

export async function runAllLeadPipelines(options = {}) {
  const {
    externalDemandCandidates = [],
    googleAlertRssUrls = [],
    extraCreatorFeeds = [],
    subscriptionLinks = [],
  } = options;

  const feedFromLinks = subscriptionLinks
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

  const uniqueLeads = deduplicateInMemory([
    ...supplyRes.leads,
    ...demandRes.leads,
    ...saasRes.leads,
  ]);
  const diagnostics = [...supplyRes.diags, ...demandRes.diags, ...saasRes.diags];

  let totalInserted = 0;
  let totalDuplicates = 0;
  let dbErrors = [];
  let persisted = false;

  try {
    const supabase = getSupabaseClient();
    const saveRes = await saveLeadsToSupabase(supabase, uniqueLeads, diagnostics);
    totalInserted = saveRes.totalInserted;
    totalDuplicates = saveRes.totalDuplicates;
    dbErrors = saveRes.dbErrors;
    persisted = true;
  } catch (dbInitErr) {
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

export async function fetchLeadsHandler(req, res) {
  res.setHeader('Content-Type', 'application/json');

  try {
    let body = req.body;
    if (typeof body === 'string' && body.trim()) {
      try {
        body = JSON.parse(body);
      } catch {
        body = {};
      }
    }
    if (!body || typeof body !== 'object') body = {};

    const result = await runAllLeadPipelines({
      externalDemandCandidates: Array.isArray(body.demandCandidates) ? body.demandCandidates : [],
      googleAlertRssUrls: Array.isArray(body.googleAlertRssUrls) ? body.googleAlertRssUrls : [],
      extraCreatorFeeds: Array.isArray(body.extraCreatorFeeds) ? body.extraCreatorFeeds : [],
      subscriptionLinks: Array.isArray(body.subscriptionLinks) ? body.subscriptionLinks : [],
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
  } catch (err) {
    console.error('[fetchLeadsHandler] Unexpected error:', err);
    res.status(500).json({
      ok: false,
      error: err?.message || 'Unexpected error in lead ingestion pipeline',
    });
  }
}
export const fetchLeads = fetchLeadsHandler;
export default fetchLeadsHandler;
