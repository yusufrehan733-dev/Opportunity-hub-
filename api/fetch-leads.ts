import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

export const TARGET_DEMAND_SUBREDDITS = [
  'forhire',
  'HireaWriter',
  'tutor',
  'Teachers',
  'learn_arabic',
  'languagelearning',
  'slavelabour',
  'WorkOnline',
];

export const DEFAULT_GOOGLE_ALERTS_RSS_URLS = [
  'https://www.google.com/alerts/feeds/01324639650958901536/10130363311486632596',
  'https://www.google.com/alerts/feeds/01324639650958901536/3131717235522044812',
  'https://www.google.com/alerts/feeds/01324639650958901536/11360271526949057779',
  'https://www.google.com/alerts/feeds/01324639650958901536/11145831265099549837',
  'https://www.google.com/alerts/feeds/01324639650958901536/4135429928785159088',
  'https://www.google.com/alerts/feeds/01324639650958901536/4135429928785161657',
  'https://www.google.com/alerts/feeds/01324639650958901536/15083515800224847351',
  'https://www.google.com/alerts/feeds/01324639650958901536/7639495820320299354',
  'https://www.google.com/alerts/feeds/01324639650958901536/15914666556705141481',
  'https://www.google.com/alerts/feeds/01324639650958901536/1354416917919003804',
];

const BLOCKED_DOMAINS = [
  'example.com',
  'localhost',
  '127.0.0.1',
  'facebook.com/login',
  'instagram.com/accounts',
  'upwork.com',
  'freelancer.com',
  'fiverr.com',
  'indeed.com',
  'glassdoor.com',
];

