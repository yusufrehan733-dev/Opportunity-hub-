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

const MAX_DEMAND_LEADS = 200;
const MAX_SUPPLY_LEADS = 100;
const MAX_SAAS_LEADS = 100;
const ROLLING_WINDOW_MS = 72 * 60 * 60 * 1000;

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '';
const SEARLO_API_KEY = process.env.SEARLO_API_KEY || '';
const BLOCKED_DOMAINS = [
  'quora.com', 'preply.com', 'wyzant.com', 'superprof.com', 'teacheron.com',
  'upwork.com', 'fiverr.com', 'linkedin.com', 'indeed.com', 'glassdoor.com',
  'freelancer.com', 'toptal.com', 'peopleperhour.com', 'guru.com', 'cambly.com', 'italki.com',
];

const SOUTH_ASIA_NOISE_REGEX =
  /\b(india|indian|rupees?|inr|pakistan|pakistani|pkr|lahore|karachi|islamabad|rawalpindi|bangladesh|dhaka|nepal|sri lanka)\b/i;

const SELLER_SPAM_REGEX =
  /\b(i am a tutor|i am a teacher|i offer tutoring|we are a tutoring agency|book a free trial|dm me for classes|register now|enroll now|our institute|our academy|whatsapp me for|hire me|available for hire|my portfolio)\b/i;

const BUYER_INTENT_REGEX =
  /\b(looking for( a| an)?|need( a| an)?|seeking( a| an)?|anyone recommend|can anyone recommend|recommend( a| an)?|anyone know( a| an)?|searching for( a| an)?|want to hire|trying to find( a| an)?|need help with|looking to hire|hiring( a| an)?)\b/i;

const OFF_NICHE_NOISE_REGEX =
  /\b(fitness|gym|puregym|magic: the gathering|mtg|vtuber|vroid|crypto|forex|onlyfans|adult|casino|betting|poker|gaming|world of warcraft|esports|software engineer|devops|kubernetes|rust developer|solidity|web3)\b/i;

function isBlockedUrl(url: string): boolean {
  const lower = (url || '').toLowerCase();
  return BLOCKED_DOMAINS.some((domain) => lower.includes(domain));
}

function classifyNicheAndSkill(text: string): { niche: NicheName; skill: string; tags: string[] } | null {
  const lower = text.toLowerCase();
  if (OFF_NICHE_NOISE_REGEX.test(lower)) return null;

  if (/\b(quran|quraan|tajweed|hifz|islamic studies|sharia|fiqh|arabic tutor|arabic teacher|arabic)\b/.test(lower)) {
    return {
      niche: 'Languages & Islamic Studies',
      skill: /\b(quran|quraan|tajweed|hifz)\b/.test(lower) ? 'Quran Tutor' : 'Arabic Tutor',
      tags: ['arabic', 'quran', 'islamic-studies', 'tutoring'],
    };
  }
  if (/\b(english tutor|esl|ielts|toefl|english teacher|language tutor|french tutor|spanish tutor|german tutor|interpreter|translator)\b/.test(lower)) {
    return { niche: 'Languages & Islamic Studies', skill: 'English & Language Tutor', tags: ['english', 'language', 'tutoring'] };
  }
  if (/\b(math|maths|algebra|calculus|geometry|statistics|physics|chemistry|biology|science tutor|gcse|a-level|a level|sat tutor|ap tutor|stem tutor|humanities tutor|history tutor|economics tutor|homework help)\b/.test(lower)) {
    let skill = 'STEM / Math Tutor';
    if (/\b(physics|chemistry|biology|science)\b/.test(lower)) skill = 'Science Tutor';
    else if (/\b(history|humanities|economics|literature)\b/.test(lower)) skill = 'Humanities Tutor';
    else if (/\b(math|maths|algebra|calculus|geometry|statistics)\b/.test(lower)) skill = 'Math Tutor';
    return { niche: 'Sciences, Math & Humanities', skill, tags: ['stem', 'math', 'science', 'tutoring'] };
  }
  if (/\b(copywriter|copywriting|freelance writer|content writer|blog writer|ghostwriter|proofreader|editor|video editor|graphic designer|designer|virtual assistant|executive assistant|social media manager|admin assistant|ui\/ux|web designer)\b/.test(lower)) {
    let skill = 'Freelance Writer';
    if (/\b(copywriter|copywriting)\b/.test(lower)) skill = 'Copywriter';
    else if (/\b(virtual assistant|executive assistant|admin assistant)\b/.test(lower)) skill = 'Virtual Assistant';
    else if (/\b(video editor)\b/.test(lower)) skill = 'Video Editor';
    else if (/\b(graphic designer|designer|ui\/ux|web designer)\b/.test(lower)) skill = 'Graphic Designer';
    else if (/\b(editor|proofreader)\b/.test(lower)) skill = 'Editor';
    return { niche: 'Digital, Creative & Admin', skill, tags: ['freelance', 'creative', 'admin', 'digital'] };
  }
  if (/\b(online tutor|private tutor|home tutor|academic coach|study coach|mentor)\b/.test(lower)) {
    return { niche: 'Languages & Islamic Studies', skill: 'Online Tutor', tags: ['tutoring', 'online-learning'] };
  }
  return null;
}

