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

const BUYER_WINDOW_HOURS = 72;
const GENERAL_MAX_AGE_DAYS = 45;
export const MAX_DEMAND_LEADS = 300;
export const MAX_SUPPLY_LEADS = 500;
export const MAX_SAAS_LEADS = 120;
const MAX_DEMAND_QUERIES = 16;

export interface CountryTarget {
  label: string;
  gl: string;
  queryTerm: string;
}

export const SUPPORTED_COUNTRIES: Record<string, CountryTarget> = {
  UAE: { label: "UAE", gl: "ae", queryTerm: "UAE OR Dubai OR Abu Dhabi" },
  UK: { label: "UK", gl: "gb", queryTerm: "UK OR London" },
  CANADA: { label: "Canada", gl: "ca", queryTerm: "Canada OR Toronto" },
  US: { label: "US", gl: "us", queryTerm: "USA OR United States" },
  SAUDI: { label: "Saudi Arabia", gl: "sa", queryTerm: "Saudi Arabia OR Riyadh" },
  KUWAIT: { label: "Kuwait", gl: "kw", queryTerm: "Kuwait" },
  QATAR: { label: "Qatar", gl: "qa", queryTerm: "Qatar OR Doha" },
  AUSTRALIA: { label: "Australia", gl: "au", queryTerm: "Australia OR Sydney" },
};

export const SKILL_QUERY_SETS: Record<string, string[]> = {
  math: ["math tutor", "calculus tutor", "algebra tutor"],
  english: ["english tutor", "ielts tutor", "essay editor"],
  science: ["physics tutor", "chemistry tutor", "biology tutor"],
  quran: ["quran tutor", "tajweed teacher"],
  arabic: ["arabic tutor", "arabic translator"],
  coding: ["web developer", "react developer", "python developer", "shopify developer"],
  design: ["ui ux designer", "graphic designer", "logo designer", "brand designer"],
  video: ["video editor", "youtube video editor", "short form video editor"],
  writing: ["freelance writer", "copywriter", "content writer"],
  marketing: ["digital marketer", "seo specialist", "social media manager"],
  va: ["virtual assistant", "executive assistant", "data entry freelancer"],
  coaching: ["life coach", "career coach", "business coach"],
};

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

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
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
export function isOpenableHttpsUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  if (
    /^(javascript|data|vbscript|mailto|tel|blob|about|chrome|file|intent):/i.test(trimmed) ||
    trimmed.startsWith("#") ||
    trimmed.startsWith("/")
  ) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === "localhost" || host === "127.0.0.1" || host.endsWith(".local")) {
      return false;
    }
    if (!host.includes(".")) return false;
    return true;
  } catch {
    return false;
  }
}

export function isBlockedMarketplaceUrl(
  rawUrl: string,
  allowSocialForumPosts = false,
  allowLinkedIn = false
): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    const fullLower = rawUrl.toLowerCase();

    const blockedDomains = [
      "upwork.com",
      "fiverr.com",
      "freelancer.com",
      "freelancer.co.uk",
      "freelancer.in",
      "freelancer.pk",
      "freelancer.com.au",
      "peopleperhour.com",
      "guru.com",
      "toptal.com",
      "teacheron.com",
      "superprof.com",
      "preply.com",
      "wyzant.com",
      "bark.com",
      "thumbtack.com",
      "italki.com",
      "clutch.co",
      "goodfirms.co",
      "sortlist.com",
      "designrush.com",
      "indeed.com",
      "glassdoor.com",
      "monster.com",
      "ziprecruiter.com",
      "bayt.com",
      "gulftalent.com",
      "naukrigulf.com",
      "rozee.pk",
      "mustakbil.com",
      "olx.com.pk",
      "daraz.pk",
      "amazon.com",
    ];
    if (blockedDomains.some((d) => host === d || host.endsWith(`.${d}`))) {
      return true;
    }

    if (/\b(freelancer\.com|upwork\.com|fiverr\.com)\b/.test(fullLower)) {
      return true;
    }

    if (!allowSocialForumPosts) {
      const blockedSocialHosts = [
        "facebook.com",
        "fb.com",
        "linkedin.com",
        "tiktok.com",
        "instagram.com",
        "youtube.com",
        "youtu.be",
        "x.com",
        "twitter.com",
        "pinterest.com",
      ];
      if (blockedSocialHosts.some((d) => host === d || host.endsWith(`.${d}`))) {
        return true;
      }
      return false;
    }

    const alwaysBlockedSocialHosts = [
      "facebook.com",
      "fb.com",
      "tiktok.com",
      "instagram.com",
      "youtube.com",
      "youtu.be",
      "x.com",
      "twitter.com",
      "pinterest.com",
    ];
    if (alwaysBlockedSocialHosts.some((d) => host === d || host.endsWith(`.${d}`))) {
      return true;
    }

    if (!allowLinkedIn && (host === "linkedin.com" || host.endsWith(".linkedin.com"))) {
      return true;
    }

    return false;
  } catch {
    return true;
  }
}

export function isFacebookUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  if (/\b(facebook\s*\(\s*searlo\s*\)|facebook\.com|fb\.com)\b/i.test(rawUrl)) {
    return true;
  }
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return (
      host === "facebook.com" ||
      host.endsWith(".facebook.com") ||
      host === "fb.com" ||
      host.endsWith(".fb.com") ||
      host === "m.facebook.com" ||
      host === "mbasic.facebook.com"
    );
  } catch {
    return false;
  }
}

export function isExcludedSouthAsiaLead(text: string, url = ""): boolean {
  const combined = `${text} ${url}`.toLowerCase();
  if (
    /\b(pakistan|pakistani|karachi|lahore|islamabad|rawalpindi|faisalabad|multan|peshawar|quetta|sialkot|gujranwala|india|indian|delhi|new delhi|mumbai|bengaluru|bangalore|chennai|hyderabad|kolkata|pune|ahmedabad|jaipur|bangladesh|bangladeshi|dhaka|chittagong|sylhet|nepal|nepali|kathmandu|sri lanka|colombo|afghanistan|kabul)\b/.test(
      combined
    )
  ) {
    return true;
  }
  if (/\.(pk|in|bd|np|lk)\b/.test(combined)) {
    return true;
  }
  return false;
}

export function isWithin72Hours(publishedIso?: string | null): boolean {
  if (!publishedIso) return true;
  const ms = Date.parse(publishedIso);
  if (Number.isNaN(ms)) return true;
  const ageHours = (Date.now() - ms) / (1000 * 60 * 60);
  if (ageHours < -24) return false;
  return ageHours <= BUYER_WINDOW_HOURS;
}

export function isFreshGeneralLead(publishedIso?: string | null): boolean {
  if (!publishedIso) return true;
  const ms = Date.parse(publishedIso);
  if (Number.isNaN(ms)) return true;
  const ageDays = (Date.now() - ms) / (1000 * 60 * 60 * 24);
  if (ageDays < -1) return false;
  return ageDays <= GENERAL_MAX_AGE_DAYS;
}

export function unwrapDestinationUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  let cleaned = rawUrl.trim();
  try {
    const parsed = new URL(cleaned);
    if (
      parsed.hostname.includes("google.") &&
      (parsed.pathname === "/url" || parsed.pathname === "/local/url")
    ) {
      const target = parsed.searchParams.get("url") || parsed.searchParams.get("q");
      if (target && /^https?:\/\//i.test(target)) cleaned = target.trim();
    }
    const finalUrl = new URL(cleaned);
    [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "fbclid",
      "gclid",
      "usg",
      "ved",
      "rct",
      "ct",
      "cd",
    ].forEach((k) => finalUrl.searchParams.delete(k));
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
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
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
    if (
      isOpenableHttpsUrl(cleaned) &&
      !isBlockedMarketplaceUrl(cleaned, true, true) &&
      !isFacebookUrl(cleaned)
    ) {
      return cleaned;
    }
  }
  return fallback;
}
export function isArticleOrMarketplaceNoise(title: string, description: string, url: string): boolean {
  if (!url || !isOpenableHttpsUrl(url) || isBlockedMarketplaceUrl(url, false, false)) return true;
  const combined = `${title} ${description}`.toLowerCase();
  return /\b(how\s+to\s+become|step-by-step|ultimate\s+guide|beginner'?s\s+guide|top\s+\d+|best\s+\d+|\d+\s+ways\s+to|new\s+york\s+times|forbes|wikipedia|youtube\.com|youtu\.be|place\s+a\s+bid|submit\s+a\s+proposal|upwork|fiverr|freelancer\.com|teacheron|superprof|preply|wyzant|bark\.com|thumbtack|italki|request\s+job|job\s+seekers|driver\s+available)\b/i.test(
    combined
  );
}