function getSupabaseClient() {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;

  if (!supabaseUrl || !serviceKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables');
  }

  return createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function normalizeUrl(rawUrl = '') {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  return trimmed.replace(/^https?:\/\/(www\.)?arbeitnow\.co\.uk/i, 'https://www.arbeitnow.com');
}

function extractEmail(text = '') {
  const match = String(text || '').match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  if (!match) return null;
  const email = match[0].toLowerCase();
  if (email.endsWith('.png') || email.endsWith('.jpg') || email.includes('example.com')) return null;
  return email;
}

function stripHtml(html = '') {
  return String(html || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/\s+/g, ' ')
    .trim();
}

function extractXmlTag(xml = '', tagName = '') {
  if (!xml || !tagName) return '';
  const safeTag = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = String(xml).match(new RegExp(`<${safeTag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${safeTag}>`, 'i'));
  return match ? match[1] : '';
}

function isBlockedUrl(url = '') {
  const lower = String(url || '').toLowerCase().trim();
  if (!lower.startsWith('http://') && !lower.startsWith('https://')) return true;
  return BLOCKED_DOMAINS.some((domain) => lower.includes(domain));
}

function isNoisyOrScam(text = '') {
  const lower = String(text || '').toLowerCase();
  if (!lower.trim()) return true;
  return /\b(crypto|forex|binary options|adult|nsfw|casino|gambling|escort|sugar daddy|get rich quick|registration fee|pay to apply)\b/i.test(
    lower
  );
}

function isExcludedEngineeringRole(titleOrText = '') {
  const lower = String(titleOrText || '').toLowerCase();
  return /\b(software engineer|backend engineer|frontend engineer|full[- ]?stack engineer|devops|site reliability|sre|cloud engineer|data engineer|machine learning engineer|ml engineer|ai engineer|qa engineer|test engineer|security engineer|network engineer|systems engineer|embedded engineer|mechanical engineer|electrical engineer|civil engineer|chemical engineer|engineering manager|vp of engineering|principal engineer|staff engineer|solutions architect|platform engineer|infrastructure engineer|ios developer|android developer|mobile developer|blockchain developer|solidity|kubernetes|terraform)\b/i.test(
    lower
  );
}

function matchesTargetNiche(text = '') {
  const lower = String(text || '').toLowerCase();
  return /\b(tutor|tutoring|teacher|teaching|educator|instructor|esl|ielts|toefl|coach|coaching|mentor|mentorship|language|arabic|quran|tajweed|islamic|sharia|fiqh|usul|english|urdu|punjabi|french|spanish|german|course|curriculum|academic|training|math|mathematics|physics|chemistry|biology|sociology|psychology|anthropology|history|geography|writer|writing|content writer|copywriter|copywriting|technical writer|editor|proofreader|ghostwriter|article writing|blog writing|translation|translator|interpreter|localization|legal writer|legal writing|paralegal|contract drafting|legal research|compliance writer|wordpress|web developer|web development|web design|web designer|ux|ui|ux\/ui|virtual assistant|it support|painter)\b/i.test(
    lower
  );
}

function matchesSupplyNiche(title = '', description = '') {
  const combined = `${title} ${description}`;
  if (isNoisyOrScam(combined)) return false;
  if (isExcludedEngineeringRole(title)) return false;
  return matchesTargetNiche(title);
}

function isSelfPromoPost(text = '') {
  const lower = String(text || '').toLowerCase();
  return /^\s*\[?\s*for hire\s*\]?/i.test(lower) || /\b(for hire:|offering tutoring|i am a tutor|hire me)\b/i.test(lower);
}

function hasExplicitRequestIntent(text = '') {
  const lower = String(text || '').toLowerCase();
  if (isSelfPromoPost(lower)) return false;
  return /\b(\[hiring\]|\[task\]|looking for|hiring|need a|need an|need someone|needed|required|seeking|wanted|anyone know|recommend a|recommendations for|looking to hire|want to hire|searching for|need help with|help needed|where can i find|can someone teach|willing to pay|budget|in search of)\b/i.test(
    lower
  );
}

function buildLeadRow(fields = {}) {
  const sourceUrl = normalizeUrl(fields.source_url);
  const title = String(fields.title || '').trim();
  const description = String(fields.description || '').trim();
  const leadType = String(fields.lead_type || 'Supply').trim();
  const detectedEmail = fields.contact_email
    ? String(fields.contact_email).trim()
    : extractEmail(`${title} ${description}`);
  const contactUrl =
    normalizeUrl(fields.contact_url) ||
    (detectedEmail ? `mailto:${detectedEmail}` : sourceUrl);

  const externalId =
    String(fields.external_id || '').trim() ||
    crypto
      .createHash('sha256')
      .update(`${leadType}|${fields.source || ''}|${sourceUrl}|${title}`)
      .digest('hex')
      .slice(0, 32);

  return {
    external_id: externalId,
    lead_type: leadType,
    source: String(fields.source || 'Unknown').trim(),
    platform: String(fields.platform || fields.source || 'Web').trim(),
    source_url: sourceUrl,
    title: title || 'Opportunity Lead',
    description,
    company: fields.company ? String(fields.company).trim() : null,
    client_name: fields.client_name ? String(fields.client_name).trim() : null,
    location: fields.location ? String(fields.location).trim() : 'Global / Remote',
    country: fields.country ? String(fields.country).trim() : null,
    contact_url: contactUrl,
    contact_email: detectedEmail,
    status: String(fields.status || 'new').trim(),
    raw_data: fields.raw_data ?? null,
  };
}

async function safeFetchText(url, init = {}) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const resp = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'User-Agent': 'OpportunityHubBot/1.0 (+https://opportunity-hub-umber.vercel.app)',
        Accept: 'application/rss+xml, application/xml, text/xml, text/html, application/json;q=0.9, */*;q=0.8',
        ...(init.headers || {}),
      },
    });
    clearTimeout(timer);

    if (!resp.ok) {
      return { ok: false, text: '', error: `HTTP ${resp.status} ${resp.statusText}` };
    }

    const text = await resp.text();
    return { ok: true, text };
  } catch (err) {
    return { ok: false, text: '', error: err?.message || String(err) };
  }
}

async function safeFetchJson(url, init = {}) {
  const textRes = await safeFetchText(url, {
    ...init,
    headers: {
      Accept: 'application/json, text/plain, */*',
      ...(init.headers || {}),
    },
  });

  if (!textRes.ok) {
    return { ok: false, data: null, error: textRes.error };
  }

  try {
    const data = JSON.parse(textRes.text);
    return { ok: true, data };
  } catch (err) {
    return { ok: false, data: null, error: `Invalid JSON: ${err?.message || String(err)}` };
  }
}