function inferCountry(text: string): string {
  const lower = text.toLowerCase();
  if (/\b(uk|united kingdom|london|manchester|birmingham|england|scotland|gcse|a-level)\b/.test(lower)) return 'United Kingdom';
  if (/\b(usa|united states|us only|new york|california|texas|florida|chicago|ap exam)\b/.test(lower)) return 'United States';
  if (/\b(canada|toronto|vancouver|ontario|alberta)\b/.test(lower)) return 'Canada';
  if (/\b(australia|sydney|melbourne|brisbane|perth)\b/.test(lower)) return 'Australia';
  if (/\b(uae|dubai|abu dhabi|saudi|riyadh|jeddah|qatar|doha|kuwait|oman)\b/.test(lower)) return 'Gulf / MENA';
  if (/\b(germany|france|netherlands|europe|sweden|spain|italy|eu)\b/.test(lower)) return 'Europe';
  return 'Global / Remote';
}

function parseRelativeOrAbsoluteDate(raw: string | undefined | null, nowMs: number): Date | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const direct = Date.parse(trimmed);
  if (!Number.isNaN(direct)) return new Date(direct);
  const relMatch = trimmed.match(/(\d+)\s*(minute|min|hour|hr|day)s?\s*ago/i);
  if (relMatch) {
    const qty = Number(relMatch[1]);
    const unit = relMatch[2].toLowerCase();
    const mult = unit.startsWith('min') ? 60_000 : unit.startsWith('h') ? 3_600_000 : 86_400_000;
    return new Date(nowMs - qty * mult);
  }
  return null;
}

function extractEmail(text: string): string | null {
  const match = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return match ? match[0].toLowerCase() : null;
}

function safeDomain(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'web'; }
}
const DEMAND_QUERIES: { label: string; query: string }[] = [
  { label: 'Quran & Arabic', query: '("looking for" OR "need a" OR "recommend a") ("Quran tutor" OR "Quran teacher" OR "Arabic tutor" OR "Tajweed") -site:quora.com -site:preply.com -site:upwork.com -site:fiverr.com' },
  { label: 'Islamic Studies & Sharia', query: '("looking for" OR "need a" OR "seeking") ("Islamic studies tutor" OR "Islamic teacher" OR "Arabic teacher") -site:quora.com -site:linkedin.com' },
  { label: 'English & ESL', query: '("looking for" OR "need a" OR "anyone recommend") ("English tutor" OR "ESL tutor" OR "IELTS tutor") -site:quora.com -site:preply.com -site:cambly.com' },
  { label: 'Reddit Languages & Tutoring', query: 'site:reddit.com ("looking for a tutor" OR "need a tutor" OR "recommend a tutor") (Arabic OR Quran OR English OR IELTS OR Spanish OR French)' },
  { label: 'Math & STEM Tutors', query: '("looking for" OR "need a" OR "anyone recommend") ("math tutor" OR "physics tutor" OR "chemistry tutor" OR "calculus tutor") -site:quora.com -site:wyzant.com -site:superprof.com' },
  { label: 'GCSE / AP / School Tutors', query: '("looking for" OR "need a") ("GCSE tutor" OR "A-level tutor" OR "AP tutor" OR "biology tutor" OR "history tutor") -site:quora.com -site:teacheron.com' },
  { label: 'Reddit STEM & School', query: 'site:reddit.com ("looking for a" OR "need a" OR "need help with") (math OR physics OR chemistry OR biology OR calculus OR GCSE) tutor' },
  { label: 'Writers & Copywriters', query: '("looking for" OR "need a" OR "hiring a") ("freelance writer" OR "copywriter" OR "content writer" OR "ghostwriter" OR "editor") -site:quora.com -site:upwork.com -site:fiverr.com -site:linkedin.com' },
  { label: 'Designers & Video Editors', query: '("looking for" OR "need a" OR "hiring a") ("graphic designer" OR "video editor" OR "web designer") -site:quora.com -site:upwork.com -site:fiverr.com -site:indeed.com' },
  { label: 'Virtual Assistants', query: '("looking for" OR "need a" OR "hiring a") ("virtual assistant" OR "executive assistant" OR "admin assistant") -site:quora.com -site:upwork.com -site:linkedin.com -site:indeed.com' },
];

