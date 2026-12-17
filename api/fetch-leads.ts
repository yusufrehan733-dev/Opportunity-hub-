import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { VercelRequest, VercelResponse } from "@vercel/node";

export type LeadType = "Demand" | "Supply" | "SaaS";

export interface NormalizedLead {
  id?: string;
  title: string;
  description: string;
  lead_type: LeadType;
  country: string;
  location: string;
  source: string;
  platform: string;
  source_url: string;
  contact_url: string;
  contact_email?: string | null;
  contact_name?: string | null;
  name?: string | null;
  skill: string;
  skill_needed: string;
  category: string;
  niche: string;
  tags: string[];
  status: string;
  published_at: string;
  created_at: string;
}

export interface CountryTarget {
  code: string;
  label: string;
  gl: string;
  queryTerm: string;
  aliases: string[];
}

export const MAX_DEMAND_LEADS = 120;
export const MAX_SUPPLY_LEADS = 120;
export const MAX_SAAS_LEADS = 100;
export const MAX_DEMAND_QUERIES = 22;
export const MAX_DEMAND_AGE_HOURS = 72;

export const SEARLO_API_KEY = (process.env.SEARLO_API_KEY || "").trim();
export const SEARLO_SEARCH_URL = (
  process.env.SEARLO_SEARCH_URL || "https://api.searlo.tech/api/v1/search"
).trim();
export const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || "").trim();
export const OPENAI_API_KEY = (process.env.OPENAI_API_KEY || "").trim();

export const SUPPORTED_COUNTRIES: Record<string, CountryTarget> = {
  US: {
    code: "US",
    label: "United States",
    gl: "us",
    queryTerm: '(USA OR "United States" OR "New York" OR California OR Texas)',
    aliases: ["us", "usa", "united states", "america", "new york", "california", "texas", "florida"],
  },
  UK: {
    code: "UK",
    label: "United Kingdom",
    gl: "uk",
    queryTerm: '(UK OR "United Kingdom" OR London OR Manchester OR Birmingham)',
    aliases: ["uk", "united kingdom", "britain", "england", "london", "manchester", "birmingham"],
  },
  CA: {
    code: "CA",
    label: "Canada",
    gl: "ca",
    queryTerm: "(Canada OR Toronto OR Vancouver OR Mississauga OR Calgary)",
    aliases: ["ca", "canada", "toronto", "vancouver", "mississauga", "calgary", "ontario"],
  },
  UAE: {
    code: "UAE",
    label: "UAE",
    gl: "ae",
    queryTerm: '(UAE OR Dubai OR "Abu Dhabi" OR Sharjah)',
    aliases: ["uae", "united arab emirates", "dubai", "abu dhabi", "sharjah", "ajman"],
  },
  SA: {
    code: "SA",
    label: "Saudi Arabia",
    gl: "sa",
    queryTerm: '("Saudi Arabia" OR KSA OR Riyadh OR Jeddah OR Dammam)',
    aliases: ["sa", "ksa", "saudi", "saudi arabia", "riyadh", "jeddah", "dammam", "makkah", "madinah"],
  },
  QA: {
    code: "QA",
    label: "Qatar",
    gl: "qa",
    queryTerm: "(Qatar OR Doha)",
    aliases: ["qa", "qatar", "doha"],
  },
  KW: {
    code: "KW",
    label: "Kuwait",
    gl: "kw",
    queryTerm: '(Kuwait OR "Kuwait City")',
    aliases: ["kw", "kuwait"],
  },
  AU: {
    code: "AU",
    label: "Australia",
    gl: "au",
    queryTerm: "(Australia OR Sydney OR Melbourne OR Brisbane)",
    aliases: ["au", "australia", "sydney", "melbourne", "brisbane", "perth"],
  },
};

export const SKILL_QUERY_SETS: Record<string, string[]> = {
  arabic: [
    "Arabic teacher",
    "Arabic tutor",
    "Arabic speaking class",
    "Arabic language classes",
    "Arabic writing",
    "Arabic translation",
  ],
  quran: ["Quran teacher", "Tajweed tutor", "Tafseer teacher", "Hadith teacher", "Hifz teacher"],
  sciences: [
    "Physics tutor",
    "Physics teacher",
    "Chemistry tutor",
    "Chemistry teacher",
    "Biology tutor",
    "Biology teacher",
  ],
  math: ["Math tutor", "Mathematics teacher", "Calculus tutor", "Algebra tutor", "Geometry tutor"],
  english: ["English tutor", "IELTS tutor", "English teacher", "Essay editing", "Business English"],
  humanities: [
    "World history tutor",
    "History teacher",
    "Geography tutor",
    "Geography teacher",
    "Sociology tutor",
  ],
  social_sciences: [
    "Psychology tutor",
    "Psychology teacher",
    "Anthropology tutor",
    "Anthropology teacher",
  ],
  sharia_law: [
    "Sharia teacher",
    "Sharia tutor",
    "Islamic law tutor",
    "Law tutor",
    "Law teacher",
    "Legal studies tutor",
  ],
  languages: ["Urdu tutor", "French tutor", "Spanish tutor", "German tutor", "Turkish tutor"],
  creative_tech: [
    "Python tutor",
    "Coding teacher",
    "Web developer",
    "Graphic designer",
    "Video editor",
  ],
  writing_va: [
    "Freelance writer",
    "Copywriter",
    "Content writer",
    "Virtual assistant",
    "Translator",
  ],
};

