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

export const REDDIT_DEMAND_SEARCH_QUERIES = [
  '"looking for a tutor" OR "need a tutor"',
  '"hire a writer" OR "freelance writer" OR "copywriter"',
  '"need a translator" OR "looking for a translator"',
  '"legal writer" OR "legal writing" OR "contract drafting"',
  '"looking for a coach" OR "need a coach"',
];

export const FREELANCER_DEMAND_RSS_FEEDS = [
  { name: 'Freelancer — Tutoring & Teaching', url: 'https://www.freelancer.com/rss/job_Tutoring.xml' },
  { name: 'Freelancer — Translation', url: 'https://www.freelancer.com/rss/job_Translation.xml' },
  { name: 'Freelancer — Copywriting & Writing', url: 'https://www.freelancer.com/rss/job_Copywriting.xml' },
  { name: 'Freelancer — Legal Writing', url: 'https://www.freelancer.com/rss/job_Legal_Writing.xml' },
  { name: 'Freelancer — Coaching', url: 'https://www.freelancer.com/rss/job_Life_Coaching.xml' },
];

export const DEFAULT_SAAS_RSS_FEEDS = [
  { name: 'Medium — Education', url: 'https://medium.com/feed/tag/education' },
  { name: 'Medium — Language Learning', url: 'https://medium.com/feed/tag/language-learning' },
  { name: 'Medium — Coaching', url: 'https://medium.com/feed/tag/coaching' },
  { name: 'Medium — Online Teaching', url: 'https://medium.com/feed/tag/online-teaching' },
];

const BLOCKED_DOMAINS = [
  'example.com',
  'localhost',
  '127.0.0.1',
  'facebook.com/login',
  'instagram.com/accounts',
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
  return /\b(crypto|forex|binary options|adult|nsfw|casino|gambling|escort|sugar daddy|get rich quick)\b/i.test(
    lower
  );
}

function matchesTargetNiche(text = '') {
  const lower = String(text || '').toLowerCase();
  return /\b(tutor|tutoring|teacher|teaching|educator|instructor|esl|ielts|toefl|coach|coaching|mentor|mentorship|language|arabic|quran|english|french|spanish|german|course|curriculum|academic|training|freelance writer|content writer|copywriter|copywriting|technical writer|editor|proofreader|ghostwriter|article writing|blog writing|translation|translator|interpreter|localization|legal writer|legal writing|paralegal|contract drafting|legal research|compliance writer)\b/i.test(
    lower
  );
}

function isSelfPromoPost(text = '') {
  const lower = String(text || '').toLowerCase();
  return /^\s*\[?\s*for hire\s*\]?/i.test(lower);
}