async function fetchDemandLeads(strictFreshness: boolean, nicheFilter: string, countryFilter: string, warnings: string[]) {
  const nowMs = Date.now();
  const cutoffMs = nowMs - ROLLING_WINDOW_MS;
  const rollingCutoffIso = new Date(cutoffMs).toISOString();
  const droppedByReason: Record<string, number> = { stale_snippet: 0, missing_date: 0, outside_window: 0, blocked_or_spam: 0, niche_or_country: 0, low_buyer_intent: 0 };
  const sourceCounts: Record<string, number> = {};
  const leads: LeadRecord[] = [];
  const seenUrls = new Set<string>();
  let queriesExecuted = 0;
  let rawHitsCount = 0;

  if (!SEARLO_API_KEY) {
    warnings.push('SEARLO_API_KEY is missing in environment variables.');
    return { leads, queriesExecuted, rawHitsCount, droppedByReason, sourceCounts, rollingCutoffIso };
  }

  for (const item of DEMAND_QUERIES) {
    if (leads.length >= MAX_DEMAND_LEADS) break;
    queriesExecuted += 1;
    try {
      const url = new URL('https://api.searlo.dev/api/v1/search/web');
      url.searchParams.set('q', item.query);
      url.searchParams.set('limit', '20');
      url.searchParams.set('dateRestrict', 'd3');

      const res = await fetch(url.toString(), {
        headers: { 'x-api-key': SEARLO_API_KEY, Authorization: `Bearer ${SEARLO_API_KEY}` },
      });
      if (!res.ok) { warnings.push(`Searlo HTTP ${res.status} [${item.label}]`); continue; }

      const data = await res.json();
      const hits: any[] = data?.results || data?.organic || data?.data?.results || data?.items || [];
      rawHitsCount += hits.length;

      for (const hit of hits) {
        const link = String(hit.url || hit.link || '');
        if (!link || seenUrls.has(link)) continue;
        seenUrls.add(link);

        const title = String(hit.title || '').trim();
        const snippet = String(hit.snippet || hit.description || hit.content || '').trim();
        const combined = `${title} ${snippet}`.trim();
        if (!combined) continue;

        if (isBlockedUrl(link) || SELLER_SPAM_REGEX.test(combined) || SOUTH_ASIA_NOISE_REGEX.test(combined)) { droppedByReason.blocked_or_spam += 1; continue; }
        if (!BUYER_INTENT_REGEX.test(combined)) { droppedByReason.low_buyer_intent += 1; continue; }

        const classified = classifyNicheAndSkill(combined);
        if (!classified || (nicheFilter && classified.niche.toLowerCase() !== nicheFilter.toLowerCase())) { droppedByReason.niche_or_country += 1; continue; }

        const country = inferCountry(combined);
        if (countryFilter && country.toLowerCase() !== countryFilter.toLowerCase()) { droppedByReason.niche_or_country += 1; continue; }

        const rawDate = hit.date || hit.published_at || hit.publishedAt || hit.timestamp || snippet.match(/\b(\d+\s*(?:min|minute|hr|hour|day)s?\s*ago)\b/i)?.[1] || null;
        const parsedDate = parseRelativeOrAbsoluteDate(rawDate, nowMs);
        if (strictFreshness) {
          if (!parsedDate) { droppedByReason.missing_date += 1; continue; }
          if (parsedDate.getTime() < cutoffMs) { droppedByReason.stale_snippet += 1; continue; }
        }

        const platform = safeDomain(link);
        const sourceLabel = platform.includes('reddit.com') ? 'Reddit (Searlo)' : 'Searlo Web';
        sourceCounts[sourceLabel] = (sourceCounts[sourceLabel] || 0) + 1;

        leads.push({
          title: title.slice(0, 180) || `${classified.skill} request`,
          description: snippet.slice(0, 500),
          lead_type: 'Demand', country, location: country, source: sourceLabel, platform,
          source_url: link, contact_url: link, contact_email: extractEmail(combined),
          contact_name: sourceLabel, name: sourceLabel, skill: classified.skill, skill_needed: classified.skill,
          category: classified.niche, niche: classified.niche, tags: [...classified.tags, 'demand', 'buyer-intent'],
          status: 'New', published_at: (parsedDate || new Date(nowMs)).toISOString(),
        });
        if (leads.length >= MAX_DEMAND_LEADS) break;
      }
    } catch (err: any) {
      warnings.push(`Searlo error [${item.label}]: ${err?.message || 'unknown'}`);
    }
  }
  return { leads, queriesExecuted, rawHitsCount, droppedByReason, sourceCounts, rollingCutoffIso };
   }