export function isAgencyOrDirectoryNoise(title: string, description: string, url: string): boolean {
  const combined = `${title} ${description} ${url}`.toLowerCase();

  // Reject freelancer.com / marketplace clones and SEO directory lists
  if (
    /\b(freelancer\.com|upwork|fiverr|peopleperhour|toptal|guru\.com|bark\.com|thumbtack|clutch\.co|goodfirms|hire\s+the\s+best|top\s+\d+\s+freelance|browse\s+freelance|find\s+and\s+hire\s+top|post\s+a\s+project\s+for\s+free|bids?\s+from\s+freelancers)\b/i.test(
      combined
    )
  ) {
    return true;
  }

  // Reject agencies, studios, staffing firms, and B2B service vendors
  if (
    /\b(digital\s+agency|marketing\s+agency|web\s+agency|design\s+agency|creative\s+agency|staffing\s+agency|recruitment\s+agency|talent\s+agency|outsourcing\s+company|software\s+house|consultancy\s+firm|we\s+are\s+a\s+(team|agency|studio|company)|our\s+agency|our\s+team\s+of\s+(developers|designers|writers|tutors)|book\s+a\s+discovery\s+call|schedule\s+a\s+demo|get\s+a\s+free\s+quote)\b/i.test(
      combined
    )
  ) {
    return true;
  }

  return false;
}

export function isValid72hBuyerWithContact(
  title: string,
  description: string,
  url: string
): boolean {
  if (
    !title ||
    !isOpenableHttpsUrl(url) ||
    isBlockedMarketplaceUrl(url, true, true) ||
    isFacebookUrl(url)
  ) {
    return false;
  }

  if (isExcludedSouthAsiaLead(`${title} ${description}`, url)) {
    return false;
  }

  if (isAgencyOrDirectoryNoise(title, description, url)) {
    return false;
  }

  const combined = `${title} ${description}`.toLowerCase();

  if (isFacebookUrl(combined) || /tiktok\.com/i.test(combined)) {
    return false;
  }

  // Exclude Reddit [For Hire] ads and teacher/freelancer self-promotions
  if (
    /\[\s*for\s+hire\s*\]/i.test(title) ||
    /\b(for\s+hire\s*:|looking\s+for\s+students|accepting\s+(new\s+)?students|spots?\s+available|my\s+rates|hourly\s+rate|i\s+am\s+a\s+(teacher|tutor|coach|writer|editor|translator|freelancer|va|virtual\s+assistant|artist|painter|developer|designer|marketer)|offering\s+(tutoring|coaching|writing|editing|translation|classes|services|design|development)|book\s+a\s+session|free\s+consultation|dm\s+me\s+for\s+rates|open\s+for\s+commissions|my\s+portfolio)\b/i.test(
      combined
    )
  ) {
    return false;
  }

  // Require real individual buyer / [Hiring] intent
  const hasIndividualBuyerIntent =
    /\[\s*hiring\s*\]/i.test(title) ||
    /\b(i\s+need|i'm\s+looking\s+for|im\s+looking\s+for|looking\s+for\s+(a|an|someone)|need\s+(a|an|someone|help\s+with|tutor|teacher|writer|coach|designer|developer)|we\s+need\s+(a|an)|want\s+to\s+hire|looking\s+to\s+hire|anyone\s+(know|have|recommend)|recommend\s+(a|an|good)|seeking\s+(a|an|freelance|freelancer)|in\s+search\s+of\s+(a|an)|need\s+help\s+finding)\b/i.test(
      combined
    );

  return hasIndividualBuyerIntent && isOpenableHttpsUrl(url);
}

export function isValidSupplyJobLead(title: string, description: string, url: string): boolean {
  if (!title || !isOpenableHttpsUrl(url) || isArticleOrMarketplaceNoise(title, description, url)) {
    return false;
  }
  const combined = `${title} ${description}`.toLowerCase();
  if (/\b(directory|join\s+now|free\s+trial|request\s+job|job\s+seekers)\b/i.test(combined)) {
    return false;
  }
  return /\b(teacher|teaching|tutor|tutoring|instructor|educator|coach|coaching|mentor|freelance|freelancer|writer|copywriter|editor|translator|virtual\s+assistant|\bva\b|developer|engineer|frontend|backend|fullstack|designer|ui\/ux|content|specialist|support|operations|marketing|manager|analyst|remote)\b/i.test(
    combined
  );
}

export function isValidSaasTrialProspect(title: string, description: string, url: string): boolean {
  if (!title || !isOpenableHttpsUrl(url) || isArticleOrMarketplaceNoise(title, description, url)) {
    return false;
  }
  const combined = `${title} ${description}`.toLowerCase();

  if (
    /\b(built\s+(a|my|an)\s+(saas|app|tool|platform|startup)|launching\s+(my|our)\s+(saas|app|tool)|micro-?saas|b2b\s+saas|waitlist|product\s+hunt|indie\s+hacker|saas\s+founder|we'?re\s+hiring|now\s+hiring|position\s+is\s+open|per\s+year|compensation:)\b/i.test(
      combined
    )
  ) {
    return false;
  }

  return /\b(teacher|teaching|tutor|tutoring|educator|instructor|coach|coaching|mentor|freelance|freelancer|writer|copywriter|editor|translator|translation|virtual\s+assistant|\bva\b|artist|painter|illustrator|designer|developer|consultant|quran|tajweed|arabic|lessons|classes|open\s+for\s+commissions|taking\s+clients|author|poet|journalist|podcaster|therapist|counselor|trainer|photographer|animator|musician)\b/i.test(
    combined
  );
}

