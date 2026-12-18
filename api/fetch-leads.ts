import { createClient, SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const SEARLO_API_KEY = process.env.SEARLO_API_KEY || process.env.SERP_API_KEY || process.env.SEARLO_KEY || "";
const SEARLO_SEARCH_URL = process.env.SEARLO_SEARCH_URL || "https://api.searlo.tech/api/v1/search/web";
const BSKY_IDENTIFIER = process.env.BSKY_IDENTIFIER || "";
const BSKY_APP_PASSWORD = process.env.BSKY_APP_PASSWORD || "";

const MAX_DEMAND_LEADS = 200, MAX_SUPPLY_LEADS = 30, MAX_SAAS_LEADS = 20, MAX_DEMAND_QUERIES = 24;
const MAX_DEMAND_AGE_HOURS = 72, MAX_RECENT_SNIPPET_DAYS = 14, MAX_FB_SCAN_LIMIT = 400;

export interface CountryConfig { code: string; label: string; gl: string; queryTerm: string; }
export const SUPPORTED_COUNTRIES: Record<string, CountryConfig> = {
  US: { code: "US", label: "United States", gl: "us", queryTerm: "USA" },
  UK: { code: "UK", label: "United Kingdom", gl: "uk", queryTerm: "UK" },
  CA: { code: "CA", label: "Canada", gl: "ca", queryTerm: "Canada" },
  AU: { code: "AU", label: "Australia", gl: "au", queryTerm: "Australia" },
  DE: { code: "DE", label: "Germany", gl: "de", queryTerm: "Germany" },
  AE: { code: "AE", label: "United Arab Emirates", gl: "ae", queryTerm: "UAE" },
  SA: { code: "SA", label: "Saudi Arabia", gl: "sa", queryTerm: "Saudi Arabia" },
  QA: { code: "QA", label: "Qatar", gl: "qa", queryTerm: "Qatar" },
  KW: { code: "KW", label: "Kuwait", gl: "kw", queryTerm: "Kuwait" },
  SG: { code: "SG", label: "Singapore", gl: "sg", queryTerm: "Singapore" },
  NZ: { code: "NZ", label: "New Zealand", gl: "nz", queryTerm: "New Zealand" },
  NL: { code: "NL", label: "Netherlands", gl: "nl", queryTerm: "Netherlands" },
  FR: { code: "FR", label: "France", gl: "fr", queryTerm: "France" },
  SE: { code: "SE", label: "Sweden", gl: "se", queryTerm: "Sweden" },
  NO: { code: "NO", label: "Norway", gl: "no", queryTerm: "Norway" },
  CH: { code: "CH", label: "Switzerland", gl: "ch", queryTerm: "Switzerland" },
};

export const SKILL_QUERY_SETS: Record<string, string[]> = {
  "Languages & Islamic Studies": ["Arabic teacher", "Arabic tutor", "Quran tutor", "Quran teacher", "English tutor", "English teacher", "Sharia teacher", "Islamic studies tutor"],
  "Sciences & Math": ["physics tutor", "chemistry tutor", "biology tutor", "math tutor", "maths tutor", "calculus tutor"],
  "Humanities & Social Sciences": ["history tutor", "geography tutor", "psychology tutor", "anthropology tutor", "economics tutor"],
  "Digital, Creative & Admin": ["freelance writer", "copywriter", "virtual assistant", "video editor", "graphic designer"],
};

export const REDDIT_DEMAND_QUERIES: string[] = [
  'site:reddit.com ("looking for" OR "need" OR "seeking" OR "anyone recommend") ("Arabic tutor" OR "Arabic teacher" OR "Quran tutor" OR "English tutor" OR "maths tutor" OR "math tutor")',
  'site:reddit.com ("looking for" OR "need" OR "seeking" OR "anyone recommend") ("physics tutor" OR "chemistry tutor" OR "biology tutor" OR "history tutor" OR "psychology tutor" OR "economics tutor")',
  'site:reddit.com ("looking for" OR "need a") ("freelance writer" OR "copywriter" OR "virtual assistant" OR "video editor" OR "graphic designer")',
];

export const WEB_DEMAND_QUERIES: string[] = [
  '("looking for" OR "need a" OR "seeking") ("Arabic tutor" OR "Quran tutor" OR "English tutor" OR "maths tutor" OR "math tutor") -site:quora.com',
  '("looking for" OR "need a" OR "hiring") ("freelance writer" OR "copywriter" OR "virtual assistant" OR "video editor" OR "graphic designer") -site:quora.com',
];
export const BLOCKED_DOMAINS_OR_HOSTS = new Set<string>([
  "quora.com", "www.quora.com", "tiktok.com", "vm.tiktok.com", "ghanadeal.com", "spires.co", "mytutor.co.uk",
  "tutorful.co.uk", "firsttutors.com", "varsitytutors.com", "wyzant.com", "preply.com", "italki.com",
  "superprof.com", "superprof.co.uk", "teacheron.com", "urbanpro.com", "craigslist.org", "gumtree.com",
  "kijiji.ca", "olx.com", "indeed.com", "linkedin.com", "glassdoor.com", "upwork.com", "fiverr.com",
]);

export const EXCLUDED_SOUTH_ASIA_REGEX = /\b(pakistan|pakistani|india|indian|bangladesh|bangladeshi|sri\s+lanka|sri\s+lankan|nepal|nepali|lahore|karachi|islamabad|rawalpindi|faisalabad|multan|peshawar|delhi|mumbai|bangalore|bengaluru|hyderabad|chennai|kolkata|pune|dhaka|chittagong|pkr|inr|bdt|rupees?|taka)\b/i;
export const CLASSIFIED_AGENCY_SPAM_REGEX = /\b(offered\s+by|contact\s+advertiser|post\s+free\s+ads?|classifieds?|visa|passports?|immigration|embassy|agency|agencies|consultancy|consulting\s+firm|find\s+a\s+tutor|online\s+\w+\s+tutors?\s+in\b|how\s+\w+\s+works|our\s+tutors?|vetted\s+tutors?|private\s+tutors?\s+in\b|flexible\s+and\s+affordable|cookie\s+preferences|necessary\s+cookies|join\s+our\s+team|team\s+of\s+professional\s+tutors)\b/i;
export const SELLER_PROMO_REGEX = /\b(i\s+(am|'m)\s+(an?\s+)?(certified\s+|experienced\s+|qualified\s+|native\s+|passionate\s+)?(teacher|tutor|writer|copywriter|editor|designer|developer|marketer|va|instructor|coach)|i\s+teach\b|i\s+tutor\b|i\s+offer\b|offering\s+(online\s+)?(classes|lessons|tutoring|services|sessions)|online\s+classes\s+available|classes\s+available|book\s+a\s+(trial|lesson|session|call)|my\s+rates|per\s+hour\s+rate|hourly\s+rate|dm\s+me\s+(for|if|to)|message\s+me\s+(for|if|to)|contact\s+me\s+(for|to|at)|available\s+for\s+(hire|work|tutoring|lessons)|native\s+\w+\s+speaker\s+here|let\s+me\s+know\s+if\s+you\s+(want|need)\s+(to\s+learn|help|a\s+tutor)|whatsapp\s+me|inbox\s+me|spots?\s+open|becoming\s+a\s+tutor|where\s+are\s+students\s+looking)\b/i;
export const ACADEMY_SCHOOL_REGEX = /\b(academy|institute|school\s+of|madrasa|learning\s+center|training\s+center|enroll\s+now|admissions?\s+open|course\s+catalog|syllabus|tuition\s+center)\b/i;
export const JOB_POST_REGEX = /\b(we\s+are\s+hiring\s+a\s+full[\s-]?time|job\s+description|responsibilities:|qualifications:|benefits\s+include|salary\s+range|apply\s+now\s+at)\b/i;
export const UNPAID_LOW_VALUE_REGEX = /\b(unpaid|volunteer|internship|rev[\s-]?share|revenue\s+share|exposure\s+only|for\s+free)\b/i;
export const STALE_RELATIVE_DATE_REGEX = /\b(\d+\s*(y|yr|yrs|year|years|mo|mos|month|months)\s+ago|\d+\s*(mo|mos|y|yr|yrs))\b/i;
export const PURE_ENGINEERING_NOISE_REGEX = /\b(kubernetes|k8s|docker|terraform|ci\/cd|devops|microservices|webpack|vite|babel|compiler|kernel|rust\s+crate|golang|c\+\+|sql\s+engine|postgres|redis|kafka|graphql|sdk|cli\s+tool|api\s+gateway|observability|telemetry|debug\s+profiler|git\s+hook|npm\s+package|github\s+action)\b/i;
export const NICHE_OR_CREATOR_RELEVANCE_REGEX = /\b(tutor|tutoring|teacher|teaching|coach|coaching|mentor|mentoring|course|courses|lesson|lessons|classroom|student|students|school|education|edtech|learning|study|arabic|quran|english|islamic|sharia|physics|chemistry|biology|math|maths|calculus|history|geography|psychology|anthropology|economics|freelance|freelancer|writer|writing|copywriting|editor|designer|design|video\s+editor|virtual\s+assistant|client|clients|booking|scheduling|invoicing|curriculum|flashcards|quiz)\b/i;
export const SUPPLY_TARGET_ROLE_REGEX = /\b(tutor|tutoring|teacher|teaching|instructor|adjunct|faculty|educator|coach|coaching|mentor|mentoring|arabic|quran|english|islamic|sharia|physics|chemistry|biology|math|maths|mathematics|calculus|statistics|history|geography|psychology|anthropology|economics|freelance\s+writer|content\s+writer|copywriter|copywriting|editor|video\s+editor|graphic\s+designer|visual\s+designer|brand\s+designer|virtual\s+assistant|executive\s+assistant|admin\s+assistant)\b/i;
let cachedSupabaseClient: SupabaseClient | null = null;
export function getSupabaseClient(): SupabaseClient | null {
  if (cachedSupabaseClient) return cachedSupabaseClient;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return null;
  cachedSupabaseClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  return cachedSupabaseClient;
}
export function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}
export function cleanHtmlText(input?: string | null): string {
  if (!input) return "";
  return String(input).replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/\s+/g, " ").trim();
}
export function isOpenableHttpsUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try { const u = new URL(rawUrl.trim()); return u.protocol === "https:" || u.protocol === "http:"; } catch { return false; }
}
export function safeHostname(rawUrl?: string | null, fallback = "web"): string {
  if (!rawUrl) return fallback;
  try { return new URL(String(rawUrl).trim()).hostname.replace(/^www\./i, "").toLowerCase() || fallback; } catch { return fallback; }
}
export function isGoogleGotoRedirect(rawUrl?: string | null): boolean {
  if (!rawUrl) return false;
  try { const u = new URL(String(rawUrl).trim()); return u.hostname.includes("google.com") && u.pathname.startsWith("/goto"); } catch { return false; }
}
export function isFacebookUrl(rawUrl?: string | null): boolean {
  const host = safeHostname(rawUrl, "");
  return host === "facebook.com" || host.endsWith(".facebook.com") || host === "fb.com" || host.endsWith(".fb.com") || /facebook\.com|fb\.com/i.test(String(rawUrl || ""));
}
export function isBlockedDomainUrl(rawUrl?: string | null): boolean {
  const host = safeHostname(rawUrl, "");
  if (!host) return false;
  for (const b of BLOCKED_DOMAINS_OR_HOSTS) if (host === b || host.endsWith(`.${b}`)) return true;
  return false;
}
export function unwrapDestinationUrl(rawUrl?: string | null): string {
  if (!rawUrl) return "";
  try {
    const p = new URL(String(rawUrl).trim());
    const wrapped = p.searchParams.get("url") || p.searchParams.get("u") || "";
    return wrapped && isOpenableHttpsUrl(wrapped) ? wrapped : p.toString();
  } catch { return String(rawUrl).trim(); }
}
export function extractDirectEmail(text?: string | null): string | null {
  const m = String(text || "").match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return m ? m[0].toLowerCase() : null;
}
export function extractExternalContactLink(text?: string | null, fallbackUrl = ""): string {
  const m = String(text || "").match(/https?:\/\/[^\s"'<>)]+/i);
  return m && isOpenableHttpsUrl(m[0]) ? m[0] : fallbackUrl || "";
    }
export function getRollingCutoffIso(hours = MAX_DEMAND_AGE_HOURS): string {
  return new Date(Date.now() - hours * 3600_000).toISOString();
}
export function parseFlexibleDate(raw?: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const d = new Date(raw > 1e12 ? raw : raw * 1000);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const s = String(raw).trim();
  if (!s) return null;
  if (/^\d{10,13}$/.test(s)) {
    const n = Number(s);
    const d = new Date(s.length >= 13 ? n : n * 1000);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const rel = s.match(/(\d+)\s*(minute|min|hour|hr|day|d)s?\s*ago/i);
  if (rel) {
    const n = Number(rel[1]), u = rel[2].toLowerCase();
    return new Date(Date.now() - n * (u.startsWith("min") ? 60_000 : u.startsWith("h") ? 3_600_000 : 86_400_000)).toISOString();
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
export function isWithin72Hours(isoDateStr?: string | null): boolean {
  if (!isoDateStr) return false;
  const ageHours = (Date.now() - new Date(isoDateStr).getTime()) / 3600_000;
  return !Number.isNaN(ageHours) && ageHours >= -24 && ageHours <= MAX_DEMAND_AGE_HOURS;
}
export function hasOldSnippetDate(text?: string | null): boolean {
  if (!text) return false;
  if (STALE_RELATIVE_DATE_REGEX.test(text) || /\b(\d+\s*(mo|mos|month|months|yr|yrs|year|years)|\d+\s*w)\b/i.test(text)) return true;
  const w = text.match(/\b(\d+)\s*w\b/i);
  if (w && Number(w[1]) * 7 > MAX_RECENT_SNIPPET_DAYS) return true;
  const maxAgeMs = MAX_DEMAND_AGE_HOURS * 3600_000;
  for (const raw of text.match(/\b(20\d{2})[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12]\d|3[01])\b/g) || []) {
    const t = new Date(raw).getTime();
    if (!Number.isNaN(t) && Date.now() - t > maxAgeMs) return true;
  }
  const mRe = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*";
  for (const m of text.match(new RegExp(`\\b(?:${mRe}\\s+\\d{1,2},?\\s+\\d{4}|\\d{1,2}\\s+${mRe},?\\s+\\d{4})\\b`, "gi")) || []) {
    const t = new Date(m.replace(/\bSept\b/i, "Sep")).getTime();
    if (!Number.isNaN(t) && Date.now() - t > maxAgeMs) return true;
  }
  const now = new Date();
  for (const m of text.match(new RegExp(`\\b(?:${mRe}\\s+\\d{1,2}|\\d{1,2}\\s+${mRe})\\b`, "gi")) || []) {
    const cand = new Date(`${m.replace(/\bSept\b/i, "Sep")} ${now.getUTCFullYear()}`);
    if (Number.isNaN(cand.getTime())) continue;
    if (cand.getTime() - now.getTime() > 48 * 3600_000) cand.setUTCFullYear(now.getUTCFullYear() - 1);
    if (now.getTime() - cand.getTime() > maxAgeMs) return true;
  }
  return false;
}
export function evaluateDemandFreshness(params: { publishedRaw?: unknown; snippetText?: string | null; strictFreshness?: boolean; maxAgeHours?: number; }) {
  const maxAgeHours = params.maxAgeHours ?? MAX_DEMAND_AGE_HOURS;
  const strictFreshness = params.strictFreshness ?? true;
  const parsedIso = parseFlexibleDate(params.publishedRaw);
  const hasExplicitDate = Boolean(parsedIso);
  if (hasOldSnippetDate(params.snippetText)) return { fresh: false, hasExplicitDate, publishedIso: parsedIso, reason: "stale_snippet" as const };
  if (hasExplicitDate && parsedIso) {
    const ageHours = (Date.now() - new Date(parsedIso).getTime()) / 3600_000;
    if (ageHours < -24 || ageHours > maxAgeHours) return { fresh: false, hasExplicitDate: true, publishedIso: parsedIso, reason: "outside_window" as const };
    return { fresh: true, hasExplicitDate: true, publishedIso: parsedIso };
  }
  return strictFreshness ? { fresh: false, hasExplicitDate: false, publishedIso: null, reason: "missing_date" as const } : { fresh: true, hasExplicitDate: false, publishedIso: null };
}
export function shuffleArray<T>(items: T[]): T[] {
  const arr = Array.isArray(items) ? [...items] : [];
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}
export interface SkillDetails { primarySkill: string; category: string; tags: string[]; }
export interface LeadRecord {
  id: string; title: string; description: string; lead_type: "Demand" | "Supply" | "SaaS";
  country: string; location: string; source: string; platform: string; source_url: string; contact_url: string;
  contact_email: string | null; contact_name: string | null; name: string | null; skill: string; skill_needed: string;
  category: string; niche: string; tags: string[]; status: string; published_at: string; created_at: string;
}
export interface DemandDiagnostics {
  sourceCounts: Record<string, number>;
  droppedByReason: { stale_snippet: number; missing_date: number; outside_window: number; blocked_or_spam: number; niche_or_country: number; low_buyer_intent: number; };
  rollingCutoffIso: string; strictFreshness: boolean;
}
export interface QualifyDemandParams {
  title: string; description: string; sourceUrl: string; contactUrl?: string; contactEmail?: string | null; contactName?: string | null;
  sourceName: string; platformName: string; publishedRaw: unknown; nowIso: string; fallbackCountry?: string;
  targetCountry?: string; targetNiche?: string; skillHint?: string; strictFreshness?: boolean; diagnostics?: DemandDiagnostics;
}
export function resolveCountries(rawCountry?: string | null): CountryConfig[] {
  const cleaned = String(rawCountry || "ALL").trim().toUpperCase();
  if (!cleaned || ["ALL", "ANY", "GLOBAL"].includes(cleaned)) return Object.values(SUPPORTED_COUNTRIES);
  for (const c of Object.values(SUPPORTED_COUNTRIES)) if (cleaned === c.code || cleaned === c.label.toUpperCase() || cleaned === c.queryTerm.toUpperCase()) return [c];
  return Object.values(SUPPORTED_COUNTRIES);
}
export function resolveSkills(rawNiche?: string | null): string[] {
  const cleaned = String(rawNiche || "ALL").trim().toLowerCase();
  if (!cleaned || ["all", "any", "general"].includes(cleaned)) return Object.values(SKILL_QUERY_SETS).flat();
  const matched: string[] = [];
  for (const [cat, skills] of Object.entries(SKILL_QUERY_SETS)) {
    if (cat.toLowerCase().includes(cleaned)) matched.push(...skills);
    for (const s of skills) if (s.toLowerCase().includes(cleaned) || cleaned.includes(s.toLowerCase())) matched.push(s);
  }
  return matched.length ? Array.from(new Set(matched)) : Object.values(SKILL_QUERY_SETS).flat();
}
export function pickBuyerPhrasesForSkill(skillText?: string | null): string[] {
  return /tutor|teacher|instructor|arabic|quran|english|sharia|islamic|physics|chemistry|biology|math|maths|calculus|history|geography|psychology|anthropology|economics/.test(String(skillText || "").toLowerCase())
    ? ["looking for a tutor", "need a tutor", "looking for a teacher", "need a teacher", "anyone recommend a tutor", "looking for online tutor"]
    : ["looking for a", "need a", "looking to hire", "hiring a", "anyone recommend", "help me find"];
}
export function inferSkillDetails(text?: string | null): SkillDetails {
  const lower = String(text || "").toLowerCase();
  const map: Array<[RegExp, string, string, string[]]> = [
    [/\b(quran|tajweed|hifz|qiraat)\b/, "Quran Tutor", "Languages & Islamic Studies", ["quran", "tutoring", "islamic-studies"]],
    [/\b(sharia|fiqh|islamic\s+studies|aqeedah)\b/, "Islamic Studies Teacher", "Languages & Islamic Studies", ["islamic-studies", "sharia", "tutoring"]],
    [/\b(arabic)\b/, "Arabic Tutor", "Languages & Islamic Studies", ["arabic", "language", "tutoring"]],
    [/\b(english)\b/, "English Tutor", "Languages & Islamic Studies", ["english", "language", "tutoring"]],
    [/\b(physics)\b/, "Physics Tutor", "Sciences & Math", ["physics", "science", "tutoring"]],
    [/\b(chemistry)\b/, "Chemistry Tutor", "Sciences & Math", ["chemistry", "science", "tutoring"]],
    [/\b(biology)\b/, "Biology Tutor", "Sciences & Math", ["biology", "science", "tutoring"]],
    [/\b(calculus|algebra|geometry|statistics|maths?|math)\b/, "Math Tutor", "Sciences & Math", ["math", "tutoring"]],
    [/\b(history|apush|us\s+history|world\s+history)\b/, "History Tutor", "Humanities & Social Sciences", ["history", "humanities", "tutoring"]],
    [/\b(geography)\b/, "Geography Tutor", "Humanities & Social Sciences", ["geography", "humanities", "tutoring"]],
    [/\b(psychology)\b/, "Psychology Tutor", "Humanities & Social Sciences", ["psychology", "humanities", "tutoring"]],
    [/\b(anthropology)\b/, "Anthropology Tutor", "Humanities & Social Sciences", ["anthropology", "humanities", "tutoring"]],
    [/\b(economics|econ)\b/, "Economics Tutor", "Humanities & Social Sciences", ["economics", "tutoring"]],
    [/\b(copywriter|copywriting)\b/, "Copywriter", "Digital, Creative & Admin", ["copywriting", "writing", "freelance"]],
    [/\b(writer|content\s+writer|ghostwriter|freelance\s+writer)\b/, "Freelance Writer", "Digital, Creative & Admin", ["writing", "content", "freelance"]],
    [/\b(virtual\s+assistant|va\b|executive\s+assistant)\b/, "Virtual Assistant", "Digital, Creative & Admin", ["virtual-assistant", "admin", "remote"]],
    [/\b(video\s+editor|video\s+editing|premiere|capcut|after\s+effects)\b/, "Video Editor", "Digital, Creative & Admin", ["video-editing", "creative", "freelance"]],
    [/\b(graphic\s+designer|graphic\s+design|logo|brand\s+design|figma|canva)\b/, "Graphic Designer", "Digital, Creative & Admin", ["graphic-design", "creative", "freelance"]],
    [/\b(coach|coaching|mentor|mentoring)\b/, "Coach & Mentor", "Languages & Islamic Studies", ["coaching", "mentoring", "creator"]],
  ];
  for (const [re, primarySkill, category, tags] of map) if (re.test(lower)) return { primarySkill, category, tags };
  return { primarySkill: "Online Tutor", category: "Languages & Islamic Studies", tags: ["tutoring", "online-learning"] };
}
export function matchesNicheFilter(text?: string | null, rawNiche?: string | null): boolean {
  const cleaned = String(rawNiche || "ALL").trim().toLowerCase();
  if (!cleaned || ["all", "any", "general"].includes(cleaned)) return true;
  const lower = String(text || "").toLowerCase();
  const info = inferSkillDetails(lower);
  return info.category.toLowerCase().includes(cleaned) || info.primarySkill.toLowerCase().includes(cleaned) || info.tags.some((t) => t.toLowerCase().includes(cleaned)) || lower.includes(cleaned);
}
export function matchesNicheAndAudienceFilter(text?: string | null, rawNiche?: string | null): boolean {
  const lower = String(text || "").toLowerCase();
  if (PURE_ENGINEERING_NOISE_REGEX.test(lower)) return false;
  if (rawNiche && !["all", "any", "general"].includes(rawNiche.trim().toLowerCase()) && !matchesNicheFilter(lower, rawNiche)) return false;
  return NICHE_OR_CREATOR_RELEVANCE_REGEX.test(lower);
}
export function inferCountryFromText(text?: string | null, fallbackCountry = "Global / Remote"): string {
  const lower = String(text || "").toLowerCase();
  const checks: Array<[string, RegExp]> = [
    ["United States", /\b(united\s+states|usa|u\.s\.a\.|america|american|new\s+york|california|texas|florida|apush|sat|act)\b/i],
    ["United Kingdom", /\b(united\s+kingdom|\buk\b|britain|british|england|london|manchester|birmingham|gcse|a[\s-]?level)\b/i],
    ["Canada", /\b(canada|canadian|toronto|vancouver|montreal|ottawa|ontario|alberta)\b/i],
    ["Australia", /\b(australia|australian|sydney|melbourne|brisbane|perth)\b/i],
    ["Germany", /\b(germany|german|berlin|munich|hamburg|frankfurt)\b/i],
    ["United Arab Emirates", /\b(united\s+arab\s+emirates|\buae\b|dubai|abu\s+dhabi|sharjah)\b/i],
    ["Saudi Arabia", /\b(saudi\s+arabia|saudi|\bksa\b|riyadh|jeddah|makkah|madinah)\b/i],
    ["Qatar", /\b(qatar|doha)\b/i], ["Kuwait", /\b(kuwait)\b/i], ["Singapore", /\b(singapore)\b/i],
    ["New Zealand", /\b(new\s+zealand|auckland|wellington)\b/i], ["Netherlands", /\b(netherlands|dutch|amsterdam|rotterdam)\b/i],
    ["France", /\b(france|french|paris|lyon)\b/i], ["Sweden", /\b(sweden|swedish|stockholm)\b/i],
    ["Norway", /\b(norway|norwegian|oslo)\b/i], ["Switzerland", /\b(switzerland|swiss|zurich|geneva)\b/i],
  ];
  for (const [label, re] of checks) if (re.test(lower)) return label;
  return fallbackCountry || "Global / Remote";
}
export function matchesCountryFilter(detectedCountry?: string | null, rawCountry?: string | null): boolean {
  const target = String(rawCountry || "ALL").trim().toUpperCase();
  if (!target || ["ALL", "ANY", "GLOBAL"].includes(target)) return true;
  const expected = resolveCountries(target).map((c) => c.label.toUpperCase());
  const detected = String(detectedCountry || "").toUpperCase();
  return expected.includes(detected) || detected === "GLOBAL / REMOTE";
}
export function scoreBuyerIntent(combinedText?: string | null): number {
  const lower = String(combinedText || "").toLowerCase();
  const hit = /\b((looking\s+for|need|seeking|want\s+to\s+hire|hiring|anyone\s+recommend|recommendations?\s+for|help\s+me\s+find|where\s+can\s+i\s+find)\s+(a|an|some|good|experienced|private|online|my|our)?\s*(tutor|tutors|teacher|teachers|instructor|coach|writer|copywriter|editor|designer|virtual\s+assistant|va))\b/.test(lower)
    || /\b(looking\s+for\s+(a\s+|an\s+|someone\s+to\s+)?(teach\s+)?(math|maths|physics|chemistry|biology|arabic|quran|english|islamic|sharia|history|geography|psychology|anthropology|economics)(\s+(tutor|teacher|class|help|online))?)\b/.test(lower)
    || /\b(i\s+need\s+someone\s+to\s+teach\s+(arabic|quran|english|math|maths|physics|chemistry|biology))\b/.test(lower);
  if (!hit) return 0;
  let score = 50;
  if (/\b(my\s+(son|daughter|child|kid|kids)|for\s+my\s+(son|daughter|child|kid)|for\s+myself|i\s+am\s+looking|i'm\s+looking|we\s+need|our\s+team|need\s+help\s+with)\b/.test(lower)) score += 20;
  if (/\b(online|remote|zoom|google\s+meet|1[\s-]?on[\s-]?1|one[\s-]?on[\s-]?one|private)\b/.test(lower)) score += 15;
  if (/\b(budget|pay|paid|rate|hourly|monthly|asap|urgent|this\s+week|starting\s+soon)\b/.test(lower)) score += 15;
  return Math.min(score, 100);
}
export async function qualifyAndBuildDemandLead(params: QualifyDemandParams): Promise<LeadRecord | null> {
  const diag = params.diagnostics;
  const combinedText = `${params.title} ${params.description} ${params.skillHint || ""}`.trim();
  const bodyText = `${params.title} ${params.description}`.trim();
  if (!bodyText || bodyText.length < 18) return null;
  const freshness = evaluateDemandFreshness({ publishedRaw: params.publishedRaw, snippetText: bodyText, strictFreshness: params.strictFreshness ?? true });
  if (!freshness.fresh) { if (diag && freshness.reason) diag.droppedByReason[freshness.reason] += 1; return null; }
  if (isGoogleGotoRedirect(params.sourceUrl) || isGoogleGotoRedirect(params.contactUrl) || isBlockedDomainUrl(params.sourceUrl) || isBlockedDomainUrl(params.contactUrl) || EXCLUDED_SOUTH_ASIA_REGEX.test(bodyText) || CLASSIFIED_AGENCY_SPAM_REGEX.test(bodyText) || SELLER_PROMO_REGEX.test(bodyText) || ACADEMY_SCHOOL_REGEX.test(bodyText) || JOB_POST_REGEX.test(bodyText) || UNPAID_LOW_VALUE_REGEX.test(bodyText)) {
    if (diag) diag.droppedByReason.blocked_or_spam += 1;
    return null;
  }
  if (params.targetNiche && !matchesNicheFilter(combinedText, params.targetNiche)) { if (diag) diag.droppedByReason.niche_or_country += 1; return null; }
  if (scoreBuyerIntent(bodyText) < 50) { if (diag) diag.droppedByReason.low_buyer_intent += 1; return null; }
  const detectedCountry = inferCountryFromText(bodyText, params.fallbackCountry || "Global / Remote");
  if (params.targetCountry && !matchesCountryFilter(detectedCountry, params.targetCountry)) { if (diag) diag.droppedByReason.niche_or_country += 1; return null; }
  const skillInfo = inferSkillDetails(combinedText);
  if (diag) diag.sourceCounts[params.sourceName] = (diag.sourceCounts[params.sourceName] || 0) + 1;
  return {
    id: generateUuid(), title: params.title && params.title.length >= 8 ? params.title.slice(0, 140) : `${skillInfo.primarySkill} — ${bodyText.slice(0, 95)}`,
    description: params.description.slice(0, 500), lead_type: "Demand", country: detectedCountry, location: detectedCountry,
    source: params.sourceName, platform: params.platformName, source_url: params.sourceUrl, contact_url: params.contactUrl || params.sourceUrl,
    contact_email: params.contactEmail || null, contact_name: params.contactName || null, name: params.contactName || null,
    skill: skillInfo.primarySkill, skill_needed: skillInfo.primarySkill, category: skillInfo.category, niche: skillInfo.category,
    tags: Array.from(new Set([...skillInfo.tags, "demand", "buyer", freshness.hasExplicitDate ? "fresh-72h" : "unverified-date"])),
    status: "New", published_at: freshness.publishedIso || params.nowIso, created_at: params.nowIso,
  };
                                     }
export interface DemandFetchParams { country?: string; niche?: string; limit?: number; maxQueries?: number; strictFreshness?: boolean; warnings?: string[]; }
export async function fetchMixedCountrySkillDemand(params: DemandFetchParams = {}): Promise<{ leads: LeadRecord[]; queriesExecuted: number; rawHitsCount: number; diagnostics: DemandDiagnostics; }> {
  const warnings = params.warnings || [], targetCountry = (params.country || "ALL").trim(), targetNiche = (params.niche || "ALL").trim();
  const strictFreshness = params.strictFreshness ?? true, maxTarget = Math.min(Math.max(Number(params.limit) || MAX_DEMAND_LEADS, 1), MAX_DEMAND_LEADS);
  const maxQueries = Math.min(Math.max(Number(params.maxQueries) || MAX_DEMAND_QUERIES, 1), MAX_DEMAND_QUERIES);
  const nowIso = new Date().toISOString(), leads: LeadRecord[] = [], seenUrls = new Set<string>();
  let queriesExecuted = 0, rawHitsCount = 0, rateLimited = false;
  const diagnostics: DemandDiagnostics = { sourceCounts: {}, droppedByReason: { stale_snippet: 0, missing_date: 0, outside_window: 0, blocked_or_spam: 0, niche_or_country: 0, low_buyer_intent: 0 }, rollingCutoffIso: getRollingCutoffIso(MAX_DEMAND_AGE_HOURS), strictFreshness };

  await Promise.allSettled(['"looking for" tutor', '"need a" tutor', '"anyone recommend" tutor', '"looking for" Arabic OR Quran OR English tutor', '"looking for" math OR maths OR physics OR chemistry tutor', '"looking for" writer OR copywriter OR "virtual assistant" OR editor'].map(async (rq) => {
    if (leads.length >= maxTarget) return; queriesExecuted += 1;
    try {
      const rUrl = new URL("https://www.reddit.com/search.json");
      rUrl.searchParams.set("q", rq); rUrl.searchParams.set("sort", "new"); rUrl.searchParams.set("t", "week"); rUrl.searchParams.set("limit", "50");
      const res = await fetch(rUrl.toString(), { headers: { Accept: "application/json", "User-Agent": "web:opportunity-hub:1.0 (by /u/opp_hub_bot)" }, signal: AbortSignal.timeout(7500) });
      if (!res.ok) { warnings.push(`Reddit direct HTTP ${res.status} [${rq}]`); return; }
      const children = ((await res.json()) as { data?: { children?: Array<{ data?: Record<string, unknown> }> } })?.data?.children || [];
      rawHitsCount += children.length;
      for (const child of children) {
        if (leads.length >= maxTarget) break;
        const post = child?.data || {}, permalink = String(post.permalink || ""), link = permalink ? `https://www.reddit.com${permalink}` : "";
        if (!link || seenUrls.has(link.toLowerCase())) continue;
        const title = cleanHtmlText(String(post.title || "")), desc = cleanHtmlText(String(post.selftext || title)).slice(0, 600);
        const cand = await qualifyAndBuildDemandLead({ title, description: desc, sourceUrl: link, contactUrl: link, contactEmail: extractDirectEmail(`${title} ${desc}`), contactName: String(post.author || "reddit.com"), sourceName: "Reddit Direct", platformName: "reddit.com", publishedRaw: Number(post.created_utc || 0) || null, nowIso, fallbackCountry: "Global / Remote", targetCountry, targetNiche, skillHint: rq, strictFreshness, diagnostics });
        if (cand) { seenUrls.add(link.toLowerCase()); leads.push(cand); }
      }
    } catch (e) { warnings.push(`Reddit direct error [${rq}]: ${e instanceof Error ? e.message : String(e)}`); }
  }));

  if (leads.length < maxTarget) {
    const cutoffSec = Math.floor((Date.now() - MAX_DEMAND_AGE_HOURS * 3600_000) / 1000);
    await Promise.allSettled(["looking for tutor", "looking for writer", "looking for designer", "need virtual assistant"].map(async (hq) => {
      if (leads.length >= maxTarget) return; queriesExecuted += 1;
      try {
        const hnUrl = new URL("https://hn.algolia.com/api/v1/search_by_date");
        hnUrl.searchParams.set("query", hq); hnUrl.searchParams.set("numericFilters", `created_at_i>${cutoffSec}`); hnUrl.searchParams.set("hitsPerPage", "30");
        const res = await fetch(hnUrl.toString(), { signal: AbortSignal.timeout(6500) });
        if (!res.ok) return;
        const hits = ((await res.json()) as { hits?: Record<string, unknown>[] })?.hits || [];
        rawHitsCount += hits.length;
        for (const hit of hits) {
          if (leads.length >= maxTarget) break;
          const objectId = String(hit.objectID || ""), link = String(hit.url || (objectId ? `https://news.ycombinator.com/item?id=${objectId}` : ""));
          if (!link || seenUrls.has(link.toLowerCase())) continue;
          const title = cleanHtmlText(String(hit.title || hit.story_title || "")), desc = cleanHtmlText(String(hit.comment_text || hit.story_text || title)).slice(0, 600);
          const cand = await qualifyAndBuildDemandLead({ title, description: desc, sourceUrl: link, contactUrl: objectId ? `https://news.ycombinator.com/item?id=${objectId}` : link, contactEmail: extractDirectEmail(`${title} ${desc}`), contactName: String(hit.author || "news.ycombinator.com"), sourceName: "Hacker News", platformName: "news.ycombinator.com", publishedRaw: hit.created_at_i ?? hit.created_at, nowIso, fallbackCountry: "Global / Remote", targetCountry, targetNiche, skillHint: hq, strictFreshness, diagnostics });
          if (cand) { seenUrls.add(link.toLowerCase()); leads.push(cand); }
        }
      } catch (e) { warnings.push(`HN Algolia error [${hq}]: ${e instanceof Error ? e.message : String(e)}`); }
    }));
  }

  if (!SEARLO_API_KEY) warnings.push("SEARLO_API_KEY not set; Searlo Demand search skipped.");
  else if (leads.length < maxTarget) {
    const countries = resolveCountries(targetCountry), skills = shuffleArray(resolveSkills(targetNiche));
    const isSpecificCountry = Boolean(targetCountry) && !["ALL", "ANY", "GLOBAL"].includes(targetCountry.toUpperCase()) && countries.length === 1;
    const tasks = [
      ...REDDIT_DEMAND_QUERIES.map((q, i) => ({ q, country: countries[0] || SUPPORTED_COUNTRIES.US, skill: `Reddit Buyer ${i}`, phrase: "reddit", sourceLabel: "Reddit via Searlo" })),
      ...WEB_DEMAND_QUERIES.map((q, i) => ({ q, country: countries[1] || SUPPORTED_COUNTRIES.UK, skill: `Web Buyer ${i}`, phrase: "web", sourceLabel: "Web via Searlo" })),
    ];
    for (let i = 0; i < Math.min(skills.length, Math.max(maxQueries - tasks.length, 2)); i++) {
      const skill = skills[i], c = countries[i % countries.length], phrase = pickBuyerPhrasesForSkill(skill)[i % 3];
      const base = isSpecificCountry ? `"${phrase}" "${skill}" ${c.queryTerm} -site:quora.com` : `"${phrase}" "${skill}" -site:quora.com`;
      tasks.push({ q: i % 2 === 0 ? `site:reddit.com ${base}` : base, country: c, skill, phrase, sourceLabel: i % 2 === 0 ? "Reddit via Searlo" : "Web via Searlo" });
    }
    const runSearlo = async (task: (typeof tasks)[number], perQueryLimit: number, includeDate: boolean) => {
      const u = new URL(SEARLO_SEARCH_URL);
      u.searchParams.set("q", task.q); u.searchParams.set("gl", task.country.gl); u.searchParams.set("hl", "en"); u.searchParams.set("limit", String(perQueryLimit));
      if (includeDate) u.searchParams.set("dateRestrict", "d3");
      const res = await fetch(u.toString(), { method: "GET", headers: { Accept: "application/json", "x-api-key": SEARLO_API_KEY, "User-Agent": "OpportunityHubCollector/1.0" }, signal: AbortSignal.timeout(9000) });
      return { ok: res.ok, status: res.status, rawText: await res.text().catch(() => "") };
    };
    for (let i = 0; i < tasks.length; i += 2) {
      if (leads.length >= maxTarget || rawHitsCount >= MAX_FB_SCAN_LIMIT || rateLimited) break;
      await Promise.allSettled(tasks.slice(i, i + 2).map(async (task) => {
        if (leads.length >= maxTarget || rawHitsCount >= MAX_FB_SCAN_LIMIT || rateLimited) return;
        queriesExecuted += 1;
        try {
          let out = await runSearlo(task, Math.min(10, Math.max(MAX_FB_SCAN_LIMIT - rawHitsCount, 1)), true);
          if (!out.ok && out.status === 400 && out.rawText.includes("DATE_FILTER_UNAVAILABLE")) out = await runSearlo(task, Math.min(10, Math.max(MAX_FB_SCAN_LIMIT - rawHitsCount, 1)), false);
          if (!out.ok) { if (out.status === 429) rateLimited = true; warnings.push(`Searlo Demand HTTP ${out.status} [${task.skill}]: ${out.rawText.slice(0, 110)}`); return; }
          const data = JSON.parse(out.rawText || "{}") as { organic?: Record<string, unknown>[]; results?: Record<string, unknown>[] };
          const items = Array.isArray(data.organic) ? data.organic : Array.isArray(data.results) ? data.results : [];
          rawHitsCount += items.length;
          for (const item of items) {
            if (leads.length >= maxTarget) break;
            const link = unwrapDestinationUrl(String(item.link || item.url || item.href || ""));
            if (!link || !isOpenableHttpsUrl(link) || isGoogleGotoRedirect(link) || isBlockedDomainUrl(link) || seenUrls.has(link.toLowerCase())) continue;
            const title = cleanHtmlText(String(item.title || item.name || "")), desc = cleanHtmlText(String(item.snippet || item.description || title)).slice(0, 600), host = safeHostname(link, "web");
            const cand = await qualifyAndBuildDemandLead({ title, description: desc, sourceUrl: link, contactUrl: extractExternalContactLink(`${title} ${desc}`, link) || link, contactEmail: extractDirectEmail(`${title} ${desc}`), contactName: host, sourceName: task.sourceLabel, platformName: host, publishedRaw: item.date || item.published_at || item.created_at || null, nowIso, fallbackCountry: isSpecificCountry ? task.country.label : "Global / Remote", targetCountry: isSpecificCountry ? "ALL" : targetCountry, targetNiche, skillHint: `${task.skill} ${task.phrase}`, strictFreshness, diagnostics });
            if (cand) { seenUrls.add(link.toLowerCase()); leads.push(cand); }
          }
        } catch (e) { warnings.push(`Searlo Demand error [${task.skill}]: ${e instanceof Error ? e.message : String(e)}`); }
      }));
    }
  }
  return { leads: shuffleArray(leads).slice(0, maxTarget), queriesExecuted, rawHitsCount, diagnostics };
                                   }
export interface SupplyFetchParams { country?: string; niche?: string; limit?: number; warnings?: string[]; }
export async function fetchSupplyLeads(params: SupplyFetchParams = {}): Promise<LeadRecord[]> {
  const warnings = params.warnings || [], targetCountry = (params.country || "ALL").trim(), targetNiche = (params.niche || "ALL").trim();
  const maxTarget = Math.min(Math.max(Number(params.limit) || MAX_SUPPLY_LEADS, 1), MAX_SUPPLY_LEADS), nowIso = new Date().toISOString();
  const leads: LeadRecord[] = [], seenUrls = new Set<string>();
  const pushLead = (title: string, company: string, desc: string, applyUrl: string, source: string, platform: string, location: string, publishedAt: unknown) => {
    if (leads.length >= maxTarget || !title || !applyUrl || !isOpenableHttpsUrl(applyUrl) || seenUrls.has(applyUrl.toLowerCase())) return;
    const titleAndCompany = `${title} ${company}`.trim(), combined = `${titleAndCompany} ${desc}`.trim();
    if (PURE_ENGINEERING_NOISE_REGEX.test(combined.toLowerCase()) || EXCLUDED_SOUTH_ASIA_REGEX.test(`${location} ${titleAndCompany}`) || !SUPPLY_TARGET_ROLE_REGEX.test(titleAndCompany.toLowerCase()) || !matchesNicheFilter(titleAndCompany, targetNiche)) return;
    const country = inferCountryFromText(`${location} ${desc}`, "Global / Remote");
    if (!matchesCountryFilter(country, targetCountry)) return;
    const skillInfo = inferSkillDetails(titleAndCompany);
    seenUrls.add(applyUrl.toLowerCase());
    leads.push({ id: generateUuid(), title: `${title} — ${company}`.slice(0, 140), description: cleanHtmlText(desc).slice(0, 500), lead_type: "Supply", country, location: location || "Remote", source, platform, source_url: applyUrl, contact_url: applyUrl, contact_email: extractDirectEmail(desc), contact_name: company, name: company, skill: skillInfo.primarySkill, skill_needed: skillInfo.primarySkill, category: skillInfo.category, niche: skillInfo.category, tags: Array.from(new Set([...skillInfo.tags, "supply", "remote-role"])), status: "New", published_at: parseFlexibleDate(publishedAt) || nowIso, created_at: nowIso });
  };
  await Promise.allSettled([
    (async () => { try { const r = await fetch("https://himalayas.app/jobs/api?limit=30", { signal: AbortSignal.timeout(6000) }); if (!r.ok) return warnings.push(`Himalayas HTTP ${r.status}`); const d = JSON.parse((await r.text().catch(() => "")) || "{}") as { jobs?: Record<string, unknown>[] }; for (const j of d.jobs || []) pushLead(String(j.title || ""), String(j.companyName || "Remote Team"), String(j.description || j.excerpt || ""), String(j.applicationLink || j.guid || ""), "Himalayas", "himalayas.app", Array.isArray(j.locationRestrictions) ? j.locationRestrictions.join(", ") : "Remote", j.pubDate ?? nowIso); } catch (e) { warnings.push(`Himalayas error: ${e instanceof Error ? e.message : String(e)}`); } })(),
    (async () => { try { const r = await fetch("https://jobicy.com/api/v2/remote-jobs?count=30", { signal: AbortSignal.timeout(6000) }); if (!r.ok) return warnings.push(`Jobicy HTTP ${r.status}`); const d = JSON.parse((await r.text().catch(() => "")) || "{}") as { jobs?: Record<string, unknown>[] }; for (const j of d.jobs || []) pushLead(String(j.jobTitle || ""), String(j.companyName || "Remote Team"), String(j.jobDescription || j.jobExcerpt || ""), String(j.url || ""), "Jobicy", "jobicy.com", String(j.jobGeo || "Remote"), j.pubDate ?? nowIso); } catch (e) { warnings.push(`Jobicy error: ${e instanceof Error ? e.message : String(e)}`); } })(),
    (async () => { try { const r = await fetch("https://remotive.com/api/remote-jobs?limit=35", { signal: AbortSignal.timeout(6000) }); if (!r.ok) return warnings.push(`Remotive HTTP ${r.status}`); const d = JSON.parse((await r.text().catch(() => "")) || "{}") as { jobs?: Record<string, unknown>[] }; for (const j of d.jobs || []) pushLead(String(j.title || ""), String(j.company_name || "Remote Team"), String(j.description || ""), String(j.url || ""), "Remotive", "remotive.com", String(j.candidate_required_location || "Remote"), j.publication_date ?? nowIso); } catch (e) { warnings.push(`Remotive error: ${e instanceof Error ? e.message : String(e)}`); } })(),
    (async () => { try { const r = await fetch("https://www.arbeitnow.com/api/job-board-api", { signal: AbortSignal.timeout(6000) }); if (!r.ok) return warnings.push(`Arbeitnow HTTP ${r.status}`); const d = JSON.parse((await r.text().catch(() => "")) || "{}") as { data?: Record<string, unknown>[] }; for (const j of d.data || []) pushLead(String(j.title || ""), String(j.company_name || "Remote Team"), String(j.description || ""), String(j.url || ""), "Arbeitnow", "arbeitnow.com", String(j.location || "Remote"), j.created_at ?? nowIso); } catch (e) { warnings.push(`Arbeitnow error: ${e instanceof Error ? e.message : String(e)}`); } })(),
    (async () => { try { const r = await fetch("https://remoteok.com/api", { headers: { Accept: "application/json", "User-Agent": "OpportunityHubCollector/1.0" }, signal: AbortSignal.timeout(6000) }); if (!r.ok) return warnings.push(`RemoteOK HTTP ${r.status}`); const json = JSON.parse((await r.text().catch(() => "")) || "[]") as unknown; for (const j of Array.isArray(json) ? (json.slice(1) as Record<string, unknown>[]) : []) pushLead(String(j.position || j.title || ""), String(j.company || "Remote Team"), String(j.description || ""), String(j.apply_url || j.url || ""), "RemoteOK", "remoteok.com", String(j.location || "Remote"), j.date ?? nowIso); } catch (e) { warnings.push(`RemoteOK error: ${e instanceof Error ? e.message : String(e)}`); } })(),
  ]);
  return shuffleArray(leads).slice(0, maxTarget);
}
export interface SaasFetchParams { niche?: string; limit?: number; warnings?: string[]; }
export interface VercelRequestLike { method?: string; query?: Record<string, string | string[] | undefined>; body?: Record<string, unknown> | null; }
export interface VercelResponseLike { status: (code: number) => VercelResponseLike; json: (data: unknown) => void; end: (chunk?: string) => void; setHeader: (name: string, value: string) => void; }
let cachedBskySession: { accessJwt: string; expiresAt: number } | null = null;
async function getBlueskySessionToken(warnings: string[]): Promise<string | null> {
  if (!BSKY_IDENTIFIER || !BSKY_APP_PASSWORD) return null;
  if (cachedBskySession && Date.now() < cachedBskySession.expiresAt) return cachedBskySession.accessJwt;
  try {
    const res = await fetch("https://bsky.social/xrpc/com.atproto.server.createSession", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ identifier: BSKY_IDENTIFIER, password: BSKY_APP_PASSWORD }), signal: AbortSignal.timeout(5500) });
    const rawText = await res.text().catch(() => "");
    if (!res.ok) { warnings.push(`Bluesky createSession HTTP ${res.status}: ${rawText.slice(0, 100)}`); return null; }
    const parsed = JSON.parse(rawText || "{}") as { accessJwt?: string };
    if (!parsed.accessJwt) { warnings.push("Bluesky createSession returned no accessJwt."); return null; }
    cachedBskySession = { accessJwt: parsed.accessJwt, expiresAt: Date.now() + 10 * 60 * 1000 };
    return parsed.accessJwt;
  } catch (e) { warnings.push(`Bluesky auth error: ${e instanceof Error ? e.message : String(e)}`); return null; }
}
export async function fetchSaasLeads(params: SaasFetchParams = {}): Promise<LeadRecord[]> {
  const warnings = params.warnings || [], targetNiche = (params.niche || "ALL").trim(), isAll = !targetNiche || ["ALL", "ANY", "GENERAL"].includes(targetNiche.toUpperCase());
  const maxTarget = Math.min(Math.max(Number(params.limit) || MAX_SAAS_LEADS, 1), MAX_SAAS_LEADS), nowIso = new Date().toISOString(), leads: LeadRecord[] = [], seenUrls = new Set<string>();
  const bskyQueries = ["tutor", "teacher", "coach", "freelancer", "writer", "copywriter", "designer", "virtual assistant", "Arabic tutor", "Quran tutor", "English tutor", "math tutor", "physics tutor", "history tutor", "psychology tutor", "economics tutor"];
  const addCandidate = (rawText: string, url: string, authorName: string, publishedRaw: unknown, tagSuffix: string) => {
    if (leads.length >= maxTarget) return;
    const cleaned = cleanHtmlText(rawText);
    if (!cleaned || cleaned.length < 12 || PURE_ENGINEERING_NOISE_REGEX.test(cleaned.toLowerCase()) || (!isAll && !matchesNicheFilter(cleaned, targetNiche)) || !url || !isOpenableHttpsUrl(url) || seenUrls.has(url.toLowerCase())) return;
    const skillInfo = inferSkillDetails(cleaned); seenUrls.add(url.toLowerCase());
    leads.push({ id: generateUuid(), title: cleaned.slice(0, 140), description: cleaned.slice(0, 500), lead_type: "SaaS", country: "Global / Remote", location: "Global / Remote", source: "Bluesky", platform: "bsky.app", source_url: url, contact_url: url, contact_email: extractDirectEmail(cleaned), contact_name: authorName || "Bluesky Creator", name: authorName || "Bluesky Creator", skill: skillInfo.primarySkill, skill_needed: skillInfo.primarySkill, category: skillInfo.category, niche: skillInfo.category, tags: Array.from(new Set([...skillInfo.tags, "saas", tagSuffix])), status: "New", published_at: parseFlexibleDate(publishedRaw) || nowIso, created_at: nowIso });
  };
  const token = await getBlueskySessionToken(warnings);
  if (token) {
    for (let i = 0; i < bskyQueries.length; i += 4) {
      if (leads.length >= maxTarget) break;
      await Promise.allSettled(bskyQueries.slice(i, i + 4).map(async (q) => {
        if (leads.length >= maxTarget) return;
        try {
          const u = new URL("https://api.bsky.app/xrpc/app.bsky.feed.searchPosts"); u.searchParams.set("q", q); u.searchParams.set("limit", "25"); u.searchParams.set("sort", "latest");
          const res = await fetch(u.toString(), { method: "GET", headers: { Accept: "application/json", Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5500) });
          const rawText = await res.text().catch(() => "");
          if (!res.ok) { warnings.push(`Bluesky searchPosts HTTP ${res.status} [${q}]`); return; }
          const data = JSON.parse(rawText || "{}") as { posts?: Record<string, unknown>[] };
          for (const post of Array.isArray(data?.posts) ? data.posts : []) {
            if (leads.length >= maxTarget) break;
            const rec = (post?.record as Record<string, unknown> | undefined) || {}, author = (post?.author as Record<string, unknown> | undefined) || {}, handle = String(author.handle || "bsky.user"), rkey = String(post?.uri || "").split("/").pop() || "";
            addCandidate(String(rec.text || ""), rkey ? `https://bsky.app/profile/${handle}/post/${rkey}` : "", String(author.displayName || handle), rec.createdAt || post?.indexedAt, "bluesky");
          }
        } catch (e) { warnings.push(`Bluesky searchPosts error [${q}]: ${e instanceof Error ? e.message : String(e)}`); }
      }));
    }
  }
  if (leads.length < maxTarget) {
    for (const q of ["tutor", "teacher", "coach", "freelancer", "writer", "designer", "Arabic", "Quran"]) {
      if (leads.length >= maxTarget) break;
      try {
        const u = new URL("https://public.api.bsky.app/xrpc/app.bsky.actor.searchActors"); u.searchParams.set("q", q); u.searchParams.set("limit", "15");
        const res = await fetch(u.toString(), { method: "GET", headers: { Accept: "application/json" }, signal: AbortSignal.timeout(5500) });
        if (!res.ok) { warnings.push(`Bluesky searchActors HTTP ${res.status} [${q}]`); continue; }
        const parsed = JSON.parse((await res.text().catch(() => "")) || "{}") as { actors?: Record<string, unknown>[] };
        for (const actor of parsed.actors || []) {
          if (leads.length >= maxTarget) break;
          const handle = String(actor.handle || ""); if (!handle) continue;
          const displayName = String(actor.displayName || handle), bio = String(actor.description || "");
          addCandidate(`${displayName} — ${bio || `${handle} on Bluesky`}`, `https://bsky.app/profile/${handle}`, displayName, nowIso, "bluesky-creator");
        }
      } catch (e) { warnings.push(`Bluesky searchActors error [${q}]: ${e instanceof Error ? e.message : String(e)}`); }
    }
  }
  return leads.slice(0, maxTarget);
}
export async function syncLeadsToSupabase(leads: LeadRecord[], warnings: string[]): Promise<{ upsertedCount: number }> {
  if (!leads.length) return { upsertedCount: 0 };
  const supabase = getSupabaseClient();
  if (!supabase) { warnings.push("Supabase env vars missing; returned leads without DB upsert."); return { upsertedCount: 0 }; }
  const deduped = Array.from(new Map(leads.map((item) => [item.source_url.toLowerCase(), item])).values());
  try {
    const { error } = await supabase.from("leads").upsert(deduped, { onConflict: "source_url", ignoreDuplicates: false });
    if (error) { warnings.push(`Supabase upsert warning: ${error.message}`); return { upsertedCount: 0 }; }
    return { upsertedCount: deduped.length };
  } catch (e) { warnings.push(`Supabase sync failed: ${e instanceof Error ? e.message : String(e)}`); return { upsertedCount: 0 }; }
}
function firstQueryValue(v: string | string[] | undefined): string { return Array.isArray(v) ? String(v[0] || "") : String(v || ""); }
export default async function handler(req: VercelRequestLike, res: VercelResponseLike) {
  res.setHeader("Access-Control-Allow-Origin", "*"); res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS"); res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.status(200).end();
  const warnings: string[] = [], q = req.query || {}, b = req.method === "POST" && req.body && typeof req.body === "object" ? req.body : {};
  const rawType = String(b.leadType ?? b.type ?? firstQueryValue(q.leadType ?? q.type) ?? "ALL").trim().toUpperCase();
  const country = String(b.country ?? firstQueryValue(q.country) ?? "ALL").trim(), niche = String(b.niche ?? b.skill ?? firstQueryValue(q.niche ?? q.skill) ?? "ALL").trim();
  const limitParam = Number(b.limit ?? firstQueryValue(q.limit) ?? 0) || undefined, maxQueriesParam = Number(b.maxQueries ?? firstQueryValue(q.maxQueries) ?? 0) || undefined;
  const strictRaw = String(b.strictFreshness ?? firstQueryValue(q.strictFreshness) ?? "true").trim().toLowerCase();
  const strictFreshness = strictRaw !== "false" && strictRaw !== "0";
  try {
    let demandLeads: LeadRecord[] = [], supplyLeads: LeadRecord[] = [], saasLeads: LeadRecord[] = [], queriesExecuted = 0, rawHitsCount = 0, demandDiagnostics: DemandDiagnostics | null = null;
    if (rawType === "DEMAND" || rawType === "ALL") {
      const r = await fetchMixedCountrySkillDemand({ country, niche, limit: limitParam || MAX_DEMAND_LEADS, maxQueries: maxQueriesParam || MAX_DEMAND_QUERIES, strictFreshness, warnings });
      demandLeads = r.leads; queriesExecuted = r.queriesExecuted; rawHitsCount = r.rawHitsCount; demandDiagnostics = r.diagnostics;
    }
    if (rawType === "SUPPLY" || rawType === "ALL") supplyLeads = await fetchSupplyLeads({ country, niche, limit: limitParam || MAX_SUPPLY_LEADS, warnings });
    if (rawType === "SAAS" || rawType === "ALL") saasLeads = await fetchSaasLeads({ niche, limit: limitParam || MAX_SAAS_LEADS, warnings });
    const combinedLeads = [...demandLeads, ...supplyLeads, ...saasLeads];
    const { upsertedCount } = await syncLeadsToSupabase(combinedLeads, warnings);
    return res.status(200).json({ ok: true, leadType: rawType, country, niche, strictFreshness, demandCount: demandLeads.length, supplyCount: supplyLeads.length, saasCount: saasLeads.length, totalReturned: combinedLeads.length, upsertedCount, queriesExecuted, rawHitsCount, diagnostics: demandDiagnostics, warnings, leads: combinedLeads });
  } catch (e) { return res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e), warnings }); }
                                                     }