/* ============================================================================
 * 1. SUPPLY LEADS (Strictly Niche-Matched Roles — Zero Heavy Engineering)
 * ========================================================================== */

async function fetchHimalayasSupply() {
  const res = await safeFetchJson('https://himalayas.app/jobs/api');
  if (!res.ok) {
    return {
      leads: [],
      diags: [{ source: 'Himalayas', leadType: 'Supply', rawCount: 0, keptCount: 0, insertedCount: 0, duplicateCount: 0, error: res.error }],
    };
  }

  const rawJobs = Array.isArray(res.data?.jobs) ? res.data.jobs : [];
  const leads = [];

  for (const j of rawJobs) {
    const sourceUrl = normalizeUrl(j?.applicationLink || j?.url || '');
    const title = String(j?.title || '').trim();
    const desc = stripHtml(j?.description || j?.excerpt);
    if (!sourceUrl || isBlockedUrl(sourceUrl) || !matchesSupplyNiche(title, desc)) continue;

    leads.push(
      buildLeadRow({
        lead_type: 'Supply',
        source: 'Himalayas',
        platform: 'Himalayas',
        source_url: sourceUrl,
        title,
        description: desc.slice(0, 500),
        company: String(j?.companyName || 'Company').trim(),
        location:
          Array.isArray(j?.locationRestrictions) && j.locationRestrictions.length > 0
            ? j.locationRestrictions.join(', ')
            : 'Global / Remote',
        contact_url: sourceUrl,
        raw_data: j,
      })
    );
  }

  return {
    leads,
    diags: [{ source: 'Himalayas', leadType: 'Supply', rawCount: rawJobs.length, keptCount: leads.length, insertedCount: 0, duplicateCount: 0 }],
  };
}