export function inferCountryFromText(text: string, fallback = "Global / Remote"): string {
  const lower = text.toLowerCase();
  if (/\b(kuwait|kuwaiti|salmiya|hawally|jahra|farwaniya|mangaf|fahaheel)\b|\+965\b/.test(lower))
    return "Kuwait";
  if (/\b(qatar|qatari|doha|al rayyan|lusail|al wakrah)\b|\+974\b/.test(lower))
    return "Qatar";
  if (
    /\b(uae|united arab emirates|dubai|abu dhabi|sharjah|ajman|ras al khaimah|fujairah)\b|\+971\b|\b05[024568]\d{7}\b/.test(
      lower
    )
  )
    return "UAE";
  if (
    /\b(saudi|saudi arabia|ksa|riyadh|jeddah|makkah|mecca|madinah|medina|dammam|khobar)\b|\+966\b/.test(
      lower
    )
  )
    return "Saudi Arabia";
  if (/\b(bahrain|bahraini|manama|muharraq|riffa)\b|\+973\b/.test(lower)) return "Bahrain";
  if (/\b(oman|omani|muscat|salalah|sohar)\b|\+968\b/.test(lower)) return "Oman";
  if (
    /\b(united states|\busa\b|\bunited states of america\b|new york|california|texas|florida|illinois|new jersey|michigan|virginia|ohio|georgia|washington)\b/.test(
      lower
    )
  )
    return "US";
  if (
    /\b(united kingdom|\buk\b|britain|british|england|london|manchester|birmingham|leeds|glasgow|edinburgh)\b|\+44\b/.test(
      lower
    )
  )
    return "UK";
  if (
    /\b(canada|canadian|toronto|vancouver|montreal|calgary|ottawa|mississauga|brampton)\b/.test(
      lower
    )
  )
    return "Canada";
  if (/\b(australia|australian|sydney|melbourne|brisbane|perth)\b|\+61\b/.test(lower))
    return "Australia";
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
  if (/\b(arabic\s+translat|translat\w*\s+arabic|arabic\s+writ|arabic\s+copywrit)\b/.test(lower)) {
    addTag("arabic");
    addTag("translation");
    return { primarySkill: "Arabic Translation & Writing", category: "Writing & Translation", tags };
  }
  if (/\b(arabic|msa|fus?ha|levantine|khaleeji|egyptian\s+arabic)\b/.test(lower)) {
    addTag("arabic");
    return { primarySkill: "Arabic Language Classes", category: "Education & Tutoring", tags };
  }
  if (/\b(urdu|punjabi)\b/.test(lower)) {
    if (/urdu/.test(lower)) addTag("urdu");
    if (/punjabi/.test(lower)) addTag("punjabi");
    return { primarySkill: "Urdu & Punjabi Classes", category: "Education & Tutoring", tags };
  }
  if (
    /\b(painting|art\s+class(?:es)?|art\s+tutor|fine\s+art|drawing|sketching|watercolor|acrylic|illustrator|illustration)\b/.test(
      lower
    )
  ) {
    addTag("art-painting");
    return { primarySkill: "Art & Painting Classes", category: "Creative & Arts", tags };
  }
  if (
    /\b(law\s+writ(?:ing|er)|legal\s+writ(?:ing|er)|contract\s+draft|legal\s+research)\b/.test(
      lower
    )
  ) {
    addTag("law-writing");
    return { primarySkill: "Law & Legal Writing", category: "Writing & Translation", tags };
  }
  if (
    /\b(ielts|toefl|esl|efl|english\s+tutor|english\s+teacher|english\s+class|spoken\s+english|essay\s+edit)\b/.test(
      lower
    )
  ) {
    addTag("english");
    if (/ielts/.test(lower)) addTag("ielts");
    return { primarySkill: "English Tutoring & Editing", category: "Education & Tutoring", tags };
  }
  if (
    /\b(math|maths|mathematics|algebra|calculus|geometry|statistics|physics|chemistry|biology|stem|igcse|gcse|a-level|sat\s+math)\b/.test(
      lower
    )
  ) {
    addTag("math-science");
    return { primarySkill: "Math & Science Tutoring", category: "Education & Tutoring", tags };
  }
  if (
    /\b(french|spanish|german|turkish|language\s+tutor|language\s+teacher|language\s+class)\b/.test(
      lower
    )
  ) {
    addTag("languages");
    return { primarySkill: "Language Tutoring", category: "Education & Tutoring", tags };
  }
  if (/\b(tutor|tutoring|teacher|teaching|educator|homeschool|academic\s+coach)\b/.test(lower)) {
    addTag("tutoring");
    return { primarySkill: "Academic Tutoring", category: "Education & Tutoring", tags };
  }
  if (
    /\b(life\s+coach|career\s+coach|executive\s+coach|business\s+coach|adhd\s+coach|coaching|mentor)\b/.test(
      lower
    )
  ) {
    addTag("coaching");
    return { primarySkill: "Coaching & Mentorship", category: "Coaching & Advisory", tags };
  }
  if (
    /\b(translat\w*|copywrit|ghostwrit|content\s+writ|editor|proofread|writer|writing)\b/.test(
      lower
    )
  ) {
    addTag("writing");
    return { primarySkill: "Writing & Translation", category: "Writing & Translation", tags };
  }
  if (
    /\b(virtual\s+assistant|\bva\b|executive\s+assistant|admin\s+support|data\s+entry)\b/.test(
      lower
    )
  ) {
    addTag("virtual-assistant");
    return { primarySkill: "Virtual Assistant", category: "Operations & Support", tags };
  }
  if (
    /\b(digital\s+market\w*|seo|social\s+media\s+manag\w*|ads\s+manag\w*)\b/.test(lower)
  ) {
    addTag("marketing");
    return { primarySkill: "Digital Marketing", category: "Marketing & Growth", tags };
  }
  if (
    /\b(wordpress|shopify|webflow|web\s+design|ui\s*\/?\s*ux|frontend|backend|fullstack|react|python|developer|graphic\s+design|logo\s+design|video\s+edit)\b/.test(
      lower
    )
  ) {
    addTag("creative-tech");
    return { primarySkill: "Freelance Creative & Tech", category: "Tech & Digital", tags };
  }

  addTag("general-opportunity");
  return { primarySkill: "General Opportunity", category: "General Services", tags };
}

