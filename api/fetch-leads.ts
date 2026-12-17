import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL =
  process.env.SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "";

const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "";

const SEARLO_API_KEY =
  process.env.SEARLO_API_KEY ||
  process.env.SERP_API_KEY ||
  process.env.SEARLO_KEY ||
  "";

const SEARLO_SEARCH_URL =
  process.env.SEARLO_SEARCH_URL || "https://api.searlo.tech/api/v1/search";

const MAX_DEMAND_LEADS = 40;
const MAX_SUPPLY_LEADS = 25;
const MAX_SAAS_LEADS = 20;
const MAX_DEMAND_QUERIES = 12;
const MAX_DEMAND_AGE_HOURS = 72;

export const SUPPORTED_COUNTRIES = {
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

export const SKILL_QUERY_SETS = {
  "Languages & Islamic Studies": [
    "Arabic teacher",
    "Arabic tutor",
    "Quran tutor",
    "Sharia teacher",
    "Islamic studies tutor",
  ],
  "Sciences & Math": [
    "physics tutor",
    "chemistry tutor",
    "biology tutor",
    "math tutor",
    "calculus tutor",
  ],
  "Humanities & Social Sciences": [
    "history tutor",
    "geography tutor",
    "psychology tutor",
    "anthropology tutor",
    "economics tutor",
  ],
  "Digital, Creative & Admin": [
    "freelance writer",
    "copywriter",
    "virtual assistant",
    "video editor",
    "graphic designer",
  ],
};

export const REDDIT_DEMAND_QUERIES = [
  'site:reddit.com "looking for" ("Arabic tutor" OR "Arabic teacher" OR "physics tutor" OR "chemistry tutor")',
  'site:reddit.com "need a" ("math tutor" OR "biology tutor" OR "history tutor" OR "psychology tutor")',
  'site:reddit.com "looking for" ("freelance writer" OR "copywriter" OR "virtual assistant")',
  'site:reddit.com "anyone recommend" ("online tutor" OR "private tutor" OR "language tutor")',
];

export const BLOCKED_DOMAINS_OR_HOSTS = new Set([
  "facebook.com",
  "m.facebook.com",
  "web.facebook.com",
  "l.facebook.com",
  "lm.facebook.com",
  "tiktok.com",
  "vm.tiktok.com",
  "ghanadeal.com",
  "spires.co",
  "mytutor.co.uk",
  "tutorful.co.uk",
  "firsttutors.com",
  "varsitytutors.com",
  "wyzant.com",
  "preply.com",
  "italki.com",
  "superprof.com",
  "superprof.co.uk",
  "teacheron.com",
  "urbanpro.com",
  "craigslist.org",
  "gumtree.com",
  "kijiji.ca",
  "olx.com",
  "indeed.com",
  "linkedin.com",
  "glassdoor.com",
  "upwork.com",
  "fiverr.com",
]);

export const EXCLUDED_SOUTH_ASIA_REGEX =
  /\b(pakistan|pakistani|india|indian|bangladesh|bangladeshi|sri\s+lanka|sri\s+lankan|nepal|nepali|lahore|karachi|islamabad|rawalpindi|delhi|mumbai|bangalore|bengaluru|hyderabad|chennai|dhaka|pkr|inr|bdt|rupees?)\b/i;

export const CLASSIFIED_AGENCY_SPAM_REGEX =
  /\b(offered\s+by|contact\s+advertiser|post\s+free\s+ads?|classifieds?|visa|passports?|immigration|embassy|agency|agencies|consultancy|consulting\s+firm|find\s+a\s+tutor|online\s+\w+\s+tutors?\s+in\b|how\s+\w+\s+works|our\s+tutors?|vetted\s+tutors?|private\s+tutors?\s+in\b|flexible\s+and\s+affordable|cookie\s+preferences|necessary\s+cookies)\b/i;

export const SELLER_PROMO_REGEX =
  /\b(i\s+(am|'m)\s+(a\s+|an\s+)?(certified\s+|experienced\s+|native\s+)?(teacher|tutor|writer|copywriter|editor|designer|developer|marketer|va|instructor|coach)|i\s+teach\b|i\s+tutor\b|i\s+offer\b|offering\s+(online\s+)?(classes|lessons|tutoring|services|sessions)|book\s+a\s+(trial|lesson|session|call)|my\s+rates|per\s+hour\s+rate|hourly\s+rate|dm\s+me\s+(for|if|to)|message\s+me\s+(for|if|to)|available\s+for\s+(hire|work|tutoring|lessons)|native\s+\w+\s+speaker\s+here|let\s+me\s+know\s+if\s+you\s+(want|need)\s+(to\s+learn|help|a\s+tutor))\b/i;

export const ACADEMY_SCHOOL_REGEX =
  /\b(academy|institute|school\s+of|madrasa|learning\s+center|training\s+center|enroll\s+now|admission\s+open|course\s+catalog|syllabus|tuition\s+center)\b/i;

export const JOB_POST_REGEX =
  /\b(we\s+are\s+hiring\s+a\s+full[\s-]?time|job\s+description|responsibilities:|qualifications:|benefits\s+include|salary\s+range|apply\s+now\s+at)\b/i;

export const UNPAID_LOW_VALUE_REGEX =
  /\b(unpaid|volunteer|internship|rev[\s-]?share|revenue\s+share|exposure\s+only|for\s+free)\b/i;

export const STALE_RELATIVE_DATE_REGEX =
  /\b(\d+\s*(y|yr|yrs|year|years|mo|mos|month|months|wk|wks|week|weeks)\s+ago)\b/i;

export const PURE_ENGINEERING_NOISE_REGEX =
  /\b(kubernetes|k8s|docker|terraform|ci\/cd|devops|microservices|webpack|vite|babel|compiler|kernel|rust\s+crate|golang|c\+\+|sql\s+engine|postgres|redis|kafka|graphql|sdk|cli\s+tool|api\s+gateway|observability|telemetry|debug\s+profiler|git\s+hook|npm\s+package|github\s+action)\b/i;

export const NICHE_OR_CREATOR_RELEVANCE_REGEX =
  /\b(tutor|tutoring|teacher|teaching|coach|coaching|mentor|mentoring|course|courses|lesson|lessons|classroom|student|students|school|education|edtech|learning|study|arabic|quran|islamic|sharia|physics|chemistry|biology|math|calculus|history|geography|psychology|anthropology|economics|freelance|freelancer|writer|writing|copywriting|editor|designer|design|video\s+editor|virtual\s+assistant|client|clients|booking|scheduling|invoicing|curriculum|flashcards|quiz)\b/i;

export const TEACHING_SUPPLY_REGEX =
  /\b(tutor|teacher|instructor|lecturer|educator|coach|mentor|teaching\s+assistant|curriculum|online\s+tutor|arabic\s+teacher|quran\s+teacher|math\s+tutor|science\s+tutor|history\s+tutor|language\s+teacher|freelance\s+writer|copywriter|virtual\s+assistant|video\s+editor|graphic\s+designer)\b/i;

let cachedSupabaseClient = null;

export function getSupabaseClient() {
  if (cachedSupabaseClient) return cachedSupabaseClient;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return null;
  cachedSupabaseClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedSupabaseClient;
}

export function generateUuid() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function cleanHtmlText(input) {
  if (!input) return "";
  return String(input)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

export function isOpenableHttpsUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function isFacebookUrl(rawUrl) {
  if (!rawUrl) return false;
  try {
    const host = new URL(rawUrl).hostname.replace(/^www\./i, "").toLowerCase();
    return (
      host === "facebook.com" ||
      host.endsWith(".facebook.com") ||
      host === "fb.com" ||
      host.endsWith(".fb.com")
    );
  } catch {
    return /facebook\.com|fb\.com/i.test(String(rawUrl));
  }
}

export function isBlockedDomainUrl(rawUrl) {
  if (!rawUrl) return false;
  try {
    const host = new URL(rawUrl).hostname.replace(/^www\./i, "").toLowerCase();
    for (const blocked of BLOCKED_DOMAINS_OR_HOSTS) {
      if (host === blocked || host.endsWith(`.${blocked}`)) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

export function unwrapDestinationUrl(rawUrl) {
  if (!rawUrl) return "";
  try {
    const parsed = new URL(rawUrl);
    const wrapped = parsed.searchParams.get("url") || parsed.searchParams.get("u") || "";
    if (wrapped && isOpenableHttpsUrl(wrapped)) {
      return wrapped;
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function extractDirectEmail(text) {
  if (!text) return null;
  const match = String(text).match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return match ? match[0].toLowerCase() : null;
}

export function extractExternalContactLink(text, fallbackUrl) {
  if (!text) return fallbackUrl || "";
  const urlMatch = String(text).match(/https?:\/\/[^\s"'<>)]+/i);
  if (urlMatch && isOpenableHttpsUrl(urlMatch[0])) {
    return urlMatch[0];
  }
  return fallbackUrl || "";
}

export function isWithin72Hours(isoDateStr) {
  if (!isoDateStr) return false;
  const parsed = new Date(isoDateStr);
  if (Number.isNaN(parsed.getTime())) return false;

  const ageHours = (Date.now() - parsed.getTime()) / (1000 * 60 * 60);
  if (ageHours < -24 || ageHours > MAX_DEMAND_AGE_HOURS) return false;

  return true;
}

export function shuffleArray(items) {
  const arr = Array.isArray(items) ? [...items] : [];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
    }
export function resolveCountries(rawCountry) {
  const cleaned = String(rawCountry || "ALL").trim().toUpperCase();
  if (!cleaned || cleaned === "ALL" || cleaned === "ANY" || cleaned === "GLOBAL") {
    return Object.values(SUPPORTED_COUNTRIES);
  }
  for (const key of Object.keys(SUPPORTED_COUNTRIES)) {
    const c = SUPPORTED_COUNTRIES[key];
    if (cleaned === key || cleaned === c.label.toUpperCase() || cleaned === c.queryTerm.toUpperCase()) {
      return [c];
    }
  }
  return Object.values(SUPPORTED_COUNTRIES);
}

export function resolveSkills(rawNiche) {
  const cleaned = String(rawNiche || "ALL").trim().toLowerCase();
  if (!cleaned || cleaned === "all" || cleaned === "any" || cleaned === "general") {
    return Object.values(SKILL_QUERY_SETS).flat();
  }
  const matched = [];
  for (const [cat, skills] of Object.entries(SKILL_QUERY_SETS)) {
    if (cat.toLowerCase().includes(cleaned)) matched.push(...skills);
    for (const s of skills) {
      if (s.toLowerCase().includes(cleaned) || cleaned.includes(s.toLowerCase())) matched.push(s);
    }
  }
  return matched.length > 0 ? Array.from(new Set(matched)) : Object.values(SKILL_QUERY_SETS).flat();
}

export function pickBuyerPhrasesForSkill(skillText) {
  const lower = String(skillText || "").toLowerCase();
  if (/tutor|teacher|instructor|arabic|quran|sharia|islamic|physics|chemistry|biology|math|calculus|history|geography|psychology|anthropology|economics/.test(lower)) {
    return [
      "looking for a tutor",
      "need a tutor",
      "looking for a teacher",
      "need a teacher",
      "anyone recommend a tutor",
      "looking for online tutor",
    ];
  }
  return ["looking for a", "need a", "looking to hire", "hiring a", "anyone recommend", "help me find"];
}

export function inferSkillDetails(text) {
  const lower = String(text || "").toLowerCase();
  const map = [
    [/\b(quran|tajweed|hifz|qiraat)\b/, "Quran Tutor", "Languages & Islamic Studies", ["quran", "tutoring", "islamic-studies"]],
    [/\b(sharia|fiqh|islamic\s+studies|aqeedah)\b/, "Islamic Studies Teacher", "Languages & Islamic Studies", ["islamic-studies", "sharia", "tutoring"]],
    [/\b(arabic)\b/, "Arabic Tutor", "Languages & Islamic Studies", ["arabic", "language", "tutoring"]],
    [/\b(physics)\b/, "Physics Tutor", "Sciences & Math", ["physics", "science", "tutoring"]],
    [/\b(chemistry)\b/, "Chemistry Tutor", "Sciences & Math", ["chemistry", "science", "tutoring"]],
    [/\b(biology)\b/, "Biology Tutor", "Sciences & Math", ["biology", "science", "tutoring"]],
    [/\b(calculus|algebra|geometry|statistics|math)\b/, "Math Tutor", "Sciences & Math", ["math", "tutoring"]],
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
  ];
  for (const [re, primarySkill, category, tags] of map) {
    if (re.test(lower)) return { primarySkill, category, tags };
  }
  return { primarySkill: "Online Tutor", category: "Languages & Islamic Studies", tags: ["tutoring", "online-learning"] };
}

export function matchesNicheFilter(text, rawNiche) {
  const cleaned = String(rawNiche || "ALL").trim().toLowerCase();
  if (!cleaned || cleaned === "all" || cleaned === "any" || cleaned === "general") return true;
  const lower = String(text || "").toLowerCase();
  const skillInfo = inferSkillDetails(lower);
  return (
    skillInfo.category.toLowerCase().includes(cleaned) ||
    skillInfo.primarySkill.toLowerCase().includes(cleaned) ||
    skillInfo.tags.some((t) => t.toLowerCase().includes(cleaned)) ||
    lower.includes(cleaned)
  );
}

export function matchesNicheAndAudienceFilter(text, rawNiche) {
  const cleaned = String(rawNiche || "ALL").trim().toLowerCase();
  const lower = String(text || "").toLowerCase();
  if (PURE_ENGINEERING_NOISE_REGEX.test(lower)) return false;
  if (cleaned && cleaned !== "all" && cleaned !== "any" && cleaned !== "general") {
    if (!matchesNicheFilter(lower, cleaned)) return false;
  }
  return NICHE_OR_CREATOR_RELEVANCE_REGEX.test(lower);
}

export function inferCountryFromText(text, fallbackCountry = "Global / Remote") {
  const lower = String(text || "").toLowerCase();
  const checks = [
    ["United States", /\b(united\s+states|usa|u\.s\.a\.|america|american|new\s+york|california|texas|florida|apush|sat|act)\b/i],
    ["United Kingdom", /\b(united\s+kingdom|\buk\b|britain|british|england|london|manchester|birmingham|gcse|a[\s-]?level)\b/i],
    ["Canada", /\b(canada|canadian|toronto|vancouver|montreal|ottawa|ontario|alberta)\b/i],
    ["Australia", /\b(australia|australian|sydney|melbourne|brisbane|perth)\b/i],
    ["Germany", /\b(germany|german|berlin|munich|hamburg|frankfurt)\b/i],
    ["United Arab Emirates", /\b(united\s+arab\s+emirates|\buae\b|dubai|abu\s+dhabi|sharjah)\b/i],
    ["Saudi Arabia", /\b(saudi\s+arabia|saudi|\bksa\b|riyadh|jeddah|makkah|madinah)\b/i],
    ["Qatar", /\b(qatar|doha)\b/i],
    ["Kuwait", /\b(kuwait)\b/i],
    ["Singapore", /\b(singapore)\b/i],
    ["New Zealand", /\b(new\s+zealand|auckland|wellington)\b/i],
    ["Netherlands", /\b(netherlands|dutch|amsterdam|rotterdam)\b/i],
    ["France", /\b(france|french|paris|lyon)\b/i],
    ["Sweden", /\b(sweden|swedish|stockholm)\b/i],
    ["Norway", /\b(norway|norwegian|oslo)\b/i],
    ["Switzerland", /\b(switzerland|swiss|zurich|geneva)\b/i],
  ];
  for (const [label, re] of checks) {
    if (re.test(lower)) return label;
  }
  return fallbackCountry || "Global / Remote";
}

export function matchesCountryFilter(detectedCountry, rawCountry) {
  const target = String(rawCountry || "ALL").trim().toUpperCase();
  if (!target || target === "ALL" || target === "ANY" || target === "GLOBAL") return true;
  const expectedLabels = resolveCountries(target).map((c) => c.label.toUpperCase());
  const detectedUpper = String(detectedCountry || "").toUpperCase();
  return expectedLabels.includes(detectedUpper) || detectedUpper === "GLOBAL / REMOTE";
}

export function scoreBuyerIntent(combinedText) {
  const lower = String(combinedText || "").toLowerCase();
  let score = 0;
  const hasAsk = /\b(looking\s+for|need\s+(a|an|some)|seeking|want\s+to\s+(hire|find|learn)|hiring|anyone\s+recommend|recommendations?\s+for|help\s+me\s+find|where\s+can\s+i\s+find)\b/.test(lower);
  const hasContext = /\b(my\s+(son|daughter|child|kid|kids)|for\s+my\s+(son|daughter|child|kid)|for\s+myself|i\s+am\s+looking|i'm\s+looking|we\s+need|our\s+team|need\s+help\s+with)\b/.test(lower);
  if (!hasAsk && !hasContext) return 0;
  if (hasAsk) score += 40;
  if (hasContext) score += 25;
  if (/\b(tutor|teacher|instructor|coach|writer|copywriter|editor|designer|developer|assistant|translator)\b/.test(lower)) score += 15;
  if (/\b(online|remote|zoom|google\s+meet|1[\s-]?on[\s-]?1|one[\s-]?on[\s-]?one|private)\b/.test(lower)) score += 10;
  if (/\b(budget|pay|paid|rate|hourly|monthly|asap|urgent|this\s+week|starting\s+soon)\b/.test(lower)) score += 10;
  return Math.min(score, 100);
}

export async function qualifyAndBuildDemandLead(params) {
  const combinedText = `${params.title} ${params.description} ${params.skillHint || ""}`.trim();
  const bodyText = `${params.title} ${params.description}`.trim();
  if (!bodyText || bodyText.length < 18) return null;
  if (!isWithin72Hours(params.publishedIso) || STALE_RELATIVE_DATE_REGEX.test(bodyText)) return null;
  if (isFacebookUrl(params.sourceUrl) || isFacebookUrl(params.contactUrl) || /tiktok\.com/i.test(params.sourceUrl) || /tiktok\.com/i.test(params.contactUrl) || isBlockedDomainUrl(params.sourceUrl) || isBlockedDomainUrl(params.contactUrl)) {
    return null;
  }
  if (EXCLUDED_SOUTH_ASIA_REGEX.test(bodyText) || CLASSIFIED_AGENCY_SPAM_REGEX.test(bodyText) || SELLER_PROMO_REGEX.test(bodyText) || ACADEMY_SCHOOL_REGEX.test(bodyText) || JOB_POST_REGEX.test(bodyText) || UNPAID_LOW_VALUE_REGEX.test(bodyText)) {
    return null;
  }
  if (params.targetNiche && !matchesNicheFilter(combinedText, params.targetNiche)) return null;
  if (scoreBuyerIntent(bodyText) < 50) return null;

  const detectedCountry = inferCountryFromText(bodyText, params.fallbackCountry || "Global / Remote");
  if (params.targetCountry && !matchesCountryFilter(detectedCountry, params.targetCountry)) return null;

  const skillInfo = inferSkillDetails(combinedText);
  const cleanTitle = params.title && params.title.length >= 8 ? params.title.slice(0, 140) : `${skillInfo.primarySkill} — ${bodyText.slice(0, 95)}`;

  return {
    id: generateUuid(),
    title: cleanTitle,
    description: params.description.slice(0, 500),
    lead_type: "Demand",
    country: detectedCountry,
    location: detectedCountry,
    source: params.sourceName,
    platform: params.platformName,
    source_url: params.sourceUrl,
    contact_url: params.contactUrl || params.sourceUrl,
    contact_email: params.contactEmail || null,
    contact_name: params.contactName || null,
    name: params.contactName || null,
    skill: skillInfo.primarySkill,
    skill_needed: skillInfo.primarySkill,
    category: skillInfo.category,
    niche: skillInfo.category,
    tags: Array.from(new Set([...skillInfo.tags, "demand", "buyer"])),
    status: "New",
    published_at: params.publishedIso,
    created_at: params.nowIso,
  };
        }
export async function fetchMixedCountrySkillDemand(params) {
  const warnings = params.warnings || [];
  const targetCountry = (params.country || "ALL").trim();
  const targetNiche = (params.niche || "ALL").trim();
  const maxTarget = Math.min(Math.max(Number(params.limit) || MAX_DEMAND_LEADS, 1), MAX_DEMAND_LEADS);
  const maxQueries = Math.min(
    Math.max(Number(params.maxQueries) || MAX_DEMAND_QUERIES, 1),
    MAX_DEMAND_QUERIES
  );
  const nowIso = new Date().toISOString();
  const leads = [];
  const seenUrls = new Set();
  let queriesExecuted = 0;
  let rawHitsCount = 0;

  if (!SEARLO_API_KEY) {
    warnings.push("SEARLO_API_KEY not set; Demand search skipped.");
    return { leads, queriesExecuted, rawHitsCount };
  }

  const countries = resolveCountries(targetCountry);
  const skills = shuffleArray(resolveSkills(targetNiche));
  const isSpecificCountry =
    Boolean(targetCountry) &&
    !["ALL", "ANY", "GLOBAL"].includes(targetCountry.toUpperCase()) &&
    countries.length === 1;

  const tasks = [];
  for (let i = 0; i < Math.min(skills.length, maxQueries); i++) {
    const skill = skills[i];
    const c = countries[i % countries.length];
    const phrase = pickBuyerPhrasesForSkill(skill)[i % 3];
    const q = isSpecificCountry
      ? `"${phrase}" "${skill}" ${c.queryTerm}`
      : `"${phrase}" "${skill}"`;
    tasks.push({ q, country: c, skill, phrase });
  }

  for (const rq of REDDIT_DEMAND_QUERIES.slice(0, 2)) {
    tasks.push({
      q: rq,
      country: countries[0] || SUPPORTED_COUNTRIES.US,
      skill: "Demand",
      phrase: "reddit",
    });
  }

  for (let i = 0; i < tasks.length; i += 4) {
    if (leads.length >= maxTarget) break;
    const batch = tasks.slice(i, i + 4);

    await Promise.allSettled(
      batch.map(async (task) => {
        if (leads.length >= maxTarget) return;
        queriesExecuted += 1;

        try {
          const searchUrl = new URL(SEARLO_SEARCH_URL);
          searchUrl.searchParams.set("q", task.q);
          searchUrl.searchParams.set("gl", task.country.gl);
          searchUrl.searchParams.set("hl", "en");
          searchUrl.searchParams.set("limit", "10");
          searchUrl.searchParams.set("dateRestrict", "d3");

          const res = await fetch(searchUrl.toString(), {
            method: "GET",
            headers: {
              Accept: "application/json",
              "x-api-key": SEARLO_API_KEY,
              "User-Agent": "OpportunityHubCollector/1.0",
            },
            signal: AbortSignal.timeout(6500),
          });

          const rawText = await res.text().catch(() => "");
          if (!res.ok) {
            warnings.push(`Searlo Demand HTTP ${res.status} [${task.skill}]: ${rawText.slice(0, 120)}`);
            return;
          }

          let data = {};
          try {
            data = JSON.parse(rawText) || {};
          } catch {
            warnings.push(`Searlo Demand invalid JSON [${task.skill}]: ${rawText.slice(0, 120)}`);
            return;
          }

          const rawItems = Array.isArray(data?.organic)
            ? data.organic
            : Array.isArray(data?.results)
            ? data.results
            : Array.isArray(data?.items)
            ? data.items
            : [];

          rawHitsCount += rawItems.length;

          for (const item of rawItems) {
            if (leads.length >= maxTarget) break;

            const link = unwrapDestinationUrl(String(item.link || item.url || item.href || ""));
            if (
              !link ||
              !isOpenableHttpsUrl(link) ||
              isFacebookUrl(link) ||
              /tiktok\.com/i.test(link) ||
              isBlockedDomainUrl(link) ||
              seenUrls.has(link.toLowerCase())
            ) {
              continue;
            }

            const title = cleanHtmlText(String(item.title || item.name || ""));
            const desc = cleanHtmlText(
              String(item.snippet || item.description || item.content || title)
            ).slice(0, 600);

            if (STALE_RELATIVE_DATE_REGEX.test(`${title} ${desc}`)) continue;

            const publishedRaw =
              item.date || item.published_at || item.publishedAt || item.created_at || "";
            if (!publishedRaw) continue;

            const parsedDate = new Date(String(publishedRaw));
            if (Number.isNaN(parsedDate.getTime())) continue;

            const publishedIso = parsedDate.toISOString();
            if (!isWithin72Hours(publishedIso)) continue;

            const contactUrl = extractExternalContactLink(`${title} ${desc}`, link);
            if (
              isFacebookUrl(contactUrl) ||
              /tiktok\.com/i.test(contactUrl) ||
              isBlockedDomainUrl(contactUrl)
            ) {
              continue;
            }

            let hostname = "web";
            try {
              hostname = new URL(link).hostname.replace(/^www\./i, "");
            } catch {
              hostname = "web";
            }

            const candidate = await qualifyAndBuildDemandLead({
              title,
              description: desc,
              sourceUrl: link,
              contactUrl: contactUrl || link,
              contactEmail: extractDirectEmail(`${title} ${desc}`),
              contactName: hostname,
              sourceName: `Searlo (${hostname})`,
              platformName: hostname,
              publishedIso,
              nowIso,
              fallbackCountry: isSpecificCountry ? task.country.label : "Global / Remote",
              targetCountry: isSpecificCountry ? "ALL" : targetCountry,
              targetNiche,
              skillHint: `${task.skill} ${task.phrase}`,
            });

            if (candidate) {
              seenUrls.add(link.toLowerCase());
              leads.push(candidate);
            }
          }
        } catch (err) {
          warnings.push(
            `Searlo Demand failed [${task.skill}]: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      })
    );
  }

  return { leads: shuffleArray(leads).slice(0, maxTarget), queriesExecuted, rawHitsCount };
}

export async function fetchSupplyLeads(params) {
  const warnings = params.warnings || [];
  const targetCountry = (params.country || "ALL").trim();
  const targetNiche = (params.niche || "ALL").trim();
  const maxTarget = Math.min(Math.max(Number(params.limit) || MAX_SUPPLY_LEADS, 1), MAX_SUPPLY_LEADS);
  const nowIso = new Date().toISOString();
  const leads = [];
  const seenUrls = new Set();

  const countries = resolveCountries(targetCountry);
  const skills = shuffleArray(resolveSkills(targetNiche));

  if (SEARLO_API_KEY) {
    const teachingTasks = [
      ...skills.slice(0, 4).map((skill, idx) => {
        const c = countries[idx % countries.length];
        return {
          q: `"hiring" "${skill}" OR "seeking" "${skill}" OR "part time" "${skill}"`,
          country: c,
          skill,
        };
      }),
      {
        q: `"hiring" ("online tutor" OR "arabic teacher" OR "math tutor" OR "science tutor")`,
        country: countries[0] || SUPPORTED_COUNTRIES.US,
        skill: "Online Tutor",
      },
    ];

    for (let i = 0; i < teachingTasks.length; i += 3) {
      if (leads.length >= maxTarget) break;
      const batch = teachingTasks.slice(i, i + 3);

      await Promise.allSettled(
        batch.map(async (task) => {
          if (leads.length >= maxTarget) return;
          try {
            const searchUrl = new URL(SEARLO_SEARCH_URL);
            searchUrl.searchParams.set("q", task.q);
            searchUrl.searchParams.set("gl", task.country.gl);
            searchUrl.searchParams.set("hl", "en");
            searchUrl.searchParams.set("limit", "10");

            const res = await fetch(searchUrl.toString(), {
              method: "GET",
              headers: {
                Accept: "application/json",
                "x-api-key": SEARLO_API_KEY,
                "User-Agent": "OpportunityHubCollector/1.0",
              },
              signal: AbortSignal.timeout(6500),
            });

            if (!res.ok) return;
            const data = await res.json().catch(() => ({}));
            const rawItems = Array.isArray(data?.organic)
              ? data.organic
              : Array.isArray(data?.results)
              ? data.results
              : Array.isArray(data?.items)
              ? data.items
              : [];

            for (const item of rawItems) {
              if (leads.length >= maxTarget) break;
              const link = unwrapDestinationUrl(String(item.link || item.url || item.href || ""));
              if (
                !link ||
                !isOpenableHttpsUrl(link) ||
                isBlockedDomainUrl(link) ||
                seenUrls.has(link.toLowerCase())
              ) {
                continue;
              }

              const title = cleanHtmlText(String(item.title || item.name || ""));
              const desc = cleanHtmlText(
                String(item.snippet || item.description || item.content || title)
              ).slice(0, 500);
              const combined = `${title} ${desc}`;

              if (STALE_RELATIVE_DATE_REGEX.test(combined)) continue;
              if (CLASSIFIED_AGENCY_SPAM_REGEX.test(combined)) continue;
              if (!TEACHING_SUPPLY_REGEX.test(combined)) continue;
              if (!matchesNicheFilter(combined, targetNiche)) continue;

              const country = inferCountryFromText(combined, task.country.label);
              if (!matchesCountryFilter(country, targetCountry)) continue;

              const skillInfo = inferSkillDetails(`${combined} ${task.skill}`);
              seenUrls.add(link.toLowerCase());
              leads.push({
                id: generateUuid(),
                title: title.slice(0, 140),
                description: desc,
                lead_type: "Supply",
                country,
                location: country,
                source: "Teaching & Role Search",
                platform: new URL(link).hostname.replace(/^www\./i, ""),
                source_url: link,
                contact_url: link,
                contact_email: extractDirectEmail(desc),
                contact_name: skillInfo.primarySkill,
                name: skillInfo.primarySkill,
                skill: skillInfo.primarySkill,
                skill_needed: skillInfo.primarySkill,
                category: skillInfo.category,
                niche: skillInfo.category,
                tags: Array.from(new Set([...skillInfo.tags, "supply", "teaching-role"])),
                status: "New",
                published_at: item.date || nowIso,
                created_at: nowIso,
              });
            }
          } catch (err) {
            warnings.push(
              `Supply search error [${task.skill}]: ${err instanceof Error ? err.message : String(err)}`
            );
          }
        })
      );
    }
  }

  try {
    const res = await fetch("https://remoteok.com/api", {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "OpportunityHubCollector/1.0",
      },
      signal: AbortSignal.timeout(6500),
    });

    if (res.ok) {
      const json = await res.json();
      const items = Array.isArray(json) ? json.slice(1) : [];

      for (const item of items) {
        if (leads.length >= maxTarget) break;

        const title = cleanHtmlText(String(item.position || item.title || ""));
        const company = cleanHtmlText(String(item.company || "Remote Team"));
        const desc = cleanHtmlText(
          String(item.description || `${title} at ${company}`)
        ).slice(0, 500);
        const applyUrl = String(item.apply_url || item.url || "");

        if (!title || !applyUrl || !isOpenableHttpsUrl(applyUrl)) continue;
        if (seenUrls.has(applyUrl.toLowerCase())) continue;

        const combined = `${title} ${company} ${desc}`;
        if (PURE_ENGINEERING_NOISE_REGEX.test(combined.toLowerCase())) continue;
        if (!matchesNicheFilter(combined, targetNiche)) continue;

        const skillInfo = inferSkillDetails(combined);
        const location = cleanHtmlText(String(item.location || "Remote")) || "Remote";
        const country = inferCountryFromText(`${location} ${desc}`, "Global / Remote");

        if (!matchesCountryFilter(country, targetCountry)) continue;

        seenUrls.add(applyUrl.toLowerCase());
        leads.push({
          id: generateUuid(),
          title: `${title} — ${company}`.slice(0, 140),
          description: desc,
          lead_type: "Supply",
          country,
          location,
          source: "RemoteOK",
          platform: "remoteok.com",
          source_url: applyUrl,
          contact_url: applyUrl,
          contact_email: extractDirectEmail(desc),
          contact_name: company,
          name: company,
          skill: skillInfo.primarySkill,
          skill_needed: skillInfo.primarySkill,
          category: skillInfo.category,
          niche: skillInfo.category,
          tags: Array.from(new Set([...skillInfo.tags, "supply", "remote-role"])),
          status: "New",
          published_at: String(item.date || nowIso),
          created_at: nowIso,
        });
      }
    } else {
      warnings.push(`RemoteOK HTTP ${res.status}`);
    }
  } catch (err) {
    warnings.push(
      `RemoteOK fetch failed: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  return leads.slice(0, maxTarget);
}
export async function fetchSaasLeads(params) {
  const warnings = params.warnings || [];
  const targetNiche = (params.niche || "ALL").trim();
  const maxTarget = Math.min(Math.max(Number(params.limit) || MAX_SAAS_LEADS, 1), MAX_SAAS_LEADS);
  const nowIso = new Date().toISOString();
  const leads = [];
  const seenUrls = new Set();

  const bskyQueries = [
    "tool for tutors OR teachers",
    "app for coaches OR freelancers",
    "language learning tool OR app",
    "writing tool for freelancers OR writers",
    "course platform for teachers OR coaches",
    "scheduling tool for coaches OR tutors",
  ];

  for (let i = 0; i < bskyQueries.length; i += 3) {
    if (leads.length >= maxTarget) break;
    const batch = bskyQueries.slice(i, i + 3);

    await Promise.allSettled(
      batch.map(async (q) => {
        if (leads.length >= maxTarget) break;
        try {
          const url = new URL("https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts");
          url.searchParams.set("q", q);
          url.searchParams.set("limit", "20");
          url.searchParams.set("sort", "latest");

          const res = await fetch(url.toString(), {
            method: "GET",
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(5500),
          });

          if (!res.ok) {
            warnings.push(`Bluesky SaaS HTTP ${res.status} [${q}]`);
            return;
          }

          const data = await res.json();
          const posts = Array.isArray(data?.posts) ? data.posts : [];

          for (const post of posts) {
            if (leads.length >= maxTarget) break;
            const rawText = cleanHtmlText(String(post?.record?.text || ""));
            if (!rawText || rawText.length < 20) continue;

            if (!matchesNicheAndAudienceFilter(rawText, targetNiche)) continue;

            const handle = String(post?.author?.handle || "bsky.user");
            const rkey = String(post?.uri || "").split("/").pop() || "";
            const postUrl = rkey ? `https://bsky.app/profile/${handle}/post/${rkey}` : "";
            if (!postUrl || seenUrls.has(postUrl.toLowerCase())) continue;

            const skillInfo = inferSkillDetails(rawText);
            seenUrls.add(postUrl.toLowerCase());

            leads.push({
              id: generateUuid(),
              title: rawText.slice(0, 140),
              description: rawText.slice(0, 500),
              lead_type: "SaaS",
              country: "Global / Remote",
              location: "Global / Remote",
              source: "Bluesky",
              platform: "bsky.app",
              source_url: postUrl,
              contact_url: postUrl,
              contact_email: extractDirectEmail(rawText),
              contact_name: post?.author?.displayName || handle,
              name: post?.author?.displayName || handle,
              skill: skillInfo.primarySkill,
              skill_needed: skillInfo.primarySkill,
              category: skillInfo.category,
              niche: skillInfo.category,
              tags: Array.from(new Set([...skillInfo.tags, "saas", "bluesky"])),
              status: "New",
              published_at: post?.record?.createdAt || post?.indexedAt || nowIso,
              created_at: nowIso,
            });
          }
        } catch (err) {
          warnings.push(
            `Bluesky SaaS error [${q}]: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      })
    );
  }

  return leads.slice(0, maxTarget);
}

export async function syncLeadsToSupabase(leads, warnings) {
  if (!leads.length) return { upsertedCount: 0 };

  const supabase = getSupabaseClient();
  if (!supabase) {
    warnings.push("Supabase env vars missing; returned leads without DB upsert.");
    return { upsertedCount: 0 };
  }

  try {
    const { error } = await supabase
      .from("leads")
      .upsert(leads, { onConflict: "source_url", ignoreDuplicates: false });

    if (error) {
      warnings.push(`Supabase upsert warning: ${error.message}`);
      return { upsertedCount: 0 };
    }

    return { upsertedCount: leads.length };
  } catch (err) {
    warnings.push(
      `Supabase sync failed: ${err instanceof Error ? err.message : String(err)}`
    );
    return { upsertedCount: 0 };
  }
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const warnings = [];
  const queryParams =
    req.method === "POST" && req.body && typeof req.body === "object"
      ? { ...(req.query || {}), ...req.body }
      : req.query || {};

  const rawType = String(queryParams.leadType || queryParams.type || "ALL")
    .trim()
    .toUpperCase();
  const country = String(queryParams.country || "ALL").trim();
  const niche = String(queryParams.niche || queryParams.skill || "ALL").trim();
  const limitParam = Number(queryParams.limit || 0) || undefined;
  const maxQueriesParam = Number(queryParams.maxQueries || 0) || undefined;

  try {
    let demandLeads = [];
    let supplyLeads = [];
    let saasLeads = [];
    let queriesExecuted = 0;
    let rawHitsCount = 0;

    if (rawType === "DEMAND" || rawType === "ALL") {
      const demandResult = await fetchMixedCountrySkillDemand({
        country,
        niche,
        limit: limitParam || MAX_DEMAND_LEADS,
        maxQueries: maxQueriesParam || MAX_DEMAND_QUERIES,
        warnings,
      });
      demandLeads = demandResult.leads;
      queriesExecuted = demandResult.queriesExecuted;
      rawHitsCount = demandResult.rawHitsCount;
    }

    if (rawType === "SUPPLY" || rawType === "ALL") {
      supplyLeads = await fetchSupplyLeads({
        country,
        niche,
        limit: limitParam || MAX_SUPPLY_LEADS,
        warnings,
      });
    }

    if (rawType === "SAAS" || rawType === "ALL") {
      saasLeads = await fetchSaasLeads({
        niche,
        limit: limitParam || MAX_SAAS_LEADS,
        warnings,
      });
    }

    const combinedLeads = [...demandLeads, ...supplyLeads, ...saasLeads];
    const { upsertedCount } = await syncLeadsToSupabase(combinedLeads, warnings);

    return res.status(200).json({
      ok: true,
      leadType: rawType,
      country,
      niche,
      demandCount: demandLeads.length,
      supplyCount: supplyLeads.length,
      saasCount: saasLeads.length,
      totalReturned: combinedLeads.length,
      upsertedCount,
      queriesExecuted,
      rawHitsCount,
      warnings,
      leads: combinedLeads,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      warnings,
    });
  }
    }