async function fetchArbeitnowSupply() {
  const res = await safeFetchJson('https://www.arbeitnow.com/api/job-board-api?page=1');
  if (!res.ok) {
    return {
      leads: [],
      diags: [{ source: 'Arbeitnow', leadType: 'Supply', rawCount: 0, keptCount: 0, insertedCount: 0, duplicateCount: 0, error: res.error }],
    };
  }

  const rawJobs = Array.isArray(res.data?.data) ? res.data.data : [];
  const leads = [];

  for (const j of rawJobs) {
    const sourceUrl = normalizeUrl(j?.url || '');
    const title = String(j?.title || '').trim();
    const org = String(j?.company_name || 'Employer').trim();
    const desc = stripHtml(j?.description);
    if (!sourceUrl || isBlockedUrl(sourceUrl) || !matchesSupplyNiche(title, desc)) continue;

    leads.push(
      buildLeadRow({
        lead_type: 'Supply',
        source: 'Arbeitnow',
        platform: 'Arbeitnow',
        source_url: sourceUrl,
        title,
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
    diags: [{ source: 'Arbeitnow', leadType: 'Supply', rawCount: rawJobs.length, keptCount: leads.length, insertedCount: 0, duplicateCount: 0 }],
  };
}

async function fetchRemotiveSupply() {
  const res = await safeFetchJson('https://remotive.com/api/remote-jobs?limit=100');
  if (!res.ok) {
    return {
      leads: [],
      diags: [{ source: 'Remotive', leadType: 'Supply', rawCount: 0, keptCount: 0, insertedCount: 0, duplicateCount: 0, error: res.error }],
    };
  }

  const rawJobs = Array.isArray(res.data?.jobs) ? res.data.jobs : [];
  const leads = [];

  for (const j of rawJobs) {
    const sourceUrl = normalizeUrl(j?.url || '');
    const title = String(j?.title || '').trim();
    const desc = stripHtml(j?.description);
    if (!sourceUrl || isBlockedUrl(sourceUrl) || !matchesSupplyNiche(title, desc)) continue;

    leads.push(
      buildLeadRow({
        lead_type: 'Supply',
        source: 'Remotive',
        platform: 'Remotive',
        source_url: sourceUrl,
        title,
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
    diags: [{ source: 'Remotive', leadType: 'Supply', rawCount: rawJobs.length, keptCount: leads.length, insertedCount: 0, duplicateCount: 0 }],
  };
}

async function fetchRemoteOkSupply() {
  const res = await safeFetchJson('https://remoteok.com/api');
  if (!res.ok) {
    return {
      leads: [],
      diags: [{ source: 'Remote OK', leadType: 'Supply', rawCount: 0, keptCount: 0, insertedCount: 0, duplicateCount: 0, error: res.error }],
    };
  }

  const rawJobs = Array.isArray(res.data)
    ? res.data.filter((item) => item && typeof item === 'object' && item.position)
    : [];
  const leads = [];

  for (const j of rawJobs) {
    const sourceUrl = normalizeUrl(j?.url || (j?.slug ? `https://remoteok.com/l/${j.slug}` : ''));
    const title = String(j?.position || '').trim();
    const desc = stripHtml(j?.description);
    if (!sourceUrl || isBlockedUrl(sourceUrl) || !matchesSupplyNiche(title, desc)) continue;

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
    diags: [{ source: 'Remote OK', leadType: 'Supply', rawCount: rawJobs.length, keptCount: leads.length, insertedCount: 0, duplicateCount: 0 }],
  };
}

async function fetchWeWorkRemotelySupply() {
  const res = await safeFetchText('https://weworkremotely.com/remote-jobs.rss');
  if (!res.ok) {
    return {
      leads: [],
      diags: [{ source: 'We Work Remotely', leadType: 'Supply', rawCount: 0, keptCount: 0, insertedCount: 0, duplicateCount: 0, error: res.error }],
    };
  }

  const itemMatches = res.text.match(/<item>[\s\S]*?<\/item>/gi) || [];
  const leads = [];

  for (const rawItem of itemMatches) {
    const rawTitle = stripHtml(extractXmlTag(rawItem, 'title'));
    const link = normalizeUrl(stripHtml(extractXmlTag(rawItem, 'link')));
    const region = stripHtml(extractXmlTag(rawItem, 'region')) || 'Global / Remote';
    const desc = stripHtml(extractXmlTag(rawItem, 'description'));

    const [companyPart, ...roleParts] = rawTitle.split(':');
    const org = roleParts.length > 0 ? companyPart.trim() : 'We Work Remotely Employer';
    const roleTitle = roleParts.length > 0 ? roleParts.join(':').trim() : rawTitle;

    if (!link || isBlockedUrl(link) || !matchesSupplyNiche(roleTitle, desc)) continue;

    leads.push(
      buildLeadRow({
        lead_type: 'Supply',
        source: 'We Work Remotely',
        platform: 'We Work Remotely',
        source_url: link,
        title: roleTitle,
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
    diags: [{ source: 'We Work Remotely', leadType: 'Supply', rawCount: itemMatches.length, keptCount: leads.length, insertedCount: 0, duplicateCount: 0 }],
  };
}

async function fetchWorkingNomadsSupply() {
  const res = await safeFetchJson('https://www.workingnomads.com/api/exposed_jobs/');
  if (!res.ok) {
    return {
      leads: [],
      diags: [{ source: 'Working Nomads', leadType: 'Supply', rawCount: 0, keptCount: 0, insertedCount: 0, duplicateCount: 0, error: res.error }],
    };
  }

  const rawJobs = Array.isArray(res.data) ? res.data : [];
  const leads = [];

  for (const j of rawJobs) {
    const sourceUrl = normalizeUrl(j?.url || '');
    const title = String(j?.title || '').trim();
    const desc = stripHtml(j?.description);
    if (!sourceUrl || isBlockedUrl(sourceUrl) || !matchesSupplyNiche(title, desc)) continue;

    leads.push(
      buildLeadRow({
        lead_type: 'Supply',
        source: 'Working Nomads',
        platform: 'Working Nomads',
        source_url: sourceUrl,
        title,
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
    diags: [{ source: 'Working Nomads', leadType: 'Supply', rawCount: rawJobs.length, keptCount: leads.length, insertedCount: 0, duplicateCount: 0 }],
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
    diags: results.flatMap((r) => r.diags),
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
          requireExplicitIntent: true,
        });
      }
      return { candidates, rawCount, mode: 'oauth' };
    }
  }

  const pullPushQueries = [
    'hiring tutor OR teacher OR quran OR arabic',
    'hiring writer OR copywriter OR translator OR legal',
    'looking for tutor OR coach OR wordpress OR virtual assistant',
  ];
  const errors = [];

  for (const q of pullPushQueries) {
    const ppUrl = `https://api.pullpush.io/reddit/search/submission/?q=${encodeURIComponent(q)}&subreddit=${encodeURIComponent(TARGET_DEMAND_SUBREDDITS.join(','))}&size=50&sort=desc&sort_type=created_utc`;
    const ppRes = await safeFetchJson(ppUrl);
    if (ppRes.ok && Array.isArray(ppRes.data?.data)) {
      rawCount += ppRes.data.data.length;
      for (const post of ppRes.data.data) {
        if (!post) continue;
        const permalink = post.full_link
          ? String(post.full_link).trim()
          : post.permalink
          ? `https://www.reddit.com${post.permalink}`
          : '';
        if (!permalink) continue;
        candidates.push({
          sourceName: `Reddit (r/${post.subreddit || 'demand'})`,
          sourceUrl: permalink,
          titleOrText: `${post.title || ''} ${post.selftext || ''}`.trim(),
          authorOrRequester: post.author ? `u/${post.author}` : 'Reddit User',
          location: 'Global / Online',
          contactHint: permalink,
          requireExplicitIntent: true,
        });
      }
    } else if (!ppRes.ok) {
      errors.push(`PullPush: ${ppRes.error}`);
    }
  }

  return {
    candidates,
    rawCount,
    mode: candidates.length > 0 ? 'pullpush-search' : 'public-fallback',
    error: candidates.length === 0 && errors.length > 0 ? errors[0] : undefined,
  };
}

async function fetchHackerNewsDemandCandidates() {
  const queries = [
    'hiring tutor teacher writing translation',
    'looking for tutor coach copywriter wordpress',
  ];
  const candidates = [];
  let rawCount = 0;

  for (const q of queries) {
    const url = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(q)}&tags=comment&hitsPerPage=50`;
    const res = await safeFetchJson(url);
    if (!res.ok || !Array.isArray(res.data?.hits)) continue;
    rawCount += res.data.hits.length;

    for (const hit of res.data.hits) {
      const commentText = stripHtml(hit?.comment_text || '');
      if (!commentText) continue;
      const hnUrl = hit?.objectID
        ? `https://news.ycombinator.com/item?id=${hit.objectID}`
        : '';
      if (!hnUrl) continue;

      candidates.push({
        sourceName: 'Hacker News Requests',
        sourceUrl: hnUrl,
        titleOrText: commentText,
        authorOrRequester: hit?.author ? `hn:${hit.author}` : 'HN Requester',
        location: 'Global / Remote',
        contactHint: hnUrl,
        requireExplicitIntent: true,
      });
    }
  }

  return { candidates, rawCount };
}

async function fetchGoogleAlertsRssCandidates(alertRssUrls = []) {
  const candidates = [];
  const errors = [];
  let rawCount = 0;

  const results = await Promise.all(alertRssUrls.map((feedUrl) => safeFetchText(feedUrl)));

  for (const res of results) {
    if (!res.ok) {
      errors.push(res.error);
      continue;
    }

    const atomEntries = res.text.match(/<entry[\s\S]*?<\/entry>/gi) || [];
    const rssItems = res.text.match(/<item[\s\S]*?<\/item>/gi) || [];
    const records = atomEntries.length > 0 ? atomEntries : rssItems;
    rawCount += records.length;

    for (const entry of records) {
      const title = stripHtml(extractXmlTag(entry, 'title'));
      const content = stripHtml(extractXmlTag(entry, 'content') || extractXmlTag(entry, 'description'));
      let rawLink =
        entry.match(/<link[^>]+href="([^"]+)"/i)?.[1]?.trim() ||
        stripHtml(extractXmlTag(entry, 'link')) ||
        '';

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
        requireExplicitIntent: false,
      });
    }
  }

  return { candidates, rawCount, errors };
}

export async function fetchDemandLeads(externalCandidates = [], googleAlertRssUrls = []) {
  const envAlerts = (process.env.GOOGLE_ALERTS_RSS_URLS || '')
    .split(',')
    .map((u) => u.trim())
    .filter((u) => u.startsWith('http'));
  const allAlertUrls = Array.from(
    new Set([
      ...DEFAULT_GOOGLE_ALERTS_RSS_URLS.map((u) => u.trim()),
      ...envAlerts,
      ...googleAlertRssUrls.map((u) => String(u || '').trim()),
    ])
  ).filter((u) => u.startsWith('http'));

  const [redditRes, hnRes, alertsRes] = await Promise.all([
    fetchRedditDemandCandidates(),
    fetchHackerNewsDemandCandidates(),
    allAlertUrls.length > 0
      ? fetchGoogleAlertsRssCandidates(allAlertUrls)
      : Promise.resolve({ candidates: [], rawCount: 0, errors: [] }),
  ]);

  const allCandidates = [
    ...externalCandidates,
    ...redditRes.candidates,
    ...hnRes.candidates,
    ...alertsRes.candidates,
  ];
  const leads = [];

  for (const item of allCandidates) {
    const cleanText = stripHtml(item.titleOrText);
    const sourceUrl = normalizeUrl(item.sourceUrl || '');
    const needsIntentCheck = item.requireExplicitIntent !== false;

    if (
      !sourceUrl ||
      isBlockedUrl(sourceUrl) ||
      isNoisyOrScam(cleanText) ||
      isSelfPromoPost(cleanText) ||
      isExcludedEngineeringRole(cleanText) ||
      !matchesTargetNiche(cleanText) ||
      (needsIntentCheck && !hasExplicitRequestIntent(cleanText))
    ) {
      continue;
    }

    const srcName = item.sourceName || 'Community Request Feed';
    leads.push(
      buildLeadRow({
        lead_type: 'Demand',
        source: srcName,
        platform: srcName.startsWith('Reddit')
          ? 'Reddit'
          : srcName.startsWith('Hacker News')
          ? 'Hacker News'
          : 'Web',
        source_url: sourceUrl,
        title: cleanText.slice(0, 120) || 'Demand Request',
        description: cleanText.slice(0, 500),
        client_name: (item.authorOrRequester || 'Requester').trim(),
        location: (item.location || 'Global / Remote').trim(),
        contact_url: normalizeUrl(item.contactHint || sourceUrl),
        raw_data: item,
      })
    );
  }

  const diags = [
    {
      source: `Reddit (${redditRes.mode})`,
      leadType: 'Demand',
      rawCount: redditRes.rawCount + externalCandidates.length,
      keptCount: leads.filter((l) => l.source.startsWith('Reddit')).length,
      insertedCount: 0,
      duplicateCount: 0,
      error: redditRes.error,
    },
    {
      source: 'Hacker News Requests',
      leadType: 'Demand',
      rawCount: hnRes.rawCount,
      keptCount: leads.filter((l) => l.source === 'Hacker News Requests').length,
      insertedCount: 0,
      duplicateCount: 0,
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
async function fetchDevToUserProfile(username) {
  if (!username) return null;
  const res = await safeFetchJson(
    `https://dev.to/api/users/by_username?url=${encodeURIComponent(username)}`
  );
  return res.ok && res.data && typeof res.data === 'object' ? res.data : null;
}

export async function fetchSaasLeads() {
  const tags = ['teaching', 'education', 'career', 'mentorship', 'coaching', 'learning', 'writing'];
  const tagResults = await Promise.all(
    tags.map((tag) => safeFetchJson(`https://dev.to/api/articles?tag=${encodeURIComponent(tag)}&per_page=25`))
  );

  const rawArticles = [];
  const errors = [];
  for (const res of tagResults) {
    if (res.ok && Array.isArray(res.data)) rawArticles.push(...res.data);
    else if (!res.ok) errors.push(res.error);
  }

  const candidateMap = new Map();
  for (const art of rawArticles) {
    const user = art?.user || {};
    const username = String(user?.username || '').trim();
    const personName = String(user?.name || '').trim();
    const tagsStr = Array.isArray(art?.tag_list) ? art.tag_list.join(', ') : '';
    const desc = stripHtml(art?.description);
    const title = String(art?.title || '').trim();
    const blob = `${personName} ${username} ${title} ${desc} ${tagsStr}`;

    if (!username || !personName || isNoisyOrScam(blob) || !matchesTargetNiche(blob)) continue;
    if (!candidateMap.has(username)) {
      candidateMap.set(username, {
        username,
        personName,
        websiteUrl: typeof user?.website_url === 'string' ? user.website_url.trim() : '',
        tagsStr,
        sampleDesc: desc,
      });
    }
  }

  const selectedCandidates = Array.from(candidateMap.values()).slice(0, 20);
  const profiles = await Promise.all(
    selectedCandidates.map((c) => fetchDevToUserProfile(c.username))
  );

  const leads = [];
  for (let i = 0; i < selectedCandidates.length; i++) {
    const c = selectedCandidates[i];
    const profile = profiles[i] || {};

    const fullName = String(profile?.name || c.personName).trim();
    const bio = stripHtml(profile?.summary || '');
    const userLocation = String(profile?.location || '').trim();
    const website = normalizeUrl(profile?.website_url || c.websiteUrl || '');
    const twitter = profile?.twitter_username ? `https://x.com/${profile.twitter_username}` : '';
    const github = profile?.github_username ? `https://github.com/${profile.github_username}` : '';
    const devProfileUrl = `https://dev.to/${c.username}`;

    const combinedCheck = `${fullName} ${bio} ${c.tagsStr} ${c.sampleDesc}`;
    if (!fullName || isNoisyOrScam(combinedCheck) || !matchesTargetNiche(combinedCheck)) continue;

    const contactUrl =
      (website && !isBlockedUrl(website) ? website : '') ||
      twitter ||
      github ||
      devProfileUrl;

    const professionalInfo = [
      bio || null,
      c.tagsStr ? `Specialty: ${c.tagsStr}` : null,
      website && !isBlockedUrl(website) ? `Website: ${website}` : null,
      twitter ? `X: ${twitter}` : null,
    ]
      .filter(Boolean)
      .join(' | ');

    leads.push(
      buildLeadRow({
        external_id: `person-devto-${c.username}`.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32),
        lead_type: 'SaaS',
        source: 'DEV.to People',
        platform: 'DEV.to',
        source_url: contactUrl,
        title: fullName,
        description: (professionalInfo || `Niche Specialist (${c.tagsStr})`).slice(0, 400),
        company: c.tagsStr || 'Independent Specialist',
        client_name: fullName,
        location: userLocation || 'Location not listed',
        country: userLocation || null,
        contact_url: contactUrl,
        contact_email: extractEmail(`${bio} ${website}`),
        raw_data: {
          name: fullName,
          username: c.username,
          location: userLocation || null,
          bio: bio || null,
          website_url: website || null,
          twitter_url: twitter || null,
          github_url: github || null,
          devto_profile: devProfileUrl,
        },
      })
    );
  }

  return {
    leads,
    diags: [
      {
        source: 'DEV.to People',
        leadType: 'SaaS',
        rawCount: rawArticles.length,
        keptCount: leads.length,
        insertedCount: 0,
        duplicateCount: 0,
        error: errors.length === tags.length ? errors[0] : undefined,
      },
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
  } = options;

  const [supplyRes, demandRes, saasRes] = await Promise.all([
    fetchSupplyLeads(),
    fetchDemandLeads(externalDemandCandidates, googleAlertRssUrls),
    fetchSaasLeads(),
  ]);

  const uniqueLeads = deduplicateInMemory([
    ...supplyRes.leads,
    ...demandRes.leads,
    ...saasRes.leads,
  ]);
  const diagnostics = [
    ...(supplyRes.diags || []),
    ...(demandRes.diags || []),
    ...(saasRes.diags || (saasRes.diag ? [saasRes.diag] : [])),
  ];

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
