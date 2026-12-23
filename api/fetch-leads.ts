import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';

type LeadType = 'Demand' | 'Supply' | 'SaaS';
type NicheName =
  | 'Languages & Islamic Studies'
  | 'Sciences, Math & Humanities'
  | 'Digital, Creative & Admin';

interface LeadRecord {
  title: string;
  description: string;
  lead_type: LeadType;
  country: string;
  location: string;
  source: string;
  platform: string;
  source_url: string;
  contact_url: string;
  contact_email: string | null;
  contact_name: string;
  name: string;
  skill: string;
  skill_needed: string;
  category: NicheName;
  niche: NicheName;
  tags: string[];
  status: string;
  published_at: string;
}

const MAX_DEMAND_LEADS = 120;
const MAX_SUPPLY_LEADS = 80;
const MAX_SAAS_LEADS = 80;
const ROLLING_WINDOW_MS = 72 * 60 * 60 * 1000;

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '';
const SEARLO_API_KEY = process.env.SEARLO_API_KEY || '';
const WORQNOW_API_KEY = process.env.WORQNOW_API_KEY || '';

async function fetchWithTimeout(input: string, init: RequestInit = {}, ms = 5000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

const DEMAND_ALLOWED_PLATFORMS = [
  'reddit.com',
  'x.com',
  'twitter.com',
  'threads.net',
  'bsky.app',
  'facebook.com',
  'fb.com',
];

const STALE_SNIPPET_YEAR_REGEX =
  /\b(201\d|2020|2021|2022|2023|2024|2025)\b|\b\d+\s*(y|yr|yrs|year|years|mo|mos|month|months|w|wk|wks|week|weeks)\s*ago\b/i;

const BLOCKED_DOMAINS = [
  'quora.com', 'preply.com', 'wyzant.com', 'superprof.com', 'teacheron.com',
  'upwork.com', 'fiverr.com', 'linkedin.com', 'indeed.com', 'glassdoor.com',
  'freelancer.com', 'toptal.com', 'peopleperhour.com', 'guru.com', 'cambly.com', 'italki.com',
  'google.com', 'youtube.com', 'youtu.be', 'ziprecruiter.com', 'jobleads.com', 'seek.com', 'remotejobs.io',
  'wikipedia.org', 'medium.com', 'substack.com',
];

const BLOCKED_URL_PATH_REGEX =
  /(\/goto\?url=|\/jobs?(\/|$)|\/careers?(\/|$)|\/projects?(\/|$)|\/company\/|\/hire-|\/dictionary\/|\/translation\/)/i;

const CHATTER_NOISE_REGEX =
  /\b(article|articles|essay|analysis|opinion|thread|blog|newsletter|substack|book|books|favorite book|reading|self[- ]?help|psychology|evolutionary|empathy|reciprocity|deception|master'?s|phd|undergraduate|volunteering|research year|cv feedback|podcast|movie|song|starship|atmosphere)\b/i;

const MARRIAGE_NOISE_REGEX =
  /\b(wife|husband|spouse|marriage|matrimony|rishta|nikah|proposal|serious connection|long[- ]?term|relocating|open to relocating|m\s*\|\s*\d+|f\s*\|\s*\d+|\b\d{2}\s*[mf]\b|looking for a (bride|groom|partner|man|woman))\b/i;

const TEACHER_GROUP_NOISE_REGEX =
  /\b(teachers?\s+(group|community|network|forum)|fellow teachers|for teachers|academy|institute|reserve your spot|admissions? open)\b/i;

const ADS_SCAM_NOISE_REGEX =
  /\b(crypto|forex|casino|betting|poker|onlyfans|justfor\.fans|fansly|adult|gaming|esports|fitness|gym|devops|kubernetes|web3|passive income|make money fast|telegram group|whatsapp group|sponsored|advertisement|promo code|discount code|giveaway|scam|pricing calculator|caffeine studio|two months of)\b/i;

const ADULT_LABEL_REGEX = /\b(porn|sexual|nsfw|nudity|adult|gore|xxx)\b/i;

const EXPLICIT_ADULT_TEXT_REGEX =
  /\b(masturbat\w*|nipple\w*|penis|sperm|handjob|blowjob|cum|sub\s+daddy|hookup|escort|cam\s*show|xxx|nsfw|onlyfans|justfor\.fans|fansly|erotic)\b/i;

const NEGATION_AND_OPINION_NOISE_REGEX =
  /\b(don'?t|do not|didn'?t|never|doesn'?t|no longer|won'?t)\s+(need|want|require|hire)\s+(a|an|any)?\s*(developer|designer|tutor|teacher|writer|freelancer|coach|va)\b|\b(need a\s+\w+\s+like\s+(her|him|them)|on mattel|turns? that sheet into)\b/i;

const SELLER_SPAM_REGEX =
  /(\[for hire\]|\[offer\]|\bfor hire\b|\bopen to work\b|\bavailable here\b|\bavailable now\b|\bavailable for (hire|work|projects|gigs|clients)\b|\blooking for (students|clients|work|a job|job|projects|gigs)\b|\bi am a (tutor|teacher|freelancer|writer|designer|developer|va|coach|translator|editor)\b|\bdm me for (classes|details|services|rates|prices)\b|\bwhatsapp me\b|\bhire me\b|\blooking for a reliable\b.*\bavailable\b)/i;

const STRICT_BUYER_INTENT_REGEX =
  /\b(looking for a|need a|need an|searching for a|want to hire|trying to find a|looking to hire|hiring|in need of a|willing to pay|my budget|\[task\]|\[hiring\])\b/i;

const BUYER_SERVICE_ANCHOR_REGEX =
  /\b(tutor|teacher|coach|writer|copywriter|designer|developer|editor|translator|interpreter|va|virtual assistant|classes|lessons|session|freelancer|agency|seo|shopify|wordpress|react|canva|quran|tajweed|tafseer|arabic|math|physics|chemistry|biology|english|urdu|french|spanish|german|turkish|chinese|economics|accounting|law)\b/i;

const SAAS_PROVIDER_INTENT_REGEX =
  /(\[for hire\]|\[offer\]|\bfor hire\b|\bopen to work\b|\bopen slots?\b|\baccepting (new )?(students|clients|commissions|bookings)\b|\bavailable for (hire|work|clients|students|projects|gigs)\b|\blooking for (students|clients|new clients|work|projects|gigs)\b|\bi (am a|teach|tutor|offer|design|build|write|coach)\b|\b(online|private|1-on-1|freelance)\s+(classes|lessons|tutoring|services|coaching)\b|\bdm (me )?(for|to book)\b|\bbook a (free )?(trial|call|session)\b)/i;

function isBareFacebookGroup(url: string): boolean {
  const lower = (url || '').toLowerCase();
  return (
    (lower.includes('facebook.com/groups/') || lower.includes('fb.com/groups/')) &&
    !lower.includes('/posts/') &&
    !lower.includes('/permalink/')
  );
}

function isDirectSocialPostUrl(url: string): boolean {
  const lower = (url || '').toLowerCase();
  if (lower.includes('facebook.com') || lower.includes('fb.com')) {
    return !isBareFacebookGroup(lower) && (lower.includes('/posts/') || lower.includes('/permalink/'));
  }
  if (lower.includes('reddit.com')) return lower.includes('/comments/');
  if (lower.includes('x.com') || lower.includes('twitter.com')) return lower.includes('/status/');
  if (lower.includes('threads.net')) return lower.includes('/post/');
  if (lower.includes('bsky.app')) return lower.includes('/post/');
  return false;
}

function isBlockedDemandUrl(url: string): boolean {
  const lower = (url || '').toLowerCase();
  return (
    isBareFacebookGroup(lower) ||
    BLOCKED_DOMAINS.some((d) => lower.includes(d)) ||
    BLOCKED_URL_PATH_REGEX.test(lower)
  );
}

function hasAnyNoise(text: string, meta = ''): boolean {
  const lower = text.toLowerCase();
  const metaLower = meta.toLowerCase();
  return (
    ADS_SCAM_NOISE_REGEX.test(lower) ||
    ADS_SCAM_NOISE_REGEX.test(metaLower) ||
    EXPLICIT_ADULT_TEXT_REGEX.test(lower) ||
    EXPLICIT_ADULT_TEXT_REGEX.test(metaLower) ||
    ADULT_LABEL_REGEX.test(metaLower) ||
    MARRIAGE_NOISE_REGEX.test(lower) ||
    CHATTER_NOISE_REGEX.test(lower) ||
    NEGATION_AND_OPINION_NOISE_REGEX.test(lower)
  );
}

function classifyNicheAndSkill(text: string): { niche: NicheName; skill: string; tags: string[] } | null {
  const lower = text.toLowerCase();
  if (ADS_SCAM_NOISE_REGEX.test(lower) || EXPLICIT_ADULT_TEXT_REGEX.test(lower)) return null;

  if (/\b(quran|tajweed|tafseer|hifz|hadith|islamiyat|islamic|sharia|fiqh|arabic)\b/.test(lower)) {
    const skill =
      /\btajweed\b/.test(lower) ? 'Tajweed' :
      /\btafseer\b/.test(lower) ? 'Tafseer' :
      /\bhadith\b/.test(lower) ? 'Hadith' :
      /\b(quran|hifz)\b/.test(lower) ? 'Quran' :
      /\bsharia\b/.test(lower) ? 'Sharia and Law' :
      /\bislamic\b/.test(lower) ? 'Islamic Sciences' : 'Arabic';
    return { niche: 'Languages & Islamic Studies', skill, tags: ['islamic-sciences', skill.toLowerCase()] };
  }

  if (/\b(english|esl|ielts|french|spanish|german|turkish|chinese|urdu|pashto|punjabi|translator|translation)\b/.test(lower)) {
    const skill =
      /\burdu\b/.test(lower) ? 'Urdu' :
      /\bfrench\b/.test(lower) ? 'French' :
      /\bspanish\b/.test(lower) ? 'Spanish' :
      /\bgerman\b/.test(lower) ? 'German' :
      /\bturkish\b/.test(lower) ? 'Turkish' :
      /\bchinese\b/.test(lower) ? 'Chinese' : 'English';
    return { niche: 'Languages & Islamic Studies', skill, tags: ['spoken-languages', skill.toLowerCase()] };
  }

  if (/\b(math|algebra|calculus|geometry|physics|chemistry|biology|statistics|economics|accounting|law|sociology|history|computer science|finance)\b/.test(lower)) {
    const skill =
      /\balgebra\b/.test(lower) ? 'Algebra' :
      /\bcalculus\b/.test(lower) ? 'Calculus' :
      /\bgeometry\b/.test(lower) ? 'Geometry' :
      /\bphysics\b/.test(lower) ? 'Physics' :
      /\bchemistry\b/.test(lower) ? 'Chemistry' :
      /\bbiology\b/.test(lower) ? 'Biology' :
      /\bcomputer science\b/.test(lower) ? 'Computer Science' :
      /\beconomics\b/.test(lower) ? 'Economics' :
      /\baccounting\b/.test(lower) ? 'Accounting' :
      /\blaw\b/.test(lower) ? 'Law' : 'Math';
    return { niche: 'Sciences, Math & Humanities', skill, tags: ['academics', skill.toLowerCase().replace(/\s+/g, '-')] };
  }

  const hasSafeCoach = /\b(career coach|life coach|business coach|writing coach|math coach|study coach|language coach)\b/.test(lower);
  if (
    hasSafeCoach ||
    /\b(ai|automation|prompt|chatgpt|canva|graphic design|react|seo|shopify|ui\/ux|web dev|wordpress|copywriting|content writing|virtual assistant|customer support|email marketing|lead generation|project management|social media|marketing|sales|developer|designer|writer|editor|tutor|teacher|instructor|freelancer)\b/.test(lower)
  ) {
    const skill =
      /\bshopify\b/.test(lower) ? 'Shopify' :
      /\bwordpress\b/.test(lower) ? 'WordPress' :
      /\breact\b/.test(lower) ? 'React' :
      /\bseo\b/.test(lower) ? 'SEO' :
      /\bui\/ux\b/.test(lower) ? 'UI/UX Design' :
      /\bcanva\b/.test(lower) ? 'Canva Design' :
      /\bgraphic design\b/.test(lower) ? 'Graphic Design' :
      /\bcopywriting\b/.test(lower) ? 'Copywriting' :
      /\bcontent writing\b/.test(lower) ? 'Content Writing' :
      /\bvirtual assistant\b/.test(lower) ? 'Virtual Assistant' :
      hasSafeCoach ? 'Career Coach' :
      /\b(tutor|teacher|instructor)\b/.test(lower) ? 'Online Tutoring' : 'Web Development';
    return { niche: 'Digital, Creative & Admin', skill, tags: ['digital-skills', skill.toLowerCase().replace(/[^a-z0-9]+/g, '-')] };
  }

  return null;
}

function inferCountry(text: string): string {
  const lower = text.toLowerCase();
  if (/\b(usa|united states|new york|california|texas|florida)\b/.test(lower)) return 'United States';
  if (/\b(canada|toronto|vancouver)\b/.test(lower)) return 'Canada';
  if (/\b(uk|united kingdom|london|manchester)\b/.test(lower)) return 'United Kingdom';
  if (/\b(uae|dubai|abu dhabi|sharjah)\b/.test(lower)) return 'United Arab Emirates';
  if (/\b(qatar|doha)\b/.test(lower)) return 'Qatar';
  if (/\b(saudi|riyadh|jeddah)\b/.test(lower)) return 'Saudi Arabia';
  if (/\b(kuwait|oman|bahrain)\b/.test(lower)) return 'United Arab Emirates';
  if (/\b(australia|sydney|melbourne)\b/.test(lower)) return 'Australia';
  if (/\b(germany|berlin|munich)\b/.test(lower)) return 'Germany';
  if (/\b(france|paris)\b/.test(lower)) return 'France';
  if (/\b(sweden|norway|denmark|finland)\b/.test(lower)) return 'Sweden';
  if (/\b(pakistan|lahore|karachi|islamabad|rawalpindi)\b/.test(lower)) return 'Pakistan';
  if (/\b(india|delhi|mumbai|bangalore)\b/.test(lower)) return 'India';
  if (/\b(bangladesh|dhaka)\b/.test(lower)) return 'Bangladesh';
  if (/\b(europe|eu)\b/.test(lower)) return 'Europe';
  return 'Global / Remote';
}

function parseRelativeOrAbsoluteDate(raw: string | undefined | null, nowMs: number): Date | null {
  if (!raw || typeof raw !== 'string') return null;
  const direct = Date.parse(raw.trim());
  if (!Number.isNaN(direct)) return new Date(direct);
  const m = raw.trim().match(/(\d+)\s*(minute|min|hour|hr|day)s?\s*ago/i);
  if (!m) return null;
  const qty = Number(m[1]);
  const u = m[2].toLowerCase();
  const mult = u.startsWith('min') ? 60_000 : u.startsWith('h') ? 3_600_000 : 86_400_000;
  return new Date(nowMs - qty * mult);
}

function isFreshWithinWindow(date: Date | null, nowMs: number, strictFreshness: boolean): boolean {
  if (!date) return !strictFreshness;
  const cutoffMs = nowMs - ROLLING_WINDOW_MS;
  return date.getTime() >= cutoffMs && date.getTime() <= nowMs + 60 * 60 * 1000;
}

function extractEmail(text: string): string | null {
  const match = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return match ? match[0].toLowerCase() : null;
}

function safeDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'web';
  }
}
const DEMAND_QUERIES = [
  { label: 'Reddit Tutoring', query: 'site:reddit.com/r/tutoring ("looking for a tutor" OR "need a tutor" OR "hiring") -"[For Hire]" -"offering" -"book" -"article" -"marriage" -"wife"' },
  { label: 'Reddit ForHire', query: 'site:reddit.com/r/forhire "[Hiring]" -"[For Hire]" -"article" -"book" -"marriage"' },
  { label: 'Reddit DesignJobs', query: 'site:reddit.com/r/DesignJobs "[Hiring]" -"[For Hire]" -"article"' },
  { label: 'Reddit SlaveLabour', query: 'site:reddit.com/r/slavelabour "[Task]" -"[Offer]" -"article"' },
  { label: 'X Buyer Requests', query: 'site:x.com ("looking for a tutor" OR "need a developer" OR "need a designer" OR "hiring a VA") -"for hire" -"book" -"article" -"psychology" -"marriage" -"available"' },
  { label: 'Threads Buyer Requests', query: 'site:threads.net ("looking for a tutor" OR "need a freelancer" OR "hiring") -"for hire" -"book" -"article" -"marriage"' },
  { label: 'Quran & Arabic Buyers', query: '(site:reddit.com OR site:x.com OR site:threads.net) ("looking for a" OR "need a") ("Quran tutor" OR "Tajweed" OR "Arabic tutor") -"academy" -"free trial" -"book" -"marriage" -"wife" -"husband" -"nikah" -"rishta" -"matrimony"' },
  { label: 'FB Direct Posts Only', query: 'site:facebook.com/groups/*/posts ("looking for" OR "need a") ("tutor" OR "teacher" OR "designer" OR "writer") -"academy" -"trial" -"marriage" -"rishta"' },
];

