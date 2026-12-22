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
const DEMAND_UNDATED_TOPUP_TARGET = 0;

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '';
const SEARLO_API_KEY = process.env.SEARLO_API_KEY || '';
const WORQNOW_API_KEY = process.env.WORQNOW_API_KEY || '';

async function fetchWithTimeout(input: string, init: RequestInit = {}, ms = 4500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try { return await fetch(input, { ...init, signal: controller.signal }); } finally { clearTimeout(timer); }
}

const DEMAND_ALLOWED_PLATFORMS = [
  'reddit.com', 'x.com', 'twitter.com', 'threads.net', 'bsky.app', 'facebook.com', 'fb.com',
];
const STALE_SNIPPET_YEAR_REGEX = /\b(201\d|2020|2021|2022|2023|2024|2025)\b|\b\d+\s*(y|yr|yrs|year|years|mo|mos|month|months)\s*ago\b/i;

const BLOCKED_DOMAINS = [
  'quora.com', 'preply.com', 'wyzant.com', 'superprof.com', 'teacheron.com',
  'upwork.com', 'fiverr.com', 'linkedin.com', 'indeed.com', 'glassdoor.com',
  'freelancer.com', 'toptal.com', 'peopleperhour.com', 'guru.com', 'cambly.com', 'italki.com',
  'google.com', 'youtube.com', 'youtu.be', 'ziprecruiter.com', 'jobleads.com', 'seek.com', 'remotejobs.io',
  'themomproject.com', 'avilava.com', 'virtustant.com', 'thevirtualgurus.com', 'vavavirtual.com',
  'eslcafe.com', 'livelingua.com', 'findtutors.co.uk', 'tutorful.co.uk', 'universitytutor.com', 'upchieve.org',
  'collinsdictionary.com', 'dictionary.com', 'merriam-webster.com', 'cambridge.org',
  'wordreference.com', 'spanishdict.com', 'linguee.com', 'reverso.net', 'wikipedia.org',
  'kuttab.com', 'homequrantutor.com',
];
const BLOCKED_URL_PATH_REGEX = /(\/goto\?url=|\/jobs?(\/|$)|\/careers?(\/|$)|\/projects?(\/|$)|\/company\/|\/hire-|\/dictionary\/|\/translation\/)/i;
const FB_SOUTH_ASIA_EXCLUDE_REGEX = /\b(pakistan|pakistani|lahore|karachi|islamabad|rawalpindi|pkr|india|indian|delhi|mumbai|bangalore|bengaluru|hyderabad|chennai|inr|bangladesh|dhaka|chittagong|bdt)\b/i;
const SELLER_SPAM_REGEX = /(\[for hire\]|\[offer\]|\bfor hire\b|\bopen to work\b|\bavailable for (hire|work|projects|gigs|clients)\b|\blooking for (students|clients|work|a job|job|projects|gigs|opportunities|part-time|full-time|new clients|learners)\b|\bi am a (tutor|teacher|freelancer|writer|designer|developer|va|coach|translator|editor)\b|\bi('m| am) (teaching|tutoring|offering|providing|freelancing)\b|\bi (offer|provide|teach|tutor|design|write|edit|manage)\b|\bwe (offer|provide|teach|tutor|hire out)\b|\bwe are a (tutoring|recruiting|staffing|marketing|design|dev)?\s*(agency|company|institute|academy|team|studio)\b|\btutoring agency\b|\bbook a (free )?trial\b|\bfree demo\b|\bdm me for (classes|details|services|rates|prices|info)\b|\bregister now\b|\benroll now\b|\badmission(s)? open\b|\bour institute\b|\bour academy\b|\bwhatsapp me\b|\bhire me\b|\bmy portfolio\b|\bmy rates\b|\bi can help you\b|\bi can teach\b|\bservices available\b|\bget in touch for\b|\bcheck out my\b|\bsubscribe\b|\bsign up\b)/i;
const JOB_BOARD_NOISE_REGEX = /\b(now hiring|hiring now|we'?re hiring|jobs hiring|browse \d+\+|open positions|1-click apply|apply early|apply to teach|teach .+ online and earn|join .+ to teach|teacher required|minimum matric|work from home jobs|contract to hire|1099|required experience and qualifications|become a virtual assistant|best freelance .+ for hire|vetted freelance|agency|agencies|staffing|recruiting)\b/i;
const DEMAND_BUYER_INTENT_REGEX = /\b(looking for|need a|need an|need help|need someone|seeking|recommend|recommendations?|suggest|suggestions?|required|anyone know|know any|does anyone|searching for|want to hire|trying to find|looking to hire|hiring|in need of|where to find|where can i find|where do i find|willing to pay|looking to pay|my budget|\[task\])\b/i;
const OFF_NICHE_NOISE_REGEX = /\b(fitness|gym|puregym|magic: the gathering|mtg|vtuber|vroid|crypto|forex|onlyfans|adult|casino|betting|poker|gaming|world of warcraft|esports|devops|kubernetes|rust developer|solidity|web3)\b/i;

function isBlockedUrl(url: string): boolean {
  const lower = (url || '').toLowerCase();
  return BLOCKED_DOMAINS.some((d) => lower.includes(d)) || BLOCKED_URL_PATH_REGEX.test(lower);
}

function classifyNicheAndSkill(text: string): { niche: NicheName; skill: string; tags: string[] } | null {
  const lower = text.toLowerCase();
  if (OFF_NICHE_NOISE_REGEX.test(lower)) return null;
  if (/\b(quran|quraan|tajweed|tafseer|tafsir|hifz|hadith|islamiyat|islamic studies|islamic sciences|sharia|fiqh|usul\s*al-?din|asulu\s*din|aqeedah|arabic tutor|arabic teacher|arabic)\b/.test(lower)) {
    let skill = 'Arabic';
    if (/\btajweed\b/.test(lower)) skill = 'Tajweed';
    else if (/\b(tafseer|tafsir)\b/.test(lower)) skill = 'Tafseer';
    else if (/\bhadith\b/.test(lower)) skill = 'Hadith';
    else if (/\b(quran|quraan|hifz)\b/.test(lower)) skill = 'Quran';
    else if (/\b(sharia|fiqh|usul\s*al-?din|asulu\s*din)\b/.test(lower)) skill = 'Sharia and Law';
    else if (/\b(islamiyat|islamic studies|islamic sciences)\b/.test(lower)) skill = 'Islamic Sciences';
    return { niche: 'Languages & Islamic Studies', skill, tags: ['islamic-sciences', 'arabic', 'quran', 'tajweed', 'tafseer', 'hadith', 'sharia'] };
  }
  if (/\b(chinese|mandarin|french|german|pashto|punjabi|spanish|turkish|urdu|english tutor|esl|ielts|toefl|english teacher|spoken english|language tutor|interpreter|translator|translation)\b/.test(lower)) {
    let skill = 'English';
    if (/\b(chinese|mandarin)\b/.test(lower)) skill = 'Chinese';
    else if (/\bfrench\b/.test(lower)) skill = 'French';
    else if (/\bgerman\b/.test(lower)) skill = 'German';
    else if (/\bpashto\b/.test(lower)) skill = 'Pashto';
    else if (/\bpunjabi\b/.test(lower)) skill = 'Punjabi';
    else if (/\bspanish\b/.test(lower)) skill = 'Spanish';
    else if (/\bturkish\b/.test(lower)) skill = 'Turkish';
    else if (/\burdu\b/.test(lower)) skill = 'Urdu';
    return { niche: 'Languages & Islamic Studies', skill, tags: ['spoken-languages', skill.toLowerCase(), 'translation'] };
  }
  if (/\b(social research|child psychology|sharia and law|law tutor|law school|law writing|lsat|bar exam|legal|economics|microeconomics|macroeconomics|accounting|business studies|psychology|sociology|geography|anthropology|world history|history|political science|statistics)\b/.test(lower)) {
    let skill = 'Science & Academics';
    if (/\bsocial research\b/.test(lower)) skill = 'Social Research';
    else if (/\bchild psychology\b/.test(lower)) skill = 'Child Psychology';
    else if (/\b(sharia.*law)\b/.test(lower)) skill = 'Sharia and Law';
    else if (/\blaw\b/.test(lower)) skill = 'Law';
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
    return { niche: 'Sciences, Math & Humanities', skill, tags: ['science-academics', 'humanities', 'social-sciences', skill.toLowerCase().replace(/\s+/g, '-')] };
  }
  if (/\b(early mathematics|homework help|preschool teaching|preschool|reading skills|writing skills|algebra|calculus|geometry|math|maths|physics|chemistry|biology|science subject|science|general subject|computer science|gk|general knowledge)\b/.test(lower)) {
    let skill = 'Science';
    if (/\bearly mathematics\b/.test(lower)) skill = 'Early Mathematics';
    else if (/\bhomework help\b/.test(lower)) skill = 'Homework Help';
    else if (/\bpreschool\b/.test(lower)) skill = 'Preschool Teaching';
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
    return { niche: 'Sciences, Math & Humanities', skill, tags: ['mathematics', 'children-learning', 'science-academics', skill.toLowerCase().replace(/\s+/g, '-')] };
  }
  if (/\b(artificial intelligence|ai automation|ai content creation|ai prompt engineering|chatgpt consulting|no-code development|no code|art & craft|calligraphy|canvas painting|digital art|drawing|sketching|watercolor painting|canva|graphic design|react|seo|shopify|ui\/ux|web development|wordpress|content writing|copywriting|customer support|email marketing|lead generation|project management|social media management|virtual assistant|business coach|career coach|executive coach|interview coach|leadership coach|life coach|study coach)\b/.test(lower)) {
    let skill = 'Digital Skills';
    if (/\bai automation\b/.test(lower)) skill = 'AI Automation';
    else if (/\bai content creation\b/.test(lower)) skill = 'AI Content Creation';
    else if (/\bai prompt engineering\b/.test(lower)) skill = 'AI Prompt Engineering';
    else if (/\bchatgpt consulting\b/.test(lower)) skill = 'ChatGPT Consulting';
    else if (/\bartificial intelligence\b/.test(lower)) skill = 'Artificial Intelligence';
    else if (/\bno-?code\b/.test(lower)) skill = 'No-Code Development';
    else if (/\bcalligraphy\b/.test(lower)) skill = 'Calligraphy';
    else if (/\bcanvas painting\b/.test(lower)) skill = 'Canvas Painting';
    else if (/\bdigital art\b/.test(lower)) skill = 'Digital Art';
    else if (/\bdrawing\b/.test(lower)) skill = 'Drawing';
    else if (/\bsketching\b/.test(lower)) skill = 'Sketching';
    else if (/\bwatercolor painting\b/.test(lower)) skill = 'Watercolor Painting';
    else if (/\bart & craft\b/.test(lower)) skill = 'Art & Craft';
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
    else if (/\bbusiness coach\b/.test(lower)) skill = 'Business Coach';
    else if (/\bcareer coach\b/.test(lower)) skill = 'Career Coach';
    else if (/\bexecutive coach\b/.test(lower)) skill = 'Executive Coach';
    else if (/\binterview coach\b/.test(lower)) skill = 'Interview Coach';
    else if (/\bleadership coach\b/.test(lower)) skill = 'Leadership Coach';
    else if (/\blife coach\b/.test(lower)) skill = 'Life Coach';
    else if (/\bstudy coach\b/.test(lower)) skill = 'Study Coach';
    return { niche: 'Digital, Creative & Admin', skill, tags: ['digital-skills', 'creative-skills', skill.toLowerCase().replace(/[^a-z0-9]+/g, '-')] };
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
  { label: 'Quran & Islamic - West', query: '(site:reddit.com OR site:x.com OR site:threads.net OR site:facebook.com) ("looking for" OR "need a" OR "recommend" OR "kids class") ("Quran tutor" OR "Tajweed" OR "Tafseer" OR "Hifz" OR "Hadith" OR "Islamic studies") ("USA" OR "UK" OR "Canada" OR "Australia") -"[For Hire]" -"for hire" -"offering"' },
  { label: 'Quran & Islamic - Gulf', query: '(site:reddit.com OR site:x.com OR site:threads.net OR site:facebook.com) ("looking for" OR "need a" OR "recommend" OR "kids class") ("Quran tutor" OR "Tajweed" OR "Tafseer" OR "Arabic tutor" OR "Sharia" OR "Islamiyat") ("UAE" OR "Dubai" OR "Qatar" OR "Saudi" OR "Kuwait" OR "Oman" OR "Bahrain") -"[For Hire]" -"for hire" -"offering"' },
  { label: 'Languages & Translation', query: '(site:reddit.com OR site:x.com OR site:threads.net OR site:facebook.com) ("looking for" OR "need a" OR "recommend") ("Arabic tutor" OR "Urdu" OR "English tutor" OR "ESL" OR "French" OR "Spanish" OR "German" OR "Turkish" OR "Chinese" OR "Pashto" OR "Punjabi" OR "translation") -"[For Hire]" -"for hire" -"offering"' },
  { label: 'Math & Science - Global', query: '(site:reddit.com OR site:x.com OR site:threads.net) ("looking for" OR "need a" OR "recommend") ("math tutor" OR "algebra" OR "calculus" OR "geometry" OR "physics" OR "chemistry" OR "biology" OR "statistics" OR "GK") -"[For Hire]" -"for hire" -"offering"' },
  { label: 'Humanities, Law & Social', query: '(site:reddit.com OR site:x.com OR site:threads.net) ("looking for" OR "need a" OR "recommend") ("sociology" OR "social research" OR "psychology" OR "child psychology" OR "anthropology" OR "geography" OR "world history" OR "economics" OR "political science" OR "law tutor" OR "law writing") -"[For Hire]" -"for hire" -"offering"' },
  { label: 'Accounting, Business & CS', query: '(site:reddit.com OR site:x.com OR site:threads.net) ("looking for" OR "need a" OR "recommend") ("accounting tutor" OR "business studies" OR "computer science tutor") -"[For Hire]" -"for hire" -"offering"' },
  { label: 'Kids & Early Learning', query: '(site:reddit.com OR site:x.com OR site:threads.net OR site:facebook.com) ("looking for" OR "need a" OR "recommend") ("homework help" OR "preschool" OR "early math" OR "reading tutor" OR "writing skills" OR "kids class") -"[For Hire]" -"for hire" -"offering"' },
  { label: 'Art & Craft', query: '(site:reddit.com OR site:x.com OR site:threads.net) ("looking for" OR "need a" OR "recommend") ("calligraphy" OR "canvas painting" OR "watercolor" OR "digital art" OR "drawing tutor" OR "sketching") -"[For Hire]" -"for hire" -"offering"' },
  { label: 'AI & No-Code', query: '(site:reddit.com OR site:x.com OR site:threads.net) ("looking for" OR "need a" OR "hiring" OR "recommend") ("AI automation" OR "AI content" OR "prompt engineering" OR "ChatGPT consulting" OR "no-code") -"[For Hire]" -"for hire" -"offering"' },
  { label: 'Digital, Design & Web', query: '(site:reddit.com OR site:x.com OR site:threads.net) ("looking for" OR "need a" OR "hiring" OR "recommend") ("Canva" OR "graphic designer" OR "React" OR "SEO" OR "Shopify" OR "UI/UX" OR "WordPress" OR "web developer") -"[For Hire]" -"for hire" -"offering"' },
  { label: 'Writing & Admin', query: '(site:reddit.com OR site:x.com OR site:threads.net) ("looking for" OR "need a" OR "hiring" OR "recommend") ("copywriter" OR "content writer" OR "virtual assistant" OR "customer support" OR "email marketing" OR "lead generation" OR "project manager" OR "social media manager") -"[For Hire]" -"for hire" -"offering"' },
  { label: 'Coaching', query: '(site:reddit.com OR site:x.com OR site:threads.net) ("looking for" OR "recommend a" OR "need a") ("business coach" OR "career coach" OR "executive coach" OR "interview coach" OR "leadership coach" OR "life coach" OR "study coach") -"[For Hire]" -"for hire" -"offering"' },
  { label: 'Nordics Buyers', query: '(site:reddit.com OR site:x.com OR site:threads.net) ("looking for" OR "need a" OR "recommend") ("Sweden" OR "Norway" OR "Denmark" OR "Finland") ("tutor" OR "teacher" OR "freelancer" OR "translator") -"[For Hire]" -"for hire"' },
  { label: 'South Asia Local Buyers', query: '(site:reddit.com OR site:x.com) ("looking for" OR "need a" OR "recommend") ("Pakistan" OR "India" OR "Bangladesh") ("tutor" OR "teacher" OR "freelancer") -"[For Hire]" -"for hire" -"offering"' },
  { label: 'Reddit r/tutoring', query: 'site:reddit.com/r/tutoring ("looking for" OR "need a tutor" OR "hiring" OR "willing to pay") -"[For Hire]" -"offering" -"for hire"' },
  { label: 'Reddit r/slavelabour', query: 'site:reddit.com/r/slavelabour "[Task]" ("developer" OR "design" OR "tutor" OR "website" OR "writing") -"[Offer]"' },
  { label: 'Reddit r/DesignJobs', query: 'site:reddit.com/r/DesignJobs "[Hiring]" -"[For Hire]"' },
  { label: 'Reddit r/forhire Hiring', query: 'site:reddit.com/r/forhire "[Hiring]" -"[For Hire]" ("tutor" OR "writer" OR "designer" OR "editor" OR "assistant")' },
  { label: 'Threads Direct', query: 'site:threads.net ("looking for a tutor" OR "need a freelancer" OR "recommend a tutor" OR "where to find") -"for hire" -"offering" -"hire me"' },
  { label: 'Bluesky Direct Posts', query: 'site:bsky.app/profile ("looking for a tutor" OR "need a freelancer" OR "recommend a tutor" OR "need a designer") -"for hire" -"offering" -"hire me"' },
];

async function runSingleDemandQuery(
  item: { label: string; query: string }, nowMs: number, cutoffMs: number, strictFreshness: boolean,
  nicheFilter: string, countryFilter: string, seenUrls: Set<string>, droppedByReason: Record<string, number>,
  sourceCounts: Record<string, number>, leads: LeadRecord[], undatedFallback: LeadRecord[], warnings: string[]
): Promise<number> {
  try {
    const url = new URL('https://api.searlo.tech/api/v1/search/web');
    const afterDate = new Date(cutoffMs).toISOString().slice(0, 10);
    url.searchParams.set('q', `${item.query} after:${afterDate}`);
    url.searchParams.set('num', '20');
    const res = await fetchWithTimeout(url.toString(), { headers: { 'x-api-key': SEARLO_API_KEY, Authorization: `Bearer ${SEARLO_API_KEY}` } }, 4500);
    if (!res.ok) {
      warnings.push(`Searlo HTTP ${res.status} [${item.label}]: ${(await res.text().catch(() => '')).slice(0, 220) || 'no body'}`);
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
      const isAllowedDemandPlatform = DEMAND_ALLOWED_PLATFORMS.some((d) => platform.includes(d));
      if (
        !isAllowedDemandPlatform ||
        isBlockedUrl(link) ||
        STALE_SNIPPET_YEAR_REGEX.test(combined) ||
        SELLER_SPAM_REGEX.test(combined) ||
        JOB_BOARD_NOISE_REGEX.test(combined) ||
        (isFacebook && FB_SOUTH_ASIA_EXCLUDE_REGEX.test(combined))
      ) {
        droppedByReason.blocked_or_spam += 1;
        continue;
      }
      if (!DEMAND_BUYER_INTENT_REGEX.test(combined)) { droppedByReason.low_buyer_intent += 1; continue; }
      const classified = classifyNicheAndSkill(combined);
      if (!classified || (nicheFilter && classified.niche.toLowerCase() !== nicheFilter.toLowerCase())) { droppedByReason.niche_or_country += 1; continue; }
      const country = inferCountry(combined);
      if (countryFilter && country.toLowerCase() !== countryFilter.toLowerCase()) { droppedByReason.niche_or_country += 1; continue; }
      const rawDate = hit.date || hit.published_at || hit.publishedAt || hit.timestamp || snippet.match(/\b(\d+\s*(?:min|minute|hr|hour|day)s?\s*ago)\b/i)?.[1] || null;
      const parsedDate = parseRelativeOrAbsoluteDate(rawDate, nowMs);
      const sourceLabel = platform.includes('reddit.com') ? 'Reddit (Searlo)' : platform.includes('x.com') || platform.includes('twitter.com') ? 'X (Searlo)' : platform.includes('threads.net') ? 'Threads (Searlo)' : platform.includes('bsky.app') ? 'Bluesky (Searlo)' : isFacebook ? 'Facebook (Searlo)' : 'Searlo Web';
      const record: LeadRecord = {
        title: title.slice(0, 180) || `${classified.skill} request`, description: snippet.slice(0, 500), lead_type: 'Demand',
        country, location: country, source: sourceLabel, platform, source_url: link, contact_url: link,
        contact_email: extractEmail(combined), contact_name: sourceLabel, name: sourceLabel, skill: classified.skill,
        skill_needed: classified.skill, category: classified.niche, niche: classified.niche, tags: [...classified.tags, 'demand', 'buyer-intent'],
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
  } catch (err: any) { warnings.push(`Searlo error [${item.label}]: ${err?.message || 'unknown'}`); return 0; }
}

async function fetchDemandLeads(strictFreshness: boolean, nicheFilter: string, countryFilter: string, warnings: string[]) {
  const nowMs = Date.now(), cutoffMs = nowMs - ROLLING_WINDOW_MS, rollingCutoffIso = new Date(cutoffMs).toISOString();
  const droppedByReason: Record<string, number> = { stale_snippet: 0, missing_date: 0, outside_window: 0, blocked_or_spam: 0, niche_or_country: 0, low_buyer_intent: 0 };
  const sourceCounts: Record<string, number> = {}, leads: LeadRecord[] = [], undatedFallback: LeadRecord[] = [], seenUrls = new Set<string>();
  let queriesExecuted = 0, rawHitsCount = 0;
  if (!SEARLO_API_KEY) {
    warnings.push('SEARLO_API_KEY is missing in environment variables.');
    return { leads, queriesExecuted, rawHitsCount, droppedByReason, sourceCounts, rollingCutoffIso };
  }
  for (let i = 0; i < DEMAND_QUERIES.length; i += 5) {
    if (leads.length >= MAX_DEMAND_LEADS) break;
    const batch = DEMAND_QUERIES.slice(i, i + 5);
    queriesExecuted += batch.length;
    const counts = await Promise.all(batch.map((item) => runSingleDemandQuery(item, nowMs, cutoffMs, strictFreshness, nicheFilter, countryFilter, seenUrls, droppedByReason, sourceCounts, leads, undatedFallback, warnings)));
    rawHitsCount += counts.reduce((sum, n) => sum + n, 0);
  }
  if (strictFreshness && DEMAND_UNDATED_TOPUP_TARGET > 0 && undatedFallback.length > 0 && leads.length < DEMAND_UNDATED_TOPUP_TARGET) {
    const topup = undatedFallback.slice(0, DEMAND_UNDATED_TOPUP_TARGET - leads.length);
    for (const r of topup) { sourceCounts[r.source] = (sourceCounts[r.source] || 0) + 1; leads.push(r); }
  }
  return { leads, queriesExecuted, rawHitsCount, droppedByReason, sourceCounts, rollingCutoffIso };
}
const SUPPLY_STRICT_NICHE_REGEX = /\b(quran|tajweed|tafseer|hadith|islamic|sharia|fiqh|arabic|urdu|esl|tefl|tesol|language|bilingual|interpreter|translator|tutor|teacher|instructor|educator|curriculum|academic|researcher|sociolog|psycholog|anthropolog|geograph|historian|economi|political science|law|legal|paralegal|accountant|statistic|math|algebra|calculus|geometry|physics|chemistry|biology|homework|preschool|calligraphy|art|design|ui\/ux|ux|copywriter|content writer|editor|seo|marketing|shopify|wordpress|react|web developer|virtual assistant|project manager|customer support|ai|prompt|automation|coach|trainer)\b/i;
const HIMALAYAS_NICHE_QUERIES = ['teacher', 'tutor', 'ESL', 'curriculum', 'researcher', 'writer', 'designer', 'coach'];
const WORQNOW_SUPPLY_QUERIES = ['online tutor', 'math teacher', 'english teacher', 'quran teacher', 'arabic tutor', 'science tutor', 'graphic designer', 'virtual assistant'];

function classifySupplyStrict(text: string, nicheFilter: string): { niche: NicheName; skill: string; tags: string[] } | null {
  const lower = text.toLowerCase();
  if (OFF_NICHE_NOISE_REGEX.test(lower) || !SUPPLY_STRICT_NICHE_REGEX.test(lower)) return null;
  const exact = classifyNicheAndSkill(lower);
  if (exact) return nicheFilter && exact.niche.toLowerCase() !== nicheFilter.toLowerCase() ? null : exact;
  let fb: { niche: NicheName; skill: string; tags: string[] } | null = null;
  if (/\b(esl|tefl|tesol|language|bilingual|interpreter|translator|arabic|urdu|french|spanish|german|quran|islamic)\b/.test(lower)) fb = { niche: 'Languages & Islamic Studies', skill: 'Spoken Languages', tags: ['spoken-languages', 'teaching'] };
  else if (/\b(tutor|teacher|instructor|educator|curriculum|academic|researcher|sociolog|psycholog|anthropolog|geograph|historian|economi|political science|law|legal|paralegal|accountant|statistic|math|physics|chemistry|biology)\b/.test(lower)) fb = { niche: 'Sciences, Math & Humanities', skill: 'Online Teaching', tags: ['science-academics', 'online-teaching'] };
  else if (/\b(ai|prompt|automation|designer|ui\/ux|ux|copywriter|content writer|editor|seo|marketing|shopify|wordpress|react|web developer|virtual assistant|project manager|customer support|coach|trainer)\b/.test(lower)) fb = { niche: 'Digital, Creative & Admin', skill: 'Digital Skills', tags: ['digital-skills', 'remote-work'] };
  return fb && (!nicheFilter || fb.niche.toLowerCase() === nicheFilter.toLowerCase()) ? fb : null;
}

function mapJobGeoToCountry(geoRaw: string, fallbackText: string): string {
  const inferred = inferCountry(`${geoRaw || ''} ${fallbackText || ''}`.trim());
  if (inferred !== 'Global / Remote') return inferred;
  const g = (geoRaw || '').toLowerCase();
  return !g || g.includes('anywhere') || g.includes('worldwide') || g.includes('remote') ? 'Global / Remote' : geoRaw.slice(0, 80);
}

function parseRssItems(xml: string) {
  const strip = (v: string) => v.replace(/^<!\[CDATA\[|\]\]>$/g, '').replace(/<[^>]+>/g, ' ').trim();
  return (xml.match(/<item\b[\s\S]*?<\/item>/gi) || []).map((b) => ({
    title: strip(b.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || ''),
    link: strip(b.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] || ''),
    description: strip(b.match(/<description[^>]*>([\s\S]*?)<\/description>/i)?.[1] || ''),
    pubDate: strip(b.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1] || ''),
  })).filter((i) => i.title && i.link);
}

async function fetchSupplyLeads(nicheFilter: string, countryFilter: string, warnings: string[]): Promise<LeadRecord[]> {
  const buckets: Record<'himalayas' | 'jobicy' | 'remotefirst' | 'worqnow', LeadRecord[]> = { himalayas: [], jobicy: [], remotefirst: [], worqnow: [] };
  const seenUrls = new Set<string>(), nowIso = new Date().toISOString();
  const addCandidate = (b: keyof typeof buckets, j: { title: string; description: string; url: string; company: string; geo: string; source: string; platform: string; publishedAt?: string; extraTags?: string[] }) => {
    const link = (j.url || '').trim();
    if (!link || seenUrls.has(link) || isBlockedUrl(link)) return;
    const combined = `${j.title} ${j.company} ${j.geo} ${j.description}`.trim();
    if (!combined) return;
    const classified = classifySupplyStrict(combined, nicheFilter);
    if (!classified) return;
    const country = mapJobGeoToCountry(j.geo, combined);
    if (countryFilter) {
      const cf = countryFilter.toLowerCase();
      if (!country.toLowerCase().includes(cf) && !(cf === 'united states' && /\b(us|usa|americas)\b/i.test(j.geo)) && !(cf === 'united kingdom' && /\b(uk|gb|europe)\b/i.test(j.geo)) && country !== 'Global / Remote') return;
    }
    seenUrls.add(link);
    buckets[b].push({
      title: (j.title || `${classified.skill} opening`).slice(0, 180), description: (j.description || `${j.company} remote opening`).slice(0, 500),
      lead_type: 'Supply', country, location: j.geo || country, source: j.source, platform: j.platform, source_url: link, contact_url: link,
      contact_email: extractEmail(combined), contact_name: j.company || j.source, name: j.company || j.source, skill: classified.skill,
      skill_needed: classified.skill, category: classified.niche, niche: classified.niche, tags: [...classified.tags, ...(j.extraTags || []), 'supply', 'open-role'],
      status: 'New', published_at: j.publishedAt || nowIso,
    });
  };

  try {
    const browseRes = await fetchWithTimeout('https://himalayas.app/jobs/api?limit=100', {}, 6000);
    if (browseRes.ok) {
      const data = await browseRes.json();
      for (const j of Array.isArray(data?.jobs) ? data.jobs : Array.isArray(data) ? data : []) {
        addCandidate('himalayas', { title: String(j.title || ''), description: String(j.excerpt || j.description || '').replace(/<[^>]+>/g, ' '), url: String(j.applicationLink || j.guid || j.url || ''), company: String(j.companyName || 'Himalayas'), geo: Array.isArray(j.locationRestrictions) ? j.locationRestrictions.join(', ') : String(j.location || 'Remote'), source: 'Himalayas', platform: 'himalayas.app', publishedAt: j.pubDate ? new Date(Number(j.pubDate) * 1000 || j.pubDate).toISOString() : nowIso, extraTags: ['himalayas'] });
      }
    } else warnings.push(`Himalayas HTTP ${browseRes.status}`);
    for (let i = 0; i < HIMALAYAS_NICHE_QUERIES.length; i += 4) {
      await Promise.all(HIMALAYAS_NICHE_QUERIES.slice(i, i + 4).map(async (q) => {
        try {
          const r = await fetchWithTimeout(`https://himalayas.app/jobs/api/search?q=${encodeURIComponent(q)}&limit=25`, {}, 3500);
          if (!r.ok) return;
          const d = await r.json();
          for (const j of Array.isArray(d?.jobs) ? d.jobs : []) addCandidate('himalayas', { title: String(j.title || ''), description: String(j.excerpt || j.description || '').replace(/<[^>]+>/g, ' '), url: String(j.applicationLink || j.guid || j.url || ''), company: String(j.companyName || 'Himalayas'), geo: Array.isArray(j.locationRestrictions) ? j.locationRestrictions.join(', ') : String(j.location || 'Remote'), source: 'Himalayas', platform: 'himalayas.app', publishedAt: j.pubDate ? new Date(Number(j.pubDate) * 1000 || j.pubDate).toISOString() : nowIso, extraTags: ['himalayas', `q:${q.toLowerCase()}`] });
        } catch {}
      }));
    }
  } catch (e: any) { warnings.push(`Himalayas error: ${e?.message || 'unknown'}`); }

  try {
    const r = await fetchWithTimeout('https://jobicy.com/api/v2/remote-jobs?count=100', {}, 6000);
    if (r.ok) for (const j of (await r.json())?.jobs || []) addCandidate('jobicy', { title: String(j.jobTitle || ''), description: String(j.jobExcerpt || j.jobDescription || '').replace(/<[^>]+>/g, ' '), url: String(j.url || ''), company: String(j.companyName || 'Jobicy'), geo: Array.isArray(j.jobGeo) ? j.jobGeo.join(', ') : String(j.jobGeo || 'Remote'), source: 'Jobicy', platform: 'jobicy.com', publishedAt: j.pubDate ? new Date(j.pubDate).toISOString() : nowIso, extraTags: ['jobicy'] });
    else warnings.push(`Jobicy HTTP ${r.status}`);
  } catch (e: any) { warnings.push(`Jobicy error: ${e?.message || 'unknown'}`); }

  try {
    const r = await fetchWithTimeout('https://remotefirstjobs.com/rss/jobs.rss', {}, 6000);
    if (r.ok) for (const i of parseRssItems(await r.text())) addCandidate('remotefirst', { title: i.title, description: i.description, url: i.link, company: 'RemoteFirstJobs', geo: 'Remote', source: 'RemoteFirstJobs', platform: 'remotefirstjobs.com', publishedAt: i.pubDate ? new Date(i.pubDate).toISOString() : nowIso, extraTags: ['rss'] });
    else warnings.push(`RemoteFirstJobs HTTP ${r.status}`);
  } catch (e: any) { warnings.push(`RemoteFirstJobs error: ${e?.message || 'unknown'}`); }

  if (WORQNOW_API_KEY) {
    let rawCount = 0;
    for (const q of WORQNOW_SUPPLY_QUERIES) {
      try {
        const u = new URL('https://api.worqnow.ai/api/v1/search');
        u.searchParams.set('query', q); u.searchParams.set('remote_jobs_only', 'true'); u.searchParams.set('date_posted', '3days'); u.searchParams.set('sort', 'newest');
        const r = await fetchWithTimeout(u.toString(), { headers: { Authorization: `Bearer ${WORQNOW_API_KEY}`, 'Content-Type': 'application/json' } }, 5000);
        if (!r.ok) { warnings.push(`WorqNow HTTP ${r.status} [${q}]`); continue; }
        const d = await r.json();
        const jobs = Array.isArray(d) ? d : d?.data || d?.jobs || [];
        rawCount += jobs.length;
        for (const j of jobs) addCandidate('worqnow', { title: String(j.job_title || j.title || ''), description: String(j.job_description || j.description || '').replace(/<[^>]+>/g, ' '), url: String(j.job_apply_link || j.apply_link || j.url || ''), company: String(j.job_publisher || j.source || 'WorqNow'), geo: String(j.job_country || j.location || 'Remote'), source: `WorqNow (${j.job_publisher || j.source || 'Jobs'})`, platform: 'worqnow.ai', publishedAt: j.job_posted_at_datetime_utc || j.posted_at || nowIso, extraTags: ['worqnow'] });
      } catch (e: any) { warnings.push(`WorqNow error [${q}]: ${e?.message || 'unknown'}`); }
    }
    console.log('WORQNOW_SUMMARY', JSON.stringify({ queries: WORQNOW_SUPPLY_QUERIES.length, rawCount, kept: buckets.worqnow.length }));
  } else warnings.push('WORQNOW_API_KEY is missing in environment variables.');

  console.log('SUPPLY_BUCKETS', JSON.stringify({ himalayas: buckets.himalayas.length, jobicy: buckets.jobicy.length, remotefirst: buckets.remotefirst.length, worqnow: buckets.worqnow.length }));

  const merged: LeadRecord[] = [], keys = Object.keys(buckets) as Array<keyof typeof buckets>;
  let idx = 0;
  while (merged.length < MAX_SUPPLY_LEADS) {
    let added = false;
    for (const k of keys) if (idx < buckets[k].length) { merged.push(buckets[k][idx]); added = true; if (merged.length >= MAX_SUPPLY_LEADS) break; }
    if (!added) break;
    idx += 1;
  }
  return merged;
}
const BLUESKY_SAAS_QUERIES = [
  'invoice OR invoicing OR billing', 'CRM OR "lead tracking" OR pipeline',
  'scheduling OR booking OR calendar', 'analytics OR dashboard OR reporting',
  'automation OR workflow OR Zapier', 'AI OR copilot OR assistant',
  'freelance OR agency OR client', 'marketing OR email OR newsletter',
  'project management OR tasks OR Kanban', 'inventory OR POS OR ecommerce',
];

async function fetchSaasLeads(nicheFilter: string, warnings: string[]): Promise<LeadRecord[]> {
  const leads: LeadRecord[] = [], seenUris = new Set<string>(), nowIso = new Date().toISOString();
  for (let i = 0; i < BLUESKY_SAAS_QUERIES.length; i += 2) {
    if (leads.length >= MAX_SAAS_LEADS) break;
    const batch = BLUESKY_SAAS_QUERIES.slice(i, i + 2);
    await Promise.all(batch.map(async (q) => {
      try {
        const u = new URL('https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts');
        u.searchParams.set('q', q); u.searchParams.set('limit', '25');
        const r = await fetchWithTimeout(u.toString(), {}, 4500);
        if (!r.ok) { warnings.push(`Bluesky HTTP ${r.status} [${q}]`); return; }
        const posts: any[] = (await r.json())?.posts || [];
        for (const p of posts) {
          if (leads.length >= MAX_SAAS_LEADS) break;
          const uri = String(p?.uri || '');
          if (!uri || seenUris.has(uri)) continue;
          seenUris.add(uri);
          const text = String(p?.record?.text || '').trim();
          if (!text || OFF_NICHE_NOISE_REGEX.test(text.toLowerCase())) continue;
          const handle = String(p?.author?.handle || 'bluesky.user');
          const rkey = uri.split('/').pop() || '';
          const webUrl = rkey ? `https://bsky.app/profile/${handle}/post/${rkey}` : `https://bsky.app/profile/${handle}`;
          const classified = classifyNicheAndSkill(text) || { niche: 'Digital, Creative & Admin' as NicheName, skill: 'SaaS Workflow', tags: ['saas', 'productivity'] };
          if (nicheFilter && classified.niche.toLowerCase() !== nicheFilter.toLowerCase()) continue;
          leads.push({
            title: text.slice(0, 180), description: text.slice(0, 500), lead_type: 'SaaS',
            country: inferCountry(text), location: 'Global / Remote', source: 'Bluesky', platform: 'bsky.app',
            source_url: webUrl, contact_url: webUrl, contact_email: extractEmail(text),
            contact_name: p?.author?.displayName || handle, name: p?.author?.displayName || handle,
            skill: classified.skill, skill_needed: classified.skill, category: classified.niche, niche: classified.niche,
            tags: [...classified.tags, 'saas', 'bluesky'], status: 'New',
            published_at: p?.record?.createdAt || p?.indexedAt || nowIso,
          });
        }
      } catch (e: any) { warnings.push(`Bluesky error [${q}]: ${e?.message || 'unknown'}`); }
    }));
  }
  return leads;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST' && req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const body = typeof req.body === 'string' ? (() => { try { return JSON.parse(req.body); } catch { return {}; } })() : (req.body || {});
  const rawType = String(body.leadType || body.type || req.query?.leadType || 'ALL').toUpperCase();
  const nicheFilter = String(body.niche || req.query?.niche || '').trim();
  const countryFilter = String(body.country || req.query?.country || '').trim();
  const strictFreshness = body.strictFreshness !== false && String(req.query?.strictFreshness || 'true') !== 'false';
  const warnings: string[] = [];

  const runDemand = rawType === 'ALL' || rawType === 'DEMAND';
  const runSupply = rawType === 'ALL' || rawType === 'SUPPLY';
  const runSaas = rawType === 'ALL' || rawType === 'SAAS';

  const [demandRes, supplyLeads, saasLeads] = await Promise.all([
    runDemand ? fetchDemandLeads(strictFreshness, nicheFilter, countryFilter, warnings) : Promise.resolve({ leads: [] as LeadRecord[], queriesExecuted: 0, rawHitsCount: 0, droppedByReason: {}, sourceCounts: {}, rollingCutoffIso: new Date(Date.now() - ROLLING_WINDOW_MS).toISOString() }),
    runSupply ? fetchSupplyLeads(nicheFilter, countryFilter, warnings) : Promise.resolve([] as LeadRecord[]),
    runSaas ? fetchSaasLeads(nicheFilter, warnings) : Promise.resolve([] as LeadRecord[]),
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
    } catch (e: any) { warnings.push(`Supabase client error: ${e?.message || 'unknown'}`); }
  } else if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) warnings.push('Supabase credentials missing; skipping DB upsert.');

  const diagnostics = {
    demandCount: demandRes.leads.length, supplyCount: supplyLeads.length, saasCount: saasLeads.length,
    upsertedCount, queriesExecuted: demandRes.queriesExecuted, rawHitsCount: demandRes.rawHitsCount,
    rollingCutoffIso: demandRes.rollingCutoffIso, sourceCounts: demandRes.sourceCounts,
    droppedByReason: demandRes.droppedByReason, warningsCount: warnings.length,
  };
  console.log('FETCH_LEADS_DIAGNOSTICS', JSON.stringify(diagnostics));
  console.log('FETCH_LEADS_WARNINGS', JSON.stringify(warnings));

  return res.status(200).json({
    ok: true, demandCount: demandRes.leads.length, supplyCount: supplyLeads.length,
    saasCount: saasLeads.length, totalFetched: combined.length, upsertedCount,
    diagnostics, warnings, leads: combined,
  });
}
