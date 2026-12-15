import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "crypto";

function readEnv(key: string): string {
  const val = process.env[key];
  return typeof val === "string" ? val.trim() : "";
}

const SUPABASE_URL = readEnv("SUPABASE_URL") || readEnv("NEXT_PUBLIC_SUPABASE_URL");
const SUPABASE_SERVICE_ROLE_KEY = readEnv("SUPABASE_SERVICE_ROLE_KEY");
const HIMALAYAS_API_KEY = readEnv("HIMALAYAS_API_KEY");

const SEARLO_API_KEY =
  readEnv("SEARLO_API_KEY") ||
  readEnv("SEARLO_SEARCH_API_KEY") ||
  readEnv("SEARLO_TOKEN");
const SEARLO_SEARCH_URL =
  readEnv("SEARLO_SEARCH_URL") || "https://api.searlo.tech/api/v1/search/web";

const GENERAL_MAX_AGE_DAYS = 14;
const MAX_FREE_LEADS_PER_BUCKET = 35;
const MAX_DEMAND_QUERIES_PER_RUN = 5;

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

const BLOCKED_DOMAINS = [
  "freelancer.com", "freelancer.in", "upwork.com", "fiverr.com", "peopleperhour.com",
  "guru.com", "truelancer.com", "workana.com", "99designs.com", "bark.com",
  "thumbtack.com", "teacheron.com", "superprof.com", "preply.com", "wyzant.com",
  "urbanpro.com", "care.com", "mytutor.co.uk", "firsttutors.com", "italki.com",
  "indeed.com", "glassdoor.com", "linkedin.com/jobs",
  "pinterest.com", "tiktok.com", "instagram.com", "mzadqatar.com",
];

const FACEBOOK_HOSTS = ["facebook.com", "fb.com", "m.facebook.com", "web.facebook.com"];

export function isFacebookUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return FACEBOOK_HOSTS.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

export function isExcludedSouthAsiaLead(text: string, url = ""): boolean {
  const combined = `${text} ${url}`.toLowerCase();
  return (
    /\b(pakistan|pakistani|karachi|lahore|islamabad|rawalpindi|faisalabad|multan|peshawar|quetta|sialkot|gujranwala|bahawalpur|sargodha|abbottabad|mardan|hyderabad\s+sindh|punjab\s+pakistan|sindh|kpk|balochistan)\b/.test(
      combined
    ) ||
    /\b(india|indian|new\s+delhi|delhi|mumbai|bangalore|bengaluru|hyderabad|chennai|kolkata|pune|ahmedabad|jaipur|lucknow|kanpur|nagpur|indore|bhopal|patna|surat|kochi|noida|gurgaon|gurugram|chandigarh|kerala|tamil\s+nadu|maharashtra|uttar\s+pradesh|west\s+bengal)\b/.test(
      combined
    ) ||
    /\b(bangladesh|bangladeshi|dhaka|chittagong|chattogram|sylhet|khulna|rajshahi|barisal|rangpur|gazipur|narayanganj|comilla)\b/.test(
      combined
    ) ||
    /(?:\+92|\+91|\+880)\b/.test(combined) ||
    /\b(pkr|inr|bdt|rs\.?\s*\d|taka)\b/.test(combined) ||
    /\/(pk|in|bd)\b/i.test(url)
  );
}

export function isOpenableHttpsUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    if (!parsed.hostname || !parsed.hostname.includes(".")) return false;
    return true;
  } catch {
    return false;
  }
}

