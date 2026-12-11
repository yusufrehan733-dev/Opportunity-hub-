import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const ADMIN_FETCH_SECRET = process.env.ADMIN_FETCH_SECRET || "";
const BRIGHTDATA_API_KEY = process.env.BRIGHTDATA_API_KEY || "";
const BRIGHTDATA_SERP_ZONE = process.env.BRIGHTDATA_SERP_ZONE || "serp_api1";

// 5,000 credits/month pacing: 40 queries/click x 3 runs/day = 120/day (~3,600/month, ~1,400 buffer)
const MAX_QUERIES_PER_CLICK = 40;
const DAILY_QUERY_CEILING = 135;
const COOLDOWN_MS = 3 * 60 * 60 * 1000; // 3 hours between credit-using runs

// Strict freshness & free-feed caps
const DEMAND_MAX_AGE_HOURS = 72; // Demand leads MUST be <= 72 hours old
const GENERAL_MAX_AGE_DAYS = 14; // Supply & SaaS profile freshness window
const MAX_FREE_LEADS_PER_BUCKET = 35;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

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

const BLOCKED_MARKETPLACE_DOMAINS = [
  "freelancer.com",
  "freelancer.in",
  "upwork.com",
  "fiverr.com",
  "peopleperhour.com",
  "guru.com",
  "truelancer.com",
  "workana.com",
  "99designs.com",
  "bark.com",
  "thumbtack.com",
  "teacheron.com",
  "superprof.com",
  "preply.com",
  "wyzant.com",
  "urbanpro.com",
  "care.com",
  "mytutor.co.uk",
  "firsttutors.com",
  "italki.com",
];

export function isBlockedMarketplaceUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return BLOCKED_MARKETPLACE_DOMAINS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
  } catch {
    return false;
  }
}

export function isFreshDemandLead(publishedIso?: string | null): boolean {
  if (!publishedIso) return false;
  const publishedMs = new Date(publishedIso).getTime();
  if (Number.isNaN(publishedMs)) return false;

  const ageMs = Date.now() - publishedMs;
  const maxAgeMs = DEMAND_MAX_AGE_HOURS * 60 * 60 * 1000;
  return ageMs >= -10 * 60 * 1000 && ageMs <= maxAgeMs;
}

export function isFreshGeneralLead(publishedIso?: string | null): boolean {
  if (!publishedIso) return true;
  const publishedMs = new Date(publishedIso).getTime();
  if (Number.isNaN(publishedMs)) return true;
  const maxAgeMs = GENERAL_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
  return Date.now() - publishedMs <= maxAgeMs;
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
      if (target && /^https?:\/\//i.test(target)) {
        cleaned = target.trim();
      }
    }

    const finalUrl = new URL(cleaned);
    const trackingKeys = [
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
    ];
    trackingKeys.forEach((key) => finalUrl.searchParams.delete(key));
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
  const match = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return match ? match[0].toLowerCase() : "";
}

export function extractExternalPortfolioUrl(text: string, fallbackUrl: string): string {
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
  return fallbackUrl;
}