async function fetchDemandLeads(strictFreshness: boolean, nicheFilter: string, countryFilter: string, warnings: string[]) {
  const nowMs = Date.now();
  const cutoffMs = nowMs - ROLLING_WINDOW_MS;
  const afterDate = new Date(cutoffMs).toISOString().slice(0, 10);
  const leads: LeadRecord[] = [];
  const seenUrls = new Set<string>();
  const sourceCounts: Record<string, number> = {};
  const droppedByReason: Record<string, number> = {
    blocked_or_spam: 0,
    not_direct_post: 0,
    noise_or_marriage: 0,
    no_buyer_intent: 0,
    niche_or_country: 0,
    stale_post: 0,
  };

  if (!SEARLO_API_KEY) {
    warnings.push('SEARLO_API_KEY is missing.');
    return { leads, sourceCounts, droppedByReason, rollingCutoffIso: new Date(cutoffMs).toISOString() };
  }

  for (const item of DEMAND_QUERIES) {
    if (leads.length >= MAX_DEMAND_LEADS) break;
    try {
      const url = new URL('https://api.searlo.tech/api/v1/search/web');
      url.searchParams.set('q', `${item.query} after:${afterDate}`);
      url.searchParams.set('num', '15');
      const res = await fetchWithTimeout(
        url.toString(),
        { headers: { 'x-api-key': SEARLO_API_KEY, Authorization: `Bearer ${SEARLO_API_KEY}` } },
        4500
      );
      if (!res.ok) {
        warnings.push(`Searlo HTTP ${res.status} [${item.label}]`);
        continue;
      }
      const data = await res.json();
      const hits: any[] = data?.organic || data?.results || data?.data?.results || data?.items || [];

      for (const hit of hits) {
        if (leads.length >= MAX_DEMAND_LEADS) break;
        const link = String(hit.link || hit.url || '').trim();
        if (!link || seenUrls.has(link)) continue;
        seenUrls.add(link);

        const platform = safeDomain(link);
        if (!DEMAND_ALLOWED_PLATFORMS.some((d) => platform.includes(d)) || isBlockedDemandUrl(link)) {
          droppedByReason.blocked_or_spam += 1;
          continue;
        }
        if (!isDirectSocialPostUrl(link)) {
          droppedByReason.not_direct_post += 1;
          continue;
        }

        const title = String(hit.title || '').trim();
        const snippet = String(hit.snippet || hit.description || hit.content || '').trim();
        const combined = `${title} ${snippet}`.trim();
        if (!combined) continue;

        if (STALE_SNIPPET_YEAR_REGEX.test(combined)) {
          droppedByReason.stale_post += 1;
          continue;
        }
        if (SELLER_SPAM_REGEX.test(combined)) {
          droppedByReason.blocked_or_spam += 1;
          continue;
        }
        if (hasAnyNoise(combined, link) || TEACHER_GROUP_NOISE_REGEX.test(combined)) {
          droppedByReason.noise_or_marriage += 1;
          continue;
        }
        if (!STRICT_BUYER_INTENT_REGEX.test(combined) || !BUYER_SERVICE_ANCHOR_REGEX.test(combined)) {
          droppedByReason.no_buyer_intent += 1;
          continue;
        }

        const classified = classifyNicheAndSkill(combined);
        if (!classified || (nicheFilter && classified.niche.toLowerCase() !== nicheFilter.toLowerCase())) {
          droppedByReason.niche_or_country += 1;
          continue;
        }

        const country = inferCountry(combined);
        if (countryFilter && country !== 'Global / Remote' && country.toLowerCase() !== countryFilter.toLowerCase()) {
          droppedByReason.niche_or_country += 1;
          continue;
        }

        const parsedDate = parseRelativeOrAbsoluteDate(hit.date || hit.published_at || null, nowMs);
        if (strictFreshness && parsedDate && parsedDate.getTime() < cutoffMs) {
          droppedByReason.stale_post += 1;
          continue;
        }

        const sourceLabel = platform.includes('reddit.com')
          ? 'Reddit (Searlo)'
          : platform.includes('x.com') || platform.includes('twitter.com')
          ? 'X (Searlo)'
          : platform.includes('threads.net')
          ? 'Threads (Searlo)'
          : platform.includes('bsky.app')
          ? 'Bluesky (Searlo)'
          : 'Facebook (Searlo)';

        sourceCounts[sourceLabel] = (sourceCounts[sourceLabel] || 0) + 1;
        leads.push({
          title: title.slice(0, 180) || `${classified.skill} buyer request`,
          description: snippet.slice(0, 500),
          lead_type: 'Demand',
          country,
          location: country,
          source: sourceLabel,
          platform,
          source_url: link,
          contact_url: link,
          contact_email: extractEmail(combined),
          contact_name: sourceLabel,
          name: sourceLabel,
          skill: classified.skill,
          skill_needed: classified.skill,
          category: classified.niche,
          niche: classified.niche,
          tags: [...classified.tags, 'demand', 'buyer'],
          status: 'New',
          published_at: (parsedDate || new Date(nowMs)).toISOString(),
        });
      }
    } catch (err: any) {
      warnings.push(`Searlo error [${item.label}]: ${err?.message || 'timeout'}`);
    }
  }

  return { leads, sourceCounts, droppedByReason, rollingCutoffIso: new Date(cutoffMs).toISOString() };
}
function parseRssItems(xml: string) {
  const strip = (v: string) => v.replace(/^<!\[CDATA\[|\]\]>$/g, '').replace(/<[^>]+>/g, ' ').trim();
  return (xml.match(/<item\b[\s\S]*?<\/item>/gi) || [])
    .map((b) => ({
      title: strip(b.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || ''),
      link: strip(b.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] || ''),
      description: strip(b.match(/<description[^>]*>([\s\S]*?)<\/description>/i)?.[1] || ''),
      pubDate: strip(b.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1] || ''),
    }))
    .filter((i) => i.title && i.link);
}