const DEMAND_QUERIES: { label: string; query: string }[] = [
  { label: 'Quran & Arabic', query: '("looking for" OR "need a" OR "recommend a") ("Quran tutor" OR "Quran teacher" OR "Arabic tutor" OR "Tajweed") -site:quora.com -site:preply.com -site:upwork.com -site:fiverr.com' },
  { label: 'Islamic Studies & Sharia', query: '("looking for" OR "need a" OR "seeking") ("Islamic studies tutor" OR "Islamic teacher" OR "Arabic teacher") -site:quora.com -site:linkedin.com' },
  { label: 'English & ESL', query: '("looking for" OR "need a" OR "anyone recommend") ("English tutor" OR "ESL tutor" OR "IELTS tutor") -site:quora.com -site:preply.com -site:cambly.com' },
  { label: 'Reddit Languages & Tutoring', query: 'site:reddit.com ("looking for a tutor" OR "need a tutor" OR "recommend a tutor") (Arabic OR Quran OR English OR IELTS OR Spanish OR French)' },
  { label: 'Math & STEM Tutors', query: '("looking for" OR "need a" OR "anyone recommend") ("math tutor" OR "physics tutor" OR "chemistry tutor" OR "calculus tutor") -site:quora.com -site:wyzant.com -site:superprof.com' },
  { label: 'GCSE / AP / School Tutors', query: '("looking for" OR "need a") ("GCSE tutor" OR "A-level tutor" OR "AP tutor" OR "biology tutor" OR "history tutor") -site:quora.com -site:teacheron.com' },
  { label: 'Reddit STEM & School', query: 'site:reddit.com ("looking for a" OR "need a" OR "need help with") (math OR physics OR chemistry OR biology OR calculus OR GCSE) tutor' },
  { label: 'Writers & Copywriters', query: '("looking for" OR "need a" OR "hiring a") ("freelance writer" OR "copywriter" OR "content writer" OR "ghostwriter" OR "editor") -site:quora.com -site:upwork.com -site:fiverr.com -site:linkedin.com' },
  { label: 'Designers & Video Editors', query: '("looking for" OR "need a" OR "hiring a") ("graphic designer" OR "video editor" OR "web designer") -site:quora.com -site:upwork.com -site:fiverr.com -site:indeed.com' },
  { label: 'Virtual Assistants', query: '("looking for" OR "need a" OR "hiring a") ("virtual assistant" OR "executive assistant" OR "admin assistant") -site:quora.com -site:upwork.com -site:linkedin.com -site:indeed.com' },
];

