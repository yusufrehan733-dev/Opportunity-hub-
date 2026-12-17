import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function readEnv(key: string): string {
  const val = process.env[key];
  return typeof val === "string" ? val.trim() : "";
}

function generateUuid(): string {
  if (typeof globalThis !== "undefined" && globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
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
const MAX_DEMAND_QUERIES = 18;

export interface CountryTarget {
  label: string;
  gl: string;
  queryTerm: string;
}

export const SUPPORTED_COUNTRIES: Record<string, CountryTarget> = {
  US: { label: "US", gl: "us", queryTerm: "USA" },
  UK: { label: "UK", gl: "gb", queryTerm: "UK" },
  CANADA: { label: "Canada", gl: "ca", queryTerm: "Canada" },
  UAE: { label: "UAE", gl: "ae", queryTerm: "UAE OR Dubai" },
  SAUDI: { label: "Saudi Arabia", gl: "sa", queryTerm: "Saudi Arabia" },
  KUWAIT: { label: "Kuwait", gl: "kw", queryTerm: "Kuwait" },
  QATAR: { label: "Qatar", gl: "qa", queryTerm: "Qatar" },
  AUSTRALIA: { label: "Australia", gl: "au", queryTerm: "Australia" },
};

export const SKILL_QUERY_SETS: Record<string, string[]> = {
  arabic: [
    "Arabic teacher",
    "Arabic translation",
    "Arabic writing",
    "Arabic speaking class",
    "Arabic tutor",
  ],
  quran: [
    "Quran class",
    "Quran tajweed class",
    "Quran tafseer class",
    "Quran classes for kids",
    "Hadith class",
    "Quran memorization",
    "Islamic studies",
  ],
  sociology: ["sociology teaching class", "basic sociology tutor", "sociology tutor"],
  math: ["math class", "geometry class", "algebra tutor", "calculus tutor", "math tutor"],
  science: ["physics tutor", "chemistry tutor", "biology tutor"],
  english: [
    "English tutor",
    "spoken English lessons",
    "English speaking practice",
    "English conversation tutor",
    "IELTS tutor",
    "English grammar lessons",
  ],
  languages: [
    "Urdu teacher",
    "French tutor",
    "German tutor",
    "Spanish tutor",
    "Chinese tutor",
    "Japanese teacher",
    "Punjabi teacher",
    "Pashto tutor",
  ],
  coding: [
    "coding teacher",
    "Python tutor",
    "web development tutor",
    "computer teacher",
    "programming tutor",
    "Excel teacher",
    "web developer",
    "react developer",
    "shopify developer",
  ],
  design: [
    "graphic design tutor",
    "Photoshop teacher",
    "graphic designer",
    "logo designer",
    "brand designer",
    "ui ux designer",
  ],
  video: ["video editing teacher", "video editor", "youtube video editor"],
  writing: [
    "content writing tutor",
    "creative writing teacher",
    "freelance writer",
    "copywriter",
    "content writer",
  ],
  research: ["research methods tutor", "SPSS tutor", "thesis guidance"],
  marketing: [
    "digital marketing tutor",
    "SEO training",
    "social media manager",
    "seo specialist",
  ],
  va: ["virtual assistant", "executive assistant"],
  coaching: [
    "public speaking coach",
    "communication skills trainer",
    "business English lessons",
    "career coach",
  ],
  translation: ["translator", "Arabic translation"],
};

export const GENERAL_TUTOR_BUYER_PHRASES: string[] = [
  "need a tutor",
  "looking for a tutor",
  "tutor needed",
  "need a private tutor",
  "looking for private tutor",
  "need someone to teach me",
  "looking for someone to teach me",
  "need a teacher for my child",
  "looking for a teacher for my child",
  "my child needs a tutor",
  "need help with studies",
  "looking for academic help",
  "need one to one lessons",
  "looking for private lessons",
  "need online lessons",
  "looking for online classes",
  "need home tuition",
  "looking for home tutor",
  "want to hire a tutor",
  "looking to hire a teacher",
  "need tutoring urgently",
  "any tutor available",
  "anyone available to teach",
  "can someone teach me",
  "recommend a good tutor",
  "know any good tutor",
  "looking for personal teacher",
  "need individual tutoring",
  "need extra classes",
  "need study support",
  "need help preparing for exams",
];

export const QURAN_ISLAMIC_BUYER_PHRASES: string[] = [
  "need Quran teacher",
  "looking for Quran tutor",
  "need Quran classes",
  "looking for online Quran classes",
  "need help learning Quran",
  "need help with Quran recitation",
  "looking for Tajweed tutor",
  "need Tajweed lessons",
  "need Hifz teacher",
  "looking for Quran memorization teacher",
  "need Quran teacher for my child",
  "need female Quran teacher",
  "looking for female Quran tutor",
  "need Islamic studies tutor",
  "looking for Tafseer teacher",
  "need Arabic Quran lessons",
  "looking for Quran reading lessons",
  "need help correcting Quran pronunciation",
  "need someone to teach my daughter Quran",
  "need someone to teach my son Quran",
];

export const ENGLISH_BUYER_PHRASES: string[] = [
  "need English tutor",
  "looking for English teacher",
  "need spoken English lessons",
  "want to improve my English",
  "need English speaking practice",
  "looking for English conversation tutor",
  "need IELTS tutor",
  "looking for IELTS preparation teacher",
  "need English grammar lessons",
];

export const LANGUAGE_BUYER_PHRASES: string[] = [
  "need Urdu teacher",
  "looking for Arabic tutor",
  "want to learn Arabic",
  "need French tutor",
  "want to learn French",
  "need German tutor",
  "want to learn German",
  "need Spanish tutor",
  "want to learn Spanish",
  "need Chinese tutor",
  "want to learn Chinese",
  "need Japanese teacher",
  "need Punjabi teacher",
  "need Pashto tutor",
  "looking for language lessons",
];

export const TECH_DIGITAL_BUYER_PHRASES: string[] = [
  "need coding teacher",
  "looking for Python tutor",
  "need web development tutor",
  "need Excel teacher",
  "looking for Excel lessons",
  "need graphic design tutor",
  "need Photoshop teacher",
  "need digital marketing tutor",
  "need SEO training",
  "need video editing teacher",
  "need content writing tutor",
  "need creative writing teacher",
  "need research methods tutor",
  "need SPSS tutor",
  "need thesis guidance",
  "need public speaking coach",
  "need communication skills trainer",
  "need business English lessons",
  "looking for computer teacher",
  "want to learn programming",
];

export const CONVERSATIONAL_BUYER_PHRASES: string[] = [
  "Does anyone know a good tutor?",
  "Can anyone recommend a private teacher?",
  "Where can I find someone to teach me?",
  "Can someone help me learn English?",
  "I am struggling with mathematics and need help",
  "My daughter needs extra help with science",
  "My son is having difficulty with reading",
  "I need someone to teach my child",
  "I want to learn Arabic from scratch",
  "I need help preparing for my IELTS exam",
  "Can anyone recommend a Quran teacher?",
  "I am looking for someone who can teach online",
  "Does anyone provide private lessons?",
  "Is there anyone available for individual classes?",
  "I am willing to pay for private tutoring",
  "Looking for someone experienced to teach my child",
  "Need someone to help me understand my university subjects",
];

export const FREELANCER_BUYER_PHRASES: string[] = [
  "need a freelance writer",
  "looking for a freelance writer",
  "need a copywriter",
  "looking for a copywriter",
  "need a content writer",
  "looking for a graphic designer",
  "need a logo designer",
  "need a web developer",
  "looking for a web developer",
  "need a Shopify developer",
  "need a video editor",
  "looking for a video editor",
  "need a virtual assistant",
  "looking for a virtual assistant",
  "hiring a virtual assistant",
  "need a translator",
  "looking for a translator",
  "need a social media manager",
  "looking for an SEO specialist",
  "looking for someone to edit my video",
  "looking for someone to build a website",
  "need someone to design a logo",
];

export const REDDIT_DEMAND_QUERIES: string[] = [
  'site:reddit.com "need a tutor"',
  'site:reddit.com "looking for a tutor"',
  'site:reddit.com "my child needs a tutor"',
  'site:reddit.com "need someone to teach me"',
  'site:reddit.com "looking for private lessons"',
  'site:reddit.com "need help learning English"',
  'site:reddit.com "need Quran teacher"',
  'site:reddit.com "looking for online tutor"',
  'site:reddit.com "willing to pay for tutoring"',
  'site:reddit.com "recommend a good tutor"',
  'site:reddit.com "need help preparing for exams"',
  'site:reddit.com "looking for a math tutor"',
  'site:reddit.com "need IELTS tutor"',
  'site:reddit.com "need a homeschool teacher"',
];

export const DEMAND_BLOCKED_SELLER_PHRASES: string[] = [
  "i am a teacher",
  "i am an experienced teacher",
  "i offer tutoring",
  "i offer online classes",
  "i provide tuition",
  "i provide tutoring services",
  "i provide quran classes",
  "i teach online",
  "contact me for classes",
  "join my classes",
  "enroll in my classes",
  "admissions open",
  "admission open",
  "join our academy",
  "our academy",
  "our institute",
  "our coaching center",
  "our tuition center",
  "professional tutors available",
  "experienced tutors available",
  "hire me as a tutor",
  "available for teaching",
  "my teaching services",
  "my tutoring services",
  "online teaching jobs",
  "teacher vacancy",
  "teaching vacancies",
  "teacher recruitment",
  "tutor recruitment",
  "become a tutor",
  "tutor registration",
  "start your tutoring business",
  "academy admission",
  "school admission",
  "teacher required for school",
  "teachers wanted",
];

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

    if (
      host.includes("google.") &&
      (parsed.pathname.startsWith("/goto") || parsed.pathname.startsWith("/url"))
    ) {
      return true;
    }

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
      (parsed.pathname === "/url" ||
        parsed.pathname === "/local/url" ||
        parsed.pathname.startsWith("/goto"))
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
      "gsessionid",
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
export interface BuyerScoreBreakdown {
  score: number;
  tier: "HOT_BUYER" | "WARM_BUYER" | "POTENTIAL_BUYER";
  paymentSupported: boolean;
  rejected: boolean;
  rejectReason?: string;
  signals: string[];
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
  if (
    /\b(freelancer\.com|upwork|fiverr|peopleperhour|toptal|guru\.com|bark\.com|thumbtack|clutch\.co|goodfirms|hire\s+the\s+best|top\s+\d+\s+freelance|browse\s+freelance|find\s+and\s+hire\s+top|post\s+a\s+project\s+for\s+free|bids?\s+from\s+freelancers)\b/i.test(
      combined
    )
  ) {
    return true;
  }
  return /\b(digital\s+agency|marketing\s+agency|web\s+agency|design\s+agency|creative\s+agency|staffing\s+agency|recruitment\s+agency|talent\s+agency|outsourcing\s+company|software\s+house|consultancy\s+firm|we\s+are\s+a\s+(team|agency|studio|company)|our\s+agency|our\s+team\s+of\s+(developers|designers|writers|tutors)|book\s+a\s+discovery\s+call|schedule\s+a\s+demo|get\s+a\s+free\s+quote)\b/i.test(
    combined
  );
}

export function scoreBuyerLead(params: {
  title: string;
  description: string;
  url: string;
  publishedIso?: string;
  inferredCountry?: string;
}): BuyerScoreBreakdown {
  const { title, description, url, publishedIso, inferredCountry } = params;
  const combined = `${title} ${description}`.toLowerCase();
  const signals: string[] = [];

  if (publishedIso && !isWithin72Hours(publishedIso)) {
    return {
      score: 0,
      tier: "POTENTIAL_BUYER",
      paymentSupported: false,
      rejected: true,
      rejectReason: "Older than 72 hours",
      signals,
    };
  }

  if (
    isExcludedSouthAsiaLead(`${combined} ${url}`, url) ||
    isAgencyOrDirectoryNoise(title, description, url) ||
    /\[\s*for\s+hire\s*\]/i.test(title) ||
    DEMAND_BLOCKED_SELLER_PHRASES.some((phrase) => combined.includes(phrase)) ||
    /\b(academy|institute|coaching\s+center|tuition\s+center|school\s+admission|admissions?\s+open|teachers?\s+wanted|teacher\s+vacancy|teaching\s+vacancies|job\s+opening|now\s+hiring\s+teachers|for\s+free|free\s+tutor|free\s+teacher|unpaid|volunteer|2y\s*·|3y\s*·|4y\s*·|1y\s*·)\b/i.test(
      combined
    )
  ) {
    return {
      score: 0,
      tier: "POTENTIAL_BUYER",
      paymentSupported: false,
      rejected: true,
      rejectReason: "Rejected by mandatory seller/academy/recruitment/free/freshness rule",
      signals,
    };
  }

  let score = 0;

  if (
    /\b(need\s+(a|an|some|our|new)?\s*(teacher|tutor|instructor|coach)|looking\s+for\s+(a|an|some|our|new)?\s*(teacher|tutor|instructor|coach)|tutor\s+needed|teacher\s+needed|anyone\s+available\s+to\s+teach|can\s+someone\s+teach|someone\s+to\s+teach|where\s+can\s+i\s+find\s+someone\s+to\s+teach|who\s+can\s+teach\s+online)\b/i.test(
      combined
    )
  ) {
    score += 30;
    signals.push("explicit-teacher-need:+30");
  }

  if (
    /\[\s*hiring\s*\]/i.test(title) ||
    /\b(looking\s+to\s+hire|want\s+to\s+hire|hiring\s+(a|an|some|our|new)?\s*(tutor|teacher|instructor|coach|writer|copywriter|designer|developer|editor|virtual\s+assistant|translator|marketer)|seeking\s+(a|an|some|our|new)?\s*(tutor|teacher|freelancer|coach|writer|designer|developer|editor)|need\s+(a|an|some)?\s*(freelance\s+writer|copywriter|content\s+writer|graphic\s+designer|logo\s+designer|web\s+developer|shopify\s+developer|video\s+editor|virtual\s+assistant|translator|social\s+media\s+manager|seo\s+specialist)|looking\s+for\s+(a|an|some)?\s*(freelance\s+writer|copywriter|content\s+writer|graphic\s+designer|logo\s+designer|web\s+developer|shopify\s+developer|video\s+editor|virtual\s+assistant|translator|social\s+media\s+manager|seo\s+specialist))\b/i.test(
      combined
    )
  ) {
    score += 30;
    signals.push("explicit-hire:+30");
  }

  if (
    /\b(math|maths|mathematics|algebra|geometry|calculus|statistics|physics|chemistry|biology|science|quran|tajweed|tafseer|hadith|hifz|arabic|english|ielts|urdu|punjabi|pashto|french|german|spanish|chinese|japanese|python|coding|programming|web\s+dev\w*|shopify|excel|photoshop|graphic\s+design|logo\s+design|video\s+edit\w*|seo|marketing|social\s+media|virtual\s+assistant|translator|sociology|spss|research\s+methods|thesis|reading)\b/i.test(
      combined
    )
  ) {
    score += 15;
    signals.push("specific-subject-or-service:+15");
  }

  if (
    /\b(my\s+(child|children|son|daughter|kid|kids)|for\s+(my\s+)?(child|son|daughter|kid)|student|school\s+kid|homeschool|university\s+subjects)\b/i.test(
      combined
    )
  ) {
    score += 10;
    signals.push("child-or-student:+10");
  }

  if (
    /\b(private\s+(lesson|lessons|tutor|tutoring|teacher|class|classes)|one[\s-]to[\s-]one|1[\s-]on[\s-]1|individual\s+(class|classes|tutoring|lessons)|home\s+tuition|home\s+tutor|provide\s+private\s+lessons)\b/i.test(
      combined
    )
  ) {
    score += 15;
    signals.push("private-lessons:+15");
  }

  if (
    /\b(online\s+(class|classes|lesson|lessons|tutor|tutoring|teacher|quran)|teach\s+online|remote\s+(tutor|tutoring|lessons))\b/i.test(
      combined
    )
  ) {
    score += 10;
    signals.push("online-lessons:+10");
  }

  const paymentSupported =
    /\b(willing\s+to\s+pay|happy\s+to\s+pay|can\s+pay|will\s+pay|paid\s+(lessons|tutoring|classes|session|sessions)|budget\s*[:$]|\$\s*\d+|£\s*\d+|€\s*\d+|\b\d+\s*(usd|gbp|eur|sar|aed|kwd|qar)\b|per\s+hour|hourly\s+rate)\b/i.test(
      combined
    );
  if (paymentSupported) {
    score += 20;
    signals.push("willing-to-pay:+20");
  }

  if (
    /\b(urgently|urgent|asap|right\s+away|immediately|this\s+week|starting\s+soon|need\s+help\s+preparing\s+for\s+exams?|exam\s+soon)\b/i.test(
      combined
    )
  ) {
    score += 10;
    signals.push("urgency:+10");
  }

  const hasLocation =
    (inferredCountry && inferredCountry !== "Global / Remote") ||
    /\b(uae|dubai|abu\s+dhabi|sharjah|saudi|riyadh|jeddah|kuwait|qatar|doha|bahrain|oman|uk|london|manchester|canada|toronto|vancouver|usa|united\s+states|new\s+york|texas|california|australia|sydney|melbourne)\b/i.test(
      combined
    );
  if (hasLocation) {
    score += 5;
    signals.push("preferred-location:+5");
  }

  const clamped = Math.min(score, 100);
  const tier: BuyerScoreBreakdown["tier"] =
    clamped >= 70 ? "HOT_BUYER" : clamped >= 50 ? "WARM_BUYER" : "POTENTIAL_BUYER";

  return { score: clamped, tier, paymentSupported, rejected: false, signals };
}

export function isValid72hBuyerWithContact(title: string, description: string, url: string): boolean {
  if (
    !title ||
    !isOpenableHttpsUrl(url) ||
    isBlockedMarketplaceUrl(url, true, true) ||
    isFacebookUrl(url)
  ) {
    return false;
  }
  const check = scoreBuyerLead({ title, description, url });
  if (check.rejected) return false;

  const combined = `${title} ${description}`.toLowerCase();
  if (isFacebookUrl(combined) || /tiktok\.com/i.test(combined)) return false;

  const roleWords =
    "(?:tutor|teacher|instructor|writer|copywriter|ghostwriter|editor|proofreader|translator|designer|brand\\s+designer|art\\s+director|developer|programmer|engineer|video\\s+editor|virtual\\s+assistant|\\bva\\b|assistant|coach|mentor|marketer|seo\\s+specialist|social\\s+media\\s+manager|freelancer)";

  const hasExplicitHiringRole = new RegExp(
    `(?:\\[\\s*hiring\\s*\\]|(?:looking\\s+for|need|hiring|seeking|want\\s+to\\s+hire|recommend)\\s+(?:a|an|some|our|new|good|experienced|freelance|remote|online|private|math|english|quran|arabic|web|react|shopify|graphic|brand|ui\\/ux)?\\s*${roleWords})`,
    "i"
  ).test(combined);

  const hasConversationalBuyerIntent =
    /\b(does\s+anyone\s+know\s+a\s+good\s+tutor|can\s+anyone\s+recommend\s+a\s+(private\s+teacher|quran\s+teacher|good\s+tutor)|where\s+can\s+i\s+find\s+someone\s+to\s+teach|can\s+someone\s+help\s+me\s+learn|struggling\s+with\s+(math|mathematics|science|physics|chemistry|english|reading)|needs?\s+extra\s+help\s+with\s+(math|science|english|reading|studies)|difficulty\s+with\s+reading|teach\s+my\s+(child|son|daughter)|want\s+to\s+learn\s+(arabic|english|french|german|spanish|chinese|japanese|quran|programming)|preparing\s+for\s+my\s+ielts|who\s+can\s+teach\s+online|provide\s+private\s+lessons|available\s+for\s+individual\s+classes|willing\s+to\s+pay\s+for\s+private\s+tutoring|help\s+me\s+understand\s+my\s+university\s+subjects)\b/i.test(
      combined
    );

  const hasFreelanceBuyerIntent =
    /\b(need\s+(a|an|some)?\s*(freelance\s+writer|copywriter|content\s+writer|graphic\s+designer|logo\s+designer|brand\s+designer|web\s+developer|react\s+developer|shopify\s+developer|video\s+editor|virtual\s+assistant|translator|social\s+media\s+manager|seo\s+specialist)|looking\s+for\s+(a|an|some)?\s*(freelance\s+writer|copywriter|content\s+writer|graphic\s+designer|logo\s+designer|brand\s+designer|web\s+developer|react\s+developer|shopify\s+developer|video\s+editor|virtual\s+assistant|translator|social\s+media\s+manager|seo\s+specialist)|hiring\s+(a|an|some)?\s*(virtual\s+assistant|freelancer|writer|designer|developer|editor)|looking\s+for\s+someone\s+to\s+(edit\s+my\s+video|build\s+a\s+website|design\s+a\s+logo|write\s+content|translate)|need\s+someone\s+to\s+(design\s+a\s+logo|build\s+a\s+website|edit\s+my\s+video|write\s+content|translate))\b/i.test(
      combined
    );

  return (
    (hasExplicitHiringRole || hasConversationalBuyerIntent || hasFreelanceBuyerIntent) &&
    isOpenableHttpsUrl(url)
  );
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

  if (/\b(quran|tajweed|nazra|hifz|tafseer|hadith|memoriz(e|ing)\s+quran)\b/.test(lower)) {
    addTag("quran");
    if (/tajweed/.test(lower)) addTag("tajweed");
    if (/tafseer/.test(lower)) addTag("tafseer");
    if (/hadith/.test(lower)) addTag("hadith");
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
  if (/\b(urdu|punjabi|pashto)\b/.test(lower)) {
    if (/urdu/.test(lower)) addTag("urdu");
    if (/punjabi/.test(lower)) addTag("punjabi");
    if (/pashto/.test(lower)) addTag("pashto");
    return { primarySkill: "Urdu & Punjabi Classes", category: "Education & Tutoring", tags };
  }
  if (/\b(sociology)\b/.test(lower)) {
    addTag("sociology");
    return { primarySkill: "Sociology Tutoring", category: "Education & Tutoring", tags };
  }
  if (
    /\b(painting|art\s+class(?:es)?|art\s+tutor|fine\s+art|drawing|sketching|watercolor|acrylic|illustrator|illustration|photoshop|graphic\s+design)\b/.test(
      lower
    )
  ) {
    addTag("art-painting");
    return { primarySkill: "Art & Painting Classes", category: "Creative & Arts", tags };
  }
  if (
    /\b(ielts|toefl|esl|efl|english\s+tutor|english\s+teacher|english\s+class|spoken\s+english|essay\s+edit|business\s+english)\b/.test(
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
    /\b(french|spanish|german|turkish|chinese|japanese|language\s+tutor|language\s+teacher|language\s+class)\b/.test(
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
    /\b(life\s+coach|career\s+coach|executive\s+coach|business\s+coach|adhd\s+coach|public\s+speaking|communication\s+skills|coaching|mentor)\b/.test(
      lower
    )
  ) {
    addTag("coaching");
    return { primarySkill: "Coaching & Mentorship", category: "Coaching & Advisory", tags };
  }
  if (
    /\b(translat\w*|copywrit|ghostwrit|content\s+writ|editor|proofread|writer|writing|research\s+methods|spss|thesis)\b/.test(
      lower
    )
  ) {
    addTag("writing");
    return { primarySkill: "Writing & Translation", category: "Writing & Translation", tags };
  }
  if (
    /\b(virtual\s+assistant|\bva\b|executive\s+assistant|admin\s+support|data\s+entry|excel)\b/.test(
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
    /\b(wordpress|shopify|webflow|web\s+design|ui\s*\/?\s*ux|frontend|backend|fullstack|react|python|coding|programming|developer|graphic\s+design|logo\s+design|video\s+edit)\b/.test(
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

  if (
    n.includes("quran") ||
    n.includes("tajweed") ||
    n.includes("hifz") ||
    n.includes("hadith") ||
    n.includes("tafseer")
  ) {
    return /\b(quran|tajweed|nazra|hifz|tafseer|hadith)\b/.test(lower);
  }
  if (n.includes("arabic")) {
    return /\b(arabic|msa|fus?ha|translat\w*)\b/.test(lower);
  }
  if (n.includes("sociology")) {
    return /\b(sociology)\b/.test(lower);
  }
  if (
    n.includes("urdu") ||
    n.includes("punjabi") ||
    n.includes("pashto") ||
    n.includes("language")
  ) {
    return /\b(urdu|punjabi|pashto|arabic|english|french|spanish|german|chinese|japanese|turkish|language)\b/.test(
      lower
    );
  }
  if (n.includes("paint") || n.includes("art") || n.includes("draw") || n.includes("photoshop")) {
    return /\b(painting|art\s+class(?:es)?|fine\s+art|drawing|sketching|watercolor|acrylic|illustrator|photoshop)\b/.test(
      lower
    );
  }
  if (n.includes("english") || n.includes("ielts") || n.includes("toefl")) {
    return /\b(english|ielts|toefl|esl|efl|essay)\b/.test(lower);
  }
  if (
    n.includes("math") ||
    n.includes("geometry") ||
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
  if (
    n.includes("coach") ||
    n.includes("mentor") ||
    n.includes("speaking") ||
    n.includes("communication")
  ) {
    return /\b(coach|coaching|mentor|mentorship|public\s+speaking|communication)\b/.test(lower);
  }
  if (
    n.includes("writ") ||
    n.includes("copywrit") ||
    n.includes("translat") ||
    n.includes("thesis") ||
    n.includes("spss") ||
    n.includes("research")
  ) {
    return /\b(writer|writing|copywriter|copywriting|editor|translator|translation|thesis|spss|research)\b/.test(
      lower
    );
  }
  if (n.includes("market") || n.includes("seo") || n.includes("social")) {
    return /\b(market\w*|seo|social\s+media|ads)\b/.test(lower);
  }
  if (
    n.includes("virtual") ||
    n === "va" ||
    n.includes("assistant") ||
    n.includes("data") ||
    n.includes("excel")
  ) {
    return /\b(virtual\s+assistant|\bva\b|assistant|admin|data\s+entry|excel)\b/.test(lower);
  }
  if (
    n.includes("web") ||
    n.includes("dev") ||
    n.includes("design") ||
    n.includes("video") ||
    n.includes("coding") ||
    n.includes("python") ||
    n.includes("freelanc")
  ) {
    return /\b(developer|development|web|frontend|backend|fullstack|ui\s*\/?\s*ux|designer|video\s+edit\w*|coding|programming|python|freelancer|freelance)\b/.test(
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
    return shuffleArray(Object.values(SKILL_QUERY_SETS).flat()).slice(0, 16);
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
export type BuyerClassification =
  | "HOT_BUYER"
  | "WARM_BUYER"
  | "POTENTIAL_BUYER"
  | "SELLER"
  | "ACADEMY"
  | "JOB_POST"
  | "IRRELEVANT";

export interface BuyerIntentResult {
  classification: BuyerClassification;
  buyer_intent: boolean;
  subject: string;
  teaching_type: string;
  delivery_preference: string;
  location: string;
  payment_intent: "CONFIRMED" | "UNKNOWN" | "NOT_MENTIONED";
  evidence: string;
  confidence: number;
  reason: string;
}

const BUYER_INTENT_SYSTEM_PROMPT = `You are the Buyer Intent Detection Engine for Opportunity Hub.
Identify genuine people looking to purchase, hire, or obtain teaching, tutoring, or freelance services.
Our target audience is BUYERS ONLY.

Return ONLY valid JSON matching:
{
  "classification": "HOT_BUYER | WARM_BUYER | POTENTIAL_BUYER | SELLER | ACADEMY | JOB_POST | IRRELEVANT",
  "buyer_intent": true,
  "subject": "",
  "teaching_type": "",
  "delivery_preference": "",
  "location": "",
  "payment_intent": "CONFIRMED | UNKNOWN | NOT_MENTIONED",
  "evidence": "",
  "confidence": 0,
  "reason": ""
}

Rules:
- HOT_BUYER: explicitly hiring a teacher/tutor/freelancer, asking for paid private lessons/services, seeking someone to teach a specific subject/child, or expressing willingness to pay.
- WARM_BUYER: asking for teacher/freelancer recommendations, searching for online/home tutoring, or where to find a tutor.
- POTENTIAL_BUYER: expressing a learning difficulty, asking for subject help, or wanting to learn a skill without yet hiring.
- Reject SELLER (teachers/tutors/coaches/freelancers promoting services), ACADEMY (institutes/schools/centers promoting admissions/courses), JOB_POST (teacher vacancies/recruitment), and IRRELEVANT (news, general discussions, spam).
- Never classify on keywords alone; read full context. Never invent contact info or buying intent.`;

export async function classifyBuyerIntentWithLLM(params: {
  title: string;
  description: string;
  url: string;
  fallbackLocation?: string;
}): Promise<BuyerIntentResult | null> {
  const geminiKey = readEnv("GEMINI_API_KEY");
  const openaiKey = readEnv("OPENAI_API_KEY");
  if (!geminiKey && !openaiKey) return null;

  const postText = `Title: ${params.title}\nBody: ${params.description}\nURL: ${params.url}\nLocation Hint: ${params.fallbackLocation || ""}`;

  try {
    if (geminiKey) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(5000),
          body: JSON.stringify({
            system_instruction: { parts: [{ text: BUYER_INTENT_SYSTEM_PROMPT }] },
            contents: [{ role: "user", parts: [{ text: postText }] }],
            generationConfig: { responseMimeType: "application/json", temperature: 0 },
          }),
        }
      );
      if (!res.ok) return null;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      return raw ? (JSON.parse(raw) as BuyerIntentResult) : null;
    }

    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openaiKey}`,
      },
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: BUYER_INTENT_SYSTEM_PROMPT },
          { role: "user", content: postText },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = data?.choices?.[0]?.message?.content || "";
    return raw ? (JSON.parse(raw) as BuyerIntentResult) : null;
  } catch {
    return null;
  }
}

function pickBuyerPhrasesForSkill(skill: string): string[] {
  const lower = skill.toLowerCase();
  if (/quran|tajweed|tafseer|hadith|hifz|islamic/.test(lower)) {
    return [...QURAN_ISLAMIC_BUYER_PHRASES, "Can anyone recommend a Quran teacher?"];
  }
  if (/english|ielts/.test(lower) && !/business\s+english/.test(lower)) {
    return [
      ...ENGLISH_BUYER_PHRASES,
      "Can someone help me learn English?",
      "I need help preparing for my IELTS exam",
    ];
  }
  if (/arabic|urdu|french|german|spanish|chinese|japanese|punjabi|pashto/.test(lower)) {
    return [...LANGUAGE_BUYER_PHRASES, "I want to learn Arabic from scratch"];
  }
  if (
    /freelance\s+writer|copywriter|content\s+writer|graphic\s+designer|logo\s+designer|brand\s+designer|web\s+developer|react\s+developer|shopify\s+developer|video\s+editor|youtube\s+video\s+editor|virtual\s+assistant|executive\s+assistant|translator|social\s+media\s+manager|seo\s+specialist/.test(
      lower
    )
  ) {
    return FREELANCER_BUYER_PHRASES;
  }
  if (
    /coding|python|web\s+dev|computer|programming|excel|graphic|photoshop|seo|marketing|video\s+edit|content\s+writ|creative\s+writ|research|spss|thesis|public\s+speaking|communication|business\s+english/.test(
      lower
    )
  ) {
    return [...TECH_DIGITAL_BUYER_PHRASES, ...FREELANCER_BUYER_PHRASES];
  }
  return [...GENERAL_TUTOR_BUYER_PHRASES, ...CONVERSATIONAL_BUYER_PHRASES];
}

async function qualifyAndBuildDemandLead(params: {
  title: string;
  description: string;
  sourceUrl: string;
  contactUrl: string;
  contactEmail: string;
  contactName: string;
  sourceName: string;
  platformName: string;
  publishedIso: string;
  nowIso: string;
  fallbackCountry: string;
  targetCountry: string;
  targetNiche: string;
  skillHint: string;
  extraTags?: string[];
}): Promise<NormalizedLead | null> {
  const {
    title,
    description,
    sourceUrl,
    contactUrl,
    contactEmail,
    contactName,
    sourceName,
    platformName,
    publishedIso,
    nowIso,
    fallbackCountry,
    targetCountry,
    targetNiche,
    skillHint,
    extraTags = [],
  } = params;

  if (!isValid72hBuyerWithContact(title, description, sourceUrl)) return null;

  const inferredCountry = inferCountryFromText(`${title} ${description} ${sourceUrl}`, fallbackCountry);
  if (!matchesCountryFilter(inferredCountry, targetCountry)) return null;
  if (!matchesNicheFilter(`${title} ${description} ${skillHint}`, targetNiche)) return null;

  const buyerScore = scoreBuyerLead({
    title,
    description,
    url: sourceUrl,
    publishedIso,
    inferredCountry,
  });
  if (buyerScore.rejected) return null;

  const aiIntent = await classifyBuyerIntentWithLLM({
    title,
    description,
    url: sourceUrl,
    fallbackLocation: inferredCountry,
  });

  if (aiIntent) {
    const allowedTiers = new Set<BuyerClassification>([
      "HOT_BUYER",
      "WARM_BUYER",
      "POTENTIAL_BUYER",
    ]);
    if (!aiIntent.buyer_intent || !allowedTiers.has(aiIntent.classification)) {
      return null;
    }
  }

  const finalTier = aiIntent?.classification || buyerScore.tier;
  const skillInfo = inferSkillDetails(`${title} ${description} ${skillHint}`);
  const finalSkill =
    aiIntent?.subject && aiIntent.subject.trim()
      ? aiIntent.subject.trim().slice(0, 100)
      : skillInfo.primarySkill;

  const evidenceNote = aiIntent?.evidence
    ? ` | Evidence: ${aiIntent.evidence.slice(0, 120)}`
    : buyerScore.signals.length > 0
    ? ` | Signals: ${buyerScore.signals.slice(0, 4).join(", ")}`
    : "";

  return {
    title: title.slice(0, 220),
    description:
      `${description || title} — [${finalTier} · Score ${buyerScore.score}/100${evidenceNote}] — Source: ${sourceUrl}`.slice(
        0,
        700
      ),
    lead_type: "Demand",
    country: inferredCountry,
    location: inferredCountry,
    source: sourceName,
    platform: platformName,
    source_url: sourceUrl,
    contact_url: contactUrl || sourceUrl,
    contact_email: contactEmail,
    contact_name: contactName.slice(0, 100),
    name: contactName.slice(0, 100),
    skill: finalSkill,
    skill_needed: finalSkill,
    category: skillInfo.category,
    niche: finalSkill,
    tags: [
      ...skillInfo.tags,
      inferredCountry.toLowerCase().replace(/\s+/g, "-"),
      "demand",
      "individual-post",
      "72h-fresh",
      finalTier.toLowerCase(),
      `score-${buyerScore.score}`,
      buyerScore.paymentSupported ? "payment-supported" : "payment-unconfirmed",
      ...extraTags,
    ],
    status: "new",
    published_at: publishedIso,
    created_at: nowIso,
  };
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

  const buyerQueries = shuffleArray([
    "need a tutor",
    "looking for a tutor",
    "Does anyone know a good tutor",
    "Can anyone recommend a private teacher",
    "Can anyone recommend a Quran teacher",
    "I need someone to teach my child",
    "I am willing to pay for private tutoring",
    "looking for someone who can teach online",
    "need Quran teacher",
    "looking for Tajweed tutor",
    "need English tutor",
    "looking for Arabic tutor",
    "want to learn Arabic from scratch",
    "I need help preparing for my IELTS exam",
    "looking for Python tutor",
    "need coding teacher",
    "need graphic design tutor",
    "need thesis guidance",
    "looking for a freelance writer",
    "looking for a video editor",
    "looking for a virtual assistant",
    ...params.skills.slice(0, 3).map((s) => `need ${s}`),
  ]).slice(0, 6);

  for (const q of buyerQueries) {
    if (leads.length >= params.maxTarget) break;

    const url = new URL("https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts");
    url.searchParams.set("q", q);
    url.searchParams.set("sort", "latest");
    url.searchParams.set("limit", "100");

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
      const candidate = await qualifyAndBuildDemandLead({
        title,
        description: text,
        sourceUrl: postUrl,
        contactUrl: extractExternalContactLink(text, postUrl),
        contactEmail: extractDirectEmail(text),
        contactName: displayName,
        sourceName: "Bluesky Posts (72h)",
        platformName: "bsky.app",
        publishedIso,
        nowIso,
        fallbackCountry: "Global / Remote",
        targetCountry: params.targetCountry,
        targetNiche: params.targetNiche,
        skillHint: q,
        extraTags: [
          "bluesky-post",
          extractContactPhoneOrHandle(text) ? "direct-handle" : "direct-dm",
        ],
      });

      if (candidate) {
        seenUrls.add(postUrl.toLowerCase());
        leads.push(candidate);
      }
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
    24
  );

  const countries = resolveCountries(targetCountry);
  const skills = resolveSkills(targetNiche);

  const bskyDemand = await fetchBlueskyIndividualDemand({
    targetCountry,
    targetNiche,
    skills,
    maxTarget: Math.min(100, maxTarget),
    warnings,
  });

  const leads: NormalizedLead[] = [...bskyDemand];
  const seenUrls = new Set<string>(leads.map((l) => l.source_url.toLowerCase()));
  const nowIso = new Date().toISOString();
  let queriesExecuted = 0;
  let rawHitsCount = bskyDemand.length;

  if (!SEARLO_API_KEY) {
    warnings.push("SEARLO_API_KEY missing; web search Demand skipped (Bluesky still ran).");
    return { leads: leads.slice(0, maxTarget), queriesExecuted: 0, rawHitsCount };
  }

  const queryTasks: Array<{
    q: string;
    country: CountryTarget;
    skill: string;
    phrase: string;
  }> = [];

  for (const c of countries) {
    for (const skill of skills) {
      const phrasePool = pickBuyerPhrasesForSkill(skill);
      const selectedPhrase = phrasePool[Math.floor(Math.random() * phrasePool.length)];
      queryTasks.push({
        country: c,
        skill,
        phrase: selectedPhrase,
        q: `"${selectedPhrase}" "${skill}" ${c.queryTerm}`,
      });
    }
  }

  for (const rq of shuffleArray(REDDIT_DEMAND_QUERIES).slice(0, 6)) {
    queryTasks.push({
      country: countries[0] || SUPPORTED_COUNTRIES.US,
      skill: "tutoring",
      phrase: rq,
      q: rq,
    });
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
          searchUrl.searchParams.set("dateRestrict", "d7");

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
            warnings.push(
              `Searlo HTTP ${res.status} [${task.country.label} / ${task.skill}]: ${rawText.slice(0, 120)}`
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
            warnings.push(`Searlo invalid JSON [${task.skill}]: ${rawText.slice(0, 120)}`);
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

            const externalContactUrl = extractExternalContactLink(`${title} ${desc}`, link);
            if (isFacebookUrl(externalContactUrl) || /tiktok\.com/i.test(externalContactUrl)) {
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
              contactUrl: externalContactUrl || link,
              contactEmail: extractDirectEmail(`${title} ${desc}`),
              contactName: hostname,
              sourceName: `Searlo (${hostname})`,
              platformName: hostname,
              publishedIso,
              nowIso,
              fallbackCountry: task.country.label,
              targetCountry,
              targetNiche,
              skillHint: `${task.skill} ${task.phrase}`,
            });

            if (candidate) {
              seenUrls.add(link.toLowerCase());
              leads.push(candidate);
            }
          }
        } catch (err: unknown) {
          warnings.push(
            `Searlo query failed [${task.country.label} / ${task.skill}]: ${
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
  const MAX_SUPPLY_RUNTIME_MS = 12_000;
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
      { headers, signal: AbortSignal.timeout(5000) },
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
      { headers, signal: AbortSignal.timeout(5000) },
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
      { headers, signal: AbortSignal.timeout(5000) },
      "Arbeitnow",
      warnings
    )) as Record<string, unknown> | null;
    const jobs: Array<Record<string, unknown>> = Array.isArray(data?.data)
      ? shuffleArray(data.data as Array<Record<string, unknown>>)
      : [];
    for (const job of jobs) {
      if (Date.now() - startedAt > MAX_SUPPLY_RUNTIME_MS) break;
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
        { headers, signal: AbortSignal.timeout(4500) },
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
      { headers, signal: AbortSignal.timeout(5000) },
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
  const MAX_SAAS_RUNTIME_MS = 12_000;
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
          signal: AbortSignal.timeout(4000),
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
          id: generateUuid(),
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
