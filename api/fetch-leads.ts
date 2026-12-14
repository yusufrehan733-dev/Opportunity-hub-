import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function readEnv(key: string): string {
  const val = process.env[key];
  return typeof val === "string" ? val.trim() : "";
}

const SUPABASE_URL = readEnv("SUPABASE_URL") || readEnv("NEXT_PUBLIC_SUPABASE_URL");
const SUPABASE_SERVICE_ROLE_KEY = readEnv("SUPABASE_SERVICE_ROLE_KEY");
const SEARLO_API_KEY = readEnv("SEARLO_API_KEY");

const SEARLO_DAILY_CAP = 100;
const MAX_QUERIES_PER_CLICK = 8;
const DAILY_QUERY_CEILING = 100;
const COOLDOWN_MS = 15 * 60 * 1000;
const DEMAND_MAX_AGE_HOURS = 72;
const GENERAL_MAX_AGE_DAYS = 14;
const MAX_FREE_LEADS_PER_BUCKET = 35;

let cachedSupabase: SupabaseClient | null = null;

function getSupabaseClient(): SupabaseClient | null {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return null;
  if (!cachedSupabase) {
    cachedSupabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false },
    });
  }
  return cachedSupabase;
}

export type LeadType = "Demand" | "Supply" | "SaaS";

export interface NormalizedLead {
  title: string;
  description: string;
  lead_type: LeadType;
  country: string;
  location: string;
  source: string;
  platform: string;
  source_url: string;
  contact_url: string;
  contact_email: string;
  contact_name: string;
  name: string;
  skill: string;
  skill_needed: string;
  category: string;
  niche: string;
  tags: string[];
  status: string;
  published_at: string;
  created_at: string;
}

export interface YieldStat {
  country: string;
  niche: string;
  queriesExecuted: number;
  leadsFound: number;
}

const BLOCKED_DOMAINS = [
  "freelancer.com", "freelancer.in", "upwork.com", "fiverr.com", "peopleperhour.com",
  "guru.com", "truelancer.com", "workana.com", "99designs.com", "bark.com",
  "thumbtack.com", "teacheron.com", "superprof.com", "preply.com", "wyzant.com",
  "urbanpro.com", "care.com", "mytutor.co.uk", "firsttutors.com", "italki.com",
];

export function isBlockedMarketplaceUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return BLOCKED_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

export function extractVerifiedFreshIso(rawDate: unknown, fallbackText: string): string | null {
  const now = Date.now();
  const maxAgeMs = DEMAND_MAX_AGE_HOURS * 60 * 60 * 1000;

  const parseRelativeAgeMs = (txt: string): number | null => {
    if (/\b(just\s+now|today|moments?\s+ago)\b/i.test(txt)) return 15 * 60 * 1000;
    if (/\byesterday\b/i.test(txt)) return 24 * 60 * 60 * 1000;

    const m = txt.match(/\b(\d+)\s*(minute|min|m|hour|hr|h|day|d|week|wk|w|month|mo|year|yr|y)s?\s*ago\b/i);
    if (!m) return null;
    const n = Number(m[1]);
    const unit = m[2].toLowerCase();
    if (unit === "m" || unit.startsWith("min")) return n * 60 * 1000;
    if (unit === "h" || unit === "hr" || unit.startsWith("hour")) return n * 3600 * 1000;
    if (unit === "d" || unit.startsWith("day")) return n * 86400 * 1000;
    if (unit === "w" || unit === "wk" || unit.startsWith("week")) return n * 7 * 86400 * 1000;
    if (unit === "mo" || unit.startsWith("month")) return n * 30 * 86400 * 1000;
    return n * 365 * 86400 * 1000;
  };

  const candidates = [typeof rawDate === "string" ? rawDate : "", fallbackText].filter(Boolean);
  for (const text of candidates) {
    const relMs = parseRelativeAgeMs(text);
    if (relMs !== null) {
      return relMs <= maxAgeMs ? new Date(now - relMs).toISOString() : null;
    }

    const isoMatch = text.match(/\b20\d{2}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?\b/i);
    const namedDateMatch = text.match(
      /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+20\d{2}\b|\b\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+20\d{2}\b/i
    );
    const toParse = isoMatch ? isoMatch[0] : namedDateMatch ? namedDateMatch[0] : text === rawDate ? text : "";
    if (toParse) {
      const parsed = new Date(toParse).getTime();
      if (!Number.isNaN(parsed)) {
        const age = now - parsed;
        return age >= -15 * 60 * 1000 && age <= maxAgeMs ? new Date(parsed).toISOString() : null;
      }
    }
  }

  return null;
}

export function isFreshDemandLead(publishedIso?: string | null): boolean {
  if (!publishedIso) return false;
  const ms = new Date(publishedIso).getTime();
  if (Number.isNaN(ms)) return false;
  const age = Date.now() - ms;
  return age >= -15 * 60 * 1000 && age <= DEMAND_MAX_AGE_HOURS * 60 * 60 * 1000;
}

export function isFreshGeneralLead(publishedIso?: string | null): boolean {
  if (!publishedIso) return true;
  const ms = new Date(publishedIso).getTime();
  return Number.isNaN(ms) ? true : Date.now() - ms <= GENERAL_MAX_AGE_DAYS * 86400000;
                                  }
export function unwrapDestinationUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  let cleaned = rawUrl.trim();
  try {
    const parsed = new URL(cleaned);
    if (parsed.hostname.includes("google.") && (parsed.pathname === "/url" || parsed.pathname === "/local/url")) {
      const target = parsed.searchParams.get("url") || parsed.searchParams.get("q");
      if (target && /^https?:\/\//i.test(target)) cleaned = target.trim();
    }
    const finalUrl = new URL(cleaned);
    ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid", "usg", "ved", "rct", "ct", "cd"].forEach(
      (k) => finalUrl.searchParams.delete(k)
    );
    return finalUrl.toString();
  } catch {
    return cleaned;
  }
}