export function isBlockedMarketplaceUrl(url: string, allowFacebook = false): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const full = `${host}${parsed.pathname.toLowerCase()}`;
    if (!allowFacebook && isFacebookUrl(url)) return true;
    return BLOCKED_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`) || full.startsWith(d));
  } catch {
    return false;
  }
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

export function extractExternalContactLink(text: string, fallback: string): string {
  const urls = text.match(/https?:\/\/[^\s<>"')]+/gi) || [];
  for (const raw of urls) {
    const cleaned = unwrapDestinationUrl(raw);
    if (isOpenableHttpsUrl(cleaned) && !isBlockedMarketplaceUrl(cleaned, false)) {
      return cleaned;
    }
  }
  return fallback;
}
export function isArticleOrMarketplaceNoise(title: string, description: string, url: string): boolean {
  if (!url || !isOpenableHttpsUrl(url) || isBlockedMarketplaceUrl(url, false)) return true;
  const combined = `${title} ${description}`.toLowerCase();
  return /\b(how\s+to\s+become|step-by-step|ultimate\s+guide|beginner'?s\s+guide|top\s+\d+|best\s+\d+|\d+\s+ways\s+to|new\s+york\s+times|forbes|medium\.com|dev\.to|substack|wikipedia|youtube\.com|youtu\.be|place\s+a\s+bid|submit\s+a\s+proposal|upwork|fiverr|freelancer\.com|teacheron|superprof|preply|wyzant|bark\.com|thumbtack|italki|request\s+job|job\s+seekers|driver\s+available)\b/i.test(
    combined
  );
}

// DEMAND: Genuine non-PK/IN/BD buyers/clients looking for a tutor, teacher, coach, writer, VA, or freelancer
export function isValidDemandClientLead(title: string, description: string, url: string): boolean {
  if (!title || !isOpenableHttpsUrl(url) || isBlockedMarketplaceUrl(url, true)) {
    return false;
  }

  if (isExcludedSouthAsiaLead(`${title} ${description}`, url)) {
    return false;
  }

  const combined = `${title} ${description}`.toLowerCase();

  if (
    /\b(i\s+am\s+a\s+(teacher|tutor|coach|writer|editor|translator|freelancer|va|virtual\s+assistant)|i\s+teach\b|offering\s+(tutoring|coaching|writing|editing|translation|va\s+services)|my\s+services|book\s+a\s+session|free\s+consultation|14-day\s+trial|we'?re\s+hiring|now\s+hiring|job\s+opening|apply\s+now|send\s+your\s+resume|submit\s+cv|marketing\s+agency|web\s+design\s+agency|hiring\s+a\s+full-?time)\b/i.test(
      combined
    )
  ) {
    return false;
  }

  const hasBuyerPhrase =
    /\b(looking\s+for|need\s+(a|an|some|help\s+with)|searching\s+for|seeking|anyone\s+recommend|recommend\s+(a|an)|need\s+someone\s+to|looking\s+for\s+someone\s+to|hire\s+(a|an)|want\s+to\s+hire|in\s+search\s+of|looking\s+to\s+hire|need\s+help|iso\b)\b/i.test(
      combined
    );

  const hasTargetRoleOrSubject =
    /\b(quran|tajweed|hifz|arabic|english|ielts|toefl|math|maths|mathematics|science|tutor|tutoring|teacher|teaching|coach|coaching|mentor|writer|copywriter|ghostwriter|editor|translator|freelancer|virtual\s+assistant|\bva\b|developer|web\s+design|designer|lesson|lessons)\b/i.test(
      combined
    );

  return hasBuyerPhrase && hasTargetRoleOrSubject;
}

// SUPPLY: Open remote jobs/roles where teachers, freelancers & coaches can apply (untouched)
export function isValidSupplyJobLead(title: string, description: string, url: string): boolean {
  if (!title || !isOpenableHttpsUrl(url) || isArticleOrMarketplaceNoise(title, description, url)) {
    return false;
  }
  const combined = `${title} ${description}`.toLowerCase();
  if (/\b(directory|join\s+now|free\s+trial|request\s+job|job\s+seekers)\b/i.test(combined)) {
    return false;
  }
  return /\b(teacher|teaching|tutor|tutoring|instructor|educator|coach|coaching|mentor|freelance|freelancer|writer|copywriter|editor|translator|virtual\s+assistant|\bva\b|web\s+developer|frontend|backend|fullstack|designer|ui\/ux|content|specialist|remote)\b/i.test(
    combined
  );
}

// SAAS: Teachers, coaches & freelancers on Bluesky profiles with contact info for 14-day free trial (untouched)
export function isValidSaasTrialProspect(title: string, description: string, url: string): boolean {
  if (!title || !isOpenableHttpsUrl(url) || isArticleOrMarketplaceNoise(title, description, url)) {
    return false;
  }
  const combined = `${title} ${description}`.toLowerCase();

  if (
    /\b(built\s+(a|my|an)\s+(saas|app|tool|platform|startup)|launching\s+(my|our)\s+(saas|app|tool)|micro-?saas|b2b\s+saas|waitlist|product\s+hunt|indie\s+hacker|saas\s+founder|we'?re\s+hiring|now\s+hiring|position\s+is\s+open|full-time|part-time|per\s+year|compensation:)\b/i.test(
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

  addTag("general-opportunity");
  return { primarySkill: "General Opportunity", category: "General Services", tags };
}

export function matchesNicheFilter(text: string, targetNiche: string): boolean {
  const n = (targetNiche || "").trim().toLowerCase();
  if (!n || n === "all") return true;

  const lower = text.toLowerCase();
  if (lower.includes(n)) return true;

  if (n.includes("quran") || n.includes("tajweed") || n.includes("hifz")) {
    return /\b(quran|tajweed|nazra|hifz)\b/.test(lower);
  }
  if (n.includes("arabic")) {
    return /\b(arabic|msa|fus?ha)\b/.test(lower);
  }
  if (n.includes("english") || n.includes("ielts") || n.includes("toefl")) {
    return /\b(english|ielts|toefl|esl|efl)\b/.test(lower);
  }
  if (n.includes("math") || n.includes("stem")) {
    return /\b(math|maths|mathematics|algebra|calculus|geometry|stem)\b/.test(lower);
  }
  if (n.includes("tutor") || n.includes("teach") || n.includes("educat")) {
    return /\b(tutor|tutoring|teacher|teaching|educator|instructor)\b/.test(lower);
  }
  if (n.includes("coach") || n.includes("mentor")) {
    return /\b(coach|coaching|mentor|mentorship)\b/.test(lower);
  }
  if (n.includes("writ") || n.includes("copywrit") || n.includes("translat")) {
    return /\b(writer|writing|copywriter|copywriting|editor|translator|translation)\b/.test(lower);
  }
  if (n.includes("virtual") || n === "va" || n.includes("assistant")) {
    return /\b(virtual\s+assistant|\bva\b|assistant|admin)\b/.test(lower);
  }
  if (n.includes("web") || n.includes("dev") || n.includes("design")) {
    return /\b(developer|development|web|frontend|backend|fullstack|ui\/ux|designer)\b/.test(lower);
  }

  return false;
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
  const allowFacebook = leadType === "Demand";
  if (!title || !isOpenableHttpsUrl(url) || isBlockedMarketplaceUrl(url, allowFacebook)) return false;

  if (leadType === "Demand") {
    if (!isFreshGeneralLead(publishedIso)) return false;
    if (!isValidDemandClientLead(title, description, url)) return false;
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

  if (!matchesNicheFilter(`${title} ${description}`, targetNiche)) {
    return false;
  }

  return true;
    }
function extractSearloOrganicItems(payload: unknown): Array<Record<string, any>> {
  const visited = new Set<unknown>();
  const collected: Array<Record<string, any>> = [];

  const scan = (node: unknown, depth: number) => {
    if (!node || typeof node !== "object" || visited.has(node) || depth > 5) return;
    visited.add(node);

    if (Array.isArray(node)) {
      for (const entry of node) {
        if (entry && typeof entry === "object") {
          const obj = entry as Record<string, any>;
          const hasTitle = typeof obj.title === "string" && obj.title.trim().length > 0;
          const rawUrl = obj.link || obj.url || obj.href;
          const hasUrl = typeof rawUrl === "string" && rawUrl.trim().length > 0;
          if (hasTitle && hasUrl) {
            collected.push(obj);
          } else {
            scan(entry, depth + 1);
          }
        }
      }
      return;
    }

    const record = node as Record<string, any>;
    for (const key of ["organic", "organic_results", "results", "items", "webPages", "data"]) {
      if (record[key]) scan(record[key], depth + 1);
    }

    for (const val of Object.values(record)) {
      if (val && typeof val === "object") {
        scan(val, depth + 1);
      }
    }
  };

  scan(payload, 0);
  return collected;
}

// DEMAND: Searlo API search for genuine non-PK/IN/BD buyer / client requests (including non-PK/IN/BD Facebook)
export async function fetchSearloDemandLeads(
  targetCountry: string,
  targetNiche: string,
  warnings: string[]
): Promise<{ leads: NormalizedLead[]; queriesExecuted: number }> {
  const leads: NormalizedLead[] = [];
  let queriesExecuted = 0;

  if (!SEARLO_API_KEY) {
    warnings.push("Demand skipped: SEARLO_API_KEY is not configured.");
    return { leads, queriesExecuted };
  }

  const cFilter = (targetCountry || "").trim().toLowerCase();
  const regionTerm =
    cFilter === "gulf" || cFilter === "gcc"
      ? "Dubai"
      : cFilter && cFilter !== "all"
      ? targetCountry.trim()
      : "";

  const excludeSouthAsia = "-Pakistan -India -Bangladesh";

  const nicheTerm =
    targetNiche && targetNiche.trim().toLowerCase() !== "all"
      ? targetNiche.trim()
      : "";

  const baseQueries = nicheTerm
    ? [
        `site:facebook.com "looking for" "${nicheTerm}" ${regionTerm} ${excludeSouthAsia}`.replace(/\s+/g, " ").trim(),
        `site:facebook.com "need" "${nicheTerm}" ${regionTerm} ${excludeSouthAsia}`.replace(/\s+/g, " ").trim(),
        `"looking for" "${nicheTerm}" ${regionTerm} ${excludeSouthAsia}`.replace(/\s+/g, " ").trim(),
        `"need a" "${nicheTerm}" tutor OR teacher OR coach ${regionTerm} ${excludeSouthAsia}`.replace(/\s+/g, " ").trim(),
        `"anyone recommend" "${nicheTerm}" ${regionTerm} ${excludeSouthAsia}`.replace(/\s+/g, " ").trim(),
      ]
    : [
        `site:facebook.com "looking for" tutor ${regionTerm} ${excludeSouthAsia}`.replace(/\s+/g, " ").trim(),
        `site:facebook.com "looking for" "Quran" OR "Arabic" ${regionTerm} ${excludeSouthAsia}`.replace(/\s+/g, " ").trim(),
        `"looking for" "Quran" OR "Arabic" tutor ${regionTerm} ${excludeSouthAsia}`.replace(/\s+/g, " ").trim(),
        `"looking for" "freelance writer" OR "copywriter" ${regionTerm} ${excludeSouthAsia}`.replace(/\s+/g, " ").trim(),
        `"looking for" "virtual assistant" OR coach ${regionTerm} ${excludeSouthAsia}`.replace(/\s+/g, " ").trim(),
      ];

  const searchQueries = baseQueries.slice(0, MAX_DEMAND_QUERIES_PER_RUN);
  const seenUrls = new Set<string>();
  const nowIso = new Date().toISOString();

  for (const rawQuery of searchQueries) {
    if (leads.length >= MAX_FREE_LEADS_PER_BUCKET) break;
    queriesExecuted++;

    try {
      const endpointUrl = new URL(SEARLO_SEARCH_URL);
      endpointUrl.searchParams.set("q", rawQuery);
      endpointUrl.searchParams.set("gl", "us");
      endpointUrl.searchParams.set("hl", "en");

      const res = await fetch(endpointUrl.toString(), {
        method: "GET",
        headers: {
          Accept: "application/json",
          "x-api-key": SEARLO_API_KEY,
          Authorization: `Bearer ${SEARLO_API_KEY}`,
          "User-Agent": "OpportunityHubLeadCollector/1.0",
        },
        signal: AbortSignal.timeout(15000),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        warnings.push(
          `Searlo HTTP ${res.status}: ${errText.slice(0, 140) || rawQuery}`
        );
        continue;
      }

      const rawText = await res.text().catch(() => "");
      let payload: unknown = null;
      try {
        payload = rawText ? JSON.parse(rawText) : null;
      } catch {
        warnings.push(`Searlo non-JSON response for query: ${rawQuery}`);
        continue;
      }

      const organic = extractSearloOrganicItems(payload);
      if (organic.length === 0) {
        warnings.push(`Searlo 0 parsed items for query: ${rawQuery}`);
        continue;
      }

      for (const item of organic) {
        if (leads.length >= MAX_FREE_LEADS_PER_BUCKET) break;

        const title = cleanHtmlText(String(item?.title || ""));
        const snippet = cleanHtmlText(
          String(item?.snippet || item?.description || item?.text || "")
        ).slice(0, 600);
        const link = unwrapDestinationUrl(String(item?.link || item?.url || item?.href || ""));

        if (!title || !isOpenableHttpsUrl(link)) continue;
        if (seenUrls.has(link.toLowerCase())) continue;
        if (isExcludedSouthAsiaLead(`${title} ${snippet}`, link)) continue;

        const country = inferCountryFromText(`${title} ${snippet} ${link}`, "Global / Remote");
        const publishedIso = nowIso;

        if (
          !passesStrictLeadFilters({
            leadType: "Demand",
            title,
            description: snippet || title,
            url: link,
            publishedIso,
            country,
            targetCountry,
            targetNiche,
          })
        ) {
          continue;
        }

        seenUrls.add(link.toLowerCase());
        const skillInfo = inferSkillDetails(`${title} ${snippet}`);
        const fbLabel = isFacebookUrl(link) ? "Facebook Post / Page" : "Client Inquiry";
        const contactName = cleanHtmlText(
          String(item?.source || item?.domain || fbLabel)
        ).slice(0, 100);

        leads.push({
          title: title.slice(0, 220),
          description: snippet || title,
          lead_type: "Demand",
          country,
          location: country,
          source: isFacebookUrl(link) ? "Facebook (Searlo)" : "Searlo Search",
          platform: isFacebookUrl(link) ? "Facebook" : "Web Search",
          source_url: link,
          contact_url: link,
          contact_email: extractDirectEmail(`${title} ${snippet}`),
          contact_name: contactName,
          name: contactName,
          skill: skillInfo.primarySkill,
          skill_needed: skillInfo.primarySkill,
          category: skillInfo.category,
          niche: skillInfo.primarySkill,
          tags: [...skillInfo.tags, isFacebookUrl(link) ? "facebook" : "searlo", "demand"],
          status: "new",
          published_at: publishedIso,
          created_at: nowIso,
        });
      }
    } catch (err: unknown) {
      warnings.push(
        `Searlo demand query failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  return { leads: leads.slice(0, MAX_FREE_LEADS_PER_BUCKET), queriesExecuted };
}