export function matchesNicheFilter(text: string, targetNiche: string): boolean {
  const n = (targetNiche || "").trim().toLowerCase();
  if (!n || n === "all") return true;

  const requestedNiches = n
    .split(/[|,;]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  if (requestedNiches.length > 1) {
    return requestedNiches.some((part) => matchesNicheFilter(text, part));
  }

  const lower = text.toLowerCase();
  if (lower.includes(n)) return true;

  if (n.includes("quran") || n.includes("tajweed") || n.includes("hifz")) {
    return /\b(quran|tajweed|nazra|hifz)\b/.test(lower);
  }
  if (n.includes("arabic")) {
    return /\b(arabic|msa|fus?ha|translat\w*)\b/.test(lower);
  }
  if (n.includes("urdu") || n.includes("punjabi") || n.includes("language")) {
    return /\b(urdu|punjabi|arabic|english|french|spanish|german|turkish|language)\b/.test(lower);
  }
  if (n.includes("paint") || n.includes("art") || n.includes("draw")) {
    return /\b(painting|art\s+class(?:es)?|fine\s+art|drawing|sketching|watercolor|acrylic|illustrator)\b/.test(
      lower
    );
  }
  if (n.includes("law") || n.includes("legal")) {
    return /\b(law\s+writ(?:ing|er)|legal\s+writ(?:ing|er)|legal|contract)\b/.test(lower);
  }
  if (n.includes("english") || n.includes("ielts") || n.includes("toefl")) {
    return /\b(english|ielts|toefl|esl|efl|essay)\b/.test(lower);
  }
  if (
    n.includes("math") ||
    n.includes("science") ||
    n.includes("stem") ||
    n.includes("physics") ||
    n.includes("chemistry") ||
    n.includes("biology")
  ) {
    return /\b(math|maths|mathematics|algebra|calculus|geometry|statistics|physics|chemistry|biology|stem)\b/.test(
      lower
    );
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
  if (n.includes("market") || n.includes("seo") || n.includes("social")) {
    return /\b(market\w*|seo|social\s+media|ads)\b/.test(lower);
  }
  if (n.includes("virtual") || n === "va" || n.includes("assistant") || n.includes("data")) {
    return /\b(virtual\s+assistant|\bva\b|assistant|admin|data\s+entry)\b/.test(lower);
  }
  if (
    n.includes("web") ||
    n.includes("dev") ||
    n.includes("design") ||
    n.includes("video") ||
    n.includes("freelanc")
  ) {
    return /\b(developer|development|web|frontend|backend|fullstack|ui\s*\/?\s*ux|designer|video\s+edit\w*|freelancer|freelance)\b/.test(
      lower
    );
  }

  return false;
}

export function matchesCountryFilter(leadCountry: string, targetCountry: string): boolean {
  const cFilter = (targetCountry || "").trim().toLowerCase();
  if (!cFilter || cFilter === "all") return true;

  const requestedCountries = cFilter
    .split(/[|,;]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  if (requestedCountries.length > 1) {
    return requestedCountries.some((part) => matchesCountryFilter(leadCountry, part));
  }

  const current = (leadCountry || "").trim().toLowerCase();
  if (cFilter === "gulf" || cFilter === "gcc") {
    const gulfSet = new Set(["kuwait", "uae", "saudi arabia", "qatar", "bahrain", "oman"]);
    return gulfSet.has(current) || current === "global / remote";
  }

  return current === cFilter || current === "global / remote";
}

function resolveCountries(targetCountry: string): CountryTarget[] {
  const raw = (targetCountry || "ALL").trim();
  const upper = raw.toUpperCase();
  if (upper === "ALL") return Object.values(SUPPORTED_COUNTRIES);
  if (upper === "GULF" || upper === "GCC") {
    return [
      SUPPORTED_COUNTRIES.UAE,
      SUPPORTED_COUNTRIES.SAUDI,
      SUPPORTED_COUNTRIES.KUWAIT,
      SUPPORTED_COUNTRIES.QATAR,
    ];
  }

  const tokens = raw
    .split(/[|,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length > 1) {
    const merged: CountryTarget[] = [];
    const seenLabels = new Set<string>();
    for (const token of tokens) {
      for (const item of resolveCountries(token)) {
        if (!seenLabels.has(item.label.toLowerCase())) {
          seenLabels.add(item.label.toLowerCase());
          merged.push(item);
        }
      }
    }
    if (merged.length > 0) return merged;
  }

  if (SUPPORTED_COUNTRIES[upper]) return [SUPPORTED_COUNTRIES[upper]];
  return [{ label: raw, gl: "us", queryTerm: raw }];
}

function resolveSkills(targetNiche: string): string[] {
  const raw = (targetNiche || "ALL").trim();
  const n = raw.toLowerCase();
  if (!n || n === "all") {
    return shuffleArray(Object.values(SKILL_QUERY_SETS).flat()).slice(0, 14);
  }

  const tokens = raw
    .split(/[|,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length > 1) {
    const merged: string[] = [];
    const seen = new Set<string>();
    for (const token of tokens) {
      for (const s of resolveSkills(token)) {
        const key = s.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(s);
        }
      }
    }
    if (merged.length > 0) return merged;
  }

  for (const [slug, variants] of Object.entries(SKILL_QUERY_SETS)) {
    if (n.includes(slug) || variants.some((v) => v.includes(n))) {
      return variants;
    }
  }
  return [raw];
}
async function fetchBlueskyIndividualDemand(params: {
  targetCountry: string;
  targetNiche: string;
  skills: string[];
  maxTarget: number;
  warnings: string[];
}): Promise<NormalizedLead[]> {
  const leads: NormalizedLead[] = [];
  const seenUrls = new Set<string>();
  const nowIso = new Date().toISOString();

  const buyerPhrases = shuffleArray([
    "looking for a tutor",
    "need a tutor",
    "looking for a freelance writer",
    "looking for a video editor",
    "looking for a web developer",
    "looking for a graphic designer",
    "anyone recommend a tutor",
    "need a copywriter",
    "looking for a virtual assistant",
    ...params.skills.slice(0, 4).map((s) => `looking for a ${s}`),
  ]).slice(0, 8);

  for (const q of buyerPhrases) {
    if (leads.length >= params.maxTarget) break;

    const url = new URL("https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts");
    url.searchParams.set("q", q);
    url.searchParams.set("sort", "latest");
    url.searchParams.set("limit", "40");

    const data = (await safeFetchJson(
      url.toString(),
      {
        headers: { Accept: "application/json", "User-Agent": "OpportunityHubCollector/1.0" },
        signal: AbortSignal.timeout(5000),
      },
      `Bluesky Demand (${q})`,
      params.warnings
    )) as Record<string, unknown> | null;

    const posts: Array<Record<string, unknown>> = Array.isArray(data?.posts)
      ? (data.posts as Array<Record<string, unknown>>)
      : [];

    for (const post of posts) {
      if (leads.length >= params.maxTarget) break;

      const author = (post?.author || {}) as Record<string, unknown>;
      const record = (post?.record || {}) as Record<string, unknown>;
      const handle = String(author?.handle || "").trim();
      const displayName = cleanHtmlText(String(author?.displayName || handle || "Bluesky User"));
      const text = cleanHtmlText(String(record?.text || ""));
      const uri = String(post?.uri || "");
      const rkey = uri.split("/").pop() || "";

      if (!handle || !text || !rkey) continue;

      const postUrl = `https://bsky.app/profile/${handle}/post/${rkey}`;
      if (seenUrls.has(postUrl.toLowerCase())) continue;

      const createdAt = String(record?.createdAt || post?.indexedAt || nowIso);
      const parsedDate = new Date(createdAt);
      const publishedIso = Number.isNaN(parsedDate.getTime()) ? nowIso : parsedDate.toISOString();

      if (!isWithin72Hours(publishedIso)) continue;

      const title = `${displayName}: ${text.slice(0, 110)}`;
      if (!isValid72hBuyerWithContact(title, text, postUrl)) continue;

      const inferredCountry = inferCountryFromText(`${title} ${text}`, "Global / Remote");
      if (!matchesCountryFilter(inferredCountry, params.targetCountry)) continue;
      if (!matchesNicheFilter(`${title} ${text}`, params.targetNiche)) continue;

      seenUrls.add(postUrl.toLowerCase());

      const email = extractDirectEmail(text);
      const handleOrPhone = extractContactPhoneOrHandle(text);
      const externalContactUrl = extractExternalContactLink(text, postUrl);
      const skillInfo = inferSkillDetails(`${title} ${text}`);

      leads.push({
        title: title.slice(0, 220),
        description: `${text} — Reply/DM on Bluesky: ${postUrl}`.slice(0, 700),
        lead_type: "Demand",
        country: inferredCountry,
        location: inferredCountry,
        source: "Bluesky Posts (72h)",
        platform: "bsky.app",
        source_url: postUrl,
        contact_url: externalContactUrl || postUrl,
        contact_email: email,
        contact_name: displayName.slice(0, 100),
        name: displayName.slice(0, 100),
        skill: skillInfo.primarySkill,
        skill_needed: skillInfo.primarySkill,
        category: skillInfo.category,
        niche: skillInfo.primarySkill,
        tags: [
          ...skillInfo.tags,
          inferredCountry.toLowerCase().replace(/\s+/g, "-"),
          "demand",
          "individual-post",
          "bluesky-post",
          "72h-fresh",
          handleOrPhone ? "direct-handle" : "direct-dm",
        ],
        status: "new",
        published_at: publishedIso,
        created_at: nowIso,
      });
    }
  }

  return leads;
}

async function fetchRedditIndividualHiringDemand(params: {
  targetCountry: string;
  targetNiche: string;
  maxTarget: number;
  warnings: string[];
}): Promise<NormalizedLead[]> {
  const leads: NormalizedLead[] = [];
  const seenUrls = new Set<string>();
  const nowIso = new Date().toISOString();

  const subreddits = shuffleArray([
    "forhire",
    "HireaWriter",
    "DesignJobs",
    "slavelabour",
    "freelance_forhire",
    "Tutoring",
  ]).slice(0, 4);

  for (const sub of subreddits) {
    if (leads.length >= params.maxTarget) break;

    const url = `https://www.reddit.com/r/${sub}/new.json?limit=50`;
    const data = (await safeFetchJson(
      url,
      {
        headers: {
          Accept: "application/json",
          "User-Agent": "OpportunityHubCollector/1.0 (by /u/opportunityhub)",
        },
        signal: AbortSignal.timeout(5500),
      },
      `Reddit r/${sub}`,
      params.warnings
    )) as Record<string, unknown> | null;

    const listingData = (data?.data || {}) as Record<string, unknown>;
    const children: Array<Record<string, unknown>> = Array.isArray(listingData?.children)
      ? (listingData.children as Array<Record<string, unknown>>)
      : [];

    for (const child of children) {
      if (leads.length >= params.maxTarget) break;

      const post = (child?.data || {}) as Record<string, unknown>;
      const rawTitle = cleanHtmlText(String(post?.title || ""));
      const rawBody = cleanHtmlText(String(post?.selftext || "")).slice(0, 600);
      const permalink = String(post?.permalink || "").trim();
      const author = String(post?.author || "redditor").trim();
      const createdUtc = Number(post?.created_utc || 0);

      if (!rawTitle || !permalink) continue;

      // Only keep client hiring posts, strictly skip [For Hire] seller posts
      if (/\[\s*for\s+hire\s*\]/i.test(rawTitle)) continue;
      if (
        !/\[\s*hiring\s*\]/i.test(rawTitle) &&
        !/\b(looking\s+for|need\s+(a|an)|want\s+to\s+hire|seeking)\b/i.test(rawTitle)
      ) {
        continue;
      }

      const postUrl = `https://www.reddit.com${permalink}`;
      if (seenUrls.has(postUrl.toLowerCase())) continue;

      const publishedIso =
        createdUtc > 0 ? new Date(createdUtc * 1000).toISOString() : nowIso;
      if (!isWithin72Hours(publishedIso)) continue;

      if (!isValid72hBuyerWithContact(rawTitle, rawBody, postUrl)) continue;

      const inferredCountry = inferCountryFromText(`${rawTitle} ${rawBody}`, "Global / Remote");
      if (!matchesCountryFilter(inferredCountry, params.targetCountry)) continue;
      if (!matchesNicheFilter(`${rawTitle} ${rawBody} ${sub}`, params.targetNiche)) continue;

      seenUrls.add(postUrl.toLowerCase());

      const email = extractDirectEmail(`${rawTitle} ${rawBody}`);
      const externalContactUrl = extractExternalContactLink(rawBody, postUrl);
      const skillInfo = inferSkillDetails(`${rawTitle} ${rawBody} ${sub}`);

      leads.push({
        title: rawTitle.slice(0, 220),
        description: `${rawBody || rawTitle} — Reddit Client (u/${author}): ${postUrl}`.slice(
          0,
          700
        ),
        lead_type: "Demand",
        country: inferredCountry,
        location: inferredCountry,
        source: `Reddit r/${sub} (72h)`,
        platform: "reddit.com",
        source_url: postUrl,
        contact_url: externalContactUrl || postUrl,
        contact_email: email,
        contact_name: `u/${author}`.slice(0, 100),
        name: `u/${author}`.slice(0, 100),
        skill: skillInfo.primarySkill,
        skill_needed: skillInfo.primarySkill,
        category: skillInfo.category,
        niche: skillInfo.primarySkill,
        tags: [
          ...skillInfo.tags,
          inferredCountry.toLowerCase().replace(/\s+/g, "-"),
          "demand",
          "individual-post",
          "reddit-hiring",
          "72h-fresh",
        ],
        status: "new",
        published_at: publishedIso,
        created_at: nowIso,
      });
    }
  }

  return leads;
}

export async function fetchMixedCountrySkillDemand(params: {
  country?: string;
  niche?: string;
  limit?: number;
  maxQueries?: number;
  warnings?: string[];
}): Promise<{
  leads: NormalizedLead[];
  queriesExecuted: number;
  rawHitsCount: number;
}> {
  const warnings = params.warnings || [];
  const targetCountry = (params.country || "ALL").trim();
  const targetNiche = (params.niche || "ALL").trim();
  const maxTarget = Math.min(Math.max(Number(params.limit) || MAX_DEMAND_LEADS, 1), MAX_DEMAND_LEADS);
  const maxQueries = Math.min(
    Math.max(Number(params.maxQueries) || MAX_DEMAND_QUERIES, 1),
    30
  );

  const countries = resolveCountries(targetCountry);
  const skills = resolveSkills(targetNiche);

  // Run live individual client feeds (Bluesky posts + Reddit [Hiring]) in parallel with Searlo
  const [bskyDemand, redditDemand] = await Promise.all([
    fetchBlueskyIndividualDemand({
      targetCountry,
      targetNiche,
      skills,
      maxTarget: Math.min(80, maxTarget),
      warnings,
    }),
    fetchRedditIndividualHiringDemand({
      targetCountry,
      targetNiche,
      maxTarget: Math.min(80, maxTarget),
      warnings,
    }),
  ]);

  const leads: NormalizedLead[] = [...bskyDemand, ...redditDemand];
  const seenUrls = new Set<string>(leads.map((l) => l.source_url.toLowerCase()));
  const nowIso = new Date().toISOString();
  let queriesExecuted = 0;
  let rawHitsCount = bskyDemand.length + redditDemand.length;

  if (!SEARLO_API_KEY) {
    warnings.push("SEARLO_API_KEY missing; web search Demand skipped (Bluesky/Reddit still ran).");
    return { leads: leads.slice(0, maxTarget), queriesExecuted: 0, rawHitsCount };
  }

  const queryTasks: Array<{
    q: string;
    country: CountryTarget;
    skill: string;
    channel: "individual" | "linkedin";
  }> = [];

  const excludeMarketplaces =
    "-site:freelancer.com -site:upwork.com -site:fiverr.com -site:peopleperhour.com -site:toptal.com -site:bark.com -site:clutch.co -site:facebook.com -site:fb.com -site:tiktok.com";

  for (const c of countries) {
    for (const skill of skills) {
      queryTasks.push({
        country: c,
        skill,
        channel: "individual",
        q: `("i need a ${skill}" OR "looking for a ${skill}" OR "anyone recommend" "${skill}") (${c.queryTerm}) ${excludeMarketplaces}`,
      });
      queryTasks.push({
        country: c,
        skill,
        channel: "linkedin",
        q: `site:linkedin.com/posts ("looking for a ${skill}" OR "need a ${skill}" OR "hiring a ${skill}") ${c.label}`,
      });
    }
  }

  const selectedTasks = shuffleArray(queryTasks).slice(0, maxQueries);

  for (let i = 0; i < selectedTasks.length; i += 4) {
    if (leads.length >= maxTarget) break;
    const batch = selectedTasks.slice(i, i + 4);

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
            signal: AbortSignal.timeout(8000),
          });

          const rawText = await res.text().catch(() => "");
          if (!res.ok) {
            warnings.push(
              `Searlo HTTP ${res.status} [${task.channel} / ${task.country.label} / ${task.skill}]: ${rawText.slice(
                0,
                120
              )}`
            );
            return;
          }

          let data: Record<string, unknown> = {};
          try {
            const parsed = JSON.parse(rawText);
            if (parsed && typeof parsed === "object") {
              data = parsed as Record<string, unknown>;
            }
          } catch {
            warnings.push(
              `Searlo invalid JSON [${task.channel} / ${task.skill}]: ${rawText.slice(0, 120)}`
            );
            return;
          }

          const rawItems: Array<Record<string, unknown>> = Array.isArray(data?.organic)
            ? (data.organic as Array<Record<string, unknown>>)
            : Array.isArray(data?.results)
            ? (data.results as Array<Record<string, unknown>>)
            : Array.isArray(data?.items)
            ? (data.items as Array<Record<string, unknown>>)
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
              seenUrls.has(link.toLowerCase())
            ) {
              continue;
            }

            const title = cleanHtmlText(String(item.title || item.name || ""));
            const desc = cleanHtmlText(
              String(item.snippet || item.description || item.content || title)
            ).slice(0, 600);

            if (!isValid72hBuyerWithContact(title, desc, link)) continue;

            const publishedRaw =
              item.date || item.published_at || item.publishedAt || item.created_at || "";
            let publishedIso = nowIso;
            if (publishedRaw) {
              const parsedDate = new Date(String(publishedRaw));
              if (!Number.isNaN(parsedDate.getTime())) {
                publishedIso = parsedDate.toISOString();
              }
            }

            if (!isWithin72Hours(publishedIso)) continue;

            const inferredCountry = inferCountryFromText(
              `${title} ${desc} ${link}`,
              task.country.label
            );

            if (!matchesCountryFilter(inferredCountry, targetCountry)) continue;
            if (!matchesNicheFilter(`${title} ${desc} ${task.skill}`, targetNiche)) continue;

            seenUrls.add(link.toLowerCase());

            const email = extractDirectEmail(`${title} ${desc}`);
            const handleOrPhone = extractContactPhoneOrHandle(`${title} ${desc}`);
            const externalContactUrl = extractExternalContactLink(`${title} ${desc}`, link);
            if (isFacebookUrl(externalContactUrl) || /tiktok\.com/i.test(externalContactUrl)) {
              continue;
            }

            const skillInfo = inferSkillDetails(`${title} ${desc} ${task.skill}`);
            let hostname = task.channel;
            try {
              hostname = new URL(link).hostname.replace(/^www\./i, "");
            } catch {
              hostname = task.channel;
            }

            const contactSummary = [
              email ? `Email: ${email}` : "",
              handleOrPhone ? `Phone/Handle: ${handleOrPhone}` : "",
              `Post/Contact URL: ${externalContactUrl || link}`,
            ]
              .filter(Boolean)
              .join(" | ");

            leads.push({
              title: title.slice(0, 220),
              description: `${desc || title} — Contact: ${contactSummary}`.slice(0, 700),
              lead_type: "Demand",
              country: inferredCountry,
              location: inferredCountry,
              source: `Searlo (${hostname})`,
              platform: hostname,
              source_url: link,
              contact_url: externalContactUrl || link,
              contact_email: email,
              contact_name: hostname.slice(0, 100),
              name: hostname.slice(0, 100),
              skill: skillInfo.primarySkill,
              skill_needed: skillInfo.primarySkill,
              category: skillInfo.category,
              niche: skillInfo.primarySkill,
              tags: [
                ...skillInfo.tags,
                inferredCountry.toLowerCase().replace(/\s+/g, "-"),
                "demand",
                "individual-post",
                "72h-fresh",
              ],
              status: "new",
              published_at: publishedIso,
              created_at: nowIso,
            });
          }
        } catch (err: unknown) {
          warnings.push(
            `Searlo query failed [${task.channel} / ${task.country.label} / ${task.skill}]: ${
              err instanceof Error ? err.message : String(err)
            }`
          );
        }
      })
    );
  }

  return { leads: shuffleArray(leads).slice(0, maxTarget), queriesExecuted, rawHitsCount };
    }