export function cleanHtmlText(input: string): string {
  if (!input) return "";
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ").trim();
}

export function extractDirectEmail(text: string): string {
  const m = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return m ? m[0].toLowerCase() : "";
}

export function extractPortfolioUrl(text: string, fallback: string): string {
  const urls = text.match(/https?:\/\/[^\s<>"')]+/gi) || [];
  for (const raw of urls) {
    const cleaned = unwrapDestinationUrl(raw);
    if (
      cleaned &&
      !cleaned.includes("reddit.com") &&
      !cleaned.includes("redd.it") &&
      !cleaned.includes("bsky.app") &&
      !cleaned.includes("mastodon.social") &&
      !isBlockedMarketplaceUrl(cleaned)
    ) {
      return cleaned;
    }
  }
  return fallback;
}

export function isArticleOrMarketplaceNoise(title: string, description: string, url: string): boolean {
  if (!url || isBlockedMarketplaceUrl(url)) return true;
  const combined = `${title} ${description}`.toLowerCase();
  return /\b(how\s+to|step-by-step|ultimate\s+guide|beginner'?s\s+guide|top\s+\d+|best\s+\d+|\d+\s+ways\s+to|new\s+york\s+times|forbes|medium\.com|dev\.to|substack|wikipedia|youtube\.com|youtu\.be|place\s+a\s+bid|submit\s+a\s+proposal|upwork|fiverr|freelancer\.com|teacheron|superprof|preply|wyzant|bark\.com|thumbtack|italki)\b/i.test(
    combined
  );
}

export function matchesTargetNicheTitle(title: string): boolean {
  if (/\b(defi|crypto|blockchain|trader|quant|firmware|embedded|devops|sre|kernel|c\+\+|rust\s+engineer|software\s+engineering|machine\s+learning|data\s+scientist|account\s+executive|sdr|bdr|nurse|pharmacist)\b/i.test(title)) {
    return false;
  }
  return /\b(teacher|teaching|tutor|tutoring|coach|coaching|mentor|mentoring|instructor|educator|professor|lecturer|curriculum|quran|tajweed|nazra|hifz|arabic|esl|ielts|english|math|science|language|translat|localiz|interpret|writer|writing|copywriter|editor|proofread|legal\s+writ|content|wordpress|shopify|webflow|web\s+design|ui\/ux|virtual\s+assistant|\bva\b|customer\s+support|community\s+manager)\b/i.test(
    title
  );
}

export function isSellerOrAgencyPitch(title: string, description: string): boolean {
  const combined = `${title} ${description}`.toLowerCase();
  return /\b(for\s+hire|i\s+am\s+(a|an)|i'?m\s+(a|an)|my\s+name\s+is|with\s+over\s+\d+\s+years|years['’]?\s+experience|available\s+for\s+(hire|tutoring|teaching|coaching|work|projects)|offering\s+(online\s+)?(quran|arabic|tutoring|teaching|coaching|writing|translation)|looking\s+for\s+(more\s+|new\s+)?(students|clients|learners|pupils|kids\s+to\s+teach)|need\s+(more\s+|new\s+)?(students|clients|learners|pupils)|seeking\s+(more\s+|new\s+)?(students|clients|learners|pupils)|taking\s+(on\s+)?(new\s+|more\s+)?(students|clients|learners)|accepting\s+(new\s+|more\s+)?(students|clients|learners)|new\s+batch(es)?\s+(starting|open|available)|slots?\s+available|spots?\s+open|enroll\s+now|admission(s)?\s+(open|started)|free\s+(trial|demo)\s+(class|lesson|session)|book\s+(a|your)\s+(free\s+)?(consultation|call|session|taster|trial|demo)|free\s+(consultation|discovery\s+call|taster\s+session)|schedule\s+a\s+(no[- ]cost|free)\s+consultation|my\s+(services|portfolio|approach|story|book|blog|rates|packages|students|clients|classes|lessons|sessions)|our\s+(services|team|agency|academy|institute|center|centre|programmes|programs|clients|tutors|teachers)|we\s+(offer|provide|specialize|teach|help)|join\s+my\s+mailing\s+list|sign\s+up\s+(to|for)\s+(our|my)\s+newsletter|testimonials|client\s+feedback|google\s+rating|based\s+on\s+\d+\s+reviews|trading\s+name\s+of|registered\s+in\s+england|company\s+no\.?|all\s+rights\s+reserved|privacy\s+policy|cookie\s+policy|register\s+as\s+a\s+tutor|are\s+you\s+looking\s+for\s+(a|an)|looking\s+for\s+a\s+\w+\s+who\s+doesn['’]?t|i\s+help\s+(people|brands|clients|professionals)|when\s+you\s+work\s+with\s+me|want\s+to\s+work\s+with\s+me|get\s+in\s+touch\s+for\s+your\s+free|become\s+a\s+full[- ]?time\s+freelance|coaching\s+hours|platforms?\s+to\s+join|how\s+to\s+(get|find)\s+(students|clients)|teaching\s+tips|tutoring\s+tips|certif(ied|icate)\s+(quran\s+)?(teacher|tutor)|ijazah|qari|qaria|ustadh|ustadha|clients?\s+hunting|apna\s+name|apni\s+services|number\s+save|status\s+k\s+zariye|share\s+(your|apni)\s+services|drop\s+(your\s+)?(services|number|whatsapp)|send\s+(your\s+)?(cv|resume|services|number)|commission\s+basis)\b/i.test(
    combined
  );
}

export function isValidDemandLead(title: string, description: string, url: string, publishedIso?: string | null): boolean {
  if (!isFreshDemandLead(publishedIso) || isArticleOrMarketplaceNoise(title, description, url)) return false;
  if (isSellerOrAgencyPitch(title, description)) return false;

  const combined = `${title} ${description}`.toLowerCase();
  if (
    /\[\s*for\s*hire\s*\]|\bcommission\s+only\b|\b(agency|agencies|academy|academies|institute|tuition\s+cent(er|re)|studio|studios|recruiter|recruiting\s+firm|staffing\s+agency|llc|ltd|inc\.?|pvt)\b/i.test(
      combined
    )
  ) {
    return false;
  }

  const hasBuyerRequestPhrase =
    /\b(looking\s+for\s+(a|an|my|someone)|need\s+(a|an|help|someone)|seeking\s+(a|an)|in\s+search\s+of|want\s+(a|an)|recommend\s+(a|an)|recommendations\s+for|anyone\s+know\s+(a|an|any)|can\s+anyone\s+recommend|hiring\s+(a|an)|need\s+someone\s+to)\b/i.test(
      combined
    );

  const hasBuyerServiceContext =
    /\b(for\s+my\s+(son|daughter|kid|kids|child|children)|for\s+myself|to\s+learn|learn\s+(quran|tajweed|arabic|english|math|maths|french|urdu)|need\s+help\s+with|looking\s+for\s+(a|an)\s+(quran|arabic|math|maths|english|science|ielts|esl|french|urdu)?\s*(tutor|teacher|coach|mentor|writer|copywriter|editor|translator|virtual\s+assistant|wordpress)|need\s+(a|an)\s+(quran|arabic|math|maths|english|science|ielts|esl|french|urdu)?\s*(tutor|teacher|coach|mentor|writer|copywriter|editor|translator|virtual\s+assistant|wordpress)|recommend\s+(a|an)\s+(quran|arabic|math|maths|english|science|ielts|esl|french|urdu)?\s*(tutor|teacher|coach|mentor|writer|copywriter|editor|translator|virtual\s+assistant|wordpress))\b/i.test(
      combined
    );

  return hasBuyerRequestPhrase && hasBuyerServiceContext;
}

export function isValidSpecialistProfileLead(title: string, description: string, url: string): boolean {
  if (isArticleOrMarketplaceNoise(title, description, url)) return false;
  const combined = `${title} ${description}`;
  const lower = combined.toLowerCase();

  if (
    /\[\s*hiring\s*\]|\bwe\s+are\s+hiring\b|\bfull[- ]?time\b|\bsalary\b|\bapply\s+now\b|\bjob\s+description\b|\blooking\s+to\s+hire\b|\bvacanc/i.test(
      lower
    )
  ) {
    return false;
  }
  if (
    /\b(agency|agencies|studio|studios|collective|firm|company|enterprise|inc\.?|ltd\.?|llc|gmbh|team\s+of\s+\d+|our\s+team|official\s+account|news|podcast|magazine)\b/i.test(
      lower
    )
  ) {
    return false;
  }

  return /\b(teacher|tutor|coach|mentor|educator|instructor|quran|tajweed|nazra|hifz|arabic|esl|ielts|english\s+tutor|math\s+tutor|science\s+tutor|writer|copywriter|ghostwriter|editor|proofreader|translator|interpreter|virtual\s+assistant|\bva\b|wordpress|shopify|webflow|web\s+designer|ui\/ux)\b/i.test(
    lower
  );
}

export function isGoldDemandLead(
  title: string,
  description: string,
  url: string,
  publishedIso?: string | null
): boolean {
  if (!isValidDemandLead(title, description, url, publishedIso)) return false;

  const combined = `${title} ${description}`;
  const lower = combined.toLowerCase();

  if (
    /\b(we\s+are\s+hiring|our\s+agency|hiring\s+a\s+team|full[- ]?time\s+role|salary|job\s+board|apply\s+on\s+our\s+site)\b/i.test(
      lower
    )
  ) {
    return false;
  }

  const hasEmail = Boolean(extractDirectEmail(combined));
  const hasContactCue = /\b(dm|email|contact|reach\s+out|message\s+me|whatsapp|telegram|reply|comment)\b/i.test(
    lower
  );
  const hasDirectLink = /^https?:\/\//i.test(url) && !url.includes("google.com/search");
  return hasEmail || hasContactCue || hasDirectLink;
}
export function inferCountryFromText(text: string, fallback = "Global / Remote"): string {
  const lower = text.toLowerCase();
  if (/\b(kuwait|kuwaiti|salmiya|hawally|jahra|farwaniya|mangaf|fahaheel)\b/.test(lower)) return "Kuwait";
  if (/\b(qatar|qatari|doha|al rayyan|lusail|al wakrah)\b/.test(lower)) return "Qatar";
  if (/\b(uae|united arab emirates|dubai|abu dhabi|sharjah|ajman|ras al khaimah|fujairah)\b/.test(lower)) return "UAE";
  if (/\b(saudi|saudi arabia|ksa|riyadh|jeddah|makkah|mecca|madinah|medina|dammam|khobar)\b/.test(lower)) return "Saudi Arabia";
  if (/\b(bahrain|bahraini|manama|muharraq|riffa)\b/.test(lower)) return "Bahrain";
  if (/\b(oman|omani|muscat|salalah|sohar)\b/.test(lower)) return "Oman";
  if (/\b(united states|\busa\b|\bunited states of america\b|new york|california|texas|florida|illinois|new jersey|michigan|virginia|ohio|georgia|washington)\b/.test(lower)) return "US";
  if (/\b(united kingdom|\buk\b|britain|british|england|london|manchester|birmingham|leeds|glasgow|edinburgh)\b/.test(lower)) return "UK";
  if (/\b(canada|canadian|toronto|vancouver|montreal|calgary|ottawa|mississauga|brampton)\b/.test(lower)) return "Canada";
  if (/\b(australia|australian|sydney|melbourne|brisbane|perth)\b/.test(lower)) return "Australia";
  return fallback || "Global / Remote";
}

export function inferSkillDetails(text: string): {
  primarySkill: string;
  category: string;
  tags: string[];
} {
  const lower = text.toLowerCase();
  const tags: string[] = [];

  const addTag = (t: string) => {
    if (!tags.includes(t)) tags.push(t);
  };

  if (/\b(quran|tajweed|nazra|hifz|memoriz(e|ing)\s+quran)\b/.test(lower)) {
    addTag("quran");
    if (/tajweed/.test(lower)) addTag("tajweed");
    if (/hifz/.test(lower)) addTag("hifz");
    return { primarySkill: "Quran & Tajweed", category: "Education & Tutoring", tags };
  }
  if (/\b(arabic|msa|fus?ha|levantine|khaleeji|egyptian\s+arabic)\b/.test(lower)) {
    addTag("arabic");
    return { primarySkill: "Arabic Language", category: "Education & Tutoring", tags };
  }
  if (/\b(ielts|toefl|esl|efl|english\s+tutor|english\s+teacher|spoken\s+english)\b/.test(lower)) {
    addTag("english");
    if (/ielts/.test(lower)) addTag("ielts");
    return { primarySkill: "English Tutoring", category: "Education & Tutoring", tags };
  }
  if (/\b(math|maths|mathematics|algebra|calculus|geometry|igcse|gcse|a-level|sat\s+math)\b/.test(lower)) {
    addTag("math");
    return { primarySkill: "Math & STEM Tutoring", category: "Education & Tutoring", tags };
  }
  if (/\b(french|spanish|german|urdu|turkish|language\s+tutor|language\s+teacher)\b/.test(lower)) {
    addTag("languages");
    return { primarySkill: "Language Tutoring", category: "Education & Tutoring", tags };
  }
  if (/\b(tutor|tutoring|teacher|teaching|educator|homeschool|academic\s+coach)\b/.test(lower)) {
    addTag("tutoring");
    return { primarySkill: "Academic Tutoring", category: "Education & Tutoring", tags };
  }
  if (/\b(life\s+coach|career\s+coach|executive\s+coach|business\s+coach|adhd\s+coach|coaching|mentor)\b/.test(lower)) {
    addTag("coaching");
    return { primarySkill: "Coaching & Mentorship", category: "Coaching & Advisory", tags };
  }
  if (/\b(translat|localiz|interpret)\b/.test(lower)) {
    addTag("translation");
    return { primarySkill: "Translation & Localization", category: "Writing & Translation", tags };
  }
  if (/\b(legal\s+writ|contract\s+writ|copywrit|ghostwrit|content\s+writ|editor|proofread|writer|writing)\b/.test(lower)) {
    addTag("writing");
    return { primarySkill: "Writing & Copywriting", category: "Writing & Translation", tags };
  }
  if (/\b(virtual\s+assistant|\bva\b|executive\s+assistant|admin\s+support)\b/.test(lower)) {
    addTag("virtual-assistant");
    return { primarySkill: "Virtual Assistant", category: "Operations & Support", tags };
  }
  if (/\b(wordpress|shopify|webflow|web\s+design|ui\/ux|frontend|developer)\b/.test(lower)) {
    addTag("web-development");
    return { primarySkill: "Web & Digital", category: "Tech & Digital", tags };
  }

  addTag("general-demand");
  return { primarySkill: "Client Demand", category: "General Services", tags };
}

export function passesStrictLeadFilters(params: {
  leadType: LeadType;
  title: string;
  description: string;
  url: string;
  publishedIso?: string | null;
  country: string;
  targetCountry: string;
  targetNiche: string;
}): boolean {
  const { leadType, title, description, url, publishedIso, country, targetCountry, targetNiche } = params;
  if (!title || !url || isBlockedMarketplaceUrl(url)) return false;

  if (leadType === "Demand") {
    if (!isGoldDemandLead(title, description, url, publishedIso)) return false;
  } else {
    if (!isFreshGeneralLead(publishedIso)) return false;
    if (!isValidSpecialistProfileLead(title, description, url)) return false;
  }

  const cFilter = (targetCountry || "").trim().toLowerCase();
  if (cFilter && cFilter !== "all") {
    const leadCountryLower = (country || "").toLowerCase();
    if (cFilter === "gulf" || cFilter === "gcc") {
      const gulfLower = new Set(["kuwait", "uae", "saudi arabia", "qatar", "bahrain", "oman"]);
      if (!gulfLower.has(leadCountryLower) && leadCountryLower !== "global / remote") return false;
    } else if (leadCountryLower !== cFilter && leadCountryLower !== "global / remote") {
      return false;
    }
  }

  const nFilter = (targetNiche || "").trim().toLowerCase();
  if (nFilter && nFilter !== "all") {
    const combined = `${title} ${description}`.toLowerCase();
    if (!combined.includes(nFilter)) return false;
  }

  return true;
}

export function resolvePaidDemandBudget(params: {
  includePaidSearch: boolean;
  maxSearchQueries: number;
  lastPaidRunAt?: string | null;
  todayQueriesUsed: number;
}): {
  allowedQueries: number;
  remainingToday: number;
  reason: string;
} {
  const { includePaidSearch, maxSearchQueries, lastPaidRunAt, todayQueriesUsed } = params;
  const remainingToday = Math.max(0, DAILY_QUERY_CEILING - todayQueriesUsed);

  if (!includePaidSearch) {
    return { allowedQueries: 0, remainingToday, reason: "Paid search disabled" };
  }
  if (!SEARLO_API_KEY) {
    return { allowedQueries: 0, remainingToday, reason: "SEARLO_API_KEY missing" };
  }
  if (remainingToday <= 0) {
    return { allowedQueries: 0, remainingToday: 0, reason: "Daily Searlo query ceiling reached" };
  }

  if (lastPaidRunAt) {
    const elapsed = Date.now() - new Date(lastPaidRunAt).getTime();
    if (!Number.isNaN(elapsed) && elapsed >= 0 && elapsed < COOLDOWN_MS) {
      const waitSec = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
      return {
        allowedQueries: 0,
        remainingToday,
        reason: `Cooldown active (${waitSec}s remaining)`,
      };
    }
  }

  const allowedQueries = Math.max(0, Math.min(maxSearchQueries, MAX_QUERIES_PER_CLICK, remainingToday));
  return {
    allowedQueries,
    remainingToday,
    reason: allowedQueries > 0 ? "Ready" : "Query budget zero",
  };
}
function extractXmlBlocks(xml: string, tagName: string): string[] {
  const regex = new RegExp(`<${tagName}\\b[^>]*>[\\s\\S]*?<\\/${tagName}>`, "gi");
  return xml.match(regex) || [];
}

function extractTagValue(block: string, tagName: string): string {
  const regex = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const m = block.match(regex);
  return m ? cleanHtmlText(m[1]) : "";
}

function extractAtomLink(block: string): string {
  const altMatch = block.match(/<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (altMatch) return unwrapDestinationUrl(altMatch[1]);
  const hrefMatch = block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
  if (hrefMatch) return unwrapDestinationUrl(hrefMatch[1]);
  return unwrapDestinationUrl(extractTagValue(block, "link"));
}

function parseFeedItems(xml: string, sourceLabel: string, platformLabel: string, defaultLeadType: LeadType): NormalizedLead[] {
  const items = extractXmlBlocks(xml, "item");
  const entries = items.length ? items : extractXmlBlocks(xml, "entry");
  const results: NormalizedLead[] = [];
  const nowIso = new Date().toISOString();

  for (const rawBlock of entries) {
    const title = extractTagValue(rawBlock, "title");
    const rawDesc =
      extractTagValue(rawBlock, "content:encoded") ||
      extractTagValue(rawBlock, "description") ||
      extractTagValue(rawBlock, "summary") ||
      extractTagValue(rawBlock, "content");
    const description = rawDesc.slice(0, 600);
    const link = extractAtomLink(rawBlock);
    const author = extractTagValue(rawBlock, "author") || extractTagValue(rawBlock, "dc:creator") || "Community Member";
    const rawPubDate =
      extractTagValue(rawBlock, "pubDate") ||
      extractTagValue(rawBlock, "published") ||
      extractTagValue(rawBlock, "updated");

    let publishedIso = nowIso;
    if (rawPubDate) {
      const parsed = new Date(rawPubDate).getTime();
      if (!Number.isNaN(parsed)) publishedIso = new Date(parsed).toISOString();
    }

    if (!title || !link) continue;
    const combined = `${title} ${description}`;
    const skillInfo = inferSkillDetails(combined);
    const country = inferCountryFromText(combined, "Global / Remote");
    const contactEmail = extractDirectEmail(combined);
    const contactUrl = extractPortfolioUrl(rawDesc, link);

    results.push({
      title: title.slice(0, 220),
      description: description || title,
      lead_type: defaultLeadType,
      country,
      location: country,
      source: sourceLabel,
      platform: platformLabel,
      source_url: link,
      contact_url: contactUrl,
      contact_email: contactEmail,
      contact_name: author.slice(0, 100),
      name: author.slice(0, 100),
      skill: skillInfo.primarySkill,
      skill_needed: skillInfo.primarySkill,
      category: skillInfo.category,
      niche: skillInfo.primarySkill,
      tags: skillInfo.tags,
      status: "new",
      published_at: publishedIso,
      created_at: nowIso,
    });
  }

  return results;
}

const FREE_SUPPLY_FEEDS: Array<{ url: string; source: string; platform: string; leadType: LeadType }> = [
  { url: "https://www.reddit.com/r/forhire/search.rss?q=%22for+hire%22+(tutor+OR+teacher+OR+arabic+OR+quran+OR+writer+OR+translator+OR+coach+OR+assistant)&restrict_sr=1&sort=new", source: "Reddit r/forhire", platform: "Reddit", leadType: "Supply" },
  { url: "https://www.reddit.com/r/slavelabour/search.rss?q=%22offer%22+(tutor+OR+writer+OR+translator+OR+assistant+OR+wordpress)&restrict_sr=1&sort=new", source: "Reddit r/slavelabour", platform: "Reddit", leadType: "Supply" },
  { url: "https://www.reddit.com/r/FreelanceWriters/new.rss", source: "Reddit r/FreelanceWriters", platform: "Reddit", leadType: "Supply" },
  { url: "https://www.reddit.com/r/Tutors/new.rss", source: "Reddit r/Tutors", platform: "Reddit", leadType: "Supply" },
  { url: "https://www.reddit.com/r/OnlineESLTeaching/new.rss", source: "Reddit r/OnlineESLTeaching", platform: "Reddit", leadType: "Supply" },
  { url: "https://www.reddit.com/r/VirtualAssistant/new.rss", source: "Reddit r/VirtualAssistant", platform: "Reddit", leadType: "Supply" },
  { url: "https://www.reddit.com/r/SaaS/new.rss", source: "Reddit r/SaaS", platform: "Reddit", leadType: "SaaS" },
  { url: "https://www.reddit.com/r/microsaas/new.rss", source: "Reddit r/microsaas", platform: "Reddit", leadType: "SaaS" },
];

export async function fetchFreeSupplyAndSaasFeeds(
  targetCountry: string,
  targetNiche: string,
  warnings: string[]
): Promise<NormalizedLead[]> {
  const collected: NormalizedLead[] = [];
  let supplyCount = 0;
  let saasCount = 0;

  await Promise.all(
    FREE_SUPPLY_FEEDS.map(async (feed) => {
      try {
        const res = await fetch(feed.url, {
          headers: { "User-Agent": "OpportunityHubLeadCollector/1.0" },
          signal: AbortSignal.timeout(9000),
        });
        if (!res.ok) {
          warnings.push(`RSS ${feed.source} returned HTTP ${res.status}`);
          return;
        }
        const xml = await res.text();
        const parsed = parseFeedItems(xml, feed.source, feed.platform, feed.leadType);

        for (const lead of parsed) {
          if (lead.lead_type === "Supply" && supplyCount >= MAX_FREE_LEADS_PER_BUCKET) continue;
          if (lead.lead_type === "SaaS" && saasCount >= MAX_FREE_LEADS_PER_BUCKET) continue;

          if (lead.lead_type === "SaaS") {
            if (!isFreshGeneralLead(lead.published_at)) continue;
            if (!/\b(saas|tool|app|platform|software|ai|automation|launch|built|mvp)\b/i.test(`${lead.title} ${lead.description}`)) continue;
            collected.push(lead);
            saasCount++;
          } else {
            if (!matchesTargetNicheTitle(`${lead.title} ${lead.description}`)) continue;
            if (
              !passesStrictLeadFilters({
                leadType: "Supply",
                title: lead.title,
                description: lead.description,
                url: lead.source_url,
                publishedIso: lead.published_at,
                country: lead.country,
                targetCountry,
                targetNiche,
              })
            ) {
              continue;
            }
            collected.push(lead);
            supplyCount++;
          }
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        warnings.push(`RSS ${feed.source} failed: ${msg}`);
      }
    })
  );

  return collected;
}

function detectPlatformFromUrl(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes("reddit.com") || host.includes("redd.it")) return "Reddit";
    if (host.includes("quora.com")) return "Quora";
    if (host.includes("linkedin.com")) return "LinkedIn";
    if (host.includes("x.com") || host.includes("twitter.com")) return "X";
    if (host.includes("threads.net")) return "Threads";
    return host.replace(/^www\./, "");
  } catch {
    return "Web";
  }
        }
const MARKETPLACE_EXCLUSIONS =
  '-site:upwork.com -site:fiverr.com -site:freelancer.com -site:peopleperhour.com -site:guru.com -site:teacheron.com -site:superprof.com -site:preply.com -site:wyzant.com -site:bark.com -site:thumbtack.com -site:italki.com -site:facebook.com -"looking for students" -"looking for more students" -"looking for clients" -"for hire" -"new batch" -"free trial"';

const BUYER_COMMUNITY_SITES =
  "(site:reddit.com OR site:quora.com OR site:linkedin.com/posts OR site:x.com OR site:threads.net)";

interface DemandSerpSlot {
  nicheLabel: string;
  countryLabel: string;
  gl?: string;
  query: string;
}

const DEMAND_SERP_POOL: DemandSerpSlot[] = [
  { nicheLabel: "Quran & Tajweed", countryLabel: "Kuwait", gl: "kw", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("quran tutor" OR "quran teacher" OR "tajweed") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Arabic & Translation", countryLabel: "Kuwait", gl: "kw", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("arabic tutor" OR "arabic teacher" OR "arabic translator") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "School & IGCSE Tutoring", countryLabel: "Kuwait", gl: "kw", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("math tutor" OR "english tutor" OR "science tutor" OR "igcse tutor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Coaching & VA", countryLabel: "Kuwait", gl: "kw", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("life coach" OR "career coach" OR "content writer" OR "virtual assistant") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Quran & Tajweed", countryLabel: "Qatar", gl: "qa", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("quran tutor" OR "quran teacher" OR "tajweed") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Arabic & Translation", countryLabel: "Qatar", gl: "qa", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("arabic tutor" OR "arabic teacher" OR "translator") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Tutoring & Coaching", countryLabel: "Qatar", gl: "qa", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("math tutor" OR "english tutor" OR "life coach" OR "career coach") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Quran & Tajweed", countryLabel: "UAE", gl: "ae", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("quran tutor" OR "quran teacher" OR "tajweed" OR "hifz") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Arabic & Translation", countryLabel: "UAE", gl: "ae", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("arabic tutor" OR "arabic teacher" OR "arabic translator") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Tutoring, Coaching & VA", countryLabel: "UAE", gl: "ae", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("online tutor" OR "math tutor" OR "life coach" OR "virtual assistant") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Quran & Arabic", countryLabel: "Saudi Arabia", gl: "sa", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("quran tutor" OR "hifz" OR "arabic tutor" OR "arabic translator") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Tutoring, Writing & VA", countryLabel: "Saudi Arabia", gl: "sa", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("english tutor" OR "math tutor" OR "content writer" OR "virtual assistant") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Quran & Arabic", countryLabel: "Bahrain", gl: "bh", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("quran tutor" OR "arabic tutor" OR "tajweed") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Quran & Arabic", countryLabel: "Oman", gl: "om", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("quran tutor" OR "arabic tutor" OR "tajweed") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Quran & Tajweed", countryLabel: "US", gl: "us", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("quran tutor" OR "quran teacher" OR "tajweed") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Academic & Homeschool Tutoring", countryLabel: "US", gl: "us", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("math tutor" OR "science tutor" OR "homeschool teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Life & Career Coaching", countryLabel: "US", gl: "us", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("life coach" OR "career coach" OR "adhd coach") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Quran & Arabic", countryLabel: "UK", gl: "gb", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("quran tutor" OR "arabic teacher" OR "tajweed") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "GCSE & School Tutoring", countryLabel: "UK", gl: "gb", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("maths tutor" OR "english tutor" OR "gcse tutor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Quran & Tutoring", countryLabel: "Canada", gl: "ca", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("quran tutor" OR "arabic tutor" OR "math tutor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Translation & Legal Writing", countryLabel: "Global / Remote", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("arabic translator" OR "translator" OR "legal writer" OR "contract writer") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Content, Copy & VA", countryLabel: "Global / Remote", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("freelance writer" OR "copywriter" OR "virtual assistant" OR "wordpress developer") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Quran & Tajweed", countryLabel: "UK", gl: "gb", query: `${BUYER_COMMUNITY_SITES} ("anyone know a" OR "recommendations for") ("quran tutor" OR "quran teacher" OR "tajweed") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Coaching & Writing", countryLabel: "UK", gl: "gb", query: `${BUYER_COMMUNITY_SITES} ("anyone know a" OR "recommendations for") ("life coach" OR "career coach" OR "freelance writer" OR "copywriter") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Tutoring & Coaching", countryLabel: "Canada", gl: "ca", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("english tutor" OR "french tutor" OR "life coach" OR "career coach") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Quran & Arabic", countryLabel: "US", gl: "us", query: `${BUYER_COMMUNITY_SITES} ("anyone know a" OR "recommendations for") ("quran tutor" OR "arabic tutor" OR "tajweed") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Writing, Legal & VA", countryLabel: "US", gl: "us", query: `${BUYER_COMMUNITY_SITES} ("anyone know a" OR "recommendations for") ("freelance writer" OR "copywriter" OR "legal writer" OR "virtual assistant") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "WordPress & Web", countryLabel: "US", gl: "us", query: `${BUYER_COMMUNITY_SITES} ("looking for a" OR "need a" OR "recommend a") ("wordpress developer" OR "wordpress designer" OR "webflow designer") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Arabic & Translation", countryLabel: "Global / Remote", query: `${BUYER_COMMUNITY_SITES} ("anyone know a" OR "recommendations for") ("arabic translator" OR "arabic tutor" OR "urdu translator" OR "translator") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Parent Quran & Kids Request", countryLabel: "Global / Remote", query: `${BUYER_COMMUNITY_SITES} ("my son" OR "my daughter" OR "for my kids") ("quran tutor" OR "quran teacher" OR "arabic tutor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Coaching & Study Request", countryLabel: "Global / Remote", query: `${BUYER_COMMUNITY_SITES} ("anyone know a" OR "recommendations for") ("life coach" OR "career coach" OR "business coach" OR "study coach") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Copywriter & Editor Request", countryLabel: "Global / Remote", query: `${BUYER_COMMUNITY_SITES} ("anyone know a" OR "recommendations for") ("copywriter" OR "content writer" OR "editor" OR "proofreader") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "VA & WordPress Request", countryLabel: "Global / Remote", query: `${BUYER_COMMUNITY_SITES} ("anyone know a" OR "recommendations for") ("virtual assistant" OR "wordpress developer" OR "wordpress designer") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "IELTS & ESL Request", countryLabel: "Global / Remote", query: `${BUYER_COMMUNITY_SITES} ("looking for an" OR "need an" OR "recommend an") ("ielts tutor" OR "esl teacher" OR "english tutor") ${MARKETPLACE_EXCLUSIONS}` },
];

function selectDemandQueryBatch(
  allowedQueries: number,
  targetCountry: string,
  rotationIndex: number,
  targetNiche = "ALL"
): DemandSerpSlot[] {
  if (allowedQueries <= 0) return [];
  const cFilter = (targetCountry || "").trim().toLowerCase();
  const nFilter = (targetNiche || "").trim().toLowerCase();
  let pool = DEMAND_SERP_POOL;

  if (cFilter && cFilter !== "all") {
    if (cFilter === "gulf" || cFilter === "gcc") {
      const gulf = new Set(["Kuwait", "UAE", "Saudi Arabia", "Qatar", "Bahrain", "Oman"]);
      const matched = pool.filter((s) => gulf.has(s.countryLabel));
      if (matched.length) pool = matched;
    } else {
      const matched = pool.filter((s) => s.countryLabel.toLowerCase() === cFilter || s.gl?.toLowerCase() === cFilter);
      if (matched.length) pool = matched;
    }
  }

  if (nFilter && nFilter !== "all") {
    const matched = pool.filter(
      (s) => s.nicheLabel.toLowerCase().includes(nFilter) || s.query.toLowerCase().includes(nFilter)
    );
    if (matched.length) pool = matched;
  }

  if (pool.length <= allowedQueries) return pool;
  const batchCount = Math.ceil(pool.length / allowedQueries);
  const start = (rotationIndex % batchCount) * allowedQueries;
  const slice = pool.slice(start, start + allowedQueries);
  return slice.length ? slice : pool.slice(0, allowedQueries);
}
export async function fetchSearloDemandLeads(
  slots: DemandSerpSlot[],
  targetCountry: string,
  targetNiche: string,
  warnings: string[]
): Promise<{
  leads: NormalizedLead[];
  queriesExecuted: number;
  yieldStats: YieldStat[];
}> {
  const leads: NormalizedLead[] = [];
  const yieldStats: YieldStat[] = [];
  let queriesExecuted = 0;

  if (!SEARLO_API_KEY || slots.length === 0) {
    return { leads, queriesExecuted, yieldStats };
  }

  for (const slot of slots) {
    let slotFound = 0;
    try {
      const url = new URL("https://api.searlo.tech/api/v1/search/web");
      url.searchParams.set("q", slot.query);
      url.searchParams.set("num", "10");
      url.searchParams.set("tbs", "qdr:w");
      if (slot.gl) url.searchParams.set("gl", slot.gl);

      const res = await fetch(url.toString(), {
        method: "GET",
        headers: {
          "x-api-key": SEARLO_API_KEY,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(12000),
      });

      queriesExecuted++;

      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        warnings.push(`Searlo HTTP ${res.status} (${slot.countryLabel} / ${slot.nicheLabel}): ${errBody.slice(0, 140)}`);
        yieldStats.push({
          country: slot.countryLabel,
          niche: slot.nicheLabel,
          queriesExecuted: 1,
          leadsFound: 0,
        });
        continue;
      }

      const data = await res.json();
      const organic: Array<Record<string, unknown>> =
        (Array.isArray(data?.organic) && data.organic) ||
        (Array.isArray(data?.organic_results) && data.organic_results) ||
        (Array.isArray(data?.results) && data.results) ||
        (Array.isArray(data?.data?.organic) && data.data.organic) ||
        [];

      const nowIso = new Date().toISOString();

      for (const item of organic) {
        const rawUrl = String(item.link || item.url || item.href || "");
        const cleanUrl = unwrapDestinationUrl(rawUrl);
        const title = cleanHtmlText(String(item.title || ""));
        const snippet = cleanHtmlText(String(item.snippet || item.description || item.content || ""));
        const rawDate = item.date || item.published_at || item.publishedDate || item.time || "";

        if (!title || !cleanUrl) continue;

        const publishedIso = extractVerifiedFreshIso(rawDate, `${title} ${snippet}`);
        const combined = `${title} ${snippet}`;
        const country = inferCountryFromText(combined, slot.countryLabel || "Global / Remote");

        if (
          !passesStrictLeadFilters({
            leadType: "Demand",
            title,
            description: snippet,
            url: cleanUrl,
            publishedIso,
            country,
            targetCountry,
            targetNiche,
          })
        ) {
          continue;
        }

        const skillInfo = inferSkillDetails(combined);
        const contactEmail = extractDirectEmail(combined);
        const contactUrl = extractPortfolioUrl(snippet, cleanUrl);
        const platform = detectPlatformFromUrl(cleanUrl);

        leads.push({
          title: title.slice(0, 220),
          description: (snippet || title).slice(0, 600),
          lead_type: "Demand",
          country,
          location: country,
          source: `Searlo (${platform})`,
          platform,
          source_url: cleanUrl,
          contact_url: contactUrl,
          contact_email: contactEmail,
          contact_name: "Prospective Client",
          name: "Prospective Client",
          skill: skillInfo.primarySkill,
          skill_needed: skillInfo.primarySkill,
          category: skillInfo.category,
          niche: slot.nicheLabel || skillInfo.primarySkill,
          tags: skillInfo.tags,
          status: "new",
          published_at: publishedIso || nowIso,
          created_at: nowIso,
        });
        slotFound++;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      warnings.push(`Searlo request failed (${slot.countryLabel} / ${slot.nicheLabel}): ${msg}`);
    }

    yieldStats.push({
      country: slot.countryLabel,
      niche: slot.nicheLabel,
      queriesExecuted: 1,
      leadsFound: slotFound,
    });
  }

  return { leads, queriesExecuted, yieldStats };
}

function deduplicateLeads(leads: NormalizedLead[]): NormalizedLead[] {
  const seen = new Set<string>();
  const unique: NormalizedLead[] = [];

  for (const lead of leads) {
    const key = `${lead.lead_type}::${lead.source_url.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(lead);
  }
  return unique;
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const warnings: string[] = [];
  const body = typeof req.body === "object" && req.body !== null ? req.body : {};
  const query = typeof req.query === "object" && req.query !== null ? req.query : {};

  const includePaidSearch =
    body.includePaidSearch !== undefined
      ? Boolean(body.includePaidSearch)
      : query.includePaidSearch !== "false";

  const maxSearchQueries = Number(body.maxSearchQueries ?? query.maxSearchQueries ?? 6) || 6;
  const targetCountry = String(body.targetCountry ?? query.targetCountry ?? "ALL");
  const targetNiche = String(body.targetNiche ?? query.targetNiche ?? "ALL");

  const supabase = getSupabaseClient();
  if (!supabase) {
    return res.status(500).json({
      ok: false,
      error: "Supabase credentials (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY) are not configured.",
    });
  }

  try {
    const startOfDayIso = new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString();

    const { data: recentLogs } = await supabase
      .from("lead_fetch_logs")
      .select("queries_used, created_at")
      .gte("created_at", startOfDayIso)
      .order("created_at", { ascending: false });

    const logs = Array.isArray(recentLogs) ? recentLogs : [];
    const todayQueriesUsed = logs.reduce((acc, row: any) => acc + (Number(row?.queries_used) || 0), 0);
    const lastPaidRunRow = logs.find((row: any) => (Number(row?.queries_used) || 0) > 0);
    const rotationIndex = logs.length;

    const budget = resolvePaidDemandBudget({
      includePaidSearch,
      maxSearchQueries,
      lastPaidRunAt: lastPaidRunRow?.created_at || null,
      todayQueriesUsed: Math.min(todayQueriesUsed, SEARLO_DAILY_CAP),
    });

    if (includePaidSearch && budget.allowedQueries === 0) {
      warnings.push(`Paid Demand search skipped: ${budget.reason}`);
    }

    const selectedSlots = selectDemandQueryBatch(
      budget.allowedQueries,
      targetCountry,
      rotationIndex,
      targetNiche
    );

    const [freeLeads, demandResult] = await Promise.all([
      fetchFreeSupplyAndSaasFeeds(targetCountry, targetNiche, warnings),
      fetchSearloDemandLeads(selectedSlots, targetCountry, targetNiche, warnings),
    ]);

    const combinedLeads = deduplicateLeads([...demandResult.leads, ...freeLeads]);

    let insertedCount = 0;
    if (combinedLeads.length > 0) {
      const { data: upserted, error: upsertError } = await supabase
        .from("leads")
        .upsert(combinedLeads, { onConflict: "source_url", ignoreDuplicates: true })
        .select("id");

      if (upsertError) {
        warnings.push(`Supabase upsert warning: ${upsertError.message}`);
      } else {
        insertedCount = Array.isArray(upserted) ? upserted.length : combinedLeads.length;
      }
    }

    await supabase
      .from("lead_fetch_logs")
      .insert({
        queries_used: demandResult.queriesExecuted,
        leads_fetched: combinedLeads.length,
        leads_inserted: insertedCount,
        target_country: targetCountry,
        target_niche: targetNiche,
      })
      .then(({ error }) => {
        if (error) warnings.push(`Log insert skipped: ${error.message}`);
      });

    const summary = {
      totalCollected: combinedLeads.length,
      insertedCount,
      demandCount: combinedLeads.filter((l) => l.lead_type === "Demand").length,
      supplyCount: combinedLeads.filter((l) => l.lead_type === "Supply").length,
      saasCount: combinedLeads.filter((l) => l.lead_type === "SaaS").length,
      queriesExecuted: demandResult.queriesExecuted,
      remainingToday: Math.max(0, budget.remainingToday - demandResult.queriesExecuted),
    };

    return res.status(200).json({
      ok: true,
      summary,
      yieldStats: demandResult.yieldStats,
      warnings,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return res.status(500).json({
      ok: false,
      error: message,
      warnings,
    });
  }
        }