// SUPPLY: Himalayas search + browse (limit <= 20) + Jobicy remote-jobs with openable URLs (untouched)
export async function fetchHimalayasAndJobicySupply(
  targetCountry: string,
  targetNiche: string,
  warnings: string[]
): Promise<NormalizedLead[]> {
  const results: NormalizedLead[] = [];
  const seenUrls = new Set<string>();
  const nowIso = new Date().toISOString();

  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": "OpportunityHubLeadCollector/1.0",
  };
  if (HIMALAYAS_API_KEY) {
    headers.Authorization = `Bearer ${HIMALAYAS_API_KEY}`;
  }

  const addJob = (params: {
    rawTitle: string;
    rawCompany: string;
    rawDesc: string;
    rawUrl: string;
    rawPub: unknown;
    rawLoc: string;
    sourceName: "Himalayas" | "Jobicy";
    tagSlug: string;
  }) => {
    if (results.length >= MAX_FREE_LEADS_PER_BUCKET) return;

    const title = cleanHtmlText(params.rawTitle);
    const company = cleanHtmlText(params.rawCompany || "Remote Employer");
    const desc = cleanHtmlText(params.rawDesc || title).slice(0, 600);
    const link = unwrapDestinationUrl(params.rawUrl);

    if (!title || !isOpenableHttpsUrl(link)) return;
    if (seenUrls.has(link.toLowerCase())) return;

    const parsedDate = params.rawPub ? new Date(String(params.rawPub)) : new Date(nowIso);
    const publishedIso = Number.isNaN(parsedDate.getTime()) ? nowIso : parsedDate.toISOString();

    const locText = cleanHtmlText(params.rawLoc || "Global / Remote");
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
      return;
    }

    seenUrls.add(link.toLowerCase());
    const skillInfo = inferSkillDetails(`${title} ${desc}`);

    results.push({
      title: `${title} — ${company}`.slice(0, 220),
      description: desc || title,
      lead_type: "Supply",
      country,
      location: locText.slice(0, 120) || country,
      source: params.sourceName,
      platform: params.sourceName,
      source_url: link,
      contact_url: link,
      contact_email: extractDirectEmail(`${title} ${desc}`),
      contact_name: company.slice(0, 100),
      name: company.slice(0, 100),
      skill: skillInfo.primarySkill,
      skill_needed: skillInfo.primarySkill,
      category: skillInfo.category,
      niche: skillInfo.primarySkill,
      tags: [...skillInfo.tags, params.tagSlug, "supply"],
      status: "new",
      published_at: publishedIso,
      created_at: nowIso,
    });
  };

  const searchKeywords = ["teacher", "tutor", "coach", "writer", "freelance"];
  for (const kw of searchKeywords) {
    if (results.length >= MAX_FREE_LEADS_PER_BUCKET) break;
    try {
      const searchUrl = new URL("https://himalayas.app/jobs/api/search");
      searchUrl.searchParams.set("keyword", kw);
      searchUrl.searchParams.set("limit", "20");

      const res = await fetch(searchUrl.toString(), {
        headers,
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        warnings.push(`Himalayas search HTTP ${res.status} (${kw})`);
        continue;
      }

      const data = await res.json();
      const jobs: Array<Record<string, unknown>> = Array.isArray(data?.jobs)
        ? data.jobs
        : Array.isArray(data?.data)
        ? data.data
        : [];

      for (const job of jobs) {
        addJob({
          rawTitle: String(job.title || job.position || ""),
          rawCompany: String(job.companyName || job.company_name || job.company || "Remote Employer"),
          rawDesc: String(job.description || job.excerpt || ""),
          rawUrl: String(job.applicationLink || job.url || job.applyUrl || ""),
          rawPub: job.pubDate || job.publishedAt || job.createdAt || nowIso,
          rawLoc: Array.isArray(job.locationRestrictions)
            ? job.locationRestrictions.join(", ")
            : String(job.location || "Global / Remote"),
          sourceName: "Himalayas",
          tagSlug: "himalayas",
        });
      }
    } catch (err: unknown) {
      warnings.push(`Himalayas search failed (${kw}): ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (results.length < MAX_FREE_LEADS_PER_BUCKET) {
    try {
      const res = await fetch("https://himalayas.app/jobs/api?limit=20", {
        headers,
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        warnings.push(`Himalayas browse HTTP ${res.status}`);
      } else {
        const data = await res.json();
        const jobs: Array<Record<string, unknown>> = Array.isArray(data?.jobs)
          ? data.jobs
          : Array.isArray(data?.data)
          ? data.data
          : [];

        for (const job of jobs) {
          addJob({
            rawTitle: String(job.title || job.position || ""),
            rawCompany: String(job.companyName || job.company_name || job.company || "Remote Employer"),
            rawDesc: String(job.description || job.excerpt || ""),
            rawUrl: String(job.applicationLink || job.url || job.applyUrl || ""),
            rawPub: job.pubDate || job.publishedAt || job.createdAt || nowIso,
            rawLoc: Array.isArray(job.locationRestrictions)
              ? job.locationRestrictions.join(", ")
              : String(job.location || "Global / Remote"),
            sourceName: "Himalayas",
            tagSlug: "himalayas",
          });
        }
      }
    } catch (err: unknown) {
      warnings.push(`Himalayas browse failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (results.length < MAX_FREE_LEADS_PER_BUCKET) {
    try {
      const jobicyUrl = new URL("https://jobicy.com/api/jobs");
      jobicyUrl.searchParams.set("count", "50");
      jobicyUrl.searchParams.set("order", "newest");

      const res = await fetch(jobicyUrl.toString(), {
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
          addJob({
            rawTitle: String(job.jobTitle || job.title || ""),
            rawCompany: String(job.companyName || "Remote Employer"),
            rawDesc: String(job.jobExcerpt || job.jobDescription || ""),
            rawUrl: String(job.url || job.applicationLink || ""),
            rawPub: job.pubDate || nowIso,
            rawLoc: String(job.jobGeo || "Global / Remote"),
            sourceName: "Jobicy",
            tagSlug: "jobicy",
          });
        }
      }
    } catch (err: unknown) {
      warnings.push(`Jobicy failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return results.slice(0, MAX_FREE_LEADS_PER_BUCKET);
}

// SAAS: Bluesky actor profiles for teachers, coaches & freelancers with contact info (untouched)
export async function fetchBlueskySaasProspects(
  targetCountry: string,
  targetNiche: string,
  warnings: string[]
): Promise<NormalizedLead[]> {
  const actorQueries = [
    "tutor teacher",
    "freelance writer copywriter",
    "coach mentor",
    "freelancer virtual assistant",
  ];

  const collected: NormalizedLead[] = [];
  const seenProfiles = new Set<string>();
  const nowIso = new Date().toISOString();

  for (const q of actorQueries) {
    if (collected.length >= MAX_FREE_LEADS_PER_BUCKET) break;
    try {
      const url = new URL("https://public.api.bsky.app/xrpc/app.bsky.actor.searchActors");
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
        warnings.push(`Bluesky profile search HTTP ${res.status} (${q})`);
        continue;
      }

      const data = await res.json();
      const actors: Array<Record<string, any>> = Array.isArray(data?.actors) ? data.actors : [];

      for (const actor of actors) {
        if (collected.length >= MAX_FREE_LEADS_PER_BUCKET) break;
        const handle = String(actor?.handle || "").trim();
        const displayName = cleanHtmlText(String(actor?.displayName || handle || "Educator / Freelancer"));
        const bio = cleanHtmlText(String(actor?.description || ""));
        const profileUrl = handle ? `https://bsky.app/profile/${handle}` : "";

        if (!handle || !isOpenableHttpsUrl(profileUrl) || seenProfiles.has(profileUrl)) continue;
        seenProfiles.add(profileUrl);

        const combinedProfile = `${displayName} @${handle} ${bio}`;
        const email = extractDirectEmail(combinedProfile);
        const handleOrPhone = extractContactPhoneOrHandle(combinedProfile);
        const externalLink = extractExternalContactLink(combinedProfile, "");

        const country = inferCountryFromText(combinedProfile, "Global / Remote");
        const pubRaw = actor?.indexedAt || nowIso;
        const publishedIso = new Date(String(pubRaw)).toISOString();

        if (
          !passesStrictLeadFilters({
            leadType: "SaaS",
            title: `${displayName} (@${handle})`,
            description: bio || combinedProfile,
            url: profileUrl,
            publishedIso,
            country,
            targetCountry,
            targetNiche,
          })
        ) {
          continue;
        }

        const skillInfo = inferSkillDetails(combinedProfile);
        const bestContactUrl = externalLink || profileUrl;
        const contactSummary = [
          email ? `Email: ${email}` : "",
          handleOrPhone ? `Handle/Phone: ${handleOrPhone}` : "",
          `Profile: ${bestContactUrl}`,
        ]
          .filter(Boolean)
          .join(" | ");

        collected.push({
          title: `${displayName} — ${skillInfo.primarySkill} (@${handle})`.slice(0, 220),
          description: `${bio || displayName} — 14-day free trial prospect. Contact: ${contactSummary}`.slice(0, 600),
          lead_type: "SaaS",
          country,
          location: country,
          source: "Bluesky Profiles",
          platform: "Bluesky",
          source_url: profileUrl,
          contact_url: bestContactUrl,
          contact_email: email,
          contact_name: displayName.slice(0, 100),
          name: displayName.slice(0, 100),
          skill: skillInfo.primarySkill,
          skill_needed: skillInfo.primarySkill,
          category: skillInfo.category,
          niche: skillInfo.primarySkill,
          tags: [...skillInfo.tags, "14-day-trial", "bluesky-profile", "saas-prospect"],
          status: "new",
          published_at: publishedIso,
          created_at: nowIso,
        });
      }
    } catch (err: unknown) {
      warnings.push(`Bluesky profile search failed (${q}): ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return collected;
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
    const [demandResult, supplyLeads, saasLeads] = await Promise.all([
      fetchSearloDemandLeads(targetCountry, targetNiche, warnings),
      fetchHimalayasAndJobicySupply(targetCountry, targetNiche, warnings),
      fetchBlueskySaasProspects(targetCountry, targetNiche, warnings),
    ]);

    const demandLeads = demandResult.leads;
    const combinedLeads = deduplicateLeads([...demandLeads, ...supplyLeads, ...saasLeads]);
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
      remainingToday: Math.max(0, 100 - demandResult.queriesExecuted),
    };

    return res.status(200).json({
      ok: true,
      summary,
      yieldStats: [],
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
