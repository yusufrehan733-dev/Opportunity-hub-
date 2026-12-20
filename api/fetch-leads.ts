import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createClient } from '@supabase/supabase-js';

type LeadType = 'Demand' | 'Supply' | 'SaaS';
type NicheName =
  | 'Languages & Islamic Studies'
  | 'Sciences, Math & Humanities'
  | 'Digital, Creative & Admin';

interface LeadRecord {
  title: string; description: string; lead_type: LeadType; country: string;
  location: string; source: string; platform: string; source_url: string;
  contact_url: string; contact_email: string | null; contact_name: string;
  name: string; skill: string; skill_needed: string; category: NicheName;
  niche: NicheName; tags: string[]; status: string; published_at: string;
}

const MAX_DEMAND_LEADS = 200;
const MAX_SUPPLY_LEADS = 100;
const MAX_SAAS_LEADS = 100;
const ROLLING_WINDOW_MS = 72 * 60 * 60 * 1000;

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '';
const SEARLO_API_KEY = process.env.SEARLO_API_KEY || '';

async function fetchWithTimeout(input: string, init: RequestInit = {}, ms = 4500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

const BLOCKED_DOMAINS = [
  'quora.com', 'preply.com', 'wyzant.com', 'superprof.com', 'teacheron.com',
  'upwork.com', 'fiverr.com', 'linkedin.com', 'indeed.com', 'glassdoor.com',
  'freelancer.com', 'toptal.com', 'peopleperhour.com', 'guru.com', 'cambly.com', 'italki.com',
  'google.com', 'youtube.com', 'youtu.be',
  'ziprecruiter.com', 'jobleads.com', 'seek.com', 'remotejobs.io',
  'themomproject.com', 'avilava.com', 'virtustant.com', 'thevirtualgurus.com', 'vavavirtual.com',
  'eslcafe.com', 'livelingua.com', 'findtutors.co.uk', 'tutorful.co.uk', 'universitytutor.com', 'upchieve.org',
];

const BLOCKED_URL_PATH_REGEX =
  /(\/goto\?url=|\/jobs?(\/|$)|\/careers?(\/|$)|\/projects?(\/|$)|\/company\/|\/hire-)/i;

const SOUTH_ASIA_NOISE_REGEX =
  /\b(india|indian|rupees?|inr|pakistan|pakistani|pkr|lahore|karachi|islamabad|rawalpindi|bangladesh|dhaka|nepal|sri lanka)\b/i;

const FB_SOUTH_ASIA_EXCLUDE_REGEX =
  /\b(pakistan|pakistani|lahore|karachi|islamabad|rawalpindi|pkr|india|indian|delhi|mumbai|bangalore|bengaluru|hyderabad|chennai|inr|bangladesh|dhaka|chittagong|bdt)\b/i;

const SELLER_SPAM_REGEX =
  /(\[for hire\]|\[offer\]|\bfor hire\b|\blooking for (students|clients|work|a job|job|projects|gigs|opportunities|part-time|full-time)\b|\bi am a tutor\b|\bi am a teacher\b|\bi offer tutoring\b|\bi offer\b|\bwe are a tutoring agency\b|\bbook a free trial\b|\bdm me for classes\b|\bregister now\b|\benroll now\b|\bour institute\b|\bour academy\b|\bwhatsapp me for\b|\bhire me\b|\bavailable for hire\b|\bmy portfolio\b|\bmy rates\b|\bi can help you\b|\bi can teach\b)/i;

const JOB_BOARD_NOISE_REGEX =
  /\b(now hiring|hiring now|jobs hiring|browse \d+\+|open positions|1-click apply|apply early|work from home jobs|contract to hire|1099|required experience and qualifications|become a virtual assistant|best freelance .+ for hire|vetted freelance|agency|agencies|staffing|recruiting)\b/i;

const DEMAND_BUYER_INTENT_REGEX =
  /\b(looking for|need a|need an|need help|need someone|seeking|recommend|recommendations?|suggest|suggestions?|required|anyone know|know any|does anyone|searching for|want to hire|trying to find|looking to hire|hiring|searching|in need of|where to find|where can i find|where do i find|willing to pay|looking to pay|budget|\[task\])\b/i;

const OFF_NICHE_NOISE_REGEX =
  /\b(fitness|gym|puregym|magic: the gathering|mtg|vtuber|vroid|crypto|forex|onlyfans|adult|casino|betting|poker|gaming|world of warcraft|esports|software engineer|devops|kubernetes|rust developer|solidity|web3)\b/i;

function isBlockedUrl(url: string): boolean {
  const lower = (url || '').toLowerCase();
  return (
    BLOCKED_DOMAINS.some((domain) => lower.includes(domain)) ||
    BLOCKED_URL_PATH_REGEX.test(lower)
  );
}
function classifyNicheAndSkill(text: string): { niche: NicheName; skill: string; tags: string[] } | null {
  const lower = text.toLowerCase();
  if (OFF_NICHE_NOISE_REGEX.test(lower)) return null;

  if (/\b(quran|quraan|tajweed|hifz|islamic studies|sharia|fiqh|arabic tutor|arabic teacher|arabic)\b/.test(lower)) {
    return { niche: 'Languages & Islamic Studies', skill: /\b(quran|quraan|tajweed|hifz)\b/.test(lower) ? 'Quran Tutor' : 'Arabic Tutor', tags: ['arabic', 'quran', 'islamic-studies', 'tutoring'] };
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
  if (/\b(teacher|tutor|educator|lecturer|professor|teaching assistant|instructional|curriculum|mentor|academic coach|study coach)\b/.test(lower)) {
    return { niche: 'Languages & Islamic Studies', skill: /\btutor\b/.test(lower) ? 'Online Tutor' : 'Teacher / Educator', tags: ['teaching', 'tutoring', 'education'] };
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
  { label: 'Quran Tutor', query: '"looking for Quran tutor" OR "need a Quran tutor" -"[For Hire]" -"for hire" -"offering"' },
  { label: 'Arabic Tutor', query: '"need Arabic tutor" OR "looking for Arabic tutor" -"[For Hire]" -"for hire" -"offering"' },
  { label: 'Islamic Studies', query: '"Islamic studies tutor required" OR "looking for Islamic studies teacher" -"[For Hire]" -"for hire"' },
  { label: 'ESL Tutor', query: '"looking for English tutor" OR "need ESL tutor" OR "need IELTS tutor" -"[For Hire]" -"for hire"' },
  { label: 'Math Tutor', query: '"need math tutor" OR "looking for math tutor" OR "need physics tutor" -"[For Hire]" -"for hire"' },
  { label: 'GCSE Tutor', query: '"looking for GCSE tutor" OR "need A-level tutor" -"[For Hire]" -"for hire"' },
  { label: 'Copywriter', query: '"hiring copywriter" OR "looking for a copywriter" OR "need a writer" -"[For Hire]" -"for hire"' },
  { label: 'Designer & Video', query: '"looking for a graphic designer" OR "need a video editor" -"[For Hire]" -"for hire"' },
  { label: 'Virtual Assistant', query: '"need a virtual assistant" OR "looking for a virtual assistant" -"[For Hire]" -"for hire"' },
  { label: 'X.com Tutors', query: 'site:x.com ("looking for a tutor" OR "need a tutor" OR "recommend a tutor") ("DM" OR "email" OR "message me") -"for hire"' },
  { label: 'X.com Freelance', query: 'site:x.com ("looking for a freelancer" OR "need a developer" OR "need a designer" OR "hiring a") ("DM" OR "email" OR "reply") -"for hire"' },
  { label: 'Reddit r/tutoring', query: 'site:reddit.com/r/tutoring ("looking for" OR "need a tutor" OR "hiring") -"[For Hire]" -"offering"' },
  { label: 'Reddit r/slavelabour', query: 'site:reddit.com/r/slavelabour "[Task]" ("developer" OR "design" OR "video" OR "tutor" OR "website" OR "Excel") -"[Offer]"' },
  { label: 'Reddit r/DesignJobs', query: 'site:reddit.com/r/DesignJobs "[Hiring]" -"[For Hire]"' },
  { label: 'Reddit r/freelance_forhire', query: 'site:reddit.com/r/freelance_forhire "[Hiring]" -"[For Hire]"' },
  { label: 'Threads Direct', query: 'site:threads.net ("looking for a tutor" OR "need a freelancer" OR "recommend a tutor") -"for hire"' },
  { label: 'Reddit r/forhire Hiring', query: 'site:reddit.com/r/forhire "[Hiring]" -"[For Hire]" ("tutor" OR "writer" OR "designer" OR "editor" OR "assistant")' },
  { label: 'Reddit r/HireaWriter', query: 'site:reddit.com/r/HireaWriter "[Hiring]" -"[For Hire]"' },
  { label: 'Reddit r/freelWriters', query: 'site:reddit.com/r/freelWriters ("looking for a writer" OR "hiring" OR "need a writer") -"[For Hire]"' },
  { label: 'Reddit r/learnprogramming Tutor', query: 'site:reddit.com/r/learnprogramming ("looking for a tutor" OR "willing to pay" OR "hire tutor") -"[For Hire]"' },
  { label: 'Bluesky Direct Posts', query: 'site:bsky.app/profile ("looking for a tutor" OR "need a freelancer" OR "recommend a tutor" OR "need a designer") -"for hire"' },
  { label: 'Recs Tutor', query: '("can anyone recommend" OR "please suggest" OR "where to find") ("tutor" OR "Quran teacher" OR "Arabic teacher" OR "math tutor") -"[For Hire]" -"for hire"' },
  { label: 'Recs Freelance', query: '("any recommendations" OR "suggest a good" OR "where can I find") ("copywriter" OR "video editor" OR "graphic designer" OR "virtual assistant") -"[For Hire]" -"for hire"' },
  { label: 'X.com Recs', query: 'site:x.com ("recommend a" OR "anyone know a" OR "suggest a") ("tutor" OR "designer" OR "video editor" OR "writer" OR "VA") -"for hire"' },
];
async function runSingleDemandQuery(
  item: { label: string; query: string },
  nowMs: number,
  cutoffMs: number,
  strictFreshness: boolean,
  nicheFilter: string,
  countryFilter: string,
  seenUrls: Set<string>,
  droppedByReason: Record<string, number>,
  sourceCounts: Record<string, number>,
  leads: LeadRecord[],
  undatedFallback: LeadRecord[],
  warnings: string[]
): Promise<number> {
  try {
    const url = new URL('https://api.searlo.tech/api/v1/search/web');
    url.searchParams.set('q', item.query);
    url.searchParams.set('num', '20');

    const res = await fetchWithTimeout(url.toString(), {
      headers: { 'x-api-key': SEARLO_API_KEY, Authorization: `Bearer ${SEARLO_API_KEY}` },
    }, 4500);
    if (!res.ok) {
      const errText = (await res.text().catch(() => '')).slice(0, 220);
      warnings.push(`Searlo HTTP ${res.status} [${item.label}]: ${errText || 'no body'}`);
      return 0;
    }

    const data = await res.json();
    const hits: any[] = data?.organic || data?.results || data?.data?.results || data?.items || [];

    for (const hit of hits) {
      const link = String(hit.link || hit.url || '');
      if (!link || seenUrls.has(link) || leads.length >= MAX_DEMAND_LEADS) continue;
      seenUrls.add(link);

      const title = String(hit.title || '').trim();
      const snippet = String(hit.snippet || hit.description || hit.content || '').trim();
      const combined = `${title} ${snippet}`.trim();
      if (!combined) continue;

      const platform = safeDomain(link);
      const isFacebook = platform.includes('facebook.com') || platform.includes('fb.com');

      if (
        isBlockedUrl(link) ||
        SELLER_SPAM_REGEX.test(combined) ||
        JOB_BOARD_NOISE_REGEX.test(combined) ||
        SOUTH_ASIA_NOISE_REGEX.test(combined) ||
        (isFacebook && FB_SOUTH_ASIA_EXCLUDE_REGEX.test(combined))
      ) {
        droppedByReason.blocked_or_spam += 1; continue;
      }
      if (!DEMAND_BUYER_INTENT_REGEX.test(combined)) { droppedByReason.low_buyer_intent += 1; continue; }

      const classified = classifyNicheAndSkill(combined);
      if (!classified || (nicheFilter && classified.niche.toLowerCase() !== nicheFilter.toLowerCase())) { droppedByReason.niche_or_country += 1; continue; }

      const country = inferCountry(combined);
      if (countryFilter && country.toLowerCase() !== countryFilter.toLowerCase()) { droppedByReason.niche_or_country += 1; continue; }

      const rawDate = hit.date || hit.published_at || hit.publishedAt || hit.timestamp || snippet.match(/\b(\d+\s*(?:min|minute|hr|hour|day)s?\s*ago)\b/i)?.[1] || null;
      const parsedDate = parseRelativeOrAbsoluteDate(rawDate, nowMs);
      const sourceLabel = platform.includes('reddit.com')
        ? 'Reddit (Searlo)'
        : platform.includes('x.com') || platform.includes('twitter.com')
        ? 'X (Searlo)'
        : platform.includes('threads.net')
        ? 'Threads (Searlo)'
        : platform.includes('bsky.app')
        ? 'Bluesky (Searlo)'
        : isFacebook
        ? 'Facebook (Searlo)'
        : 'Searlo Web';

      const record: LeadRecord = {
        title: title.slice(0, 180) || `${classified.skill} request`, description: snippet.slice(0, 500),
        lead_type: 'Demand', country, location: country, source: sourceLabel, platform,
        source_url: link, contact_url: link, contact_email: extractEmail(combined),
        contact_name: sourceLabel, name: sourceLabel, skill: classified.skill, skill_needed: classified.skill,
        category: classified.niche, niche: classified.niche, tags: [...classified.tags, 'demand', 'buyer-intent'],
        status: 'New', published_at: (parsedDate || new Date(nowMs)).toISOString(),
      };

      if (strictFreshness) {
        if (!parsedDate) { droppedByReason.missing_date += 1; if (undatedFallback.length < MAX_DEMAND_LEADS) undatedFallback.push(record); continue; }
        if (parsedDate.getTime() < cutoffMs) { droppedByReason.stale_snippet += 1; continue; }
      }

      sourceCounts[sourceLabel] = (sourceCounts[sourceLabel] || 0) + 1;
      leads.push(record);
    }

    return hits.length;
  } catch (err: any) {
    warnings.push(`Searlo error [${item.label}]: ${err?.message || 'unknown'}`);
    return 0;
  }
}

async function fetchDemandLeads(strictFreshness: boolean, nicheFilter: string, countryFilter: string, warnings: string[]) {
  const nowMs = Date.now();
  const cutoffMs = nowMs - ROLLING_WINDOW_MS;
  const rollingCutoffIso = new Date(cutoffMs).toISOString();
  const droppedByReason: Record<string, number> = { stale_snippet: 0, missing_date: 0, outside_window: 0, blocked_or_spam: 0, niche_or_country: 0, low_buyer_intent: 0 };
  const sourceCounts: Record<string, number> = {};
  const leads: LeadRecord[] = [];
  const undatedFallback: LeadRecord[] = [];
  const seenUrls = new Set<string>();
  let queriesExecuted = 0;
  let rawHitsCount = 0;

  if (!SEARLO_API_KEY) {
    warnings.push('SEARLO_API_KEY is missing in environment variables.');
    return { leads, queriesExecuted, rawHitsCount, droppedByReason, sourceCounts, rollingCutoffIso };
  }

  const BATCH_SIZE = 5;
  for (let i = 0; i < DEMAND_QUERIES.length; i += BATCH_SIZE) {
    if (leads.length >= MAX_DEMAND_LEADS) break;
    const batch = DEMAND_QUERIES.slice(i, i + BATCH_SIZE);
    queriesExecuted += batch.length;
    const counts = await Promise.all(
      batch.map((item) =>
        runSingleDemandQuery(
          item, nowMs, cutoffMs, strictFreshness, nicheFilter, countryFilter,
          seenUrls, droppedByReason, sourceCounts, leads, undatedFallback, warnings
        )
      )
    );
    rawHitsCount += counts.reduce((sum, n) => sum + n, 0);
  }

  if (strictFreshness && leads.length === 0 && undatedFallback.length > 0) {
    warnings.push(`Used ${undatedFallback.length} undated Searlo buyer hits (no timestamps in snippets).`);
    for (const r of undatedFallback.slice(0, MAX_DEMAND_LEADS)) {
      sourceCounts[r.source] = (sourceCounts[r.source] || 0) + 1;
      leads.push(r);
    }
  }
  return { leads, queriesExecuted, rawHitsCount, droppedByReason, sourceCounts, rollingCutoffIso };
}
async function fetchSupplyLeads(nicheFilter: string, countryFilter: string, warnings: string[]): Promise<LeadRecord[]> {
  const leads: LeadRecord[] = [];
  const seenUrls = new Set<string>();
  void nicheFilter;
  void countryFilter;
  void warnings;
  void seenUrls;
  return leads.slice(0, MAX_SUPPLY_LEADS);
}

const SAAS_QUERIES = ['arabic quran tutor', 'english esl tutor', 'math physics chemistry tutor', 'copywriter freelance writer', 'virtual assistant designer editor'];

async function fetchSaasLeads(nicheFilter: string, warnings: string[]): Promise<LeadRecord[]> {
  const leads: LeadRecord[] = [];
  const seenUrls = new Set<string>();
  for (const q of SAAS_QUERIES) {
    if (leads.length >= MAX_SAAS_LEADS) break;
    try {
      const res = await fetchWithTimeout(`https://public.api.bsky.app/xrpc/app.bsky.actor.searchActors?q=${encodeURIComponent(q)}&limit=25`, {}, 6000);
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
          title: `${displayName} — ${bio.slice(0, 120) || classified.skill}`.slice(0, 180), description: bio.slice(0, 500) || displayName,
          lead_type: 'SaaS', country: 'Global / Remote', location: 'Global / Remote', source: 'Bluesky', platform: 'bsky.app',
          source_url: profileUrl, contact_url: profileUrl, contact_email: extractEmail(bio), contact_name: displayName, name: displayName,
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
  } catch (err: any) { warnings.push(`Supabase exception: ${err?.message || 'unknown'}`); return 0; }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  try {
    let body: any = {};
    if (typeof req.body === 'string') {
      try { body = req.body ? JSON.parse(req.body) : {}; } catch { body = {}; }
    } else if (req.body && typeof req.body === 'object') {
      body = req.body;
    }

    const leadType = String(req.query.leadType || body.leadType || 'ALL').toUpperCase();
    const country = String(req.query.country || body.country || '').trim();
    const niche = String(req.query.niche || body.niche || '').trim();
    const strictFreshness = String(req.query.strictFreshness ?? body.strictFreshness ?? 'true').toLowerCase() !== 'false';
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
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || 'Unhandled error in fetch-leads' });
  }
}