const SUBJECT_SPECIFIC_BUYER_PHRASES: Record<string, string[]> = {
  arabic: [
    "looking for an Arabic teacher",
    "need an Arabic tutor",
    "want to learn Arabic online",
    "looking for Arabic classes",
    "can anyone recommend an Arabic teacher",
    "need an Arabic tutor for my child",
  ],
  quran: [
    "looking for a Quran teacher",
    "need a Tajweed tutor",
    "looking for an online Quran tutor",
    "need a Hifz teacher for my kid",
  ],
  physics: [
    "looking for a physics tutor",
    "need a physics teacher",
    "need help with physics",
    "can anyone recommend a physics tutor",
  ],
  chemistry: [
    "looking for a chemistry tutor",
    "need a chemistry teacher",
    "need help with organic chemistry",
    "can anyone recommend a chemistry tutor",
  ],
  biology: [
    "looking for a biology tutor",
    "need a biology teacher",
    "need help with biology",
    "can anyone recommend a biology tutor",
  ],
  history: [
    "looking for a world history tutor",
    "need a history tutor",
    "looking for a history teacher",
    "need help with world history",
  ],
  geography: [
    "looking for a geography tutor",
    "need a geography teacher",
    "need help with geography",
  ],
  psychology: [
    "looking for a psychology tutor",
    "need a psychology teacher",
    "need help with psychology",
    "can anyone recommend a psychology tutor",
  ],
  anthropology: [
    "looking for an anthropology tutor",
    "need an anthropology teacher",
    "need help with anthropology",
  ],
  sharia: [
    "looking for a Sharia teacher",
    "need a Sharia tutor",
    "looking for an Islamic law tutor",
    "need a fiqh teacher online",
  ],
  law: [
    "looking for a law tutor",
    "need a law teacher",
    "need a legal studies tutor",
    "looking for help with law exams",
  ],
  math: [
    "looking for a math tutor",
    "need a math teacher",
    "looking for a calculus tutor",
    "need an algebra tutor",
  ],
  english: [
    "looking for an English tutor",
    "need an IELTS tutor",
    "looking for an English teacher",
    "need help with essay editing",
  ],
  freelance: [
    "looking to hire a",
    "need a freelance",
    "hiring a freelance",
    "anyone recommend a good",
  ],
};

const REDDIT_DEMAND_QUERIES: string[] = [
  `site:reddit.com ("looking for" OR "need") ("Arabic teacher" OR "Arabic tutor")`,
  `site:reddit.com ("looking for" OR "need") ("physics tutor" OR "chemistry tutor" OR "biology tutor")`,
  `site:reddit.com ("looking for" OR "need") ("history tutor" OR "geography tutor")`,
  `site:reddit.com ("looking for" OR "need") ("psychology tutor" OR "anthropology tutor")`,
  `site:reddit.com ("looking for" OR "need") ("Sharia teacher" OR "Islamic law tutor" OR "law tutor")`,
  `site:reddit.com ("looking for" OR "need") ("Quran teacher" OR "Tajweed tutor")`,
  `site:reddit.com ("looking to hire" OR "need a") ("freelance writer" OR "copywriter" OR "virtual assistant")`,
  `site:reddit.com ("looking to hire" OR "need a") ("graphic designer" OR "video editor" OR "web developer")`,
];
export const BLOCKED_DOMAINS_OR_HOSTS = [
  "facebook.com",
  "fb.com",
  "fb.watch",
  "m.facebook.com",
  "tiktok.com",
  "vm.tiktok.com",
  "instagram.com",
  "linkedin.com",
  "indeed.com",
  "glassdoor.com",
  "monster.com",
  "ziprecruiter.com",
  "simplyhired.com",
  "upwork.com",
  "fiverr.com",
  "freelancer.com",
  "peopleperhour.com",
  "bark.com",
  "thumbtack.com",
  "wyzant.com",
  "preply.com",
  "italki.com",
  "superprof.com",
  "superprof.co.uk",
  "teacheron.com",
  "urbanpro.com",
  "coursehero.com",
  "chegg.com",
  "bartleby.com",
  "studypool.com",
  "brainly.com",
  "quizlet.com",
  "scribd.com",
  "slideshare.net",
  "amazon.com",
  "ebay.com",
  "walmart.com",
  "craigslist.org",
  "kijiji.ca",
  "gumtree.com",
  "dubizzle.com",
  "olx.com",
  "youtube.com",
  "youtu.be",
  "pinterest.com",
  "medium.com",
];

const EXCLUDED_SOUTH_ASIA_REGEX =
  /\b(pakistan|india|bangladesh|sri\s*lanka|nepal|lahore|karachi|islamabad|rawalpindi|multan|faisalabad|mumbai|delhi|new\s*delhi|bangalore|bengaluru|hyderabad|chennai|kolkata|pune|dhaka|chittagong|colombo|kathmandu|pkr|inr|bdt)\b/i;

const SELLER_PROMO_REGEX =
  /\b(i\s+am\s+a\s+(teacher|tutor|writer|designer|developer|editor|marketer|va)|i\s+teach|offering\s+(online\s+)?(classes|lessons|tutoring|services)|book\s+a\s+(trial|lesson|session)|my\s+rates|per\s+hour\s+rate|dm\s+me\s+for\s+(lessons|classes|rates|services)|available\s+for\s+(hire|work|tutoring)|certified\s+(tutor|teacher)|experienced\s+(tutor|teacher))\b/i;

const ACADEMY_SCHOOL_REGEX =
  /\b(academy|institute|university|college|school\s+of|admissions?\s+open|enroll\s+now|tuition\s+center|learning\s+center|coaching\s+center|syllabus|curriculum\s+guide|course\s+catalog|register\s+today)\b/i;