function hasExplicitRequestIntent(text = '') {
  const lower = String(text || '').toLowerCase();
  if (isSelfPromoPost(lower)) return false;
  return /\b(\[hiring\]|looking for|hiring|need a|need an|need someone|seeking|wanted|anyone know|recommend a|looking to hire|searching for|need help with|willing to pay|budget)\b/i.test(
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

async function fetchHimalayasSupply() {
  const res = await safeFetchJson('https://himalayas.app/jobs/api');
  if (!res.ok) {
    return {
      leads: [],
      diag: { source: 'Himalayas', leadType: 'Supply', rawCount: 0, keptCount: 0, insertedCount: 0, duplicateCount: 0, error: res.error },
    };
  }

  const rawJobs = Array.isArray(res.data?.jobs) ? res.data.jobs : [];
  const leads = [];

  for (const j of rawJobs) {
    const sourceUrl = normalizeUrl(j?.applicationLink || j?.url || '');
    const title = String(j?.title || '').trim();
    const desc = stripHtml(j?.description || j?.excerpt);
    const blob = `${title} ${j?.companyName || ''} ${desc}`;
    if (!sourceUrl || isBlockedUrl(sourceUrl) || isNoisyOrScam(blob) || !matchesTargetNiche(blob)) continue;

    leads.push(
      buildLeadRow({
        lead_type: 'Supply',
        source: 'Himalayas',
        platform: 'Himalayas',
        source_url: sourceUrl,
        title: title || 'Remote Niche Role',
        description: desc.slice(0, 500),
        company: String(j?.companyName || 'Company').trim(),
        location: Array.isArray(j?.locationRestrictions) && j.locationRestrictions.length > 0
          ? j.locationRestrictions.join(', ')
          : 'Global / Remote',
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
    const sourceUrl = normalizeUrl(j?.url || '');
    const title = String(j?.title || '').trim();
    const org = String(j?.company_name || 'Employer').trim();
    const desc = stripHtml(j?.description);
    const blob = `${title} ${org} ${desc}`;
    if (!sourceUrl || isBlockedUrl(sourceUrl) || isNoisyOrScam(blob) || !matchesTargetNiche(blob)) continue;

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
    const sourceUrl = normalizeUrl(j?.url || '');
    const title = String(j?.title || '').trim();
    const desc = stripHtml(j?.description);
    const blob = `${title} ${j?.category || ''} ${desc}`;
    if (!sourceUrl || isBlockedUrl(sourceUrl) || isNoisyOrScam(blob) || !matchesTargetNiche(blob)) continue;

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
    const sourceUrl = normalizeUrl(j?.url || (j?.slug ? `https://remoteok.com/l/${j.slug}` : ''));
    const title = String(j?.position || '').trim();
    const desc = stripHtml(j?.description);
    const tags = Array.isArray(j?.tags) ? j.tags.join(' ') : '';
    const blob = `${title} ${tags} ${desc}`;
    if (!sourceUrl || isBlockedUrl(sourceUrl) || isNoisyOrScam(blob) || !matchesTargetNiche(blob)) continue;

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
    const link = normalizeUrl(stripHtml(extractXmlTag(rawItem, 'link')));
    const region = stripHtml(extractXmlTag(rawItem, 'region')) || 'Global / Remote';
    const desc = stripHtml(extractXmlTag(rawItem, 'description'));
    const blob = `${rawTitle} ${desc}`;
    if (!link || isBlockedUrl(link) || isNoisyOrScam(blob) || !matchesTargetNiche(blob)) continue;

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
    const sourceUrl = normalizeUrl(j?.url || '');
    const title = String(j?.title || '').trim();
    const desc = stripHtml(j?.description);
    const blob = `${title} ${j?.category_name || ''} ${desc}`;
    if (!sourceUrl || isBlockedUrl(sourceUrl) || isNoisyOrScam(blob) || !matchesTargetNiche(blob)) continue;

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

  for (const q of REDDIT_DEMAND_SEARCH_QUERIES) {
    const searchRss = await safeFetchText(
      `https://www.reddit.com/search.rss?q=${encodeURIComponent(q)}&sort=new&t=week&limit=20`
    );
    if (!searchRss.ok) continue;

    const entries = searchRss.text.match(/<entry>[\s\S]*?<\/entry>/gi) || [];
    rawCount += entries.length;

    for (const entry of entries) {
      const title = stripHtml(extractXmlTag(entry, 'title'));
      const content = stripHtml(extractXmlTag(entry, 'content'));
      const authorName = stripHtml(extractXmlTag(extractXmlTag(entry, 'author'), 'name')) || 'Reddit User';
      const link = entry.match(/<link[^>]+href="([^"]+)"/i)?.[1]?.trim() || '';

      candidates.push({
        sourceName: 'Reddit (Search)',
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
    mode: 'public-rss-json',
    error: errors.length === TARGET_DEMAND_SUBREDDITS.length && candidates.length === 0 ? errors[0] : undefined,
  };
}

async function fetchFreelancerDemandCandidates() {
  const candidates = [];
  const errors = [];
  let rawCount = 0;

  for (const feed of FREELANCER_DEMAND_RSS_FEEDS) {
    const res = await safeFetchText(feed.url);
    if (!res.ok) {
      errors.push(`${feed.name}: ${res.error}`);
      continue;
    }

    const items = res.text.match(/<item>[\s\S]*?<\/item>/gi) || [];
    rawCount += items.length;

    for (const item of items) {
      const title = stripHtml(extractXmlTag(item, 'title'));
      const link = stripHtml(extractXmlTag(item, 'link'));
      const desc = stripHtml(extractXmlTag(item, 'description'));
      if (!link) continue;

      candidates.push({
        sourceName: feed.name,
        sourceUrl: link,
        titleOrText: `${title} ${desc}`.trim(),
        authorOrRequester: 'Freelancer Client',
        location: 'Global / Remote',
        contactHint: link,
        skipRequestPhraseCheck: true,
      });
    }
  }

  return {
    candidates,
    rawCount,
    error: errors.length === FREELANCER_DEMAND_RSS_FEEDS.length ? errors[0] : undefined,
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

  const [redditRes, freelancerRes, alertsRes] = await Promise.all([
    fetchRedditDemandCandidates(),
    fetchFreelancerDemandCandidates(),
    allAlertUrls.length > 0
      ? fetchGoogleAlertsRssCandidates(allAlertUrls)
      : Promise.resolve({ candidates: [], rawCount: 0, errors: [] }),
  ]);

  const allCandidates = [
    ...externalCandidates,
    ...redditRes.candidates,
    ...freelancerRes.candidates,
    ...alertsRes.candidates,
  ];
  const leads = [];

  for (const item of allCandidates) {
    const cleanText = stripHtml(item.titleOrText);
    const sourceUrl = normalizeUrl(item.sourceUrl || '');
    if (!sourceUrl || isBlockedUrl(sourceUrl) || isNoisyOrScam(cleanText)) continue;
    if (!matchesTargetNiche(cleanText)) continue;
    if (!item.skipRequestPhraseCheck && !hasExplicitRequestIntent(cleanText)) continue;

    const srcName = item.sourceName || 'Community Request Feed';
    const platform = srcName.startsWith('Reddit')
      ? 'Reddit'
      : srcName.startsWith('Freelancer')
      ? 'Freelancer'
      : 'Web';

    leads.push(
      buildLeadRow({
        lead_type: 'Demand',
        source: srcName,
        platform,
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
      keptCount: leads.filter((l) => l.platform === 'Reddit' || l.platform === 'Web' && l.source !== 'Google Alerts RSS').length,
      insertedCount: 0,
      duplicateCount: 0,
      error: redditRes.error,
    },
    {
      source: 'Freelancer RSS (Niche Projects)',
      leadType: 'Demand',
      rawCount: freelancerRes.rawCount,
      keptCount: leads.filter((l) => l.platform === 'Freelancer').length,
      insertedCount: 0,
      duplicateCount: 0,
      error: freelancerRes.error,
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
    const sourceUrl = normalizeUrl(art?.url || '');
    const user = art?.user || {};
    const creatorName = String(user?.name || user?.username || 'Educator / Creator').trim();
    const tagsStr = Array.isArray(art?.tag_list) ? art.tag_list.join(' ') : '';
    const desc = stripHtml(art?.description);
    const title = String(art?.title || '').trim();
    const blob = `${title} ${desc} ${tagsStr} ${creatorName}`;
    if (!sourceUrl || isBlockedUrl(sourceUrl) || isNoisyOrScam(blob) || !matchesTargetNiche(blob)) continue;

    const personalSite =
      typeof user?.website_url === 'string' &&
      user.website_url.trim().startsWith('http') &&
      !isBlockedUrl(user.website_url)
        ? normalizeUrl(user.website_url)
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
    const link = normalizeUrl(
      isAtom
        ? block.match(/<link[^>]+href="([^"]+)"/i)?.[1]?.trim() || ''
        : stripHtml(extractXmlTag(block, 'link'))
    );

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
    if (!link || isBlockedUrl(link) || isNoisyOrScam(blob) || !matchesTargetNiche(blob)) continue;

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
    const url = normalizeUrl(hit?.url || (hit?.objectID ? `https://news.ycombinator.com/item?id=${hit.objectID}` : ''));
    const author = String(hit?.author || 'Builder').trim();
    const blob = `${title} ${author}`;
    if (!url || isBlockedUrl(url) || isNoisyOrScam(blob) || !matchesTargetNiche(blob)) continue;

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
      const link = normalizeUrl(item?.link || '');
      const title = stripHtml(item?.title);
      const snippet = stripHtml(item?.snippet);
      const blob = `${title} ${snippet}`;
      if (!link || isBlockedUrl(link) || isNoisyOrScam(blob) || !matchesTargetNiche(blob)) continue;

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

  if (lead.lead_type === 'Demand' && String(lead.source || '').startsWith('Freelancer')) {
    return diags.find((d) => d.leadType === 'Demand' && d.source.startsWith('Freelancer'));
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