async function fetchSupplyLeads(
  strictFreshness: boolean,
  nicheFilter: string,
  countryFilter: string,
  warnings: string[]
): Promise<LeadRecord[]> {
  const leads: LeadRecord[] = [];
  const seenUrls = new Set<string>();
  const nowMs = Date.now();

  const pushJob = (j: {
    title: string;
    description: string;
    url: string;
    company: string;
    geo: string;
    source: string;
    platform: string;
    publishedAt?: string;
  }) => {
    if (leads.length >= MAX_SUPPLY_LEADS) return;
    const link = (j.url || '').trim();
    if (!link || seenUrls.has(link)) return;
    const combined = `${j.title} ${j.company} ${j.geo} ${j.description}`.trim();
    if (!combined || hasAnyNoise(combined, link)) return;

    const parsedDate = parseRelativeOrAbsoluteDate(j.publishedAt || null, nowMs);
    if (!isFreshWithinWindow(parsedDate, nowMs, strictFreshness)) return;

    const classified = classifyNicheAndSkill(combined);
    if (!classified || (nicheFilter && classified.niche.toLowerCase() !== nicheFilter.toLowerCase())) return;

    const country = inferCountry(`${j.geo} ${combined}`);
    if (countryFilter && country !== 'Global / Remote' && country.toLowerCase() !== countryFilter.toLowerCase()) return;

    seenUrls.add(link);
    leads.push({
      title: (j.title || `${classified.skill} opening`).slice(0, 180),
      description: (j.description || `${j.company} institutional role`).slice(0, 500),
      lead_type: 'Supply',
      country,
      location: j.geo || country,
      source: j.source,
      platform: j.platform,
      source_url: link,
      contact_url: link,
      contact_email: extractEmail(combined),
      contact_name: j.company || j.source,
      name: j.company || j.source,
      skill: classified.skill,
      skill_needed: classified.skill,
      category: classified.niche,
      niche: classified.niche,
      tags: [...classified.tags, 'supply'],
      status: 'New',
      published_at: (parsedDate || new Date(nowMs)).toISOString(),
    });
  };

  try {
    const r = await fetchWithTimeout('https://himalayas.app/jobs/api?limit=60', {}, 5000);
    if (r.ok) {
      const d = await r.json();
      for (const j of Array.isArray(d?.jobs) ? d.jobs : []) {
        pushJob({
          title: String(j.title || ''),
          description: String(j.excerpt || j.description || '').replace(/<[^>]+>/g, ' '),
          url: String(j.applicationLink || j.guid || j.url || ''),
          company: String(j.companyName || 'Himalayas'),
          geo: Array.isArray(j.locationRestrictions) ? j.locationRestrictions.join(', ') : 'Remote',
          source: 'Himalayas',
          platform: 'himalayas.app',
          publishedAt: j.pubDate || j.createdAt || undefined,
        });
      }
    } else warnings.push(`Himalayas HTTP ${r.status}`);
  } catch (e: any) {
    warnings.push(`Himalayas error: ${e?.message || 'timeout'}`);
  }

  try {
    const r = await fetchWithTimeout('https://jobicy.com/api/v2/remote-jobs?count=60', {}, 5000);
    if (r.ok) {
      const d = await r.json();
      for (const j of Array.isArray(d?.jobs) ? d.jobs : []) {
        pushJob({
          title: String(j.jobTitle || ''),
          description: String(j.jobExcerpt || j.jobDescription || '').replace(/<[^>]+>/g, ' '),
          url: String(j.url || ''),
          company: String(j.companyName || 'Jobicy'),
          geo: Array.isArray(j.jobGeo) ? j.jobGeo.join(', ') : String(j.jobGeo || 'Remote'),
          source: 'Jobicy',
          platform: 'jobicy.com',
          publishedAt: j.pubDate || undefined,
        });
      }
    } else warnings.push(`Jobicy HTTP ${r.status}`);
  } catch (e: any) {
    warnings.push(`Jobicy error: ${e?.message || 'timeout'}`);
  }

  try {
    const r = await fetchWithTimeout('https://remotefirstjobs.com/rss/jobs.rss', {}, 5000);
    if (r.ok) {
      for (const item of parseRssItems(await r.text())) {
        pushJob({
          title: item.title,
          description: item.description,
          url: item.link,
          company: 'RemoteFirstJobs',
          geo: 'Remote',
          source: 'RemoteFirstJobs',
          platform: 'remotefirstjobs.com',
          publishedAt: item.pubDate || undefined,
        });
      }
    } else warnings.push(`RemoteFirstJobs HTTP ${r.status}`);
  } catch (e: any) {
    warnings.push(`RemoteFirstJobs error: ${e?.message || 'timeout'}`);
  }

  if (WORQNOW_API_KEY) {
    for (const q of ['online tutor', 'english teacher', 'quran teacher', 'virtual assistant', 'math teacher', 'school teacher']) {
      try {
        const u = new URL('https://api.worqnow.ai/api/v1/search');
        u.searchParams.set('query', q);
        u.searchParams.set('remote_jobs_only', 'true');
        const r = await fetchWithTimeout(
          u.toString(),
          { headers: { Authorization: `Bearer ${WORQNOW_API_KEY}`, 'Content-Type': 'application/json' } },
          4500
        );
        if (!r.ok) {
          warnings.push(`WorqNow HTTP ${r.status} [${q}]`);
          continue;
        }
        const d = await r.json();
        const jobs = Array.isArray(d) ? d : d?.data || d?.jobs || d?.results || [];
        for (const j of jobs) {
          pushJob({
            title: String(j.job_title || j.title || ''),
            description: String(j.job_description || j.description || '').replace(/<[^>]+>/g, ' '),
            url: String(j.job_apply_link || j.apply_link || j.url || ''),
            company: String(j.job_publisher || j.company || 'WorqNow'),
            geo: String(j.job_country || j.location || 'Remote'),
            source: 'WorqNow',
            platform: 'worqnow.ai',
            publishedAt: j.job_posted_at_datetime_utc || j.posted_at || undefined,
          });
        }
      } catch (e: any) {
        warnings.push(`WorqNow error [${q}]: ${e?.message || 'timeout'}`);
      }
    }
  } else {
    warnings.push('WORQNOW_API_KEY missing at runtime.');
  }

  return leads;
}