const JOB_POST_REGEX =
  /\b(job\s+opening|now\s+hiring|we\s+are\s+hiring|send\s+(your\s+)?(cv|resume)|apply\s+now|vacancy|vacancies|full[\s-]?time\s+(role|position)|part[\s-]?time\s+(role|position)|salary\s+range|benefits\s+package|equal\s+opportunity\s+employer)\b/i;

const UNPAID_LOW_VALUE_REGEX =
  /\b(unpaid|volunteer|volunteering|pro\s+bono|free\s+lesson|free\s+class|free\s+tutor|exposure\s+only|rev[\s-]?share|revenue\s+share)\b/i;

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function resolveCountries(targetCountry?: string): CountryTarget[] {
  const raw = (targetCountry || "ALL").trim().toUpperCase();
  if (!raw || raw === "ALL" || raw === "ANY" || raw === "GLOBAL") {
    return Object.values(SUPPORTED_COUNTRIES);
  }
  if (SUPPORTED_COUNTRIES[raw]) {
    return [SUPPORTED_COUNTRIES[raw]];
  }
  const matched = Object.values(SUPPORTED_COUNTRIES).find(
    (c) =>
      c.label.toLowerCase() === raw.toLowerCase() ||
      c.aliases.some((a) => a.toLowerCase() === raw.toLowerCase())
  );
  return matched ? [matched] : Object.values(SUPPORTED_COUNTRIES);
}

export function resolveSkills(targetNiche?: string): string[] {
  const raw = (targetNiche || "ALL").trim().toLowerCase();
  if (!raw || raw === "all" || raw === "any") {
    return Object.values(SKILL_QUERY_SETS).flat();
  }
  if (SKILL_QUERY_SETS[raw]) {
    return SKILL_QUERY_SETS[raw];
  }
  const matchedKey = Object.keys(SKILL_QUERY_SETS).find((k) => k.includes(raw) || raw.includes(k));
  if (matchedKey) {
    return SKILL_QUERY_SETS[matchedKey];
  }
  return [targetNiche.trim()];
}

export function pickBuyerPhrasesForSkill(skill: string): string[] {
  const lower = (skill || "").toLowerCase();

  if (/\barabic\b/.test(lower)) return SUBJECT_SPECIFIC_BUYER_PHRASES.arabic;
  if (/\b(quran|tajweed|tafseer|hadith|hifz)\b/.test(lower))
    return SUBJECT_SPECIFIC_BUYER_PHRASES.quran;
  if (/\bphysics\b/.test(lower)) return SUBJECT_SPECIFIC_BUYER_PHRASES.physics;
  if (/\bchemistry\b/.test(lower)) return SUBJECT_SPECIFIC_BUYER_PHRASES.chemistry;
  if (/\bbiology\b/.test(lower)) return SUBJECT_SPECIFIC_BUYER_PHRASES.biology;
  if (/\bhistory\b/.test(lower)) return SUBJECT_SPECIFIC_BUYER_PHRASES.history;
  if (/\bgeography\b/.test(lower)) return SUBJECT_SPECIFIC_BUYER_PHRASES.geography;
  if (/\bpsychology\b/.test(lower)) return SUBJECT_SPECIFIC_BUYER_PHRASES.psychology;
  if (/\banthropology\b/.test(lower)) return SUBJECT_SPECIFIC_BUYER_PHRASES.anthropology;
  if (/\b(sharia|shariah|fiqh|islamic\s+law)\b/.test(lower))
    return SUBJECT_SPECIFIC_BUYER_PHRASES.sharia;
  if (/\b(law|legal)\b/.test(lower)) return SUBJECT_SPECIFIC_BUYER_PHRASES.law;
  if (/\b(math|calculus|algebra|geometry)\b/.test(lower))
    return SUBJECT_SPECIFIC_BUYER_PHRASES.math;
  if (/\b(english|ielts|essay)\b/.test(lower))
    return SUBJECT_SPECIFIC_BUYER_PHRASES.english;

  return SUBJECT_SPECIFIC_BUYER_PHRASES.freelance;
}

export function isWithin72Hours(isoDateStr?: string): boolean {
  if (!isoDateStr) return true;
  const parsed = new Date(isoDateStr);
  if (Number.isNaN(parsed.getTime())) return true;
  const ageHours = (Date.now() - parsed.getTime()) / (1000 * 60 * 60);
  return ageHours <= MAX_DEMAND_AGE_HOURS;
}

export function inferCountryFromText(text: string, fallback: string = "Global / Remote"): string {
  const lower = (text || "").toLowerCase();

  for (const c of Object.values(SUPPORTED_COUNTRIES)) {
    if (
      c.aliases.some((alias) => {
        const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return new RegExp(`\\b${escaped}\\b`, "i").test(lower);
      })
    ) {
      return c.label;
    }
  }

  if (/\+971\b/.test(lower)) return "UAE";
  if (/\+966\b/.test(lower)) return "Saudi Arabia";
  if (/\+974\b/.test(lower)) return "Qatar";
  if (/\+965\b/.test(lower)) return "Kuwait";
  if (/\+44\b/.test(lower)) return "United Kingdom";
  if (/\+61\b/.test(lower)) return "Australia";
  if (/\+1\b/.test(lower)) return "United States";

  return fallback;
}