async function fetchDemandLeads(strictFreshness: boolean, nicheFilter: string, countryFilter: string, warnings: string[]) {
  const nowMs = Date.now();
  const cutoffMs = nowMs - ROLLING_WINDOW_MS;
  const rollingCutoffIso = new Date(cutoffMs).toISOString();
  const droppedByReason: Record<string, number> = { stale_snippet: 0, missing_date: 0, outside_window: 0, blocked_or_spam: 0, niche_or_country: 0, low_buyer_intent: 0 };
  const sourceCounts: Record<string, number> = {};
  const leads: LeadRecord[] = [];
  const seenUrls = new Set<string>();
  let queriesExecuted = 0;
  let rawHitsCount = 0;

  if (!SEARLO_API_KEY) {
    warnings.push('SEARLO_API_KEY is missing in environment variables.');
    return { leads, queriesExecuted, rawHitsCount, droppedByReason, sourceCounts, rollingCutoffIso };
  }

  for (const item of DEMAND_QUERIES) {
    if (leads.length >= MAX_DEMAND_LEADS) break;
    queriesExecuted += 1;
    try {
      const url = new URL('https://api.searlo.dev/api/v1/search/web');
      url.searchParams.set('q', item.query);
      url.searchParams.set('limit', '20');
      url.searchParams.set('dateRestrict', 'd3');

      const res = await fetch(url.toString(), {
        headers: { 'x-api-key': SEARLO_API_KEY, Authorization: `Bearer ${SEARLO_API_KEY}` },
      });
      if (!res.ok) { warnings.push(`Searlo HTTP ${res.status} [${item.label}]`); continue; }

      const data = await res.json();
      const hits: any[] = data?.results || data?.organic || data?.data?.results || data?.items || [];
      rawHitsCount += hits.length;

      for (const hit of hits) {
        const link = String(hit.url || hit.link || '');
        if (!link || seenUrls.has(link)) continue;
        seenUrls.add(link);

        const title = String(hit.title || '').trim();
        const snippet = String(hit.snippet || hit.description || hit.content || '').trim();
        const combined = `${title} ${snippet}`.trim();
        if (!combined) continue;

        if (isBlockedUrl(link) || SELLER_SPAM_REGEX.test(combined) || SOUTH_ASIA_NOISE_REGEX.test(combined)) { droppedByReason.blocked_or_spam += 1; continue; }
        if (!BUYER_INTENT_REGEX.test(combined)) { droppedByReason.low_buyer_intent += 1; continue; }

        const classified = classifyNicheAndSkill(combined);
        if (!classified || (nicheFilter && classified.niche.toLowerCase() !== nicheFilter.toLowerCase())) { droppedByReason.niche_or_country += 1; continue; }

        const country = inferCountry(combined);
        if (countryFilter && country.toLowerCase() !== countryFilter.toLowerCase()) { droppedByReason.niche_or_country += 1; continue; }

        const rawDate = hit.date || hit.published_at || hit.publishedAt || hit.timestamp || snippet.match(/\b(\d+\s*(?:min|minute|hr|hour|day)s?\s*ago)\b/i)?.[1] || null;
        const parsedDate = parseRelativeOrAbsoluteDate(rawDate, nowMs);
        if (strictFreshness) {
          if (!parsedDate) { droppedByReason.missing_date += 1; continue; }
          if (parsedDate.getTime() < cutoffMs) { droppedByReason.stale_snippet += 1; continue; }
        }

        const platform = safeDomain(link);
        const sourceLabel = platform.includes('reddit.com') ? 'Reddit (Searlo)' : 'Searlo Web';
        sourceCounts[sourceLabel] = (sourceCounts[sourceLabel] || 0) + 1;

        leads.push({
          title: title.slice(0, 180) || `${classified.skill} request`,
          description: snippet.slice(0, 500),
          lead_type: 'Demand', country, location: country, source: sourceLabel, platform,
          source_url: link, contact_url: link, contact_email: extractEmail(combined),
          contact_name: sourceLabel, name: sourceLabel, skill: classified.skill, skill_needed: classified.skill,
          category: classified.niche, niche: classified.niche, tags: [...classified.tags, 'demand', 'buyer-intent'],
          status: 'New', published_at: (parsedDate || new Date(nowMs)).toISOString(),
        });
        if (leads.length >= MAX_DEMAND_LEADS) break;
      }
    } catch (err: any) {
      warnings.push(`Searlo error [${item.label}]: ${err?.message || 'unknown'}`);
    }
  }
  return { leads, queriesExecuted, rawHitsCount, droppedByReason, sourceCounts, rollingCutoffIso };
                                                   }