export function isArticleOrMarketplaceNoise(
  title: string,
  description: string,
  url: string
): boolean {
  if (!url || isBlockedMarketplaceUrl(url)) return true;

  const lowerTitle = title.toLowerCase();
  const combined = `${title} ${description}`.toLowerCase();

  const noisePatterns: RegExp[] = [
    /\b(how\s+to|step-by-step|ultimate\s+guide|beginner'?s\s+guide|top\s+\d+|best\s+\d+|\d+\s+ways\s+to|\d+\s+tips\s+for)\b/i,
    /\b(new\s+york\s+times|forbes|medium\.com|dev\.to|substack|wikipedia|youtube\.com|youtu\.be)\b/i,
    /\b(place\s+a\s+bid|submit\s+a\s+proposal|bid\s+on\s+this\s+project|buy\s+credits\s+to\s+apply|upwork|fiverr|freelancer\.com|teacheron|superprof|preply|wyzant|bark\.com|thumbtack|italki)\b/i,
  ];

  return noisePatterns.some((rx) => rx.test(lowerTitle) || rx.test(combined));
}

export function matchesTargetNicheTitle(title: string): boolean {
  const lower = title.toLowerCase();

  const unrelatedRoleRejects =
    /\b(defi|crypto|blockchain|trader|quant|firmware|embedded|devops|sre|kernel|c\+\+|rust\s+engineer|software\s+engineering|machine\s+learning|data\s+scientist|account\s+executive|sdr|bdr|nurse|pharmacist)\b/i;

  if (unrelatedRoleRejects.test(lower)) {
    return false;
  }

  const targetNichePattern =
    /\b(teacher|teaching|tutor|tutoring|coach|coaching|mentor|mentoring|instructor|educator|professor|lecturer|curriculum|quran|tajweed|nazra|hifz|arabic|esl|ielts|english|math|science|language|translat|localiz|interpret|writer|writing|copywriter|editor|proofread|legal\s+writ|content|wordpress|shopify|webflow|web\s+design|ui\/ux|virtual\s+assistant|\bva\b|customer\s+support|community\s+manager)\b/i;

  return targetNichePattern.test(lower);
}

export function isValidDemandLead(
  title: string,
  description: string,
  url: string,
  publishedIso?: string | null
): boolean {
  if (!isFreshDemandLead(publishedIso)) return false;
  if (isArticleOrMarketplaceNoise(title, description, url)) return false;

  const combined = `${title} ${description}`.toLowerCase();

  const hardRejects: RegExp[] = [
    /\[\s*for\s*hire\s*\]/i,
    /\bfor\s+hire\b/i,
    /\bi\s+am\s+(a|an)\s+(certified\s+|experienced\s+)?(quran|arabic|english|math|science)?\s*(tutor|teacher|coach|writer|translator|developer|designer|va)\b/i,
    /\bavailable\s+for\s+(hire|tutoring|teaching|coaching|work|projects)\b/i,
    /\boffering\s+(online\s+)?(quran|arabic|tutoring|teaching|coaching|writing|translation)\s+(classes|lessons|services)\b/i,
    /\bcommission\s+only\b/i,
    /\bregister\s+as\s+a\s+tutor\b/i,
  ];

  if (hardRejects.some((rx) => rx.test(combined))) {
    return false;
  }

  return /\b(looking\s+for|need\s+(a|an|help)|hiring|seeking|in\s+search\s+of|want\s+(a|an)|recommend\s+(a|an)|tutor|teacher|coach|mentor|writer|translator|virtual\s+assistant)\b/i.test(
    combined
  );
}

/**
 * Validates SaaS specialist/freelancer/teacher/coach profile leads.
 * Rejects [Hiring] buyer posts, corporate job ads, and bidding sites.
 */
export function isValidSpecialistProfileLead(
  title: string,
  description: string,
  url: string
): boolean {
  if (isArticleOrMarketplaceNoise(title, description, url)) return false;

  const combined = `${title} ${description}`;
  const lower = combined.toLowerCase();
  const lowerTitle = title.toLowerCase();

  // Reject buyer/hiring requests so Demand and SaaS never mix
  if (
    /\[\s*hiring\s*\]/i.test(lowerTitle) ||
    /\b(we\s+are\s+hiring|fulltime\s+permanent|salary\s*\d+|apply\s+now|job\s+requirements|bachelor'?s\s+and\s+master'?s|looking\s+to\s+hire)\b/i.test(
      lower
    )
  ) {
    return false;
  }

  const hasTargetSpecialistRole =
    /\b(teacher|tutor|coach|mentor|educator|instructor|quran|tajweed|arabic|esl|ielts|freelance\s+writer|copywriter|ghostwriter|editor|proofreader|translator|interpreter|virtual\s+assistant|\bva\b|wordpress|shopify|web\s+designer|consultant|specialist)\b/i.test(
      lower
    );

  const hasProfileOrServiceSignal =
    /\[\s*for\s*hire\s*\]/i.test(lowerTitle) ||
    Boolean(extractDirectEmail(combined)) ||
    /\b(for\s+hire|available|offering|linkedin\.com\/in\/|portfolio|website|contact|email|dm\s+me|remote|years\s+of\s+experience|i\s+help|i\s+teach|i\s+coach|i\s+write|i\s+translate)\b/i.test(
      lower
    );

  return hasTargetSpecialistRole && hasProfileOrServiceSignal;
}

export function inferSkillDetails(text: string): {
  primarySkill: string;
  category: string;
  tags: string[];
} {
  const lower = text.toLowerCase();
  const skillMap: Array<{ label: string; category: string; pattern: RegExp }> = [
    {
      label: "Quran & Islamic Studies",
      category: "Quran & Islamic Studies",
      pattern: /\b(quran|tajweed|nazra|hifz|qari|qaria|islamic|ustadha)\b/i,
    },
    {
      label: "Coaching & Mentorship",
      category: "Coaching & Mentorship",
      pattern: /\b(coach|coaching|mentor|mentoring|life\s+coach|career\s+coach|business\s+coach|adhd\s+coach|study\s+coach)\b/i,
    },
    {
      label: "Teaching & Tutoring",
      category: "Teaching & Tutoring",
      pattern: /\b(tutor|tutoring|teacher|teaching|instructor|educator|homeschool|curriculum|math|science|igcse|gcse|ib|sat)\b/i,
    },
    {
      label: "Language & Translation",
      category: "Language & Translation",
      pattern: /\b(arabic|esl|ielts|toefl|english|language|translat|localiz|interpret|urdu|french)\b/i,
    },
    {
      label: "Writing & Editing",
      category: "Writing & Editing",
      pattern: /\b(writer|writing|copywriter|ghostwriter|content|editor|proofread|legal\s+writ)\b/i,
    },
    {
      label: "WordPress & Web",
      category: "WordPress & Web",
      pattern: /\b(wordpress|shopify|webflow|web\s+design|ui\/ux)\b/i,
    },
    {
      label: "Virtual Assistant",
      category: "Virtual Assistant",
      pattern: /\b(virtual\s+assistant|executive\s+assistant|\bva\b|admin\s+support|customer\s+support|community)\b/i,
    },
  ];

  const matched = skillMap.filter((s) => s.pattern.test(lower));
  if (matched.length === 0) {
    return {
      primarySkill: "Teaching & Tutoring",
      category: "Teaching & Tutoring",
      tags: ["Teaching & Tutoring"],
    };
  }

  return {
    primarySkill: matched[0].label,
    category: matched[0].category,
    tags: matched.map((m) => m.label),
  };
}

export function inferCountryFromText(text: string, fallback = "Global / Remote"): string {
  const lower = text.toLowerCase();

  if (/\b(kuwait|kuwait\s+city|hawalli|salmiya|ahmadi|jahra|kwd)\b/i.test(lower)) return "Kuwait";
  if (/\b(uae|united\s+arab\s+emirates|dubai|abu\s+dhabi|sharjah|ajman|aed)\b/i.test(lower)) return "UAE";
  if (/\b(saudi|saudi\s+arabia|riyadh|jeddah|dammam|makkah|madinah|ksa|sar)\b/i.test(lower)) return "Saudi Arabia";
  if (/\b(qatar|doha|al\s+wakrah|al\s+rayyan|qar)\b/i.test(lower)) return "Qatar";
  if (/\b(bahrain|manama|riffa|muharraq|bhd)\b/i.test(lower)) return "Bahrain";
  if (/\b(oman|muscat|salalah|sohar|omr)\b/i.test(lower)) return "Oman";
  if (/\b(uk|united\s+kingdom|england|scotland|london|manchester|birmingham|leeds|gbp|£)\b/i.test(lower)) return "UK";
  if (/\b(usa|united\s+states|new\s+york|texas|california|florida|chicago|est|pst|cst)\b/i.test(lower)) return "US";
  if (/\b(canada|toronto|vancouver|montreal|calgary|ottawa|ontario|cad)\b/i.test(lower)) return "Canada";
  if (/\b(australia|sydney|melbourne|brisbane|perth|aud)\b/i.test(lower)) return "Australia";
  if (/\b(pakistan|rawalpindi|islamabad|lahore|karachi|pkr)\b/i.test(lower)) return "Pakistan";

  return fallback;
}

export function resolvePaidDemandBudget(params: {
  includePaidSearch?: boolean;
  maxSearchQueries?: number;
  lastPaidRunAt?: string | null;
  todayQueriesUsed?: number;
}): { allowedQueries: number; remainingToday: number; reason: string } {
  const usedToday = params.todayQueriesUsed ?? 0;
  const remainingToday = Math.max(0, DAILY_QUERY_CEILING - usedToday);

  if (!params.includePaidSearch) {
    return {
      allowedQueries: 0,
      remainingToday,
      reason: "Bright Data Demand search is off by default ($0 run).",
    };
  }

  if (!BRIGHTDATA_API_KEY) {
    return {
      allowedQueries: 0,
      remainingToday,
      reason: "BRIGHTDATA_API_KEY not configured.",
    };
  }

  if (remainingToday <= 0) {
    return {
      allowedQueries: 0,
      remainingToday: 0,
      reason: `Daily query budget reached (${DAILY_QUERY_CEILING}/day) to stretch 5,000 credits all month.`,
    };
  }

  if (params.lastPaidRunAt) {
    const elapsed = Date.now() - new Date(params.lastPaidRunAt).getTime();
    if (!Number.isNaN(elapsed) && elapsed < COOLDOWN_MS) {
      return {
        allowedQueries: 0,
        remainingToday,
        reason: "Cooldown active (3h) to pace 3 daily runs across the month.",
      };
    }
  }

  const requested =
    typeof params.maxSearchQueries === "number"
      ? params.maxSearchQueries
      : MAX_QUERIES_PER_CLICK;
  const clamped = Math.max(
    0,
    Math.min(Math.floor(requested), MAX_QUERIES_PER_CLICK, remainingToday)
  );

  return {
    allowedQueries: clamped,
    remainingToday: remainingToday - clamped,
    reason: `Approved (${clamped} queries; ${remainingToday - clamped} left today out of ${DAILY_QUERY_CEILING}/day).`,
  };
   }
interface FeedConfig {
  name: string;
  platform: string;
  url: string;
  leadType: LeadType;
  defaultCountry?: string;
  requireTitleNicheMatch?: boolean;
}

function parseEnvFeedUrls(envValue?: string): string[] {
  return (envValue || "")
    .split(",")
    .map((u) => u.trim())
    .filter((u) => /^https?:\/\//i.test(u));
}

function getRssFeedConfigs(): FeedConfig[] {
  const demandEnvFeeds: FeedConfig[] = parseEnvFeedUrls(process.env.GOOGLE_ALERTS_DEMAND_FEEDS).map(
    (url, i) => ({
      name: `Demand Alert #${i + 1}`,
      platform: "Google Alerts RSS",
      url,
      leadType: "Demand",
      defaultCountry: "Global / Remote",
    })
  );

  const supplyEnvFeeds: FeedConfig[] = parseEnvFeedUrls(process.env.GOOGLE_ALERTS_SUPPLY_FEEDS).map(
    (url, i) => ({
      name: `Supply Alert #${i + 1}`,
      platform: "Google Alerts RSS",
      url,
      leadType: "Supply",
      defaultCountry: "Global / Remote",
    })
  );

  const saasEnvFeeds: FeedConfig[] = parseEnvFeedUrls(process.env.GOOGLE_ALERTS_SAAS_FEEDS).map(
    (url, i) => ({
      name: `Specialist Profile Alert #${i + 1}`,
      platform: "Google Alerts RSS",
      url,
      leadType: "SaaS",
      defaultCountry: "Global / Remote",
    })
  );

  return [
    // 1. Free Demand feeds (strictly <= 72 hours old, zero bidding sites)
    ...demandEnvFeeds,

    // 2. Free Supply feeds (Teachers, Tutors, Coaches, Writers, Translators, VAs, WordPress/Web)
    ...supplyEnvFeeds,
    {
      name: "Remotive Supply",
      platform: "Remotive",
      url: "https://remotive.com/remote-jobs/feed",
      leadType: "Supply",
      requireTitleNicheMatch: true,
    },
    {
      name: "WeWorkRemotely Supply",
      platform: "We Work Remotely",
      url: "https://weworkremotely.com/remote-jobs.rss",
      leadType: "Supply",
      requireTitleNicheMatch: true,
    },
    {
      name: "Jobicy Supply",
      platform: "Jobicy",
      url: "https://jobicy.com/feed/newjobs",
      leadType: "Supply",
      requireTitleNicheMatch: true,
    },

    // 3. Built-in $0 SaaS Specialist & Freelancer Profile Feeds (Teachers, Tutors, Coaches, Writers, VAs)
    ...saasEnvFeeds,
    {
      name: "r/forhire Specialist Profiles",
      platform: "Community Specialist Directory",
      url: "https://www.reddit.com/r/forhire/search.rss?q=%22for+hire%22+(tutor+OR+teacher+OR+coach+OR+writer+OR+translator+OR+wordpress+OR+%22virtual+assistant%22)&restrict_sr=1&sort=new",
      leadType: "SaaS",
      defaultCountry: "Global / Remote",
    },
    {
      name: "r/HireaWriter Specialist Profiles",
      platform: "Community Specialist Directory",
      url: "https://www.reddit.com/r/HireaWriter/search.rss?q=%22for+hire%22&restrict_sr=1&sort=new",
      leadType: "SaaS",
      defaultCountry: "Global / Remote",
    },
    {
      name: "r/tutor Specialist Profiles",
      platform: "Community Specialist Directory",
      url: "https://www.reddit.com/r/tutor/new.rss",
      leadType: "SaaS",
      defaultCountry: "Global / Remote",
    },
    {
      name: "r/virtualassistant Specialist Profiles",
      platform: "Community Specialist Directory",
      url: "https://www.reddit.com/r/virtualassistant/search.rss?q=%22for+hire%22&restrict_sr=1&sort=new",
      leadType: "SaaS",
      defaultCountry: "Global / Remote",
    },
  ];
}

function parseFeedEntries(
  xml: string
): Array<{
  title: string;
  link: string;
  summary: string;
  author: string;
  published: string | null;
}> {
  const entries: Array<{
    title: string;
    link: string;
    summary: string;
    author: string;
    published: string | null;
  }> = [];
  const blocks = xml.match(/<(entry|item)\b[\s\S]*?<\/\1>/gi) || [];

  for (const block of blocks) {
    const titleMatch = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    const atomLinkMatch = block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
    const rssLinkMatch = block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i);
    const summaryMatch = block.match(/<(content|summary|description)\b[^>]*>([\s\S]*?)<\/\1>/i);
    const authorMatch = block.match(/<(?:author|dc:creator)\b[^>]*>([\s\S]*?)<\/(?:author|dc:creator)>/i);
    const dateMatch = block.match(/<(published|updated|pubDate)\b[^>]*>([\s\S]*?)<\/\1>/i);

    const rawLink = atomLinkMatch?.[1] || rssLinkMatch?.[1] || "";
    const title = cleanHtmlText(titleMatch?.[1] || "");
    const link = unwrapDestinationUrl(cleanHtmlText(rawLink));
    const summary = cleanHtmlText(summaryMatch?.[2] || "").slice(0, 700);
    const author = cleanHtmlText(authorMatch?.[1] || "").replace(/^\/u\//i, "").trim();

    let published: string | null = null;
    if (dateMatch?.[2]) {
      const parsed = new Date(cleanHtmlText(dateMatch[2]));
      if (!Number.isNaN(parsed.getTime())) {
        published = parsed.toISOString();
      }
    }

    if (title && link && /^https?:\/\//i.test(link)) {
      entries.push({ title, link, summary, author, published });
    }
  }

  return entries;
}

async function fetchFreeFeeds(): Promise<{ leads: NormalizedLead[]; errors: string[] }> {
  const feeds = getRssFeedConfigs();
  const leads: NormalizedLead[] = [];
  const errors: string[] = [];

  await Promise.all(
    feeds.map(async (feed) => {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12000);
        const res = await fetch(feed.url, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (compatible; OpportunityHub/1.0; +https://opportunity-hub-umber.vercel.app)",
            Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
          },
          signal: controller.signal,
        });
        clearTimeout(timeout);

        if (!res.ok) {
          errors.push(`${feed.name}: HTTP ${res.status}`);
          return;
        }

        const xml = await res.text();
        const items = parseFeedEntries(xml);

        for (const item of items) {
          if (feed.leadType === "Demand") {
            if (!isValidDemandLead(item.title, item.summary, item.link, item.published)) {
              continue;
            }
          } else {
            if (!isFreshGeneralLead(item.published)) continue;
            if (isArticleOrMarketplaceNoise(item.title, item.summary, item.link)) continue;
          }

          if (
            feed.leadType === "SaaS" &&
            !isValidSpecialistProfileLead(item.title, item.summary, item.link)
          ) {
            continue;
          }

          if (feed.requireTitleNicheMatch && !matchesTargetNicheTitle(item.title)) {
            continue;
          }

          const combinedText = `${item.title} ${item.summary}`;
          const country = inferCountryFromText(
            combinedText,
            feed.defaultCountry || "Global / Remote"
          );
          const skillInfo = inferSkillDetails(combinedText);
          const email = extractDirectEmail(combinedText);
          const contactUrl =
            feed.leadType === "SaaS"
              ? extractExternalPortfolioUrl(combinedText, item.link)
              : item.link;
          const nowIso = new Date().toISOString();

          leads.push({
            title: item.title.slice(0, 240),
            description: item.summary || item.title,
            lead_type: feed.leadType,
            country,
            location: country,
            source: feed.name,
            platform: feed.platform,
            source_url: item.link,
            contact_url: contactUrl,
            contact_email: email,
            contact_name: item.author || "",
            name: item.author || "",
            skill: skillInfo.primarySkill,
            skill_needed: skillInfo.primarySkill,
            category: skillInfo.category,
            niche: skillInfo.primarySkill,
            tags: skillInfo.tags,
            status: "active",
            published_at: item.published || nowIso,
            created_at: nowIso,
          });
        }
      } catch (err) {
        errors.push(`${feed.name}: ${err instanceof Error ? err.message : "Unknown error"}`);
      }
    })
  );

  const cappedFree: NormalizedLead[] = [
    ...leads.filter((l) => l.lead_type === "Demand").slice(0, MAX_FREE_LEADS_PER_BUCKET),
    ...leads.filter((l) => l.lead_type === "Supply").slice(0, MAX_FREE_LEADS_PER_BUCKET),
    ...leads.filter((l) => l.lead_type === "SaaS").slice(0, MAX_FREE_LEADS_PER_BUCKET),
  ];

  return { leads: cappedFree, errors };
      }
