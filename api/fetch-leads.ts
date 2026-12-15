import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "crypto";

function readEnv(key: string): string {
  const val = process.env[key];
  return typeof val === "string" ? val.trim() : "";
}

const SUPABASE_URL = readEnv("SUPABASE_URL") || readEnv("NEXT_PUBLIC_SUPABASE_URL");
const SUPABASE_SERVICE_ROLE_KEY = readEnv("SUPABASE_SERVICE_ROLE_KEY");
const SEARLO_API_KEY = readEnv("SEARLO_API_KEY");
const HIMALAYAS_API_KEY = readEnv("HIMALAYAS_API_KEY");

const SEARLO_DAILY_CAP = 100;
const MAX_QUERIES_PER_CLICK = 8;
const DAILY_QUERY_CEILING = 100;
const COOLDOWN_MS = 15 * 1000;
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
  "facebook.com", "fb.com", "m.facebook.com", "indeed.com", "glassdoor.com",
  "linkedin.com/jobs", "pinterest.com", "tiktok.com", "instagram.com",
  "mzadqatar.com",
];

export function isBlockedMarketplaceUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const full = `${host}${parsed.pathname.toLowerCase()}`;
    return BLOCKED_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`) || full.startsWith(d));
  } catch {
    return false;
  }
}

export function extractVerifiedFreshIso(
  rawDate: unknown,
  fallbackText: string,
  allowUndatedFromFreshSearch = false
): string | null {
  const now = Date.now();
  const maxAgeMs = DEMAND_MAX_AGE_HOURS * 60 * 60 * 1000;

  const parseRelativeAgeMs = (txt: string): number | null => {
    if (/\b(just\s+now|today|moments?\s+ago)\b/i.test(txt)) return 15 * 60 * 1000;
    if (/\byesterday\b/i.test(txt)) return 24 * 60 * 60 * 1000;

    const m = txt.match(/\b(\d+)\s*(minute|min|m|hour|hr|h|day|d)s?\s*ago\b/i);
    if (!m) return null;
    const n = Number(m[1]);
    const unit = m[2].toLowerCase();
    if (unit === "m" || unit.startsWith("min")) return n * 60 * 1000;
    if (unit === "h" || unit.startsWith("hr") || unit.startsWith("hour")) return n * 3600 * 1000;
    return n * 86400 * 1000;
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

  return allowUndatedFromFreshSearch ? new Date(now).toISOString() : null;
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

export function extractContactPhoneOrHandle(text: string): string {
  const phoneMatch = text.match(/(?:\+\d{1,3}[\s-]?)?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}/);
  if (phoneMatch) return phoneMatch[0].trim();
  const handleMatch = text.match(/(?:@[a-zA-Z0-9_.-]{2,40}|(?:wa\.me|t\.me)\/[a-zA-Z0-9_.-]+)/i);
  return handleMatch ? handleMatch[0].trim() : "";
}

export function extractPortfolioUrl(text: string, fallback: string): string {
  const urls = text.match(/https?:\/\/[^\s<>"')]+/gi) || [];
  for (const raw of urls) {
    const cleaned = unwrapDestinationUrl(raw);
    if (
      cleaned &&
      !cleaned.includes("reddit.com") &&
      !cleaned.includes("redd.it") &&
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
  return /\b(how\s+to|step-by-step|ultimate\s+guide|beginner'?s\s+guide|top\s+\d+|best\s+\d+|\d+\s+ways\s+to|new\s+york\s+times|forbes|medium\.com|dev\.to|substack|wikipedia|youtube\.com|youtu\.be|place\s+a\s+bid|submit\s+a\s+proposal|upwork|fiverr|freelancer\.com|teacheron|superprof|preply|wyzant|bark\.com|thumbtack|italki|request\s+job|job\s+seekers|driver\s+available)\b/i.test(
    combined
  );
}

// DEMAND (Searlo only): Individuals, parents, or businesses needing a teacher, tutor, coach, writer, or web dev
// Must be <= 72h old AND have direct contact info
export function isValidDemandLead(title: string, description: string, url: string, publishedIso?: string | null): boolean {
  if (!isFreshDemandLead(publishedIso) || isArticleOrMarketplaceNoise(title, description, url)) return false;

  const combined = `${title} ${description}`.toLowerCase();

  // Reject teachers pitching themselves, job-seeker ads, agencies, or salary expectations
  if (
    /\b(i\s+am\s+from|want\s+to\s+teach|want\s+to\s+teaching|i\s+can\s+teach|teaching\s+quran|for\s+hire|looking\s+for\s+students|new\s+batch|free\s+trial|expected\s+\d+|request\s+job|job\s+seekers|agency|agencies|academy|institute|tuition\s+cent(er|re)|llc|ltd)\b/i.test(
      combined
    )
  ) {
    return false;
  }

  const hasSeekerRequest =
    /\b(looking\s+for|need|seeking|in\s+search\s+of|recommend|recommendations\s+for|anyone\s+know|can\s+anyone\s+recommend|hiring|help\s+my\s+(son|daughter|kid|child))\b/i.test(
      combined
    );

  const hasNeededServiceOrParentContext =
    /\b(for\s+my\s+(son|daughter|kid|kids|child|children)|my\s+(son|daughter|kid|kids|child|children)|year\s+old|years\s+old|quran|tajweed|hifz|arabic|english|math|maths|science|tutor|tutoring|teacher|teaching|coach|coaching|writer|copywriter|content\s+writer|web\s+developer|web\s+dev|developer|freelancer)\b/i.test(
      combined
    );

  return hasSeekerRequest && hasNeededServiceOrParentContext;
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

  const hasDirectEmail = Boolean(extractDirectEmail(combined));
  const hasDirectPhoneOrHandle = Boolean(extractContactPhoneOrHandle(combined));
  const hasDirectContactCue =
    /\b(email\s+me|dm\s+me|message\s+me|reach\s+out|contact\s+me|whatsapp|telegram|text\s+me|call\s+me|reply\s+here)\b/i.test(
      lower
    );
  const hasDirectNonSearchLink =
    /^https?:\/\//i.test(url) && !url.includes("google.com/search") && !url.includes("searlo.tech");

  return hasDirectEmail || hasDirectPhoneOrHandle || hasDirectContactCue || hasDirectNonSearchLink;
}

// SUPPLY: Open jobs/opportunities where teachers, freelancers, and coaches can apply
export function isValidSupplyJobLead(title: string, description: string, url: string): boolean {
  if (!title || !url || isArticleOrMarketplaceNoise(title, description, url)) return false;
  const combined = `${title} ${description}`.toLowerCase();

  return /\b(teacher|teaching|tutor|tutoring|instructor|educator|coach|coaching|mentor|freelance|freelancer|writer|copywriter|editor|translator|virtual\s+assistant|\bva\b|web\s+developer|frontend|backend|fullstack|designer|ui\/ux|remote)\b/i.test(
    combined
  );
}

// SAAS: Teachers, coaches & freelancers worldwide who can take the 14-day free trial (NOT SaaS builders)
export function isValidSaasTrialProspect(title: string, description: string, url: string): boolean {
  if (!title || !url || isArticleOrMarketplaceNoise(title, description, url)) return false;
  const combined = `${title} ${description}`.toLowerCase();

  // Exclude people building/pitching SaaS products
  if (
    /\b(built\s+(a|my|an)\s+(saas|app|tool|platform|startup)|launching\s+(my|our)\s+(saas|app|tool)|micro-?saas|b2b\s+saas|waitlist|product\s+hunt|indie\s+hacker|saas\s+founder)\b/i.test(
      combined
    )
  ) {
    return false;
  }

  return /\b(teacher|tutor|coach|mentor|educator|instructor|quran|tajweed|arabic|freelancer|freelance|writer|copywriter|translator|virtual\s+assistant|\bva\b|tutoring|coaching)\b/i.test(
    combined
  );
    }
export function inferCountryFromText(text: string, fallback = "Global / Remote"): string {
  const lower = text.toLowerCase();
  if (/\b(kuwait|kuwaiti|salmiya|hawally|jahra|farwaniya|mangaf|fahaheel)\b|\+965\b/.test(lower)) return "Kuwait";
  if (/\b(qatar|qatari|doha|al rayyan|lusail|al wakrah)\b|\+974\b/.test(lower)) return "Qatar";
  if (/\b(uae|united arab emirates|dubai|abu dhabi|sharjah|ajman|ras al khaimah|fujairah)\b|\+971\b|\b05[024568]\d{7}\b/.test(lower)) return "UAE";
  if (/\b(saudi|saudi arabia|ksa|riyadh|jeddah|makkah|mecca|madinah|medina|dammam|khobar)\b|\+966\b/.test(lower)) return "Saudi Arabia";
  if (/\b(bahrain|bahraini|manama|muharraq|riffa)\b|\+973\b/.test(lower)) return "Bahrain";
  if (/\b(oman|omani|muscat|salalah|sohar)\b|\+968\b/.test(lower)) return "Oman";
  if (/\b(united states|\busa\b|\bunited states of america\b|new york|california|texas|florida|illinois|new jersey|michigan|virginia|ohio|georgia|washington)\b/.test(lower)) return "US";
  if (/\b(united kingdom|\buk\b|britain|british|england|london|manchester|birmingham|leeds|glasgow|edinburgh)\b|\+44\b/.test(lower)) return "UK";
  if (/\b(canada|canadian|toronto|vancouver|montreal|calgary|ottawa|mississauga|brampton)\b/.test(lower)) return "Canada";
  if (/\b(australia|australian|sydney|melbourne|brisbane|perth)\b|\+61\b/.test(lower)) return "Australia";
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
  if (/\b(legal\s+writ|contract\s+writ|copywrit|ghostwrit|content\s+writ|editor|proofread|writer|writing)\b/.test(lower)) {
    addTag("writing");
    return { primarySkill: "Writing & Copywriting", category: "Writing & Translation", tags };
  }
  if (/\b(virtual\s+assistant|\bva\b|executive\s+assistant|admin\s+support)\b/.test(lower)) {
    addTag("virtual-assistant");
    return { primarySkill: "Virtual Assistant", category: "Operations & Support", tags };
  }
  if (/\b(wordpress|shopify|webflow|web\s+design|ui\/ux|frontend|backend|fullstack|developer)\b/.test(lower)) {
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
  } else if (leadType === "Supply") {
    if (!isFreshGeneralLead(publishedIso)) return false;
    if (!isValidSupplyJobLead(title, description, url)) return false;
  } else if (leadType === "SaaS") {
    if (!isFreshGeneralLead(publishedIso)) return false;
    if (!isValidSaasTrialProspect(title, description, url)) return false;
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

export async function fetchHimalayasAndJobicySupply(
  targetCountry: string,
  targetNiche: string,
  warnings: string[]
): Promise<NormalizedLead[]> {
  const results: NormalizedLead[] = [];
  const nowIso = new Date().toISOString();

  // 1. Himalayas remote jobs API
  try {
    const headers: Record<string, string> = {
      Accept: "application/json",
      "User-Agent": "OpportunityHubLeadCollector/1.0",
    };
    if (HIMALAYAS_API_KEY) {
      headers.Authorization = `Bearer ${HIMALAYAS_API_KEY}`;
    }
    const res = await fetch("https://himalayas.app/jobs/api?limit=50", {
      headers,
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      warnings.push(`Himalayas HTTP ${res.status}`);
    } else {
      const data = await res.json();
      const jobs: Array<Record<string, unknown>> = Array.isArray(data?.jobs)
        ? data.jobs
        : Array.isArray(data?.data)
        ? data.data
        : [];

      for (const job of jobs) {
        const title = cleanHtmlText(String(job.title || job.position || ""));
        const company = cleanHtmlText(String(job.companyName || job.company_name || job.company || "Remote Employer"));
        const desc = cleanHtmlText(String(job.description || job.excerpt || title)).slice(0, 600);
        const link = unwrapDestinationUrl(String(job.applicationLink || job.url || job.applyUrl || ""));
        const pubRaw = job.pubDate || job.publishedAt || job.createdAt || nowIso;
        const publishedIso = new Date(String(pubRaw)).toISOString();
        const locText = Array.isArray(job.locationRestrictions)
          ? job.locationRestrictions.join(", ")
          : String(job.location || "Global / Remote");
        const country = inferCountryFromText(`${title} ${desc} ${locText}`, "Global / Remote");

        if (
          !passesStrictLeadFilters({
            leadType: "Supply",
            title,
            description: `${desc} ${company}`,
            url: link,
            publishedIso,
            country,
            targetCountry,
            targetNiche,
          })
        ) {
          continue;
        }

        const skillInfo = inferSkillDetails(`${title} ${desc}`);
        results.push({
          title: `${title} — ${company}`.slice(0, 220),
          description: desc || title,
          lead_type: "Supply",
          country,
          location: locText.slice(0, 120) || country,
          source: "Himalayas",
          platform: "Himalayas",
          source_url: link,
          contact_url: link,
          contact_email: extractDirectEmail(`${title} ${desc}`),
          contact_name: company.slice(0, 100),
          name: company.slice(0, 100),
          skill: skillInfo.primarySkill,
          skill_needed: skillInfo.primarySkill,
          category: skillInfo.category,
          niche: skillInfo.primarySkill,
          tags: [...skillInfo.tags, "himalayas", "supply"],
          status: "new",
          published_at: publishedIso,
          created_at: nowIso,
        });
      }
    }
  } catch (err: unknown) {
    warnings.push(`Himalayas failed: ${err instanceof Error ? err.message : String(err)}`);
  }

  // 2. Jobicy remote jobs API
  try {
    const res = await fetch("https://jobicy.com/api/v2/remote-jobs?count=50", {
      headers: {
        Accept: "application/json",
        "User-Agent": "OpportunityHubLeadCollector/1.0",
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      warnings.push(`Jobicy HTTP ${res.status}`);
    } else {
      const data = await res.json();
      const jobs: Array<Record<string, unknown>> = Array.isArray(data?.jobs) ? data.jobs : [];

      for (const job of jobs) {
        const title = cleanHtmlText(String(job.jobTitle || job.title || ""));
        const company = cleanHtmlText(String(job.companyName || "Remote Employer"));
        const desc = cleanHtmlText(String(job.jobExcerpt || job.jobDescription || title)).slice(0, 600);
        const link = unwrapDestinationUrl(String(job.url || ""));
        const pubRaw = job.pubDate || nowIso;
        const publishedIso = new Date(String(pubRaw)).toISOString();
        const geo = String(job.jobGeo || "Global / Remote");
        const country = inferCountryFromText(`${title} ${desc} ${geo}`, "Global / Remote");

        if (
          !passesStrictLeadFilters({
            leadType: "Supply",
            title,
            description: `${desc} ${company}`,
            url: link,
            publishedIso,
            country,
            targetCountry,
            targetNiche,
          })
        ) {
          continue;
        }

        const skillInfo = inferSkillDetails(`${title} ${desc}`);
        results.push({
          title: `${title} — ${company}`.slice(0, 220),
          description: desc || title,
          lead_type: "Supply",
          country,
          location: geo.slice(0, 120) || country,
          source: "Jobicy",
          platform: "Jobicy",
          source_url: link,
          contact_url: link,
          contact_email: extractDirectEmail(`${title} ${desc}`),
          contact_name: company.slice(0, 100),
          name: company.slice(0, 100),
          skill: skillInfo.primarySkill,
          skill_needed: skillInfo.primarySkill,
          category: skillInfo.category,
          niche: skillInfo.primarySkill,
          tags: [...skillInfo.tags, "jobicy", "supply"],
          status: "new",
          published_at: publishedIso,
          created_at: nowIso,
        });
      }
    }
  } catch (err: unknown) {
    warnings.push(`Jobicy failed: ${err instanceof Error ? err.message : String(err)}`);
  }

  return results.slice(0, MAX_FREE_LEADS_PER_BUCKET);
      }
export async function fetchBlueskySaasProspects(
  targetCountry: string,
  targetNiche: string,
  warnings: string[]
): Promise<NormalizedLead[]> {
  const queries = [
    "tutor OR teacher teaching students",
    "freelance writer OR copywriter OR translator",
    "life coach OR career coach OR mentor",
    "virtual assistant OR web developer freelance",
  ];

  const collected: NormalizedLead[] = [];
  const seenUrls = new Set<string>();
  const nowIso = new Date().toISOString();

  for (const q of queries) {
    if (collected.length >= MAX_FREE_LEADS_PER_BUCKET) break;
    try {
      const url = new URL("https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts");
      url.searchParams.set("q", q);
      url.searchParams.set("limit", "25");

      const res = await fetch(url.toString(), {
        headers: {
          Accept: "application/json",
          "User-Agent": "OpportunityHubLeadCollector/1.0",
        },
        signal: AbortSignal.timeout(9000),
      });

      if (!res.ok) {
        warnings.push(`Bluesky HTTP ${res.status} (${q.slice(0, 32)})`);
        continue;
      }

      const data = await res.json();
      const posts: Array<Record<string, any>> = Array.isArray(data?.posts) ? data.posts : [];

      for (const post of posts) {
        if (collected.length >= MAX_FREE_LEADS_PER_BUCKET) break;
        const authorObj = post?.author || {};
        const handle = String(authorObj?.handle || "");
        const displayName = cleanHtmlText(String(authorObj?.displayName || handle || "Educator / Freelancer"));
        const text = cleanHtmlText(String(post?.record?.text || ""));
        const uri = String(post?.uri || "");
        const rkey = uri.split("/").pop() || "";
        const postUrl = handle && rkey ? `https://bsky.app/profile/${handle}/post/${rkey}` : "";
        const pubRaw = post?.record?.createdAt || post?.indexedAt || nowIso;
        const publishedIso = new Date(String(pubRaw)).toISOString();

        if (!postUrl || !text || seenUrls.has(postUrl)) continue;
        seenUrls.add(postUrl);

        const profileInfo = `${displayName} @${handle} ${text}`;
        const country = inferCountryFromText(profileInfo, "Global / Remote");

        if (
          !passesStrictLeadFilters({
            leadType: "SaaS",
            title: `${displayName} (@${handle})`,
            description: text,
            url: postUrl,
            publishedIso,
            country,
            targetCountry,
            targetNiche,
          })
        ) {
          continue;
        }

        const skillInfo = inferSkillDetails(profileInfo);
        const email = extractDirectEmail(profileInfo);
        const socialHandle = extractContactPhoneOrHandle(profileInfo) || (handle ? `@${handle}` : "");

        collected.push({
          title: `${displayName} — ${skillInfo.primarySkill} (${handle || "Bluesky"})`.slice(0, 220),
          description: `${text} | Trial Pitch: 14-day free trial for direct client/student leads | Contact: ${email || socialHandle || postUrl}`.slice(0, 600),
          lead_type: "SaaS",
          country,
          location: country,
          source: "Bluesky",
          platform: "Bluesky",
          source_url: postUrl,
          contact_url: postUrl,
          contact_email: email,
          contact_name: displayName.slice(0, 100),
          name: displayName.slice(0, 100),
          skill: skillInfo.primarySkill,
          skill_needed: skillInfo.primarySkill,
          category: skillInfo.category,
          niche: skillInfo.primarySkill,
          tags: [...skillInfo.tags, "14-day-trial", "bluesky", "saas-prospect"],
          status: "new",
          published_at: publishedIso,
          created_at: nowIso,
        });
      }
    } catch (err: unknown) {
      warnings.push(`Bluesky request failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return collected;
}

const DEMAND_EXCLUSIONS =
  '-site:facebook.com -site:instagram.com -site:tiktok.com -site:upwork.com -site:fiverr.com -site:freelancer.com -site:teacheron.com -site:superprof.com -site:preply.com -site:wyzant.com -site:indeed.com -site:mzadqatar.com -"for hire" -"want to teach" -"request job"';

interface DemandSerpSlot {
  nicheLabel: string;
  countryLabel: string;
  gl?: string;
  query: string;
}

const DEMAND_SERP_POOL: DemandSerpSlot[] = [
  { nicheLabel: "Parent Tutor Request", countryLabel: "UAE", gl: "ae", query: `("looking for a tutor" OR "need a teacher" OR "recommend a tutor") ("my son" OR "my daughter" OR "dubai" OR "uae") ("email" OR "whatsapp" OR "@") ${DEMAND_EXCLUSIONS}` },
  { nicheLabel: "Parent Tutor Request", countryLabel: "Qatar", gl: "qa", query: `("looking for a tutor" OR "need a teacher" OR "recommend a tutor") ("my son" OR "my daughter" OR "doha" OR "qatar") ("email" OR "whatsapp" OR "@") ${DEMAND_EXCLUSIONS}` },
  { nicheLabel: "Parent Tutor Request", countryLabel: "Saudi Arabia", gl: "sa", query: `("looking for a tutor" OR "need a teacher" OR "recommend a tutor") ("my son" OR "my daughter" OR "riyadh" OR "jeddah") ("email" OR "whatsapp" OR "@") ${DEMAND_EXCLUSIONS}` },
  { nicheLabel: "Parent Tutor Request", countryLabel: "Kuwait", gl: "kw", query: `("looking for a tutor" OR "need a teacher" OR "recommend a tutor") ("my son" OR "my daughter" OR "kuwait") ("email" OR "whatsapp" OR "@") ${DEMAND_EXCLUSIONS}` },
  { nicheLabel: "Student & Parent Tutoring", countryLabel: "UK", gl: "gb", query: `("looking for a tutor" OR "need a maths tutor" OR "need an english tutor") ("my son" OR "my daughter" OR "gcse" OR "london") ("email" OR "dm" OR "@") ${DEMAND_EXCLUSIONS}` },
  { nicheLabel: "Student & Parent Tutoring", countryLabel: "US", gl: "us", query: `("looking for a tutor" OR "need a math tutor" OR "need a coach") ("my son" OR "my daughter" OR "year old") ("email" OR "dm" OR "whatsapp") ${DEMAND_EXCLUSIONS}` },
  { nicheLabel: "Writer & Web Dev Demand", countryLabel: "Global / Remote", query: `("looking for a writer" OR "need a copywriter" OR "need a web developer") ("email" OR "dm" OR "whatsapp" OR "@") ${DEMAND_EXCLUSIONS}` },
  { nicheLabel: "Coach & Freelancer Demand", countryLabel: "Global / Remote", query: `("looking for a coach" OR "need a freelancer" OR "need a virtual assistant") ("email" OR "dm" OR "whatsapp") ${DEMAND_EXCLUSIONS}` },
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
      url.searchParams.set("q", slot.query.slice(0, 490));
      url.searchParams.set("num", "10");
      url.searchParams.set("tbs", "qdr:d3");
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

        const publishedIso = extractVerifiedFreshIso(rawDate, `${title} ${snippet}`, true);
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
        const contactHandleOrPhone = extractContactPhoneOrHandle(combined);
        const contactUrl = extractPortfolioUrl(snippet, cleanUrl);
        const platform = detectPlatformFromUrl(cleanUrl);

        leads.push({
          title: title.slice(0, 220),
          description: `${snippet || title}${contactHandleOrPhone ? ` | Contact: ${contactHandleOrPhone}` : ""}`.slice(0, 600),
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
          tags: [...skillInfo.tags, "demand-72h", "direct-contact"],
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

function detectPlatformFromUrl(rawUrl: string): string {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
    if (host.includes("reddit.com")) return "Reddit";
    if (host.includes("x.com") || host.includes("twitter.com")) return "X";
    if (host.includes("bsky.app")) return "Bluesky";
    if (host.includes("linkedin.com")) return "LinkedIn";
    return host || "Web";
  } catch {
    return "Web";
  }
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

function toDbLeadRow(lead: NormalizedLead): Record<string, unknown> {
  return {
    id: randomUUID(),
    title: lead.title,
    description: lead.description,
    lead_type: lead.lead_type,
    country: lead.country,
    city: lead.country === "Global / Remote" ? "Remote" : lead.country,
    source: lead.source,
    source_url: lead.source_url,
    contact_url: lead.contact_url,
    contact_email: lead.contact_email || null,
    contact_phone: extractContactPhoneOrHandle(`${lead.title} ${lead.description}`) || null,
    contact_name: lead.contact_name,
    client_name: lead.contact_name,
    name: lead.name,
    skill: lead.skill,
    skill_needed: lead.skill_needed,
    category: lead.category,
    subcategory: lead.niche,
    niche: lead.niche,
    tags: lead.tags,
    status: lead.status,
    published_at: lead.published_at,
    created_at: lead.created_at,
    external_id: lead.source_url,
    currency: null,
    budget: null,
    company: null,
    raw_data: {
      platform: lead.platform,
      source: lead.source,
      niche: lead.niche,
      tags: lead.tags,
    },
  };
}

async function saveLeadsSafely(
  supabase: SupabaseClient,
  leads: NormalizedLead[],
  warnings: string[]
): Promise<{
  insertedCount: number;
  insertedDemand: number;
  insertedSupply: number;
  insertedSaas: number;
}> {
  if (leads.length === 0) {
    return { insertedCount: 0, insertedDemand: 0, insertedSupply: 0, insertedSaas: 0 };
  }

  const urls = leads.map((l) => l.source_url);
  const { data: existingRows, error: lookupError } = await supabase
    .from("leads")
    .select("source_url")
    .in("source_url", urls);

  if (lookupError) {
    warnings.push(`Lookup warning: ${lookupError.message}`);
  }

  let freshLeads = leads;
  if (!lookupError && Array.isArray(existingRows)) {
    const existingSet = new Set(existingRows.map((r: any) => String(r?.source_url || "").toLowerCase()));
    freshLeads = leads.filter((l) => !existingSet.has(l.source_url.toLowerCase()));
  }

  if (freshLeads.length === 0) {
    return { insertedCount: 0, insertedDemand: 0, insertedSupply: 0, insertedSaas: 0 };
  }

  const rowsToInsert = freshLeads.map((l) => toDbLeadRow(l));

  const { data: insertedRows, error: insertError } = await supabase
    .from("leads")
    .insert(rowsToInsert)
    .select("id, lead_type");

  if (!insertError && Array.isArray(insertedRows)) {
    return {
      insertedCount: insertedRows.length,
      insertedDemand: insertedRows.filter((r: any) => r.lead_type === "Demand").length,
      insertedSupply: insertedRows.filter((r: any) => r.lead_type === "Supply").length,
      insertedSaas: insertedRows.filter((r: any) => r.lead_type === "SaaS").length,
    };
  }

  warnings.push(`Batch insert error: ${insertError?.message || "unknown error"}`);
  let insertedCount = 0;
  let insertedDemand = 0;
  let insertedSupply = 0;
  let insertedSaas = 0;
  let lastSingleErr = "";

  for (const row of rowsToInsert) {
    const { error: singleErr } = await supabase.from("leads").insert(row);
    if (!singleErr) {
      insertedCount++;
      if (row.lead_type === "Demand") insertedDemand++;
      else if (row.lead_type === "Supply") insertedSupply++;
      else if (row.lead_type === "SaaS") insertedSaas++;
    } else {
      lastSingleErr = singleErr.message;
    }
  }

  if (lastSingleErr && insertedCount === 0) {
    warnings.push(`Row insert failed: ${lastSingleErr}`);
  }

  return { insertedCount, insertedDemand, insertedSupply, insertedSaas };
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

    const [supplyLeads, saasLeads, demandResult] = await Promise.all([
      fetchHimalayasAndJobicySupply(targetCountry, targetNiche, warnings),
      fetchBlueskySaasProspects(targetCountry, targetNiche, warnings),
      fetchSearloDemandLeads(selectedSlots, targetCountry, targetNiche, warnings),
    ]);

    const combinedLeads = deduplicateLeads([...demandResult.leads, ...supplyLeads, ...saasLeads]);
    const saved = await saveLeadsSafely(supabase, combinedLeads, warnings);

    await supabase
      .from("lead_fetch_logs")
      .insert({
        queries_used: demandResult.queriesExecuted,
        leads_fetched: combinedLeads.length,
        leads_inserted: saved.insertedCount,
        target_country: targetCountry,
        target_niche: targetNiche,
      })
      .then(({ error }) => {
        if (error) warnings.push(`Log insert skipped: ${error.message}`);
      });

    const summary = {
      totalCollected: combinedLeads.length,
      insertedCount: saved.insertedCount,
      demandCount: combinedLeads.filter((l) => l.lead_type === "Demand").length,
      supplyCount: combinedLeads.filter((l) => l.lead_type === "Supply").length,
      saasCount: combinedLeads.filter((l) => l.lead_type === "SaaS").length,
      insertedDemand: saved.insertedDemand,
      insertedSupply: saved.insertedSupply,
      insertedSaas: saved.insertedSaas,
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