async function safeFetchJson(
  url: string,
  init: RequestInit,
  label: string,
  warnings: string[]
): Promise<unknown | null> {
  try {
    const res = await fetch(url, init);
    const text = await res.text().catch(() => "");
    if (!res.ok) {
      warnings.push(`${label} HTTP ${res.status}: ${text.slice(0, 100)}`);
      return null;
    }
    try {
      return JSON.parse(text);
    } catch {
      warnings.push(`${label} invalid JSON response`);
      return null;
    }
  } catch (err: unknown) {
    warnings.push(`${label} failed: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

export async function fetchMultiSourceSupplyJobs(
  targetCountry: string,
  targetNiche: string,
  warnings: string[]
): Promise<NormalizedLead[]> {
  const MAX_SUPPLY_RUNTIME_MS = 14_000;
  const startedAt = Date.now();
  const collected: NormalizedLead[] = [];
  const seenUrls = new Set<string>();
  const nowIso = new Date().toISOString();

  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": "OpportunityHubCollector/1.0",
  };
  if (HIMALAYAS_API_KEY) {
    headers.Authorization = `Bearer ${HIMALAYAS_API_KEY}`;
  }

  const addSupplyLead = (params: {
    rawTitle: string;
    rawCompany: string;
    rawDesc: string;
    rawUrl: string;
    rawPub: unknown;
    rawLoc: string;
    sourceName: "Remote OK" | "Remotive" | "Arbeitnow" | "Himalayas" | "Jobicy";
    tagSlug: string;
  }) => {
    if (collected.length >= MAX_SUPPLY_LEADS) return;

    const title = cleanHtmlText(params.rawTitle);
    const company = cleanHtmlText(params.rawCompany || "Remote Employer");
    const desc = cleanHtmlText(params.rawDesc || title).slice(0, 600);
    const link = unwrapDestinationUrl(params.rawUrl);

    if (!title || !isOpenableHttpsUrl(link) || isBlockedMarketplaceUrl(link, false, false)) return;
    if (seenUrls.has(link.toLowerCase())) return;

    let publishedIso = nowIso;
    if (typeof params.rawPub === "number") {
      const ms = params.rawPub > 1e12 ? params.rawPub : params.rawPub * 1000;
      const d = new Date(ms);
      if (!Number.isNaN(d.getTime())) publishedIso = d.toISOString();
    } else if (params.rawPub) {
      const d = new Date(String(params.rawPub));
      if (!Number.isNaN(d.getTime())) publishedIso = d.toISOString();
    }

    if (!isFreshGeneralLead(publishedIso)) return;
    if (!isValidSupplyJobLead(title, `${desc} ${company}`, link)) return;

    const locText = cleanHtmlText(params.rawLoc || "Global / Remote");
    const country = inferCountryFromText(`${title} ${desc} ${locText}`, "Global / Remote");
    if (!matchesCountryFilter(country, targetCountry)) return;
    if (!matchesNicheFilter(`${title} ${desc}`, targetNiche)) return;

    seenUrls.add(link.toLowerCase());
    const skillInfo = inferSkillDetails(`${title} ${desc}`);

    collected.push({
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

  if (Date.now() - startedAt < MAX_SUPPLY_RUNTIME_MS) {
    const data = await safeFetchJson(
      "https://remoteok.com/api",
      { headers, signal: AbortSignal.timeout(6000) },
      "Remote OK",
      warnings
    );
    const jobs: Array<Record<string, unknown>> = Array.isArray(data)
      ? shuffleArray(data.slice(1) as Array<Record<string, unknown>>)
      : [];
    for (const job of jobs) {
      if (collected.length >= MAX_SUPPLY_LEADS || Date.now() - startedAt > MAX_SUPPLY_RUNTIME_MS)
        break;
      addSupplyLead({
        rawTitle: String(job.position || job.title || ""),
        rawCompany: String(job.company || "Remote Employer"),
        rawDesc: String(job.description || ""),
        rawUrl: String(job.apply_url || job.url || ""),
        rawPub: job.date || job.epoch || nowIso,
        rawLoc: String(job.location || "Global / Remote"),
        sourceName: "Remote OK",
        tagSlug: "remoteok",
      });
    }
  }

  if (Date.now() - startedAt < MAX_SUPPLY_RUNTIME_MS) {
    const data = (await safeFetchJson(
      "https://remotive.com/api/remote-jobs?limit=150",
      { headers, signal: AbortSignal.timeout(6000) },
      "Remotive",
      warnings
    )) as Record<string, unknown> | null;
    const jobs: Array<Record<string, unknown>> = Array.isArray(data?.jobs)
      ? shuffleArray(data.jobs as Array<Record<string, unknown>>)
      : [];
    for (const job of jobs) {
      if (collected.length >= MAX_SUPPLY_LEADS || Date.now() - startedAt > MAX_SUPPLY_RUNTIME_MS)
        break;
      addSupplyLead({
        rawTitle: String(job.title || ""),
        rawCompany: String(job.company_name || "Remote Employer"),
        rawDesc: String(job.description || ""),
        rawUrl: String(job.url || ""),
        rawPub: job.publication_date || nowIso,
        rawLoc: String(job.candidate_required_location || "Global / Remote"),
        sourceName: "Remotive",
        tagSlug: "remotive",
      });
    }
  }

  if (Date.now() - startedAt < MAX_SUPPLY_RUNTIME_MS) {
    const data = (await safeFetchJson(
      "https://www.arbeitnow.com/api/job-board-api",
      { headers, signal: AbortSignal.timeout(6000) },
      "Arbeitnow",
      warnings
    )) as Record<string, unknown> | null;
    const jobs: Array<Record<string, unknown>> = Array.isArray(data?.data)
      ? shuffleArray(data.data as Array<Record<string, unknown>>)
      : [];
    for (const job of jobs) {
      if (collected.length >= MAX_SUPPLY_LEADS || Date.now() - startedAt > MAX_SUPPLY_RUNTIME_MS)
        break;
      if (job.remote === false) continue;
      addSupplyLead({
        rawTitle: String(job.title || ""),
        rawCompany: String(job.company_name || "Remote Employer"),
        rawDesc: String(job.description || ""),
        rawUrl: String(job.url || ""),
        rawPub: job.created_at || nowIso,
        rawLoc: String(job.location || "Global / Remote"),
        sourceName: "Arbeitnow",
        tagSlug: "arbeitnow",
      });
    }
  }

  for (const kw of shuffleArray([
    "teacher",
    "tutor",
    "writer",
    "freelance",
    "coach",
    "designer",
    "developer",
    "assistant",
  ])) {
    if (collected.length >= MAX_SUPPLY_LEADS || Date.now() - startedAt > MAX_SUPPLY_RUNTIME_MS)
      break;
    for (let page = 1; page <= 2; page++) {
      if (collected.length >= MAX_SUPPLY_LEADS || Date.now() - startedAt > MAX_SUPPLY_RUNTIME_MS)
        break;
      const searchUrl = new URL("https://himalayas.app/jobs/api/search");
      searchUrl.searchParams.set("q", kw);
      searchUrl.searchParams.set("page", String(page));

      const data = (await safeFetchJson(
        searchUrl.toString(),
        { headers, signal: AbortSignal.timeout(5000) },
        `Himalayas (${kw}, p${page})`,
        warnings
      )) as Record<string, unknown> | null;

      const jobs: Array<Record<string, unknown>> = Array.isArray(data?.jobs)
        ? (data.jobs as Array<Record<string, unknown>>)
        : Array.isArray(data?.data)
        ? (data.data as Array<Record<string, unknown>>)
        : [];
      if (jobs.length === 0) break;

      for (const job of jobs) {
        if (collected.length >= MAX_SUPPLY_LEADS || Date.now() - startedAt > MAX_SUPPLY_RUNTIME_MS)
          break;
        addSupplyLead({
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
  }

  if (Date.now() - startedAt < MAX_SUPPLY_RUNTIME_MS) {
    const jobicyUrl = new URL("https://jobicy.com/api/jobs");
    jobicyUrl.searchParams.set("count", "100");

    const data = (await safeFetchJson(
      jobicyUrl.toString(),
      { headers, signal: AbortSignal.timeout(6000) },
      "Jobicy",
      warnings
    )) as Record<string, unknown> | null;

    const jobs: Array<Record<string, unknown>> = Array.isArray(data?.jobs)
      ? shuffleArray(data.jobs as Array<Record<string, unknown>>)
      : [];
    for (const job of jobs) {
      if (collected.length >= MAX_SUPPLY_LEADS || Date.now() - startedAt > MAX_SUPPLY_RUNTIME_MS)
        break;
      addSupplyLead({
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

  return shuffleArray(collected).slice(0, MAX_SUPPLY_LEADS);
}

export async function fetchBlueskySaasProspects(
  targetCountry: string,
  targetNiche: string,
  warnings: string[],
  maxSaasLimit: number = MAX_SAAS_LEADS
): Promise<NormalizedLead[]> {
  const effectiveMaxSaas = Math.min(Math.max(Number(maxSaasLimit) || MAX_SAAS_LEADS, 1), MAX_SAAS_LEADS);
  const MAX_SAAS_RUNTIME_MS = 14_000;
  const startedAt = Date.now();
  const pool: NormalizedLead[] = [];
  const seenProfiles = new Set<string>();
  const nowIso = new Date().toISOString();

  const actorQueries = shuffleArray([
    "tutor",
    "teacher",
    "freelance writer",
    "copywriter",
    "coach",
    "freelancer",
    "translator",
    "virtual assistant",
    "illustrator",
    "web designer",
    "language teacher",
    "editor",
    "art teacher",
    "consultant",
    "artist",
    "author",
    "therapist",
    "trainer",
    "ghostwriter",
    "proofreader",
  ]);

  const saasRoleRegex =
    /\b(teacher|teaching|tutor|tutoring|educator|instructor|coach|coaching|mentor|mentorship|freelance|freelancer|writer|writing|copywriter|copywriting|ghostwriter|proofread\w*|editor|editing|translator|translation|virtual\s+assistant|\bva\b|artist|painter|illustrator|designer|design|developer|dev|consultant|consulting|quran|tajweed|arabic|lessons|classes|open\s+for\s+commissions|taking\s+clients|author|poet|journalist|podcaster|therapist|counselor|trainer|photographer|animator|musician|voice\s+actor)\b/i;

  const saasExclusionRegex =
    /\b(built\s+(a|my|an)\s+(saas|app|tool|platform|startup)|launching\s+(my|our)\s+(saas|app|tool)|micro-?saas|b2b\s+saas|waitlist|product\s+hunt|indie\s+hacker|saas\s+founder|we'?re\s+hiring|now\s+hiring|position\s+is\s+open|per\s+year|compensation:)\b/i;

  for (const q of actorQueries) {
    if (pool.length >= effectiveMaxSaas) break;
    if (Date.now() - startedAt > MAX_SAAS_RUNTIME_MS) {
      warnings.push(`Bluesky SaaS collector stopped at ${pool.length} leads due to runtime budget.`);
      break;
    }

    let cursor: string | undefined = undefined;

    for (let page = 0; page < 3; page++) {
      if (pool.length >= effectiveMaxSaas) break;
      if (Date.now() - startedAt > MAX_SAAS_RUNTIME_MS) break;

      const url = new URL("https://public.api.bsky.app/xrpc/app.bsky.actor.searchActors");
      url.searchParams.set("q", q);
      url.searchParams.set("limit", "100");
      if (cursor) url.searchParams.set("cursor", cursor);

      const data = (await safeFetchJson(
        url.toString(),
        {
          headers: { Accept: "application/json", "User-Agent": "OpportunityHubCollector/1.0" },
          signal: AbortSignal.timeout(4500),
        },
        `Bluesky (${q})`,
        warnings
      )) as Record<string, unknown> | null;

      if (!data) break;

      cursor =
        typeof data?.cursor === "string" && data.cursor.trim() ? data.cursor.trim() : undefined;
      const actors: Array<Record<string, unknown>> = Array.isArray(data?.actors)
        ? (data.actors as Array<Record<string, unknown>>)
        : [];
      if (actors.length === 0) break;

      for (const actor of actors) {
        if (pool.length >= effectiveMaxSaas) break;

        const handle = String(actor?.handle || "").trim();
        const displayName = cleanHtmlText(
          String(actor?.displayName || handle || "Educator / Freelancer")
        );
        const bio = cleanHtmlText(String(actor?.description || ""));
        const profileUrl = handle ? `https://bsky.app/profile/${handle}` : "";

        if (!handle || !isOpenableHttpsUrl(profileUrl) || isBlockedMarketplaceUrl(profileUrl, false, false))
          continue;
        if (seenProfiles.has(profileUrl.toLowerCase())) continue;

        const combinedProfile = `${displayName} @${handle} ${bio}`;
        if (saasExclusionRegex.test(combinedProfile)) continue;
        if (!saasRoleRegex.test(`${combinedProfile} ${q}`)) continue;

        const country = inferCountryFromText(combinedProfile, "Global / Remote");
        if (!matchesCountryFilter(country, targetCountry)) continue;
        if (!matchesNicheFilter(`${combinedProfile} ${q}`, targetNiche)) continue;

        seenProfiles.add(profileUrl.toLowerCase());

        const email = extractDirectEmail(combinedProfile);
        const handleOrPhone = extractContactPhoneOrHandle(combinedProfile);
        const externalLink = extractExternalContactLink(combinedProfile, "");
        const skillInfo = inferSkillDetails(`${combinedProfile} ${q}`);
        const bestContactUrl = externalLink || profileUrl;

        const contactSummary = [
          email ? `Email: ${email}` : "",
          handleOrPhone ? `Phone/Handle: ${handleOrPhone}` : "",
          `Profile: ${bestContactUrl}`,
        ]
          .filter(Boolean)
          .join(" | ");

        const pubRaw = actor?.indexedAt || nowIso;
        const parsedPub = new Date(String(pubRaw));
        const publishedIso = Number.isNaN(parsedPub.getTime()) ? nowIso : parsedPub.toISOString();

        pool.push({
          title: `${displayName} — ${skillInfo.primarySkill} (@${handle})`.slice(0, 220),
          description:
            `${bio || displayName} — 14-day free trial prospect. Contact: ${contactSummary}`.slice(
              0,
              600
            ),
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

      if (!cursor) break;
    }
  }

  return shuffleArray(pool).slice(0, effectiveMaxSaas);
      }
export function deduplicateLeads(
  leads: NormalizedLead[],
  existingKeys: Set<string> = new Set()
): NormalizedLead[] {
  const seen = new Set<string>(existingKeys);
  const out: NormalizedLead[] = [];

  for (const lead of leads) {
    if (
      lead.lead_type === "Demand" &&
      (isFacebookUrl(lead.source_url || "") ||
        isFacebookUrl(lead.contact_url || "") ||
        isFacebookUrl(lead.source || "") ||
        isFacebookUrl(lead.platform || "") ||
        /tiktok\.com/i.test(lead.source_url || "") ||
        /tiktok\.com/i.test(lead.contact_url || "") ||
        /tiktok\.com/i.test(lead.platform || ""))
    ) {
      continue;
    }

    const urlKey = (lead.source_url || lead.contact_url || "").trim().toLowerCase();
    const titleKey = `${(lead.lead_type || "").toLowerCase()}::${(lead.title || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ")}`;
    const compositeKey = urlKey ? `${lead.lead_type}::${urlKey}` : titleKey;

    if (!compositeKey || seen.has(compositeKey)) continue;
    if (urlKey && seen.has(urlKey)) continue;
    if (seen.has(titleKey)) continue;

    seen.add(compositeKey);
    seen.add(titleKey);
    if (urlKey) seen.add(urlKey);
    out.push(lead);
  }

  return out;
}

export interface CollectAndStoreParams {
  leadType?: string;
  country?: string;
  niche?: string;
  limit?: number;
}

export interface CollectAndStoreResult {
  ok: boolean;
  insertedCount: number;
  fetchedCount: number;
  demandCount: number;
  supplyCount: number;
  saasCount: number;
  queriesExecuted: number;
  rawHitsCount: number;
  warnings: string[];
  leads: NormalizedLead[];
}

export async function collectAndStoreLeads(
  params: CollectAndStoreParams = {}
): Promise<CollectAndStoreResult> {
  const warnings: string[] = [];

  try {
    const requestedType = (params?.leadType || "ALL").trim().toUpperCase();
    const targetCountry = (params?.country || "ALL").trim();
    const targetNiche = (params?.niche || "ALL").trim();
    const maxCombinedCeiling = MAX_DEMAND_LEADS + MAX_SUPPLY_LEADS + MAX_SAAS_LEADS;
    const maxTotal = Math.min(
      Math.max(Number(params?.limit) || maxCombinedCeiling, 1),
      maxCombinedCeiling
    );
    const effectiveSaasLimit =
      requestedType === "SAAS" ? Math.min(maxTotal, MAX_SAAS_LEADS) : MAX_SAAS_LEADS;

    const shouldRunDemand = requestedType === "ALL" || requestedType === "DEMAND";
    const shouldRunSupply = requestedType === "ALL" || requestedType === "SUPPLY";
    const shouldRunSaas = requestedType === "ALL" || requestedType === "SAAS";

    const [demandSettled, supplySettled, saasSettled] = await Promise.allSettled([
      shouldRunDemand
        ? fetchMixedCountrySkillDemand({
            country: targetCountry,
            niche: targetNiche,
            limit: MAX_DEMAND_LEADS,
            maxQueries: MAX_DEMAND_QUERIES,
            warnings,
          })
        : Promise.resolve({ leads: [] as NormalizedLead[], queriesExecuted: 0, rawHitsCount: 0 }),
      shouldRunSupply
        ? fetchMultiSourceSupplyJobs(targetCountry, targetNiche, warnings)
        : Promise.resolve([] as NormalizedLead[]),
      shouldRunSaas
        ? fetchBlueskySaasProspects(targetCountry, targetNiche, warnings, effectiveSaasLimit)
        : Promise.resolve([] as NormalizedLead[]),
    ]);

    const demandLeads =
      demandSettled.status === "fulfilled"
        ? demandSettled.value.leads.filter(
            (l) =>
              !isFacebookUrl(l.source_url || "") &&
              !isFacebookUrl(l.contact_url || "") &&
              !isFacebookUrl(l.source || "") &&
              !isFacebookUrl(l.platform || "") &&
              !/tiktok\.com/i.test(l.source_url || "") &&
              !/tiktok\.com/i.test(l.contact_url || "") &&
              !/tiktok\.com/i.test(l.platform || "")
          )
        : [];
    const queriesExecuted =
      demandSettled.status === "fulfilled" ? demandSettled.value.queriesExecuted : 0;
    const rawHitsCount =
      demandSettled.status === "fulfilled" ? demandSettled.value.rawHitsCount : 0;
    const supplyLeads = supplySettled.status === "fulfilled" ? supplySettled.value : [];
    const saasLeads =
      saasSettled.status === "fulfilled"
        ? saasSettled.value.slice(0, effectiveSaasLimit)
        : [];

    const supabase = getSupabaseClient();
    const existingKeys = new Set<string>();

    if (supabase) {
      try {
        const { data: existingRows, error: existingErr } = await supabase
          .from("leads")
          .select("lead_type, source_url, title")
          .order("created_at", { ascending: false })
          .limit(2000);

        if (existingErr) {
          warnings.push(`Existing leads lookup warning: ${existingErr.message}`);
        } else if (Array.isArray(existingRows)) {
          for (const row of existingRows) {
            const u = String(row?.source_url || "").trim().toLowerCase();
            const t = String(row?.lead_type || "").trim();
            const titleNorm = `${t.toLowerCase()}::${String(row?.title || "")
              .trim()
              .toLowerCase()
              .replace(/\s+/g, " ")}`;
            if (titleNorm !== "::") existingKeys.add(titleNorm);
            if (u) {
              existingKeys.add(u);
              if (t) existingKeys.add(`${t}::${u}`);
            }
          }
        }
      } catch (lookupErr: unknown) {
        warnings.push(
          `Existing leads lookup exception: ${
            lookupErr instanceof Error ? lookupErr.message : String(lookupErr)
          }`
        );
      }
    }

    const combined = deduplicateLeads(
      [...demandLeads, ...supplyLeads, ...saasLeads],
      existingKeys
    ).slice(0, maxTotal);

    let insertedCount = 0;

    if (supabase && combined.length > 0) {
      try {
        const dbRows = combined.map((item) => ({
          id: randomUUID(),
          title: item.title,
          description: item.description,
          lead_type: item.lead_type,
          country: item.country,
          location: item.location,
          source: item.source,
          platform: item.platform,
          source_url: item.source_url,
          contact_url: item.contact_url,
          contact_email: item.contact_email || null,
          contact_name: item.contact_name || null,
          name: item.name || null,
          skill: item.skill,
          skill_needed: item.skill_needed,
          category: item.category,
          niche: item.niche,
          tags: item.tags,
          status: item.status,
          published_at: item.published_at,
          created_at: item.created_at,
        }));

        const { error } = await supabase.from("leads").insert(dbRows);
        if (error) {
          warnings.push(`Supabase insert warning: ${error.message}`);
        } else {
          insertedCount = dbRows.length;
        }
      } catch (insertErr: unknown) {
        warnings.push(
          `Supabase insert exception: ${
            insertErr instanceof Error ? insertErr.message : String(insertErr)
          }`
        );
      }
    } else if (supabase && combined.length === 0) {
      warnings.push("No unseen leads matched filters in this run; existing leads in DB remain unchanged.");
    } else if (!supabase && combined.length > 0) {
      warnings.push("Supabase env vars missing; returned leads without persisting to DB.");
    }

    return {
      ok: true,
      insertedCount,
      fetchedCount: combined.length,
      demandCount: combined.filter((l) => l.lead_type === "Demand").length,
      supplyCount: combined.filter((l) => l.lead_type === "Supply").length,
      saasCount: combined.filter((l) => l.lead_type === "SaaS").length,
      queriesExecuted,
      rawHitsCount,
      warnings,
      leads: combined,
    };
  } catch (err: unknown) {
    warnings.push(
      `Collector fatal error caught: ${err instanceof Error ? err.message : String(err)}`
    );
    return {
      ok: false,
      insertedCount: 0,
      fetchedCount: 0,
      demandCount: 0,
      supplyCount: 0,
      saasCount: 0,
      queriesExecuted: 0,
      rawHitsCount: 0,
      warnings,
      leads: [],
    };
  }
                        }
type ApiReqLike = {
  method?: string;
  body?: unknown;
  query?: Record<string, unknown>;
};

type ApiResLike = {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => { json: (payload: unknown) => unknown };
};

function parseApiBody(rawBody: unknown): Record<string, unknown> {
  if (!rawBody) return {};
  if (typeof rawBody === "string") {
    try {
      const parsed = JSON.parse(rawBody);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return typeof rawBody === "object" ? (rawBody as Record<string, unknown>) : {};
}

export default async function handler(req: ApiReqLike, res: ApiResLike) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  const method = String(req?.method || "POST").toUpperCase();
  if (method !== "GET" && method !== "POST") {
    return res.status(405).json({
      ok: false,
      error: `Method ${method} not allowed`,
      insertedCount: 0,
      fetchedCount: 0,
      demandCount: 0,
      supplyCount: 0,
      saasCount: 0,
      queriesExecuted: 0,
      rawHitsCount: 0,
      warnings: [`Unsupported HTTP method: ${method}`],
      leads: [],
    });
  }

  try {
    const body = method === "POST" ? parseApiBody(req?.body) : {};
    const query = req?.query && typeof req.query === "object" ? req.query : {};

    const leadType = String(
      body.leadType ?? body.lead_type ?? query.leadType ?? query.lead_type ?? "ALL"
    );
    const country = String(body.country ?? query.country ?? "ALL");
    const niche = String(body.niche ?? query.niche ?? "ALL");
    const rawLimit = body.limit ?? query.limit;
    const parsedLimit =
      rawLimit !== undefined && rawLimit !== "" ? Number(rawLimit) : undefined;

    const result = await collectAndStoreLeads({
      leadType,
      country,
      niche,
      limit: Number.isFinite(parsedLimit as number) ? parsedLimit : undefined,
    });

    return res.status(200).json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return res.status(200).json({
      ok: false,
      insertedCount: 0,
      fetchedCount: 0,
      demandCount: 0,
      supplyCount: 0,
      saasCount: 0,
      queriesExecuted: 0,
      rawHitsCount: 0,
      warnings: [`Route handler error: ${message}`],
      leads: [],
    });
  }
                      }