async function fetchSupplyLeads(nicheFilter: string, countryFilter: string, warnings: string[]): Promise<LeadRecord[]> {
  const leads: LeadRecord[] = [];
  const seenUrls = new Set<string>();

  const pushLead = (title: string, description: string, company: string, url: string, source: string, platform: string, location: string, publishedAt: string | null) => {
    if (!url || seenUrls.has(url) || leads.length >= MAX_SUPPLY_LEADS) return;
    const classified = classifyNicheAndSkill(`${title} ${description}`);
    if (!classified || (nicheFilter && classified.niche.toLowerCase() !== nicheFilter.toLowerCase())) return;
    const country = inferCountry(`${location} ${title}`);
    if (countryFilter && country.toLowerCase() !== countryFilter.toLowerCase()) return;
    seenUrls.add(url);
    leads.push({
      title: `${title} — ${company}`.slice(0, 180),
      description: description.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500),
      lead_type: 'Supply', country, location: location || 'Worldwide', source, platform,
      source_url: url, contact_url: url, contact_email: extractEmail(description),
      contact_name: company || source, name: company || source, skill: classified.skill, skill_needed: classified.skill,
      category: classified.niche, niche: classified.niche, tags: [...classified.tags, 'supply', 'remote-role'],
      status: 'New', published_at: publishedAt || new Date().toISOString(),
    });
  };

  try {
    const r = await fetch('https://remoteok.com/api');
    if (r.ok) { const j = await r.json(); if (Array.isArray(j)) for (const x of j.slice(1, 100)) pushLead(x.position || '', x.description || '', x.company || 'RemoteOK', x.url || '', 'RemoteOK', 'remoteok.com', x.location || 'Worldwide', x.date ? new Date(x.date).toISOString() : null); }
  } catch (e: any) { warnings.push(`RemoteOK error: ${e?.message || 'unknown'}`); }

  try {
    const r = await fetch('https://remotive.com/api/remote-jobs?limit=60');
    if (r.ok) { const j = await r.json(); for (const x of j?.jobs || []) pushLead(x.title || '', x.description || '', x.company_name || 'Remotive', x.url || '', 'Remotive', 'remotive.com', x.candidate_required_location || 'Worldwide', x.publication_date ? new Date(x.publication_date).toISOString() : null); }
  } catch (e: any) { warnings.push(`Remotive error: ${e?.message || 'unknown'}`); }

  try {
    const r = await fetch('https://www.arbeitnow.com/api/job-board-api');
    if (r.ok) { const j = await r.json(); for (const x of j?.data || []) pushLead(x.title || '', x.description || '', x.company_name || 'Arbeitnow', x.url || '', 'Arbeitnow', 'arbeitnow.com', x.location || 'Worldwide', x.created_at ? new Date(x.created_at * 1000).toISOString() : null); }
  } catch (e: any) { warnings.push(`Arbeitnow error: ${e?.message || 'unknown'}`); }

  try {
    const r = await fetch('https://himalayas.app/jobs/api?limit=50');
    if (r.ok) { const j = await r.json(); for (const x of j?.jobs || []) pushLead(x.title || '', x.description || x.excerpt || '', x.companyName || 'Himalayas', x.applicationLink || x.guid || '', 'Himalayas', 'himalayas.app', Array.isArray(x.locationRestrictions) && x.locationRestrictions.length ? x.locationRestrictions.join(', ') : 'Worldwide', x.pubDate ? new Date(x.pubDate * 1000).toISOString() : null); }
  } catch (e: any) { warnings.push(`Himalayas error: ${e?.message || 'unknown'}`); }

  try {
    const r = await fetch('https://jobicy.com/api/v2/remote-jobs?count=50');
    if (r.ok) { const j = await r.json(); for (const x of j?.jobs || []) pushLead(x.jobTitle || '', x.jobDescription || x.jobExcerpt || '', x.companyName || 'Jobicy', x.url || '', 'Jobicy', 'jobicy.com', x.jobGeo || 'Worldwide', x.pubDate ? new Date(x.pubDate).toISOString() : null); }
  } catch (e: any) { warnings.push(`Jobicy error: ${e?.message || 'unknown'}`); }

  return leads.slice(0, MAX_SUPPLY_LEADS);
}

const SAAS_QUERIES = ['arabic quran tutor', 'english esl tutor', 'math physics chemistry tutor', 'copywriter freelance writer', 'virtual assistant designer editor'];