const MARKETPLACE_EXCLUSIONS =
  "-site:upwork.com -site:fiverr.com -site:freelancer.com -site:peopleperhour.com -site:guru.com -site:teacheron.com -site:superprof.com -site:preply.com -site:wyzant.com -site:bark.com -site:thumbtack.com -site:italki.com";

interface DemandSerpSlot {
  nicheLabel: string;
  countryLabel: string;
  gl?: string;
  query: string;
}

export interface YieldStat {
  country: string;
  niche: string;
  queriesExecuted: number;
  leadsFound: number;
}

const DEMAND_SERP_POOL: DemandSerpSlot[] = [
  // === RUN 1 (Queries 1-40): GULF & KUWAIT FOCUS ===
  { nicheLabel: "Quran & Tajweed", countryLabel: "Kuwait", gl: "kw", query: `"looking for" ("quran tutor" OR "quran teacher" OR "tajweed teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Arabic & Translation", countryLabel: "Kuwait", gl: "kw", query: `"looking for" ("arabic tutor" OR "arabic teacher" OR "arabic translator") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "IGCSE & School Tutoring", countryLabel: "Kuwait", gl: "kw", query: `"looking for" ("math tutor" OR "english tutor" OR "science tutor" OR "igcse tutor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Coaching & Mentorship", countryLabel: "Kuwait", gl: "kw", query: `"looking for" ("life coach" OR "career coach" OR "business coach") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Writing & Virtual Assistant", countryLabel: "Kuwait", gl: "kw", query: `"looking for" ("content writer" OR "copywriter" OR "virtual assistant") ${MARKETPLACE_EXCLUSIONS}` },

  { nicheLabel: "Quran & Tajweed", countryLabel: "Qatar", gl: "qa", query: `"looking for" ("quran tutor" OR "quran teacher" OR "tajweed teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Arabic & Translation", countryLabel: "Qatar", gl: "qa", query: `"looking for" ("arabic tutor" OR "arabic teacher" OR "arabic translator" OR "translator") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "School & IELTS Tutoring", countryLabel: "Qatar", gl: "qa", query: `"looking for" ("math tutor" OR "english tutor" OR "ielts tutor" OR "online tutor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Coaching & Writing", countryLabel: "Qatar", gl: "qa", query: `"looking for" ("life coach" OR "business coach" OR "freelance writer" OR "copywriter") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Virtual Assistant & Web", countryLabel: "Qatar", gl: "qa", query: `"looking for" ("virtual assistant" OR "wordpress developer" OR "wordpress designer") ${MARKETPLACE_EXCLUSIONS}` },

  { nicheLabel: "Quran & Tajweed", countryLabel: "UAE", gl: "ae", query: `"looking for" ("quran tutor" OR "quran teacher" OR "tajweed" OR "hifz teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Arabic & Translation", countryLabel: "UAE", gl: "ae", query: `"looking for" ("arabic tutor" OR "arabic teacher" OR "arabic translator") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "IGCSE, IB & IELTS Tutoring", countryLabel: "UAE", gl: "ae", query: `"looking for" ("online tutor" OR "math tutor" OR "english tutor" OR "ielts tutor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Executive & Life Coaching", countryLabel: "UAE", gl: "ae", query: `"looking for" ("life coach" OR "career coach" OR "executive coach" OR "business coach") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Copywriting & Legal Writing", countryLabel: "UAE", gl: "ae", query: `"looking for" ("copywriter" OR "content writer" OR "legal writer") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Virtual Assistant & WordPress", countryLabel: "UAE", gl: "ae", query: `"looking for" ("virtual assistant" OR "wordpress developer" OR "wordpress designer") ${MARKETPLACE_EXCLUSIONS}` },

  { nicheLabel: "Quran & Hifz", countryLabel: "Saudi Arabia", gl: "sa", query: `"looking for" ("quran tutor" OR "hifz teacher" OR "tajweed teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Arabic & Translation", countryLabel: "Saudi Arabia", gl: "sa", query: `"looking for" ("arabic tutor" OR "arabic teacher" OR "arabic translator") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "English & STEM Tutoring", countryLabel: "Saudi Arabia", gl: "sa", query: `"looking for" ("english tutor" OR "math tutor" OR "science tutor" OR "online teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Coaching & Consulting", countryLabel: "Saudi Arabia", gl: "sa", query: `"looking for" ("life coach" OR "business coach" OR "career coach") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Writing & Virtual Assistant", countryLabel: "Saudi Arabia", gl: "sa", query: `"looking for" ("content writer" OR "copywriter" OR "virtual assistant") ${MARKETPLACE_EXCLUSIONS}` },

  { nicheLabel: "Quran & Arabic", countryLabel: "Bahrain", gl: "bh", query: `"looking for" ("quran tutor" OR "arabic tutor" OR "tajweed teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Tutoring & Translation", countryLabel: "Bahrain", gl: "bh", query: `"looking for" ("online tutor" OR "english tutor" OR "math tutor" OR "translator") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Quran & Arabic", countryLabel: "Oman", gl: "om", query: `"looking for" ("quran tutor" OR "arabic tutor" OR "tajweed teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Tutoring & Translation", countryLabel: "Oman", gl: "om", query: `"looking for" ("online tutor" OR "english tutor" OR "math tutor" OR "translator") ${MARKETPLACE_EXCLUSIONS}` },

  { nicheLabel: "Quran & Tajweed", countryLabel: "US", gl: "us", query: `"looking for" ("quran tutor" OR "quran teacher" OR "tajweed teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Academic Tutoring", countryLabel: "US", gl: "us", query: `"looking for" ("math tutor" OR "science tutor" OR "homeschool teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Life & Career Coaching", countryLabel: "US", gl: "us", query: `"looking for" ("life coach" OR "career coach" OR "adhd coach") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Quran & Arabic", countryLabel: "UK", gl: "gb", query: `"looking for" ("quran tutor" OR "arabic teacher" OR "tajweed teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "GCSE & School Tutoring", countryLabel: "UK", gl: "gb", query: `"looking for" ("maths tutor" OR "english tutor" OR "gcse tutor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Quran & Tutoring", countryLabel: "Canada", gl: "ca", query: `"looking for" ("quran tutor" OR "arabic tutor" OR "math tutor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Arabic & Urdu Translation", countryLabel: "Global / Remote", query: `"looking for" ("arabic translator" OR "urdu translator" OR "translator" OR "interpreter") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Legal & Contract Writing", countryLabel: "Global / Remote", query: `"looking for" ("legal writer" OR "contract writer" OR "paralegal writer") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Content & Copywriting", countryLabel: "Global / Remote", query: `"looking for" ("freelance writer" OR "content writer" OR "copywriter") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Virtual Assistant", countryLabel: "Global / Remote", query: `"looking for" ("virtual assistant" OR "executive assistant" OR "admin support") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "WordPress & Web", countryLabel: "Global / Remote", query: `"looking for" ("wordpress developer" OR "wordpress designer" OR "shopify designer") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Female Quran Teacher", countryLabel: "Global / Remote", query: `"looking for" ("female quran teacher" OR "female quran tutor" OR "ustadha") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "IELTS & ESL Coaching", countryLabel: "Global / Remote", query: `"looking for" ("ielts tutor" OR "esl teacher" OR "english speaking coach") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Business & Study Coaching", countryLabel: "Global / Remote", query: `"need a" ("business coach" OR "study coach" OR "accountability coach") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Editing & Proofreading", countryLabel: "Global / Remote", query: `"looking for" ("editor" OR "proofreader" OR "book editor") ${MARKETPLACE_EXCLUSIONS}` },

  // === RUN 2 (Queries 41-80): UK, CANADA & GLOBAL REMOTE FOCUS ===
  { nicheLabel: "Quran & Tajweed", countryLabel: "UK", gl: "gb", query: `"need a" ("quran tutor" OR "quran teacher" OR "tajweed teacher" OR "female quran") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Arabic & Islamic Studies", countryLabel: "UK", gl: "gb", query: `"looking for" ("arabic tutor" OR "arabic teacher" OR "islamic studies teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "GCSE & A-Level Tutoring", countryLabel: "UK", gl: "gb", query: `"looking for" ("online tutor" OR "maths tutor" OR "science tutor" OR "a level tutor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "English & 11+ Tutoring", countryLabel: "UK", gl: "gb", query: `"looking for" ("english tutor" OR "11 plus tutor" OR "homeschool tutor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Life & Career Coaching", countryLabel: "UK", gl: "gb", query: `"looking for" ("life coach" OR "career coach" OR "executive coach") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Business & Mindset Coaching", countryLabel: "UK", gl: "gb", query: `"need a" ("business coach" OR "mindset coach" OR "adhd coach") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Content & Copywriting", countryLabel: "UK", gl: "gb", query: `"looking for" ("freelance writer" OR "copywriter" OR "content writer") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Legal Writing & Editing", countryLabel: "UK", gl: "gb", query: `"looking for" ("legal writer" OR "editor" OR "proofreader") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Translation & Localization", countryLabel: "UK", gl: "gb", query: `"looking for" ("translator" OR "arabic translator" OR "interpreter") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Virtual Assistant & WordPress", countryLabel: "UK", gl: "gb", query: `"looking for" ("virtual assistant" OR "wordpress developer" OR "wordpress designer") ${MARKETPLACE_EXCLUSIONS}` },

  { nicheLabel: "Quran & Tajweed", countryLabel: "Canada", gl: "ca", query: `"looking for" ("quran tutor" OR "quran teacher" OR "tajweed teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Arabic & Islamic Studies", countryLabel: "Canada", gl: "ca", query: `"looking for" ("arabic tutor" OR "arabic teacher" OR "islamic studies") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Math, Science & French Tutoring", countryLabel: "Canada", gl: "ca", query: `"looking for" ("math tutor" OR "science tutor" OR "french tutor" OR "online tutor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "English & IELTS Tutoring", countryLabel: "Canada", gl: "ca", query: `"looking for" ("english tutor" OR "esl tutor" OR "ielts tutor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Life & Career Coaching", countryLabel: "Canada", gl: "ca", query: `"looking for" ("life coach" OR "career coach" OR "business coach") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Writing & Editing", countryLabel: "Canada", gl: "ca", query: `"looking for" ("freelance writer" OR "copywriter" OR "content writer" OR "editor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Translation & Interpretation", countryLabel: "Canada", gl: "ca", query: `"looking for" ("translator" OR "arabic translator" OR "french translator") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Virtual Assistant & WordPress", countryLabel: "Canada", gl: "ca", query: `"looking for" ("virtual assistant" OR "wordpress developer" OR "wordpress designer") ${MARKETPLACE_EXCLUSIONS}` },

  { nicheLabel: "Quran & Tajweed", countryLabel: "Kuwait", gl: "kw", query: `"need a" ("quran tutor" OR "quran teacher" OR "tajweed" OR "arabic teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Private School Tutoring", countryLabel: "Kuwait", gl: "kw", query: `"need a" ("math tutor" OR "english tutor" OR "physics tutor" OR "chemistry tutor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Translation & Writing", countryLabel: "Kuwait", gl: "kw", query: `"need a" ("arabic translator" OR "translator" OR "content writer" OR "copywriter") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Quran & Arabic", countryLabel: "Qatar", gl: "qa", query: `"need a" ("quran tutor" OR "arabic tutor" OR "arabic teacher" OR "translator") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Quran & Arabic", countryLabel: "UAE", gl: "ae", query: `"need a" ("quran tutor" OR "arabic tutor" OR "arabic translator") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Tutoring & Coaching", countryLabel: "UAE", gl: "ae", query: `"need a" ("math tutor" OR "english tutor" OR "life coach" OR "business coach") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Quran & Arabic", countryLabel: "Saudi Arabia", gl: "sa", query: `"need a" ("quran tutor" OR "arabic tutor" OR "arabic translator") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Tutoring & Coaching", countryLabel: "Saudi Arabia", gl: "sa", query: `"need a" ("english tutor" OR "math tutor" OR "life coach" OR "business coach") ${MARKETPLACE_EXCLUSIONS}` },

  { nicheLabel: "Quran & Arabic", countryLabel: "US", gl: "us", query: `"need a" ("quran tutor" OR "arabic tutor" OR "tajweed teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Homeschool & STEM Tutoring", countryLabel: "US", gl: "us", query: `"need a" ("math tutor" OR "science tutor" OR "homeschool teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Coaching & Mentorship", countryLabel: "US", gl: "us", query: `"need a" ("life coach" OR "career coach" OR "business coach") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Writing & Legal", countryLabel: "US", gl: "us", query: `"need a" ("freelance writer" OR "copywriter" OR "legal writer") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "VA & WordPress", countryLabel: "US", gl: "us", query: `"need a" ("virtual assistant" OR "wordpress developer" OR "wordpress designer") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Quran & Tajweed", countryLabel: "Global / Remote", query: `"seeking" ("quran tutor" OR "quran teacher" OR "tajweed teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Arabic & Translation", countryLabel: "Global / Remote", query: `"seeking" ("arabic tutor" OR "arabic teacher" OR "arabic translator") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Academic Tutoring", countryLabel: "Global / Remote", query: `"seeking" ("online tutor" OR "math tutor" OR "english tutor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Coaching & Mentorship", countryLabel: "Global / Remote", query: `"seeking" ("life coach" OR "career coach" OR "business coach") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Copywriting & Ghostwriting", countryLabel: "Global / Remote", query: `"seeking" ("freelance writer" OR "copywriter" OR "ghostwriter") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Legal Writing", countryLabel: "Global / Remote", query: `"seeking" ("legal writer" OR "contract writer" OR "editor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Virtual Assistant", countryLabel: "Global / Remote", query: `"seeking" ("virtual assistant" OR "executive assistant") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "WordPress & Web", countryLabel: "Global / Remote", query: `"seeking" ("wordpress developer" OR "wordpress designer") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Language Teaching", countryLabel: "Global / Remote", query: `"seeking" ("esl teacher" OR "ielts tutor" OR "language tutor") ${MARKETPLACE_EXCLUSIONS}` },

  // === RUN 3 (Queries 81-120): US & NORTH AMERICA PRIME TIME + ALL-NICHE TOP-UP ===
  { nicheLabel: "Quran & Tajweed", countryLabel: "US", gl: "us", query: `"looking for" ("quran tutor" OR "tajweed teacher" OR "hifz teacher" OR "ustadha") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Arabic & Islamic Studies", countryLabel: "US", gl: "us", query: `"looking for" ("arabic tutor" OR "arabic teacher" OR "islamic studies teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Math & Science Tutoring", countryLabel: "US", gl: "us", query: `"looking for" ("math tutor" OR "chemistry tutor" OR "physics tutor" OR "calculus tutor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "English, Reading & SAT Tutoring", countryLabel: "US", gl: "us", query: `"looking for" ("english tutor" OR "reading tutor" OR "sat tutor" OR "writing tutor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Homeschool & Special Ed", countryLabel: "US", gl: "us", query: `"looking for" ("homeschool teacher" OR "homeschool tutor" OR "special education tutor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Life & Mindset Coaching", countryLabel: "US", gl: "us", query: `"looking for" ("life coach" OR "mindset coach" OR "wellness coach") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Career, Executive & ADHD Coaching", countryLabel: "US", gl: "us", query: `"looking for" ("career coach" OR "executive coach" OR "adhd coach" OR "business coach") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Content & Copywriting", countryLabel: "US", gl: "us", query: `"looking for" ("freelance writer" OR "content writer" OR "copywriter" OR "ghostwriter") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Legal Writing & Editing", countryLabel: "US", gl: "us", query: `"looking for" ("legal writer" OR "contract drafting" OR "editor" OR "proofreader") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Translation & Interpretation", countryLabel: "US", gl: "us", query: `"looking for" ("arabic translator" OR "spanish translator" OR "translator" OR "interpreter") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Virtual Assistant", countryLabel: "US", gl: "us", query: `"looking for" ("virtual assistant" OR "executive assistant" OR "admin assistant") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "WordPress & Web", countryLabel: "US", gl: "us", query: `"looking for" ("wordpress developer" OR "wordpress designer" OR "webflow designer") ${MARKETPLACE_EXCLUSIONS}` },

  { nicheLabel: "Quran & Arabic", countryLabel: "Canada", gl: "ca", query: `"need a" ("quran tutor" OR "arabic tutor" OR "tajweed teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "School & Math Tutoring", countryLabel: "Canada", gl: "ca", query: `"need a" ("math tutor" OR "english tutor" OR "science tutor" OR "french tutor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Coaching & Writing", countryLabel: "Canada", gl: "ca", query: `"need a" ("life coach" OR "career coach" OR "freelance writer" OR "copywriter") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Translation & VA", countryLabel: "Canada", gl: "ca", query: `"need a" ("translator" OR "arabic translator" OR "virtual assistant" OR "wordpress") ${MARKETPLACE_EXCLUSIONS}` },

  { nicheLabel: "Quran & Arabic", countryLabel: "UK", gl: "gb", query: `"seeking" ("quran tutor" OR "arabic teacher" OR "tajweed teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Tutoring & Coaching", countryLabel: "UK", gl: "gb", query: `"seeking" ("maths tutor" OR "english tutor" OR "life coach" OR "career coach") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Writing, Translation & VA", countryLabel: "UK", gl: "gb", query: `"seeking" ("freelance writer" OR "copywriter" OR "translator" OR "virtual assistant") ${MARKETPLACE_EXCLUSIONS}` },

  { nicheLabel: "Quran & Tajweed", countryLabel: "Kuwait", gl: "kw", query: `"seeking" ("quran tutor" OR "quran teacher" OR "arabic teacher") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Tutoring & Translation", countryLabel: "Kuwait", gl: "kw", query: `"seeking" ("math tutor" OR "english tutor" OR "arabic translator") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Quran, Arabic & Translation", countryLabel: "Qatar", gl: "qa", query: `"seeking" ("quran tutor" OR "arabic teacher" OR "arabic translator") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Quran, Arabic & Tutoring", countryLabel: "UAE", gl: "ae", query: `"seeking" ("quran tutor" OR "arabic teacher" OR "online tutor") ${MARKETPLACE_EXCLUSIONS}` },
  { nicheLabel: "Coaching, Writing & VA", countryLabel: "UAE", gl: "ae", query: `"seeking" ("life coach" OR "business coach"