function collectBlueskyLabelValues(raw: any): string {
  const labels = [
    ...(Array.isArray(raw?.labels) ? raw.labels : []),
    ...(Array.isArray(raw?.post?.labels) ? raw.post.labels : []),
    ...(Array.isArray(raw?.author?.labels) ? raw.author.labels : []),
    ...(Array.isArray(raw?.post?.author?.labels) ? raw.post.author.labels : []),
  ];
  return labels
    .map((l: any) => (typeof l === 'string' ? l : String(l?.val || l?.label || '')))
    .join(' ');
}

async function fetchSaasLeads(
  strictFreshness: boolean,
  nicheFilter: string,
  countryFilter: string,
  warnings: string[]
): Promise<LeadRecord[]> {
  const leads: LeadRecord[] = [];
  const seenUrls = new Set<string>();
  const nowMs = Date.now();

  const pushProviderPost = (p: any) => {
    if (leads.length >= MAX_SAAS_LEADS) return;
    const uri = String(p?.uri || p?.post?.uri || '');
    const text = String(p?.record?.text || p?.post?.record?.text || '').trim();
    const author = p?.author || p?.post?.author || {};
    const handle = String(author?.handle || 'bluesky.user');
    const displayName = String(author?.displayName || handle);
    const labelVals = collectBlueskyLabelValues(p);

    if (!uri || !text) return;
    if (hasAnyNoise(text, `${handle} ${displayName} ${labelVals} ${uri}`)) return;
    if (!SAAS_PROVIDER_INTENT_REGEX.test(text)) return;

    const rawDate = p?.record?.createdAt || p?.post?.record?.createdAt || p?.indexedAt || p?.post?.indexedAt || null;
    const parsedDate = parseRelativeOrAbsoluteDate(rawDate, nowMs);
    if (!isFreshWithinWindow(parsedDate, nowMs, strictFreshness)) return;

    const classified = classifyNicheAndSkill(`${text} ${displayName}`);
    if (!classified || (nicheFilter && classified.niche.toLowerCase() !== nicheFilter.toLowerCase())) return;

    const country = inferCountry(`${text} ${displayName}`);
    if (countryFilter && country !== 'Global / Remote' && country.toLowerCase() !== countryFilter.toLowerCase()) return;

    const rkey = uri.split('/').pop() || '';
    const webUrl = rkey ? `https://bsky.app/profile/${handle}/post/${rkey}` : `https://bsky.app/profile/${handle}`;
    if (seenUrls.has(webUrl)) return;
    seenUrls.add(webUrl);

    leads.push({
      title: text.slice(0, 180),
      description: text.slice(0, 500),
      lead_type: 'SaaS',
      country,
      location: country,
      source: 'Bluesky',
      platform: 'bsky.app',
      source_url: webUrl,
      contact_url: webUrl,
      contact_email: extractEmail(text),
      contact_name: displayName,
      name: displayName,
      skill: classified.skill,
      skill_needed: classified.skill,
      category: classified.niche,
      niche: classified.niche,
      tags: [...classified.tags, 'saas', 'provider'],
      status: 'New',
      published_at: (parsedDate || new Date(nowMs)).toISOString(),
    });
  };

  // Tier 1: Free Bluesky public searchPosts focused on teachers, tutors & freelancers
  let searchBlocked = false;
  for (const q of [
    'online teacher',
    'quran teacher',
    'english tutor',
    'math tutor',
    'freelance designer',
    'freelance writer',
    'accepting students',
    'for hire',
  ]) {
    if (leads.length >= MAX_SAAS_LEADS || searchBlocked) break;
    try {
      const u = new URL('https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts');
      u.searchParams.set('q', q);
      u.searchParams.set('limit', '25');
      u.searchParams.set('sort', 'latest');
      const r = await fetchWithTimeout(u.toString(), {}, 4500);
      if (r.status === 403 || r.status === 429) {
        searchBlocked = true;
        warnings.push(`Bluesky searchPosts ${r.status}; using free actor/feed fallback.`);
        break;
      }
      if (!r.ok) {
        warnings.push(`Bluesky searchPosts HTTP ${r.status} [${q}]`);
        continue;
      }
      const posts: any[] = (await r.json())?.posts || [];
      for (const p of posts) pushProviderPost(p);
    } catch (e: any) {
      warnings.push(`Bluesky searchPosts error [${q}]: ${e?.message || 'timeout'}`);
    }
  }

  // Tier 2: Free Bluesky searchActors + getAuthorFeed fallback (skips adult-labeled accounts)
  if (leads.length < 10) {
    const actorHandles = new Set<string>();
    for (const term of ['teacher', 'tutor', 'freelancer', 'designer', 'copywriter', 'developer']) {
      try {
        const u = new URL('https://public.api.bsky.app/xrpc/app.bsky.actor.searchActors');
        u.searchParams.set('q', term);
        u.searchParams.set('limit', '10');
        const r = await fetchWithTimeout(u.toString(), {}, 4000);
        if (!r.ok) continue;
        const actors: any[] = (await r.json())?.actors || [];
        for (const a of actors) {
          const handle = String(a?.handle || '');
          const labelVals = collectBlueskyLabelValues(a);
          if (!handle || hasAnyNoise(`${handle} ${a?.displayName || ''} ${a?.description || ''}`, labelVals)) {
            continue;
          }
          actorHandles.add(handle);
        }
      } catch {
        // ignore fallback actor search failure
      }
    }

    for (const handle of Array.from(actorHandles).slice(0, 18)) {
      if (leads.length >= MAX_SAAS_LEADS) break;
      try {
        const u = new URL('https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed');
        u.searchParams.set('actor', handle);
        u.searchParams.set('limit', '10');
        const r = await fetchWithTimeout(u.toString(), {}, 4000);
        if (!r.ok) continue;
        const feed: any[] = (await r.json())?.feed || [];
        for (const item of feed) pushProviderPost(item?.post);
      } catch {
        // ignore single-actor feed failure
      }
    }
  }

  return leads;
}
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body =
    typeof req.body === 'string'
      ? (() => {
          try {
            return JSON.parse(req.body);
          } catch {
            return {};
          }
        })()
      : req.body || {};

  const rawType = String(body.leadType || body.type || req.query?.leadType || 'ALL').toUpperCase();
  const nicheFilter = String(body.niche || req.query?.niche || '').trim();
  const countryFilter = String(body.country || req.query?.country || '').trim();
  const strictFreshness =
    body.strictFreshness !== false && String(req.query?.strictFreshness || 'true') !== 'false';

  const warnings: string[] = [];
  const runDemand = rawType === 'ALL' || rawType === 'DEMAND';
  const runSupply = rawType === 'ALL' || rawType === 'SUPPLY';
  const runSaas = rawType === 'ALL' || rawType === 'SAAS';

  const [demandRes, supplyLeads, saasLeads] = await Promise.all([
    runDemand
      ? fetchDemandLeads(strictFreshness, nicheFilter, countryFilter, warnings)
      : Promise.resolve({ leads: [] as LeadRecord[], sourceCounts: {}, droppedByReason: {}, rollingCutoffIso: '' }),
    runSupply ? fetchSupplyLeads(strictFreshness, nicheFilter, countryFilter, warnings) : Promise.resolve([] as LeadRecord[]),
    runSaas ? fetchSaasLeads(strictFreshness, nicheFilter, countryFilter, warnings) : Promise.resolve([] as LeadRecord[]),
  ]);

  const combined = [...demandRes.leads, ...supplyLeads, ...saasLeads];
  let upsertedCount = 0;

  if (SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY && combined.length > 0) {
    try {
      const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
      for (let i = 0; i < combined.length; i += 100) {
        const batch = combined.slice(i, i + 100);
        const { error } = await supabase.from('leads').upsert(batch, { onConflict: 'source_url', ignoreDuplicates: true });
        if (error) warnings.push(`Supabase upsert error: ${error.message}`);
        else upsertedCount += batch.length;
      }
    } catch (e: any) {
      warnings.push(`Supabase client error: ${e?.message || 'unknown'}`);
    }
  }

  return res.status(200).json({
    ok: true,
    demandCount: demandRes.leads.length,
    supplyCount: supplyLeads.length,
    saasCount: saasLeads.length,
    totalFetched: combined.length,
    upsertedCount,
    diagnostics: {
      demandSourceCounts: demandRes.sourceCounts,
      demandDroppedByReason: demandRes.droppedByReason,
      rollingCutoffIso: demandRes.rollingCutoffIso,
      warningsCount: warnings.length,
    },
    warnings,
    leads: combined,
  });
}