export function matchesCountryFilter(leadCountry: string, targetCountry: string): boolean {
  const filter = (targetCountry || "ALL").trim();
  if (!filter || filter.toUpperCase() === "ALL" || filter.toUpperCase() === "ANY") {
    return true;
  }
  const resolved = resolveCountries(filter)[0];
  const expectedLabel = resolved ? resolved.label.toLowerCase() : filter.toLowerCase();
  const actual = (leadCountry || "").trim().toLowerCase();

  if (!actual) return true;
  if (actual === expectedLabel) return true;
  if (actual.includes(expectedLabel) || expectedLabel.includes(actual)) return true;

  return false;
}

export function isFacebookUrl(urlStr: string): boolean {
  const raw = (urlStr || "").trim().toLowerCase();
  if (!raw) return false;
  return (
    raw.includes("facebook.com") ||
    raw.includes("fb.com") ||
    raw.includes("fb.watch") ||
    raw.includes("m.facebook.com")
  );
}

export function isBlockedHost(urlStr: string): boolean {
  const raw = (urlStr || "").trim();
  if (!raw) return true;
  try {
    const parsed = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    return BLOCKED_DOMAINS_OR_HOSTS.some(
      (blocked) => host === blocked || host.endsWith(`.${blocked}`)
    );
  } catch {
    return true;
  }
}

export function isOpenableHttpsUrl(urlStr: string): boolean {
  const raw = (urlStr || "").trim();
  if (!raw) return false;
  try {
    const parsed = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    if (!parsed.hostname || !parsed.hostname.includes(".")) return false;
    return !isBlockedHost(parsed.toString());
  } catch {
    return false;
  }
}

