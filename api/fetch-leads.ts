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

async function fetchWithTimeout(
  input: string,
  init: RequestInit = {},
  ms = 4500
): Promise<Response> {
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

// South Asia is excluded ONLY on Facebook posts (allowed on X, Reddit, Threads, Bluesky, Web)
const FB_SOUTH_ASIA_EXCLUDE_REGEX =
  /\b(pakistan|pakistani|lahore|karachi|islamabad|rawalpindi|pkr|india|indian|delhi|mumbai|bangalore|bengaluru|hyderabad|chennai|inr|bangladesh|dhaka|chittagong|bdt)\b/i;

const SELLER_SPAM_REGEX =
  /(\[for hire\]|\[offer\]|\bfor hire\b|\bopen to work\b|\bavailable for (hire|work|projects|gigs|clients)\b|\blooking for (students|clients|work|a job|job|projects|gigs|opportunities|part-time|full-time|new clients|learners)\b|\bi am a (tutor|teacher|freelancer|writer|designer|developer|va|coach|translator|editor)\b|\bi('m| am) (teaching|tutoring|offering|providing|freelancing)\b|\bi (offer|provide|teach|tutor|design|write|edit|manage)\b|\bwe (offer|provide|teach|tutor|hire out)\b|\bwe are a (tutoring|recruiting|staffing|marketing|design|dev)?\s*(agency|company|institute|academy|team|studio)\b|\btutoring agency\b|\bbook a (free )?trial\b|\bfree demo\b|\bdm me for (classes|details|services|rates|prices|info)\b|\bregister now\b|\benroll now\b|\badmission(s)? open\b|\bour institute\b|\bour academy\b|\bwhatsapp me\b|\bhire me\b|\bmy portfolio\b|\bmy rates\b|\bi can help you\b|\bi can teach\b|\bservices available\b|\bget in touch for\b|\bcheck out my\b|\bsubscribe\b|\bsign up\b)/i;

const JOB_BOARD_NOISE_REGEX =
  /\b(now hiring|hiring now|jobs hiring|browse \d+\+|open positions|1-click apply|apply early|work from home jobs|contract to hire|1099|required experience and qualifications|become a virtual assistant|best freelance .+ for hire|vetted freelance|agency|agencies|staffing|recruiting)\b/i;

const DEMAND_BUYER_INTENT_REGEX =
  /\b(looking for|need a|need an|need help|need someone|seeking|recommend|recommendations?|suggest|suggestions?|required|anyone know|know any|does anyone|searching for|want to hire|trying to find|looking to hire|hiring|in need of|where to find|where can i find|where do i find|willing to pay|looking to pay|my budget|\[task\])\b/i;

const OFF_NICHE_NOISE_REGEX =
  /\b(fitness|gym|puregym|magic: the gathering|mtg|vtuber|vroid|crypto|forex|onlyfans|adult|casino|betting|poker|gaming|world of warcraft|esports|devops|kubernetes|rust developer|solidity|web3)\b/i;

function isBlockedUrl(url: string): boolean {
  const lower = (url || '').toLowerCase();
  return (
    BLOCKED_DOMAINS.some((domain) => lower.includes(domain)) ||
    BLOCKED_URL_PATH_REGEX.test(lower)
  );
}
function classifyNicheAndSkill(
  text: string
): { niche: NicheName; skill: string; tags: string[] } | null {
  const lower = text.toLowerCase();
  if (OFF_NICHE_NOISE_REGEX.test(lower)) return null;

  // Islamic Sciences, Quran, Tajweed, Tafseer, Hadith, Islamiyat, Sharia & Arabic
  if (
    /\b(quran|quraan|tajweed|tafseer|tafsir|hifz|hadith|islamiyat|islamic studies|islamic sciences|sharia|fiqh|usul\s*al-?din|asulu\s*din|aqeedah|arabic tutor|arabic teacher|arabic)\b/.test(
      lower
    )
  ) {
    let skill = 'Arabic';
    if (/\btajweed\b/.test(lower)) skill = 'Tajweed';
    else if (/\b(tafseer|tafsir)\b/.test(lower)) skill = 'Tafseer';
    else if (/\bhadith\b/.test(lower)) skill = 'Hadith';
    else if (/\b(quran|quraan|hifz)\b/.test(lower)) skill = 'Quran Tutor';
    else if (/\b(sharia|fiqh|usul\s*al-?din|asulu\s*din)\b/.test(lower)) skill = 'Sharia and Law';
    else if (/\b(islamiyat|islamic studies|islamic sciences)\b/.test(lower)) skill = 'Islamic Sciences';
    return {
      niche: 'Languages & Islamic Studies',
      skill,
      tags: ['islamic-sciences', 'arabic', 'quran', 'tajweed', 'tafseer', 'hadith', 'sharia'],
    };
  }

  // Spoken Languages
  if (
    /\b(chinese|mandarin|french|german|pashto|punjabi|spanish|turkish|urdu|english tutor|esl|ielts|toefl|english teacher|spoken english|language tutor|interpreter|translator)\b/.test(
      lower
    )
  ) {
    let skill = 'English';
    if (/\b(chinese|mandarin)\b/.test(lower)) skill = 'Chinese';
    else if (/\bfrench\b/.test(lower)) skill = 'French';
    else if (/\bgerman\b/.test(lower)) skill = 'German';
    else if (/\bpashto\b/.test(lower)) skill = 'Pashto';
    else if (/\bpunjabi\b/.test(lower)) skill = 'Punjabi';
    else if (/\bspanish\b/.test(lower)) skill = 'Spanish';
    else if (/\bturkish\b/.test(lower)) skill = 'Turkish';
    else if (/\burdu\b/.test(lower)) skill = 'Urdu';
    return {
      niche: 'Languages & Islamic Studies',
      skill,
      tags: ['spoken-languages', skill.toLowerCase(), 'translation'],
    };
  }

  // Law, Economics, Social Research, Child Psychology & Humanities
  if (
    /\b(social research|child psychology|sharia and law|law tutor|law school|lsat|bar exam|legal|economics|microeconomics|macroeconomics|accounting|business studies|psychology|sociology|geography|anthropology|world history|history|political science|statistics)\b/.test(
      lower
    )
  ) {
    let skill = 'Science & Academics';
    if (/\bsocial research\b/.test(lower)) skill = 'Social Research';
    else if (/\bchild psychology\b/.test(lower)) skill = 'Child Psychology';
    else if (/\b(sharia.*law|law)\b/.test(lower)) skill = 'Sharia and Law';
    else if (/\beconomics\b/.test(lower)) skill = 'Economics';
    else if (/\baccounting\b/.test(lower)) skill = 'Accounting';
    else if (/\bbusiness studies\b/.test(lower)) skill = 'Business Studies';
    else if (/\bpsychology\b/.test(lower)) skill = 'Psychology';
    else if (/\bsociology\b/.test(lower)) skill = 'Sociology';
    else if (/\bgeography\b/.test(lower)) skill = 'Geography';
    else if (/\banthropology\b/.test(lower)) skill = 'Anthropology';
    else if (/\b(world history|history)\b/.test(lower)) skill = 'World History';
    else if (/\bpolitical science\b/.test(lower)) skill = 'Political Science';
    else if (/\bstatistics\b/.test(lower)) skill = 'Statistics';
    return {
      niche: 'Sciences, Math & Humanities',
      skill,
      tags: ['science-academics', 'humanities', 'social-sciences', skill.toLowerCase().replace(/\s+/g, '-')],
    };
  }

  // Math, Sciences & Children Learning
  if (
    /\b(early mathematics|homework help|preschool teaching|reading skills|writing skills|algebra|calculus|geometry|math|maths|physics|chemistry|biology|science|general subject|computer science|gk|general knowledge)\b/.test(
      lower
    )
  ) {
    let skill = 'Science';
    if (/\bearly mathematics\b/.test(lower)) skill = 'Early Mathematics';
    else if (/\bhomework help\b/.test(lower)) skill = 'Homework Help';
    else if (/\bpreschool teaching\b/.test(lower)) skill = 'Preschool Teaching';
    else if (/\breading skills\b/.test(lower)) skill = 'Reading Skills';
    else if (/\bwriting skills\b/.test(lower)) skill = 'Writing Skills';
    else if (/\balgebra\b/.test(lower)) skill = 'Algebra';
    else if (/\bcalculus\b/.test(lower)) skill = 'Calculus';
    else if (/\bgeometry\b/.test(lower)) skill = 'Geometry';
    else if (/\b(math|maths)\b/.test(lower)) skill = 'Math';
    else if (/\bphysics\b/.test(lower)) skill = 'Physics';
    else if (/\bchemistry\b/.test(lower)) skill = 'Chemistry';
    else if (/\bbiology\b/.test(lower)) skill = 'Biology';
    else if (/\bcomputer science\b/.test(lower)) skill = 'Computer Science';
    else if (/\bgeneral subject\b/.test(lower)) skill = 'General Subject';
    else if (/\b(gk|general knowledge)\b/.test(lower)) skill = 'GK';
    return {
      niche: 'Sciences, Math & Humanities',
      skill,
      tags: ['mathematics', 'children-learning', 'science-academics', skill.toLowerCase().replace(/\s+/g, '-')],
    };
  }

  // AI, Art & Craft, Digital, Creative, Coaching & Admin
  if (
    /\b(artificial intelligence|ai automation|ai content creation|ai prompt engineering|chatgpt consulting|no-code development|no code|calligraphy|digital art|drawing|sketching|watercolor painting|canva|graphic design|react|seo|shopify|ui\/ux|web development|wordpress|content writing|copywriting|customer support|email marketing|lead generation|project management|social media management|virtual assistant|business coach|career coach|executive coach|interview coach|leadership coach|life coach|study coach|art & craft|canvas painting|children learning)\b/.test(
      lower
    )
  ) {
    let skill = 'Digital Skills';
    if (/\bai automation\b/.test(lower)) skill = 'AI Automation';
    else if (/\bai content creation\b/.test(lower)) skill = 'AI Content Creation';
    else if (/\bai prompt engineering\b/.test(lower)) skill = 'AI Prompt Engineering';
    else if (/\bchatgpt consulting\b/.test(lower)) skill = 'ChatGPT Consulting';
    else if (/\bartificial intelligence\b/.test(lower)) skill = 'Artificial Intelligence';
    else if (/\bno-?code\b/.test(lower)) skill = 'No-Code Development';
    else if (/\bcalligraphy\b/.test(lower)) skill = 'Calligraphy';
    else if (/\bdigital art\b/.test(lower)) skill = 'Digital Art';
    else if (/\bdrawing\b/.test(lower)) skill = 'Drawing';
    else if (/\bsketching\b/.test(lower)) skill = 'Sketching';
    else if (/\bwatercolor painting\b/.test(lower)) skill = 'Watercolor Painting';
    else if (/\bcanva\b/.test(lower)) skill = 'Canva Design';
    else if (/\bgraphic design\b/.test(lower)) skill = 'Graphic Design';
    else if (/\breact\b/.test(lower)) skill = 'React';
    else if (/\bseo\b/.test(lower)) skill = 'SEO';
    else if (/\bshopify\b/.test(lower)) skill = 'Shopify';
    else if (/\bui\/ux\b/.test(lower)) skill = 'UI/UX Design';
    else if (/\bweb development\b/.test(lower)) skill = 'Web Development';
    else if (/\bwordpress\b/.test(lower)) skill = 'WordPress';
    else if (/\bcontent writing\b/.test(lower)) skill = 'Content Writing';
    else if (/\bcopywriting\b/.test(lower)) skill = 'Copywriting';
    else if (/\bcustomer support\b/.test(lower)) skill = 'Customer Support';
    else if (/\bemail marketing\b/.test(lower)) skill = 'Email Marketing';
    else if (/\blead generation\b/.test(lower)) skill = 'Lead Generation';
    else if (/\bproject management\b/.test(lower)) skill = 'Project Management';
    else if (/\bsocial media\b/.test(lower)) skill = 'Social Media Management';
    else if (/\bvirtual assistant\b/.test(lower)) skill = 'Virtual Assistant';
    else if (/\bcoach\b/.test(lower)) skill = 'Professional Coaching';
    return {
      niche: 'Digital, Creative & Admin',
      skill,
      tags: ['digital-skills', 'creative-skills', skill.toLowerCase().replace(/[^a-z0-9]+/g, '-')],
    };
  }

  return null;
}

function inferCountry(text: string): string {
  const lower = text.toLowerCase();
  if (/\b(usa|united states|us only|new york|california|texas|florida|chicago|ap exam)\b/.test(lower)) return 'United States';
  if (/\b(canada|toronto|vancouver|ontario|alberta)\b/.test(lower)) return 'Canada';
  if (/\b(uk|united kingdom|london|manchester|birmingham|england|scotland|gcse|a-level)\b/.test(lower)) return 'United Kingdom';
  if (/\b(uae|united arab emirates|dubai|abu dhabi|sharjah)\b/.test(lower)) return 'United Arab Emirates';
  if (/\b(qatar|doha)\b/.test(lower)) return 'Qatar';
  if (/\b(saudi|saudi arabia|riyadh|jeddah|dammam|makkah|madinah)\b/.test(lower)) return 'Saudi Arabia';
  if (/\b(kuwait|kuwait city)\b/.test(lower)) return 'Kuwait';
  if (/\b(oman|muscat|salalah)\b/.test(lower)) return 'Oman';
  if (/\b(bahrain|manama)\b/.test(lower)) return 'Bahrain';
  if (/\b(australia|sydney|melbourne|brisbane|perth)\b/.test(lower)) return 'Australia';
  if (/\b(sweden|stockholm|gothenburg)\b/.test(lower)) return 'Sweden';
  if (/\b(norway|oslo|bergen)\b/.test(lower)) return 'Norway';
  if (/\b(denmark|copenhagen|aarhus)\b/.test(lower)) return 'Denmark';
  if (/\b(finland|helsinki|espoo)\b/.test(lower)) return 'Finland';
  if (/\b(pakistan|pakistani|lahore|karachi|islamabad|rawalpindi|faisalabad|peshawar|quetta|pkr)\b/.test(lower)) return 'Pakistan';
  if (/\b(india|indian|delhi|mumbai|bangalore|bengaluru|hyderabad|chennai|kolkata|inr)\b/.test(lower)) return 'India';
  if (/\b(bangladesh|dhaka|chittagong|sylhet|bdt)\b/.test(lower)) return 'Bangladesh';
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
  { label: 'Quran, Tajweed & Hifz', query: '("looking for" OR "need a" OR "recommend" OR "suggest" OR "where to find") ("Quran tutor" OR "Tajweed" OR "Tafseer" OR "Hadith" OR "Hifz" OR "Islamic studies") -"[For Hire]" -"for hire" -"offering" -"hire me" -"free trial"' },
  { label: 'Arabic & Sharia', query: '("looking for" OR "need a" OR "recommend" OR "suggest" OR "where to find") ("Arabic tutor" OR "Sharia" OR "Fiqh" OR "Aqeedah" OR "Islamiyat") -"[For Hire]" -"for hire" -"offering" -"hire me" -"free trial"' },
  { label: 'Spoken Languages', query: '("looking for" OR "need a" OR "recommend" OR "suggest" OR "where to find") ("English tutor" OR "ESL" OR "Urdu" OR "French" OR "Spanish" OR "German" OR "Turkish" OR "Chinese" OR "Pashto" OR "Punjabi") -"[For Hire]" -"for hire" -"offering" -"hire me" -"free trial"' },
  { label: 'Math & Science', query: '("looking for" OR "need a" OR "recommend" OR "suggest" OR "where to find") ("math tutor" OR "algebra" OR "calculus" OR "geometry" OR "physics" OR "chemistry" OR "biology" OR "statistics" OR "GK") -"[For Hire]" -"for hire" -"offering" -"hire me" -"free trial"' },
  { label: 'Humanities & Social', query: '("looking for" OR "need a" OR "recommend" OR "suggest" OR "where to find") ("sociology" OR "psychology" OR "child psychology" OR "social research" OR "anthropology" OR "geography" OR "world history" OR "economics" OR "political science") -"[For Hire]" -"for hire" -"offering" -"hire me" -"free trial"' },
  { label: 'Law & Business', query: '("looking for" OR "need a" OR "recommend" OR "suggest" OR "where to find") ("law tutor" OR "accounting" OR "business studies" OR "computer science") -"[For Hire]" -"for hire" -"offering" -"hire me" -"free trial"' },
  { label: 'Kids & Early Learning', query: '("looking for" OR "need a" OR "recommend" OR "suggest" OR "where to find") ("homework help" OR "preschool" OR "early math" OR "reading tutor" OR "writing skills") -"[For Hire]" -"for hire" -"offering" -"hire me" -"free trial"' },
  { label: 'Art & Craft', query: '("looking for" OR "need a" OR "recommend" OR "suggest" OR "where to find") ("calligraphy" OR "canvas painting" OR "watercolor" OR "digital art" OR "drawing tutor" OR "sketching") -"[For Hire]" -"for hire" -"offering" -"hire me" -"free trial"' },
  { label: 'AI & No-Code', query: '("looking for" OR "need a" OR "hiring" OR "recommend" OR "where to find") ("AI automation" OR "prompt engineering" OR "ChatGPT consulting" OR "artificial intelligence" OR "no-code") -"[For Hire]" -"for hire" -"offering" -"hire me"' },
  { label: 'Digital & Tech', query: '("looking for" OR "need a" OR "hiring" OR "recommend" OR "where to find") ("Canva" OR "graphic designer" OR "React" OR "SEO" OR "Shopify" OR "UI/UX" OR "WordPress" OR "web developer") -"[For Hire]" -"for hire" -"offering" -"hire me"' },
  { label: 'Writing & Admin', query: '("looking for" OR "need a" OR "hiring" OR "recommend" OR "where to find") ("copywriter" OR "content writer" OR "virtual assistant" OR "email marketing" OR "lead generation" OR "project management" OR "social media manager") -"[For Hire]" -"for hire" -"offering" -"hire me"' },
  { label: 'Coaching', query: '("looking for" OR "recommend a" OR "suggest a" OR "need a") ("business coach" OR "career coach" OR "executive coach" OR "interview coach" OR "leadership coach" OR "life coach" OR "study coach") -"[For Hire]" -"for hire" -"offering" -"hire me"' },
  { label: 'Gulf & Nordics Buyers', query: '("looking for" OR "need a" OR "recommend") ("UAE" OR "Dubai" OR "Qatar" OR "Saudi" OR "Kuwait" OR "Oman" OR "Bahrain" OR "Sweden" OR "Norway" OR "Denmark" OR "Finland") (tutor OR teacher OR freelancer) -"[For Hire]" -"for hire"' },
  { label: 'X.com Recs', query: 'site:x.com ("recommend a" OR "anyone know a" OR "suggest a" OR "where can I find" OR "looking for a") ("tutor" OR "designer" OR "video editor" OR "writer" OR "VA") -"for hire" -"offering" -"hire me"' },
  { label: 'Reddit r/tutoring', query: 'site:reddit.com/r/tutoring ("looking for" OR "need a tutor" OR "hiring" OR "willing to pay") -"[For Hire]" -"offering" -"for hire"' },
  { label: 'Reddit r/slavelabour', query: 'site:reddit.com/r/slavelabour "[Task]" ("developer" OR "design" OR "video" OR "tutor" OR "website" OR "Excel") -"[Offer]"' },
  { label: 'Reddit r/DesignJobs', query: 'site:reddit.com/r/DesignJobs "[Hiring]" -"[For Hire]"' },
  { label: 'Reddit r/forhire Hiring', query: 'site:reddit.com/r/forhire "[Hiring]" -"[For Hire]" ("tutor" OR "writer" OR "designer" OR "editor" OR "assistant")' },
  { label: 'Threads Direct', query: 'site:threads.net ("looking for a tutor" OR "need a freelancer" OR "recommend a tutor" OR "where to find") -"for hire" -"offering" -"hire me"' },
  { label: 'Bluesky Direct Posts', query: 'site:bsky.app/profile ("looking for a tutor" OR "need a freelancer" OR "recommend a tutor" OR "need a designer") -"for hire" -"offering" -"hire me"' },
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

    const res = await fetchWithTimeout(
      url.toString(),
      { headers: { 'x-api-key': SEARLO_API_KEY, Authorization: `Bearer ${SEARLO_API_KEY}` } },
      4500
    );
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
        (isFacebook && FB_SOUTH_ASIA_EXCLUDE_REGEX.test(combined))
      ) {
        droppedByReason.blocked_or_spam += 1;
        continue;
      }
      if (!DEMAND_BUYER_INTENT_REGEX.test(combined)) {
        droppedByReason.low_buyer_intent += 1;
        continue;
      }

      const classified = classifyNicheAndSkill(combined);
      if (!classified || (nicheFilter && classified.niche.toLowerCase() !== nicheFilter.toLowerCase())) {
        droppedByReason.niche_or_country += 1;
        continue;
      }

      const country = inferCountry(combined);
      if (countryFilter && country.toLowerCase() !== countryFilter.toLowerCase()) {
        droppedByReason.niche_or_country += 1;
        continue;
      }

      const rawDate =
        hit.date ||
        hit.published_at ||
        hit.publishedAt ||
        hit.timestamp ||
        snippet.match(/\b(\d+\s*(?:min|minute|hr|hour|day)s?\s*ago)\b/i)?.[1] ||
        null;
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
        title: title.slice(0, 180) || `${classified.skill} request`,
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
        tags: [...classified.tags, 'demand', 'buyer-intent'],
        status: 'New',
        published_at: (parsedDate || new Date(nowMs)).toISOString(),
      };

      if (strictFreshness) {
        if (!parsedDate) {
          droppedByReason.missing_date += 1;
          if (undatedFallback.length < MAX_DEMAND_LEADS) undatedFallback.push(record);
          continue;
        }
        if (parsedDate.getTime() < cutoffMs) {
          droppedByReason.stale_snippet += 1;
          continue;
        }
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

async function fetchDemandLeads(
  strictFreshness: boolean,
  nicheFilter: string,
  countryFilter: string,
  warnings: string[]
) {
  const nowMs = Date.now();
  const cutoffMs = nowMs - ROLLING_WINDOW_MS;
  const rollingCutoffIso = new Date(cutoffMs).toISOString();
  const droppedByReason: Record<string, number> = {
    stale_snippet: 0,
    missing_date: 0,
    outside_window: 0,
    blocked_or_spam: 0,
    niche_or_country: 0,
    low_buyer_intent: 0,
  };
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
const SUPPLY_STRICT_NICHE_REGEX =
  /\b(quran|tajweed|tafseer|hadith|islamic|sharia|fiqh|arabic|urdu|esl|tefl|tesol|language|bilingual|interpreter|translator|tutor|teacher|instructor|educator|curriculum|academic|researcher|sociolog|psycholog|anthropolog|geograph|historian|economi|political science|law|legal|paralegal|accountant|statistic|math|algebra|calculus|geometry|physics|chemistry|biology|homework|preschool|calligraphy|art|design|ui\/ux|ux|copywriter|content writer|editor|seo|marketing|shopify|wordpress|react|web developer|virtual assistant|project manager|customer support|ai|prompt|automation|coach|trainer)\b/i;

const HIMALAYAS_NICHE_QUERIES = [
  'teacher', 'tutor', 'ESL', 'curriculum', 'researcher', 'writer', 'designer', 'coach',
];

function classifySupplyStrict(
  text: string,
  nicheFilter: string
): { niche: NicheName; skill: string; tags: string[] } | null {
  const lower = text.toLowerCase();
  if (OFF_NICHE_NOISE_REGEX.test(lower) || !SUPPLY_STRICT_NICHE_REGEX.test(lower)) return null;

  const exact = classifyNicheAndSkill(lower);
  if (exact) {
    if (nicheFilter && exact.niche.toLowerCase() !== nicheFilter.toLowerCase()) return null;
    return exact;
  }

  let fallback: { niche: NicheName; skill: string; tags: string[] } | null = null;
  if (/\b(esl|tefl|tesol|language|bilingual|interpreter|translator|arabic|urdu|french|spanish|german|quran|islamic)\b/.test(lower)) {
    fallback = { niche: 'Languages & Islamic Studies', skill: 'Spoken Languages', tags: ['spoken-languages', 'teaching'] };
  } else if (/\b(tutor|teacher|instructor|educator|curriculum|academic|researcher|sociolog|psycholog|anthropolog|geograph|historian|economi|political science|law|legal|paralegal|accountant|statistic|math|physics|chemistry|biology)\b/.test(lower)) {
    fallback = { niche: 'Sciences, Math & Humanities', skill: 'Online Teaching', tags: ['science-academics', 'online-teaching'] };
  } else if (/\b(ai|prompt|automation|designer|ui\/ux|ux|copywriter|content writer|editor|seo|marketing|shopify|wordpress|react|web developer|virtual assistant|project manager|customer support|coach|trainer)\b/.test(lower)) {
    fallback = { niche: 'Digital, Creative & Admin', skill: 'Digital Skills', tags: ['digital-skills', 'remote-work'] };
  }

  if (!fallback) return null;
  if (nicheFilter && fallback.niche.toLowerCase() !== nicheFilter.toLowerCase()) return null;
  return fallback;
}

function mapJobGeoToCountry(geoRaw: string, fallbackText: string): string {
  const combined = `${geoRaw || ''} ${fallbackText || ''}`.trim();
  const inferred = inferCountry(combined);
  if (inferred !== 'Global / Remote') return inferred;
  const g = (geoRaw || '').toLowerCase();
  if (!g || g.includes('anywhere') || g.includes('worldwide') || g.includes('remote')) return 'Global / Remote';
  return geoRaw.slice(0, 80);
}

function parseRssItems(xml: string): Array<{ title: string; link: string; description: string; pubDate: string }> {
  const items: Array<{ title: string; link: string; description: string; pubDate: string }> = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  const stripCdata = (v: string) => v.replace(/^<!\[CDATA\[|\]\]>$/g, '').replace(/<[^>]+>/g, ' ').trim();

  for (const block of itemMatches) {
    const title = stripCdata(block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');
    const link = stripCdata(block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] || '');
    const description = stripCdata(block.match(/<description[^>]*>([\s\S]*?)<\/description>/i)?.[1] || '');
    const pubDate = stripCdata(block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1] || '');
    if (title && link) items.push({ title, link, description, pubDate });
  }
  return items;
}

async function fetchSupplyLeads(
  nicheFilter: string,
  countryFilter: string,
  warnings: string[]
): Promise<LeadRecord[]> {
  const buckets: Record<string, LeadRecord[]> = {
    himalayas: [],
    jobicy: [],
    remotefirst: [],
    remoteok: [],
  };
  const seenUrls = new Set<string>();
  const nowIso = new Date().toISOString();

  const addCandidate = (
    bucketKey: keyof typeof buckets,
    job: {
      title: string; description: string; url: string; company: string;
      geo: string; source: string; platform: string; publishedAt?: string; extraTags?: string[];
    }
  ) => {
    const link = (job.url || '').trim();
    if (!link || seenUrls.has(link) || isBlockedUrl(link)) return;

    const combined = `${job.title} ${job.company} ${job.geo} ${job.description}`.trim();
    if (!combined || SELLER_SPAM_REGEX.test(combined)) return;

    const classified = classifySupplyStrict(combined, nicheFilter);
    if (!classified) return;

    const country = mapJobGeoToCountry(job.geo, combined);
    if (countryFilter) {
      const cf = countryFilter.toLowerCase();
      const matchCountry =
        country.toLowerCase().includes(cf) ||
        (cf === 'united states' && /\b(us|usa|americas)\b/i.test(job.geo)) ||
        (cf === 'united kingdom' && /\b(uk|gb|europe)\b/i.test(job.geo));
      if (!matchCountry && country !== 'Global / Remote') return;
    }

    seenUrls.add(link);
    buckets[bucketKey].push({
      title: (job.title || `${classified.skill} opening`).slice(0, 180),
      description: (job.description || `${job.company} remote opening`).slice(0, 500),
      lead_type: 'Supply',
      country,
      location: job.geo || country,
      source: job.source,
      platform: job.platform,
      source_url: link,
      contact_url: link,
      contact_email: extractEmail(combined),
      contact_name: job.company || job.source,
      name: job.company || job.source,
      skill: classified.skill,
      skill_needed: classified.skill,
      category: classified.niche,
      niche: classified.niche,
      tags: [...classified.tags, ...(job.extraTags || []), 'supply', 'open-role'],
      status: 'New',
      published_at: job.publishedAt || nowIso,
    });
  };

  // 1. Himalayas (browse + batched niche searches)
  try {
    const browseRes = await fetchWithTimeout('https://himalayas.app/jobs/api?limit=100', {}, 6000);
    if (browseRes.ok) {
      const data = await browseRes.json();
      const jobs = Array.isArray(data?.jobs) ? data.jobs : Array.isArray(data) ? data : [];
      for (const j of jobs) {
        const loc = Array.isArray(j.locationRestrictions) ? j.locationRestrictions.join(', ') : String(j.location || 'Remote');
        addCandidate('himalayas', {
          title: String(j.title || ''),
          description: String(j.excerpt || j.description || '').replace(/<[^>]+>/g, ' '),
          url: String(j.applicationLink || j.guid || j.url || ''),
          company: String(j.companyName || 'Himalayas'),
          geo: loc, source: 'Himalayas', platform: 'himalayas.app',
          publishedAt: j.pubDate ? new Date(Number(j.pubDate) * 1000 || j.pubDate).toISOString() : nowIso,
          extraTags: ['himalayas'],
        });
      }
    } else warnings.push(`Himalayas HTTP ${browseRes.status}`);

    for (let i = 0; i < HIMALAYAS_NICHE_QUERIES.length; i += 4) {
      const batch = HIMALAYAS_NICHE_QUERIES.slice(i, i + 4);
      await Promise.all(
        batch.map(async (q) => {
          try {
            const searchRes = await fetchWithTimeout(
              `https://himalayas.app/jobs/api/search?q=${encodeURIComponent(q)}&limit=25`,
              {},
              3500
            );
            if (!searchRes.ok) return;
            const sData = await searchRes.json();
            for (const j of Array.isArray(sData?.jobs) ? sData.jobs : []) {
              const loc = Array.isArray(j.locationRestrictions) ? j.locationRestrictions.join(', ') : String(j.location || 'Remote');
              addCandidate('himalayas', {
                title: String(j.title || ''),
                description: String(j.excerpt || j.description || '').replace(/<[^>]+>/g, ' '),
                url: String(j.applicationLink || j.guid || j.url || ''),
                company: String(j.companyName || 'Himalayas'),
                geo: loc, source: 'Himalayas', platform: 'himalayas.app',
                publishedAt: j.pubDate ? new Date(Number(j.pubDate) * 1000 || j.pubDate).toISOString() : nowIso,
                extraTags: ['himalayas', `q:${q.toLowerCase()}`],
              });
            }
          } catch {
            // Skip failed keyword search without aborting other batches
          }
        })
      );
    }
  } catch (err: any) {
    warnings.push(`Himalayas error: ${err?.message || 'unknown'}`);
  }

  // 2. Jobicy
  try {
    const res = await fetchWithTimeout('https://jobicy.com/api/v2/remote-jobs?count=100', {}, 6000);
    if (res.ok) {
      const data = await res.json();
      for (const j of data?.jobs || []) {
        addCandidate('jobicy', {
          title: String(j.jobTitle || ''),
          description: String(j.jobExcerpt || j.jobDescription || '').replace(/<[^>]+>/g, ' '),
          url: String(j.url || ''), company: String(j.companyName || 'Jobicy'),
          geo: Array.isArray(j.jobGeo) ? j.jobGeo.join(', ') : String(j.jobGeo || 'Remote'),
          source: 'Jobicy', platform: 'jobicy.com',
          publishedAt: j.pubDate ? new Date(j.pubDate).toISOString() : nowIso, extraTags: ['jobicy'],
        });
      }
    } else warnings.push(`Jobicy HTTP ${res.status}`);
  } catch (err: any) { warnings.push(`Jobicy error: ${err?.message || 'unknown'}`); }

  // 3. RemoteFirstJobs RSS
  try {
    const res = await fetchWithTimeout('https://remotefirstjobs.com/rss/jobs.rss', {}, 6000);
    if (res.ok) {
      const xml = await res.text();
      for (const item of parseRssItems(xml)) {
        addCandidate('remotefirst', {
          title: item.title, description: item.description, url: item.link,
          company: 'RemoteFirstJobs', geo: 'Remote', source: 'RemoteFirstJobs', platform: 'remotefirstjobs.com',
          publishedAt: item.pubDate ? new Date(item.pubDate).toISOString() : nowIso, extraTags: ['rss'],
        });
      }
    } else warnings.push(`RemoteFirstJobs HTTP ${res.status}`);
  } catch (err: any) { warnings.push(`RemoteFirstJobs error: ${err?.message || 'unknown'}`); }

  // 4. Remote OK (capped so it doesn't crowd out other niches)
  try {
    const res = await fetchWithTimeout(
      'https://remoteok.com/api',
      { headers: { 'User-Agent': 'OpportunityHub/1.0' } },
      6000
    );
    if (res.ok) {
      const data = await res.json();
      const items = Array.isArray(data) ? data.slice(1, 80) : [];
      for (const j of items) {
        const tags = Array.isArray(j.tags) ? j.tags.join(', ') : '';
        addCandidate('remoteok', {
          title: String(j.position || j.title || ''),
          description: `${tags} ${String(j.description || '').replace(/<[^>]+>/g, ' ')}`,
          url: String(j.url || j.apply_url || ''), company: String(j.company || 'Remote OK'),
          geo: String(j.location || 'Remote'), source: 'Remote OK', platform: 'remoteok.com',
          publishedAt: j.date ? new Date(j.date).toISOString() : nowIso, extraTags: ['remoteok'],
        });
      }
    } else warnings.push(`Remote OK HTTP ${res.status}`);
  } catch (err: any) { warnings.push(`Remote OK error: ${err?.message || 'unknown'}`); }

  // Round-robin interleave across free sources
  const merged: LeadRecord[] = [];
  const keys = Object.keys(buckets) as Array<keyof typeof buckets>;
  let idx = 0;
  while (merged.length < MAX_SUPPLY_LEADS) {
    let added = false;
    for (const k of keys) {
      if (idx < buckets[k].length) {
        merged.push(buckets[k][idx]);
        added = true;
        if (merged.length >= MAX_SUPPLY_LEADS) break;
      }
    }
    if (!added) break;
    idx += 1;
  }
  return merged;
}

const SAAS_QUERIES = ['arabic quran tutor', 'english esl tutor', 'math physics chemistry tutor', 'copywriter designer'];

async function fetchSaasLeads(nicheFilter: string, warnings: string[]): Promise<LeadRecord[]> {
  const leads: LeadRecord[] = [];
  const seenUrls = new Set<string>();
  for (const q of SAAS_QUERIES) {
    if (leads.length >= MAX_SAAS_LEADS) break;
    try {
      const res = await fetchWithTimeout(
        `https://public.api.bsky.app/xrpc/app.bsky.actor.searchActors?q=${encodeURIComponent(q)}&limit=25`,
        {},
        6000
      );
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
          lead_type: 'SaaS',
          country: 'Global / Remote',
          location: 'Global / Remote',
          source: 'Bluesky',
          platform: 'bsky.app',
          source_url: profileUrl,
          contact_url: profileUrl,
          contact_email: extractEmail(bio),
          contact_name: displayName,
          name: displayName,
          skill: classified.skill,
          skill_needed: classified.skill,
          category: classified.niche,
          niche: classified.niche,
          tags: [...classified.tags, 'saas', 'bluesky-creator'],
          status: 'New',
          published_at: new Date().toISOString(),
        });
        if (leads.length >= MAX_SAAS_LEADS) break;
      }
    } catch (err: any) {
      warnings.push(`Bluesky error [${q}]: ${err?.message || 'unknown'}`);
    }
  }
  return leads.slice(0, MAX_SAAS_LEADS);
}
async function syncLeadsToSupabase(leads: LeadRecord[], warnings: string[]): Promise<number> {
  if (!leads.length || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return 0;
  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { data, error } = await supabase
      .from('leads')
      .upsert(leads, { onConflict: 'source_url', ignoreDuplicates: false })
      .select('id');
    if (error) {
      warnings.push(`Supabase upsert error: ${error.message}`);
      return 0;
    }
    return data?.length ?? leads.length;
  } catch (err: any) {
    warnings.push(`Supabase exception: ${err?.message || 'unknown'}`);
    return 0;
  }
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
    const strictFreshness =
      String(req.query.strictFreshness ?? body.strictFreshness ?? 'true').toLowerCase() !== 'false';
    const warnings: string[] = [];

    const demandResult =
      leadType === 'ALL' || leadType === 'DEMAND'
        ? await fetchDemandLeads(strictFreshness, niche, country, warnings)
        : {
            leads: [] as LeadRecord[],
            queriesExecuted: 0,
            rawHitsCount: 0,
            droppedByReason: {},
            sourceCounts: {},
            rollingCutoffIso: new Date(Date.now() - ROLLING_WINDOW_MS).toISOString(),
          };

    const supplyLeads =
      leadType === 'ALL' || leadType === 'SUPPLY'
        ? await fetchSupplyLeads(niche, country, warnings)
        : [];
    const saasLeads =
      leadType === 'ALL' || leadType === 'SAAS'
        ? await fetchSaasLeads(niche, warnings)
        : [];

    const combinedDemand = demandResult.leads.slice(0, MAX_DEMAND_LEADS);
    const combinedSupply = supplyLeads.slice(0, MAX_SUPPLY_LEADS);
    const combinedSaas = saasLeads.slice(0, MAX_SAAS_LEADS);
    const combinedLeads = [...combinedDemand, ...combinedSupply, ...combinedSaas];
    const upsertedCount = await syncLeadsToSupabase(combinedLeads, warnings);

    return res.status(200).json({
      ok: true,
      leadType,
      country,
      niche,
      strictFreshness,
      demandCount: combinedDemand.length,
      supplyCount: combinedSupply.length,
      saasCount: combinedSaas.length,
      totalReturned: combinedLeads.length,
      upsertedCount,
      queriesExecuted: demandResult.queriesExecuted,
      rawHitsCount: demandResult.rawHitsCount,
      diagnostics: {
        sourceCounts: demandResult.sourceCounts,
        droppedByReason: demandResult.droppedByReason,
        rollingCutoffIso: demandResult.rollingCutoffIso,
        strictFreshness,
      },
      warnings,
      leads: combinedLeads,
    });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || 'Unhandled error in fetch-leads' });
  }
}