async function fetchSaasLeads(nicheFilter: string, warnings: string[]): Promise<LeadRecord[]> {
  const leads: LeadRecord[] = [];
  const seenUrls = new Set<string>();
  for (const q of SAAS_QUERIES) {
    if (leads.length >= MAX_SAAS_LEADS) break;
    try {
      const res = await fetch(`https://public.api.bsky.app/xrpc/app.bsky.actor.searchActors?q=${encodeURIComponent(q)}&limit=25`);
      if (!res.ok) continue;
      const json = await res.json();
      for (const actor of json?.actors || []) {
        const handle = actor?.handle || '';
        const profileUrl = `https://bsky.app/profile/${handle}`;
        if (!handle || seenUrls.has(profileUrl)) continue;
        const displayName = actor?.displayName || handle;
        const bio = String(actor?.description || '').trim();
        const classified = classifyNicheAndSkill(`${displayName} ${bio}`);
        if (!classified || (nicheFilter && classified.niche.toLowerCase() !== nicheFilter.toLowerCase())) continue;
        seenUrls.add(profileUrl);
        leads.push({
          title: `${displayName} — ${bio.slice(0, 120) || classified.skill}`.slice(0, 180),
          description: bio.slice(0, 500) || displayName,
          lead_type: 'SaaS', country: 'Global / Remote', location: 'Global / Remote',
          source: 'Bluesky', platform: 'bsky.app', source_url: profileUrl, contact_url: profileUrl,
          contact_email: extractEmail(bio), contact_name: displayName, name: displayName,
          skill: classified.skill, skill_needed: classified.skill, category: classified.niche, niche: classified.niche,
          tags: [...classified.tags, 'saas', 'bluesky-creator'], status: 'New', published_at: new Date().toISOString(),
        });
        if (leads.length >= MAX_SAAS_LEADS) break;
      }
    } catch (err: any) { warnings.push(`Bluesky error [${q}]: ${err?.message || 'unknown'}`); }
  }
  return leads.slice(0, MAX_SAAS_LEADS);
        }
async function syncLeadsToSupabase(leads: LeadRecord[], warnings: string[]): Promise<number> {
  if (!leads.length || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return 0;
  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { data, error } = await supabase.from('leads').upsert(leads, { onConflict: 'source_url', ignoreDuplicates: false }).select('id');
    if (error) { warnings.push(`Supabase upsert error: ${error.message}`); return 0; }
    return data?.length ?? leads.length;
  } catch (err: any) {
    warnings.push(`Supabase exception: ${err?.message || 'unknown'}`);
    return 0;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const leadType = String(req.query.leadType || req.body?.leadType || 'ALL').toUpperCase();
  const country = String(req.query.country || req.body?.country || '').trim();
  const niche = String(req.query.niche || req.body?.niche || '').trim();
  const strictFreshness = String(req.query.strictFreshness ?? req.body?.strictFreshness ?? 'true').toLowerCase() !== 'false';
  const warnings: string[] = [];

  const demandResult = leadType === 'ALL' || leadType === 'DEMAND'
    ? await fetchDemandLeads(strictFreshness, niche, country, warnings)
    : { leads: [] as LeadRecord[], queriesExecuted: 0, rawHitsCount: 0, droppedByReason: {}, sourceCounts: {}, rollingCutoffIso: new Date(Date.now() - ROLLING_WINDOW_MS).toISOString() };

  const supplyLeads = leadType === 'ALL' || leadType === 'SUPPLY' ? await fetchSupplyLeads(niche, country, warnings) : [];
  const saasLeads = leadType === 'ALL' || leadType === 'SAAS' ? await fetchSaasLeads(niche, warnings) : [];

  const combinedDemand = demandResult.leads.slice(0, MAX_DEMAND_LEADS);
  const combinedSupply = supplyLeads.slice(0, MAX_SUPPLY_LEADS);
  const combinedSaas = saasLeads.slice(0, MAX_SAAS_LEADS);
  const combinedLeads = [...combinedDemand, ...combinedSupply, ...combinedSaas];
  const upsertedCount = await syncLeadsToSupabase(combinedLeads, warnings);

  return res.status(200).json({
    ok: true, leadType, country, niche, strictFreshness,
    demandCount: combinedDemand.length, supplyCount: combinedSupply.length, saasCount: combinedSaas.length,
    totalReturned: combinedLeads.length, upsertedCount,
    queriesExecuted: demandResult.queriesExecuted, rawHitsCount: demandResult.rawHitsCount,
    diagnostics: { sourceCounts: demandResult.sourceCounts, droppedByReason: demandResult.droppedByReason, rollingCutoffIso: demandResult.rollingCutoffIso, strictFreshness },
    warnings, leads: combinedLeads,
  });
    }