export function unwrapDestinationUrl(rawUrl: string): string {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    const redirectKeys = ["url", "u", "q", "target", "dest", "redirect", "link"];
    for (const key of redirectKeys) {
      const candidate = parsed.searchParams.get(key);
      if (candidate && /^https?:\/\//i.test(candidate)) {
        return candidate.trim();
      }
    }
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

export function cleanHtmlText(input: string): string {
  return (input || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractDirectEmail(text: string): string | null {
  const match = (text || "").match(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
  );
  if (!match) return null;
  const email = match[0].toLowerCase();
  if (
    email.includes("example.com") ||
    email.includes("noreply") ||
    email.includes("no-reply") ||
    email.includes("sentry.io")
  ) {
    return null;
  }
  return email;
}

export function extractExternalContactLink(text: string, fallbackUrl: string): string {
  const urlMatches = (text || "").match(/https?:\/\/[^\s<>)"']+/gi) || [];
  for (const raw of urlMatches) {
    const cleaned = raw.replace(/[.,;!?]+$/, "");
    if (isOpenableHttpsUrl(cleaned)) {
      return cleaned;
    }
  }
  return fallbackUrl;
}

export function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getSupabaseClient(): SupabaseClient | null {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ""
  ).trim();
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ""
  ).trim();

  if (!url || !key) return null;

  try {
    return createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  } catch {
    return null;
  }
}

export function inferSkillDetails(text: string): {
  primarySkill: string;
  category: string;
  tags: string[];
} {
  const lower = (text || "").toLowerCase();

  if (/\b(quran|tajweed|tafseer|tafsir|hadith|hifz|qari|islamic\s+studies)\b/.test(lower)) {
    return { primarySkill: "Quran / Tajweed", category: "Islamic Studies", tags: ["quran", "tajweed", "islamic"] };
  }
  if (/\b(sharia|shariah|fiqh|islamic\s+law|usul\s+al-fiqh)\b/.test(lower)) {
    return { primarySkill: "Sharia / Islamic Law", category: "Law & Sharia", tags: ["sharia", "islamic-law", "law"] };
  }
  if (/\b(arabic\s+(teacher|tutor|class|lesson|speaking|writing|translation|language)|learn\s+arabic|arabic)\b/.test(lower)) {
    return { primarySkill: "Arabic Teacher", category: "Languages", tags: ["arabic", "language", "arabic-teacher"] };
  }
  if (/\b(physics)\b/.test(lower)) {
    return { primarySkill: "Physics", category: "Sciences", tags: ["physics", "science", "stem"] };
  }
  if (/\b(chemistry|organic\s+chemistry|biochem)\b/.test(lower)) {
    return { primarySkill: "Chemistry", category: "Sciences", tags: ["chemistry", "science", "stem"] };
  }
  if (/\b(biology|bio\s+tutor|anatomy|genetics|microbiology)\b/.test(lower)) {
    return { primarySkill: "Biology", category: "Sciences", tags: ["biology", "science", "stem"] };
  }
  if (/\b(world\s+history|history\s+(tutor|teacher|lesson|class)|ancient\s+history|modern\s+history)\b/.test(lower)) {
    return { primarySkill: "World History", category: "Humanities", tags: ["history", "world-history", "humanities"] };
  }
  if (/\b(geography|geograph\w*\s+(tutor|teacher|class))\b/.test(lower)) {
    return { primarySkill: "Geography", category: "Humanities", tags: ["geography", "humanities"] };
  }
  if (/\b(psychology|psych\s+(tutor|teacher)|cognitive|counseling)\b/.test(lower)) {
    return { primarySkill: "Psychology", category: "Social Sciences", tags: ["psychology", "social-science"] };
  }
  if (/\b(anthropology|ethnography|cultural\s+anthropology)\b/.test(lower)) {
    return { primarySkill: "Anthropology", category: "Social Sciences", tags: ["anthropology", "social-science"] };
  }
  if (/\b(law\s+(tutor|teacher|student|exam|essay)|legal\s+studies|jurisprudence|llb|lsat|bar\s+exam)\b/.test(lower)) {
    return { primarySkill: "Law / Legal Studies", category: "Law & Sharia", tags: ["law", "legal-studies", "sharia-law"] };
  }
  if (/\b(math|mathematics|calculus|algebra|geometry|trigonometry|statistics)\b/.test(lower)) {
    return { primarySkill: "Mathematics", category: "STEM", tags: ["math", "stem"] };
  }
  if (/\b(ielts|toefl|english\s+(tutor|teacher|speaking|writing)|business\s+english|essay\s+edit)\b/.test(lower)) {
    return { primarySkill: "English / IELTS", category: "Languages", tags: ["english", "ielts", "language"] };
  }
  if (/\b(sociology|social\s+studies)\b/.test(lower)) {
    return { primarySkill: "Sociology", category: "Social Sciences", tags: ["sociology", "humanities"] };
  }
  if (/\b(urdu|french|spanish|german|turkish|chinese|japanese|punjabi|pashto)\b/.test(lower)) {
    return { primarySkill: "World Languages", category: "Languages", tags: ["language", "tutoring"] };
  }
  if (/\b(python|coding|programming|react|shopify|web\s+dev|developer|software|javascript|typescript)\b/.test(lower)) {
    return { primarySkill: "Coding / Web Development", category: "Tech & Dev", tags: ["coding", "developer", "tech"] };
  }
  if (/\b(graphic\s+design|logo\s+design|brand\s+design|photoshop|illustrator|video\s+edit|youtube\s+edit)\b/.test(lower)) {
    return { primarySkill: "Design / Video Editing", category: "Creative", tags: ["design", "video-editing", "creative"] };
  }
  if (/\b(freelance\s+writ|copywrit|content\s+writ|ghostwrit|translator|translation|proofread|editor)\b/.test(lower)) {
    return { primarySkill: "Writing / Translation", category: "Freelance", tags: ["writing", "translation", "freelance"] };
  }
  if (/\b(virtual\s+assistant|executive\s+assistant|\bva\b|social\s+media\s+manager|seo\s+specialist|marketing)\b/.test(lower)) {
    return { primarySkill: "VA / Digital Marketing", category: "Business & Ops", tags: ["virtual-assistant", "marketing", "freelance"] };
  }
  if (/\b(spss|thesis|research\s+paper|dissertation|data\s+analysis)\b/.test(lower)) {
    return { primarySkill: "Research / Thesis Help", category: "Academic", tags: ["research", "thesis", "academic"] };
  }

  return { primarySkill: "Tutoring / Freelance", category: "General", tags: ["general", "remote"] };
}

export function matchesNicheFilter(text: string, targetNiche: string): boolean {
  const niche = (targetNiche || "ALL").trim().toLowerCase();
  if (!niche || niche === "all" || niche === "any") return true;

  const lower = (text || "").toLowerCase();

  const aliasGroups: Record<string, RegExp> = {
    arabic: /\b(arabic|tajweed|quran|nahw|sarf|fusha)\b/i,
    quran: /\b(quran|tajweed|tafseer|tafsir|hadith|hifz|qari)\b/i,
    science: /\b(physics|chemistry|biology|biochem|stem|science)\b/i,
    sciences: /\b(physics|chemistry|biology|biochem|stem|science)\b/i,
    physics: /\b(physics|mechanics|electromagnetism|quantum|ap\s+physics)\b/i,
    chemistry: /\b(chemistry|organic\s+chem|inorganic|biochem|ap\s+chem)\b/i,
    biology: /\b(biology|bio\b|anatomy|genetics|microbiology|ap\s+bio)\b/i,
    history: /\b(world\s+history|history|historical|ancient\s+history|modern\s+history)\b/i,
    "world history": /\b(world\s+history|history|historical|ancient|modern\s+history)\b/i,
    geography: /\b(geography|geographic|cartography|human\s+geography|physical\s+geography)\b/i,
    psychology: /\b(psychology|psych\b|cognitive|behavioral|counseling)\b/i,
    anthropology: /\b(anthropology|ethnography|archaeology|cultural\s+studies)\b/i,
    sharia: /\b(sharia|shariah|fiqh|islamic\s+law|usul\s+al-fiqh|hadith|tafseer)\b/i,
    law: /\b(law|legal|sharia|shariah|fiqh|jurisprudence|llb|lsat|bar\s+exam)\b/i,
    "sharia and law": /\b(sharia|shariah|fiqh|law|legal|jurisprudence|islamic\s+law|llb|lsat)\b/i,
    math: /\b(math|mathematics|calculus|algebra|geometry|trigonometry|stats)\b/i,
    english: /\b(english|ielts|toefl|essay|grammar|speaking)\b/i,
    writing: /\b(writer|writing|copywriter|content|ghostwriter|editor|proofread|translator)\b/i,
    design: /\b(designer|design|logo|brand|photoshop|illustrator|video\s+editor)\b/i,
    dev: /\b(developer|coding|programming|python|react|shopify|web\s+dev|software)\b/i,
    va: /\b(virtual\s+assistant|executive\s+assistant|\bva\b|admin|social\s+media|seo)\b/i,
  };

  if (aliasGroups[niche]) {
    return aliasGroups[niche].test(lower);
  }

  return lower.includes(niche);
}

export function scoreBuyerIntent(combinedText: string): number {
  const lower = (combinedText || "").toLowerCase();
  let score = 0;

  if (
    /\b(looking\s+for|need\s+(a|an|some)|seeking|want\s+to\s+(hire|find|learn)|hiring|anyone\s+recommend|recommendations?\s+for)\b/.test(
      lower
    )
  ) {
    score += 35;
  }
  if (
    /\b(tutor|teacher|instructor|coach|writer|copywriter|editor|designer|developer|assistant|translator)\b/.test(
      lower
    )
  ) {
    score += 20;
  }
  if (
    /\b(my\s+(son|daughter|child|kid|kids)|for\s+myself|i\s+am\s+looking|we\s+need|our\s+team|need\s+help\s+with)\b/.test(
      lower
    )
  ) {
    score += 20;
  }
  if (/\b(online|remote|zoom|skype|google\s+meet|1[\s-]?on[\s-]?1|one[\s-]?on[\s-]?one|private)\b/.test(lower)) {
    score += 15;
  }
  if (/\b(budget|pay|paid|rate|hourly|monthly|asap|urgent|this\s+week|starting\s+soon)\b/.test(lower)) {
    score += 10;
  }

  return Math.min(score, 100);
}
export async function qualifyAndBuildDemandLead(params: {
  title: string;
  description: string;
  sourceUrl: string;
  contactUrl: string;
  contactEmail?: string | null;
  contactName?: string | null;
  sourceName: string;
  platformName: string;
  publishedIso: string;
  nowIso: string;
  fallbackCountry?: string;
  targetCountry?: string;
  targetNiche?: string;
  skillHint?: string;
}): Promise<NormalizedLead | null> {
  const combinedText = `${params.title} ${params.description} ${params.skillHint || ""}`.trim();
  const bodyText = `${params.title} ${params.description}`.trim();

  if (!bodyText || bodyText.length < 18) return null;
  if (!isWithin72Hours(params.publishedIso)) return null;

  if (
    isFacebookUrl(params.sourceUrl) ||
    isFacebookUrl(params.contactUrl) ||
    /tiktok\.com/i.test(params.sourceUrl) ||
    /tiktok\.com/i.test(params.contactUrl)
  ) {
    return null;
  }

  if (
    EXCLUDED_SOUTH_ASIA_REGEX.test(bodyText) ||
    SELLER_PROMO_REGEX.test(bodyText) ||
    ACADEMY_SCHOOL_REGEX.test(bodyText) ||
    JOB_POST_REGEX.test(bodyText) ||
    UNPAID_LOW_VALUE_REGEX.test(bodyText)
  ) {
    return null;
  }

  if (params.targetNiche && !matchesNicheFilter(combinedText, params.targetNiche)) {
    return null;
  }

  const buyerScore = scoreBuyerIntent(bodyText);
  if (buyerScore < 35) return null;

  const detectedCountry = inferCountryFromText(
    bodyText,
    params.fallbackCountry || "Global / Remote"
  );

  if (params.targetCountry && !matchesCountryFilter(detectedCountry, params.targetCountry)) {
    return null;
  }

  const skillInfo = inferSkillDetails(combinedText);
  const cleanTitle =
    params.title && params.title.length >= 8
      ? params.title.slice(0, 140)
      : `${skillInfo.primarySkill} — ${bodyText.slice(0, 95)}`;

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

export async function fetchBlueskyIndividualDemand(params: {
  targetCountry: string;
  targetNiche: string;
  skills: string[];
  maxTarget: number;
  warnings: string[];
}): Promise<NormalizedLead[]> {
  const leads: NormalizedLead[] = [];
  const seenUrls = new Set<string>();
  const nowIso = new Date().toISOString();

  const bskyQueries = [
    '"looking for" "Arabic teacher"',
    '"need an Arabic tutor"',
    '"looking for" ("physics tutor" OR "chemistry tutor" OR "biology tutor")',
    '"looking for" ("history tutor" OR "geography tutor")',
    '"looking for" ("psychology tutor" OR "anthropology tutor")',
    '"looking for" ("Sharia teacher" OR "Islamic law tutor" OR "law tutor")',
    '"looking to hire" ("freelance writer" OR "copywriter" OR "virtual assistant")',
  ];

  for (const q of bskyQueries.slice(0, 5)) {
    if (leads.length >= params.maxTarget) break;

    try {
      const url = new URL("https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts");
      url.searchParams.set("q", q);
      url.searchParams.set("limit", "15");

      const res = await fetch(url.toString(), {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(5500),
      });

      if (!res.ok) {
        params.warnings.push(`Bluesky search HTTP ${res.status} for query: ${q}`);
        continue;
      }

      const data = (await res.json()) as {
        posts?: Array<{
          uri?: string;
          cid?: string;
          author?: { handle?: string; displayName?: string };
          record?: { text?: string; createdAt?: string };
        }>;
      };

      const posts = Array.isArray(data?.posts) ? data.posts : [];
      for (const post of posts) {
        if (leads.length >= params.maxTarget) break;

        const text = cleanHtmlText(String(post.record?.text || ""));
        if (!text) continue;

        const createdAt = post.record?.createdAt || nowIso;
        if (!isWithin72Hours(createdAt)) continue;

        const handle = post.author?.handle || "user.bsky.social";
        const rkey = (post.uri || "").split("/").pop() || "";
        const postUrl = rkey
          ? `https://bsky.app/profile/${handle}/post/${rkey}`
          : `https://bsky.app/profile/${handle}`;

        if (seenUrls.has(postUrl.toLowerCase())) continue;

        const candidate = await qualifyAndBuildDemandLead({
          title: text.slice(0, 120),
          description: text,
          sourceUrl: postUrl,
          contactUrl: postUrl,
          contactEmail: extractDirectEmail(text),
          contactName: post.author?.displayName || handle,
          sourceName: "Bluesky",
          platform: "bluesky.app",
          platformName: "bluesky.app",
          publishedIso: createdAt,
          nowIso,
          fallbackCountry: "Global / Remote",
          targetCountry: params.targetCountry,
          targetNiche: params.targetNiche,
          skillHint: q,
        } as any);

        if (candidate) {
          seenUrls.add(postUrl.toLowerCase());
          leads.push(candidate);
        }
      }
    } catch (err: unknown) {
      params.warnings.push(
        `Bluesky error [${q}]: ${err instanceof Error ? err.message : String(err)}`
      );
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
  const isSpecificCountry =
    targetCountry.toUpperCase() !== "ALL" && targetCountry.toUpperCase() !== "ANY";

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

  // 1. Guaranteed priority coverage (1 global query per subject group)
  const guaranteedCategories = Object.keys(SKILL_QUERY_SETS);
  for (const cat of guaranteedCategories) {
    const groupSkills = SKILL_QUERY_SETS[cat];
    if (!groupSkills || groupSkills.length === 0) continue;
    const pickedSkill = groupSkills[Math.floor(Math.random() * groupSkills.length)];
    const phrasePool = pickBuyerPhrasesForSkill(pickedSkill);
    const selectedPhrase = phrasePool[Math.floor(Math.random() * phrasePool.length)];
    const countryObj = isSpecificCountry
      ? countries[0] || SUPPORTED_COUNTRIES.US
      : countries[Math.floor(Math.random() * countries.length)] || SUPPORTED_COUNTRIES.US;

    queryTasks.push({
      country: countryObj,
      skill: pickedSkill,
      phrase: selectedPhrase,
      q: `"${selectedPhrase}" "${pickedSkill}"`,
    });
  }

  // 2. Targeted country + local/in-person queries (only a few slots)
  const localPhrases = ["need a home tutor", "looking for a private teacher", "need tutor in"];
  for (const c of shuffleArray(countries).slice(0, 4)) {
    const skill = skills[Math.floor(Math.random() * skills.length)] || "Arabic teacher";
    const phrase = localPhrases[Math.floor(Math.random() * localPhrases.length)];
    queryTasks.push({
      country: c,
      skill,
      phrase,
      q: `"${phrase}" ${skill} ${c.queryTerm}`,
    });
  }

  // 3. Reddit direct buyer queries
  for (const rq of shuffleArray(REDDIT_DEMAND_QUERIES).slice(0, 4)) {
    queryTasks.push({
      country: countries[0] || SUPPORTED_COUNTRIES.US,
      skill: "tutoring",
      phrase: rq,
      q: rq,
    });
  }

  const selectedTasks = queryTasks.slice(0, maxQueries);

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

          title?: string;
          url?: string;
          author?: string;
          created_at?: string;
        }>;
      };

      for (const hit of data.hits || []) {
        if (leads.length >= maxTarget) break;
        const title = cleanHtmlText(String(hit.title || ""));
        const url = String(
          hit.url || (hit.objectID ? `https://news.ycombinator.com/item?id=${hit.objectID}` : "")
        );
        if (!title || !url || !isOpenableHttpsUrl(url)) continue;
        if (!matchesNicheFilter(title, targetNiche)) continue;

        const skillInfo = inferSkillDetails(title);
        leads.push({
          id: generateUuid(),
          title: title.slice(0, 140),
          description: `Show HN launch: ${title}`.slice(0, 500),
          lead_type: "SaaS",
          country: "Global / Remote",
          location: "Global / Remote",
          source: "Hacker News",
          platform: "news.ycombinator.com",
          source_url: url,
          contact_url: url,
          contact_email: null,
          contact_name: hit.author || "Founder",
          name: hit.author || "Founder",
          skill: skillInfo.primarySkill,
          skill_needed: skillInfo.primarySkill,
          category: "SaaS / Tools",
          niche: "SaaS / Tools",
          tags: Array.from(new Set([...skillInfo.tags, "saas", "show-hn"])),
          status: "New",
          published_at: hit.created_at || nowIso,
          created_at: nowIso,
        });
      }
    } else {
      warnings.push(`HN Algolia HTTP ${res.status}`);
    }
  } catch (err: unknown) {
    warnings.push(
      `HN Algolia error: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  return leads.slice(0, maxTarget);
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
  const isSpecificCountry =
    targetCountry.toUpperCase() !== "ALL" && targetCountry.toUpperCase() !== "ANY";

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

  for (const cat of Object.keys(SKILL_QUERY_SETS)) {
    const groupSkills = SKILL_QUERY_SETS[cat];
    if (!groupSkills || groupSkills.length === 0) continue;
    const pickedSkill = groupSkills[Math.floor(Math.random() * groupSkills.length)];
    const phrasePool = pickBuyerPhrasesForSkill(pickedSkill);
    const selectedPhrase = phrasePool[Math.floor(Math.random() * phrasePool.length)];
    const countryObj = isSpecificCountry
      ? countries[0] || SUPPORTED_COUNTRIES.US
      : countries[Math.floor(Math.random() * countries.length)] || SUPPORTED_COUNTRIES.US;

    queryTasks.push({
      country: countryObj,
      skill: pickedSkill,
      phrase: selectedPhrase,
      q: `"${selectedPhrase}" "${pickedSkill}"`,
    });
  }

  const localPhrases = ["need a home tutor", "looking for a private teacher", "need tutor in"];
  for (const c of shuffleArray(countries).slice(0, 4)) {
    const skill = skills[Math.floor(Math.random() * skills.length)] || "Arabic teacher";
    const phrase = localPhrases[Math.floor(Math.random() * localPhrases.length)];
    queryTasks.push({
      country: c,
      skill,
      phrase,
      q: `"${phrase}" ${skill} ${c.queryTerm}`,
    });
  }

  for (const rq of shuffleArray(REDDIT_DEMAND_QUERIES).slice(0, 4)) {
    queryTasks.push({
      country: countries[0] || SUPPORTED_COUNTRIES.US,
      skill: "tutoring",
      phrase: rq,
      q: rq,
    });
  }

  const selectedTasks = queryTasks.slice(0, maxQueries);  for (let i = 0; i < selectedTasks.length; i += 4) {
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
export async function fetchSupplyLeads(params: {
  country?: string;
  niche?: string;
  limit?: number;
  warnings?: string[];
}): Promise<NormalizedLead[]> {
  const warnings = params.warnings || [];
  const targetNiche = (params.niche || "ALL").trim();
  const maxTarget = Math.min(Math.max(Number(params.limit) || MAX_SUPPLY_LEADS, 1), MAX_SUPPLY_LEADS);
  const nowIso = new Date().toISOString();
  const leads: NormalizedLead[] = [];
  const seenUrls = new Set<string>();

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
      const json = (await res.json()) as Array<Record<string, unknown>>;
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
        if (!matchesNicheFilter(combined, targetNiche)) continue;

        const skillInfo = inferSkillDetails(combined);
        const location = cleanHtmlText(String(item.location || "Remote")) || "Remote";
        const country = inferCountryFromText(`${location} ${desc}`, "Global / Remote");

        if (params.country && !matchesCountryFilter(country, params.country)) continue;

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
  } catch (err: unknown) {
    warnings.push(
      `RemoteOK fetch failed: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  return leads.slice(0, maxTarget);
}

export async function fetchSaasLeads(params: {
  niche?: string;
  limit?: number;
  warnings?: string[];
}): Promise<NormalizedLead[]> {
  const warnings = params.warnings || [];
  const targetNiche = (params.niche || "ALL").trim();
  const maxTarget = Math.min(Math.max(Number(params.limit) || MAX_SAAS_LEADS, 1), MAX_SAAS_LEADS);
  const nowIso = new Date().toISOString();
  const leads: NormalizedLead[] = [];

  try {
    const res = await fetch(
      "https://hn.algolia.com/api/v1/search_by_date?query=show%20hn&tags=show_hn&hitsPerPage=30",
      {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(5500),
      }
    );

    if (res.ok) {
      const data = (await res.json()) as {
        hits?: Array<{
          objectID?: string;
          title?: string;
          url?: string;
          author?: string;
          created_at?: string;
        }>;
      };

      for (const hit of data.hits || []) {
        if (leads.length >= maxTarget) break;
        const title = cleanHtmlText(String(hit.title || ""));
        const url = String(
          hit.url || (hit.objectID ? `https://news.ycombinator.com/item?id=${hit.objectID}` : "")
        );
        if (!title || !url || !isOpenableHttpsUrl(url)) continue;
        if (!matchesNicheFilter(title, targetNiche)) continue;

        const skillInfo = inferSkillDetails(title);
        leads.push({
          id: generateUuid(),
          title: title.slice(0, 140),
          description: `Show HN launch: ${title}`.slice(0, 500),
          lead_type: "SaaS",
          country: "Global / Remote",
          location: "Global / Remote",
          source: "Hacker News",
          platform: "news.ycombinator.com",
          source_url: url,
          contact_url: url,
          contact_email: null,
          contact_name: hit.author || "Founder",
          name: hit.author || "Founder",
          skill: skillInfo.primarySkill,
          skill_needed: skillInfo.primarySkill,
          category: "SaaS / Tools",
          niche: "SaaS / Tools",
          tags: Array.from(new Set([...skillInfo.tags, "saas", "show-hn"])),
          status: "New",
          published_at: hit.created_at || nowIso,
          created_at: nowIso,
        });
      }
    } else {
      warnings.push(`HN Algolia HTTP ${res.status}`);
    }
  } catch (err: unknown) {
    warnings.push(
      `HN Algolia error: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  return leads.slice(0, maxTarget);
                    }
export async function syncLeadsToSupabase(
  leads: NormalizedLead[],
  warnings: string[]
): Promise<{ upsertedCount: number }> {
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
  } catch (err: unknown) {
    warnings.push(
      `Supabase sync failed: ${err instanceof Error ? err.message : String(err)}`
    );
    return { upsertedCount: 0 };
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const warnings: string[] = [];
  const queryParams =
    req.method === "POST" && req.body && typeof req.body === "object"
      ? { ...(req.query || {}), ...(req.body as Record<string, unknown>) }
      : (req.query || {});

  const rawType = String(queryParams.leadType || queryParams.type || "ALL")
    .trim()
    .toUpperCase();
  const country = String(queryParams.country || "ALL").trim();
  const niche = String(queryParams.niche || queryParams.skill || "ALL").trim();
  const limitParam = Number(queryParams.limit || 0) || undefined;
  const maxQueriesParam = Number(queryParams.maxQueries || 0) || undefined;

  try {
    let demandLeads: NormalizedLead[] = [];
    let supplyLeads: NormalizedLead[] = [];
    let saasLeads: NormalizedLead[] = [];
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
  } catch (err: unknown) {
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      warnings,
    });
  }
    }
  
