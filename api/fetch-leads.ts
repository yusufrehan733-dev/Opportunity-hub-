import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const ADMIN_FETCH_SECRET = process.env.ADMIN_FETCH_SECRET || "";
const BRIGHTDATA_API_KEY = process.env.BRIGHTDATA_API_KEY || "";
const BRIGHTDATA_SERP_ZONE = process.env.BRIGHTDATA_SERP_ZONE || "serp_api1";

const MAX_QUERIES_PER_CLICK = 4;
const COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6 hours between credit-using runs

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
  company: string;
  skill: string;
  skill_needed: string;
  category: string;
  niche: string;
  tags: string[];
  status: string;
  published_at: string;
  created_at: string;
}

const BIDDING_DOMAINS = [
  "freelancer.com",
  "freelancer.in",
  "upwork.com",
  "fiverr.com",
  "peopleperhour.com",
  "guru.com",
  "truelancer.com",
  "workana.com",
  "99designs.com",
];

export function isBiddingPlatformUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return BIDDING_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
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

/**
 * Rejects blog articles, news stories, tutorials, and bidding platforms across ALL lead types.
 */
export function isArticleOrBiddingNoise(title: string, description: string, url: string): boolean {
  if (!url || isBiddingPlatformUrl(url)) return true;

  const lowerTitle = title.toLowerCase();
  const combined = `${title} ${description}`.toLowerCase();

  const articlePatterns: RegExp[] = [
    /^show\s+hn:/i,
    /^ask\s+hn:/i,
    /\b(how\s+to|step-by-step|ultimate\s+guide|beginner'?s\s+guide|top\s+\d+|best\s+\d+|\d+\s+ways\s+to|\d+\s+tips\s+for)\b/i,
    /\b(new\s+york\s+times|forbes|medium\.com|dev\.to|substack|wikipedia|youtube\.com|youtu\.be)\b/i,
    /\b(place\s+a\s+bid|submit\s+a\s+proposal\s+on\s+(upwork|freelancer|fiverr))\b/i,
  ];

  if (articlePatterns.some((rx) => rx.test(lowerTitle) || rx.test(combined))) {
    return true;
  }

  return false;
}

export function matchesTargetNicheTitle(title: string): boolean {
  const lower = title.toLowerCase();

  const unrelatedRoleRejects =
    /\b(defi|crypto|blockchain|trader|quant|firmware|embedded|devops|sre|kernel|c\+\+|rust\s+engineer|software\s+engineering\s+manager|staff\s+engineer|principal\s+engineer|account\s+executive|sdr|bdr|nurse|pharmacist)\b/i;

  if (unrelatedRoleRejects.test(lower)) {
    return false;
  }

  const targetNichePattern =
    /\b(teacher|teaching|tutor|tutoring|coach|coaching|mentor|mentoring|instructor|educator|professor|lecturer|curriculum|quran|tajweed|nazra|hifz|arabic|esl|ielts|english|math|science|language|translat|localiz|interpret|writer|writing|copywriter|editor|proofread|legal\s+writ|content|wordpress|shopify|webflow|web\s+design|ui\/ux|virtual\s+assistant|\bva\b|customer\s+support|community\s+manager)\b/i;

  return targetNichePattern.test(lower);
}

export function isValidDemandLead(title: string, description: string, url: string): boolean {
  if (isArticleOrBiddingNoise(title, description, url)) return false;

  const combined = `${title} ${description}`.toLowerCase();

  const hardRejects: RegExp[] = [
    /\[\s*for\s*hire\s*\]/i,
    /\bfor\s+hire\b/i,
    /\bi\s+am\s+(a|an)\s+(certified\s+|experienced\s+)?(quran|arabic|english|math|science)?\s*(tutor|teacher|coach|writer|translator|developer|designer|va)\b/i,
    /\bavailable\s+for\s+(hire|tutoring|teaching|coaching|work|projects)\b/i,
    /\boffering\s+(online\s+)?(quran|arabic|tutoring|teaching|coaching|writing|translation)\s+(classes|lessons|services)\b/i,
    /\bcommission\s+only\b/i,
  ];

  if (hardRejects.some((rx) => rx.test(combined))) {
    return false;
  }

  return /\b(looking\s+for|need\s+(a|an|help)|hiring|seeking|in\s+search\s+of|want\s+(a|an)|recommend\s+(a|an)|tutor|teacher|coach|mentor|writer|translator|virtual\s+assistant)\b/i.test(
    combined
  );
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
      pattern: /\b(quran|tajweed|nazra|hifz|qari|qaria|islamic)\b/i,
    },
    {
      label: "Coaching & Mentorship",
      category: "Coaching & Mentorship",
      pattern: /\b(coach|coaching|mentor|mentoring|life\s+coach|career\s+coach|business\s+coach)\b/i,
    },
    {
      label: "Teaching & Tutoring",
      category: "Teaching & Tutoring",
      pattern: /\b(tutor|tutoring|teacher|teaching|instructor|educator|homeschool|curriculum|math|science)\b/i,
    },
    {
      label: "Language & Translation",
      category: "Language & Translation",
      pattern: /\b(arabic|esl|ielts|toefl|english|language|translat|localiz|interpret|urdu)\b/i,
    },
    {
      label: "Writing & Editing",
      category: "Writing & Editing",
      pattern: /\b(writer|writing|copywriter|content|editor|proofread|legal\s+writ)\b/i,
    },
    {
      label: "WordPress & Web",
      category: "WordPress & Web",
      pattern: /\b(wordpress|shopify|webflow|web\s+design|ui\/ux)\b/i,
    },
    {
      label: "Virtual Assistant",
      category: "Virtual Assistant",
      pattern: /\b(virtual\s+assistant|\bva\b|admin\s+support|customer\s+support|community)\b/i,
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
  if (/\b(uk|united\s+kingdom|london|manchester|birmingham)\b/i.test(lower)) return "UK";
  if (/\b(usa|united\s+states|new\s+york|texas|california|florida|est|pst|cst)\b/i.test(lower)) return "US";
  if (/\b(canada|toronto|vancouver|ontario)\b/i.test(lower)) return "Canada";
  if (/\b(uae|dubai|abu\s+dhabi|sharjah)\b/i.test(lower)) return "UAE";
  if (/\b(saudi|riyadh|jeddah|ksa)\b/i.test(lower)) return "Saudi Arabia";
  if (/\b(pakistan|rawalpindi|islamabad|lahore|karachi)\b/i.test(lower)) return "Pakistan";
  if (/\b(australia|sydney|melbourne)\b/i.test(lower)) return "Australia";
  return fallback;
}

export function resolvePaidSearchBudget(params: {
  includePaidSearch?: boolean;
  maxSearchQueries?: number;
  lastPaidRunAt?: string | null;
}): { allowedQueries: number; reason: string } {
  if (!params.includePaidSearch) {
    return { allowedQueries: 0, reason: "Paid/credit search is off by default ($0 run)." };
  }

  if (!BRIGHTDATA_API_KEY) {
    return { allowedQueries: 0, reason: "BRIGHTDATA_API_KEY not configured." };
  }

  if (params.lastPaidRunAt) {
    const elapsed = Date.now() - new Date(params.lastPaidRunAt).getTime();
    if (!Number.isNaN(elapsed) && elapsed < COOLDOWN_MS) {
      return {
        allowedQueries: 0,
        reason: "Cooldown active (6h) to protect Bright Data credits.",
      };
    }
  }

  const requested =
    typeof params.maxSearchQueries === "number" ? params.maxSearchQueries : 3;
  const clamped = Math.max(0, Math.min(Math.floor(requested), MAX_QUERIES_PER_CLICK));
  return { allowedQueries: clamped, reason: "Approved within strict per-click cap." };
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
      name: `SaaS Alert #${i + 1}`,
      platform: "Google Alerts RSS",
      url,
      leadType: "SaaS",
      defaultCountry: "Global / Remote",
    })
  );

  return [
    // 1. DEMAND RSS feeds (Google Alerts — filtered against articles & bidding platforms)
    ...demandEnvFeeds,

    // 2. SUPPLY RSS feeds (Direct roles for Teachers, Tutors, Coaches, Writers, Translators, VAs)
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

    // 3. SAAS RSS feeds (Real SaaS / EdTech / Coaching / Creator companies — NOT articles)
    ...saasEnvFeeds,
  ];
}

function parseFeedEntries(
  xml: string
): Array<{ title: string; link: string; summary: string; company: string; published: string }> {
  const entries: Array<{
    title: string;
    link: string;
    summary: string;
    company: string;
    published: string;
  }> = [];
  const blocks = xml.match(/<(entry|item)\b[\s\S]*?<\/\1>/gi) || [];

  for (const block of blocks) {
    const titleMatch = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    const atomLinkMatch = block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
    const rssLinkMatch = block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i);
    const summaryMatch = block.match(/<(content|summary|description)\b[^>]*>([\s\S]*?)<\/\1>/i);
    const companyMatch = block.match(/<(company|dc:creator|author)\b[^>]*>([\s\S]*?)<\/\1>/i);
    const dateMatch = block.match(/<(published|updated|pubDate)\b[^>]*>([\s\S]*?)<\/\1>/i);

    const rawLink = atomLinkMatch?.[1] || rssLinkMatch?.[1] || "";
    const title = cleanHtmlText(titleMatch?.[1] || "");
    const link = unwrapDestinationUrl(cleanHtmlText(rawLink));
    const summary = cleanHtmlText(summaryMatch?.[2] || "").slice(0, 600);
    const company = cleanHtmlText(companyMatch?.[2] || "");
    const published = dateMatch?.[2]
      ? new Date(cleanHtmlText(dateMatch[2])).toISOString()
      : new Date().toISOString();

    if (title && link && /^https?:\/\//i.test(link)) {
      entries.push({ title, link, summary, company, published });
    }
  }

  return entries;
}

/**
 * Reliable free JSON APIs (no bidding sites, no articles):
 * - HN Algolia comments -> Direct Demand buyer posts (people/founders seeking freelancers/tutors/coaches/writers)
 * - Arbeitnow JSON API -> Direct Supply openings + Real SaaS/EdTech/Coaching companies
 */
async function fetchReliableJsonSources(): Promise<{ leads: NormalizedLead[]; errors: string[] }> {
  const leads: NormalizedLead[] = [];
  const errors: string[] = [];
  const nowIso = new Date().toISOString();

  // A. Direct Demand from HN "Seeking freelancer / Who is hiring" buyer comments (direct contact, no bidding)
  try {
    const hnDemandUrl =
      "https://hn.algolia.com/api/v1/search_by_date?query=%22seeking%20freelancer%22%20OR%20%22looking%20for%20a%20tutor%22%20OR%20%22looking%20for%20a%20coach%22%20OR%20%22looking%20for%20a%20writer%22&tags=comment&hitsPerPage=30";
    const res = await fetch(hnDemandUrl);
    if (res.ok) {
      const data = await res.json();
      for (const hit of data?.hits || []) {
        const rawText = cleanHtmlText(hit.comment_text || "");
        if (!rawText || rawText.length < 40) continue;

        const firstLine = rawText.split(/[.!?]/)[0]?.trim() || rawText.slice(0, 110);
        const title = firstLine.slice(0, 160);
        const url = `https://news.ycombinator.com/item?id=${hit.objectID}`;

        if (!isValidDemandLead(title, rawText)) continue;
        const country = inferCountryFromText(rawText, "Global / Remote");
        const skillInfo = inferSkillDetails(rawText);

        leads.push({
          title,
          description: rawText.slice(0, 600),
          lead_type: "Demand",
          country,
          location: country,
          source: "Direct Client Demand",
          platform: "Direct Community",
          source_url: url,
          contact_url: url,
          company: hit.author || "",
          skill: skillInfo.primarySkill,
          skill_needed: skillInfo.primarySkill,
          category: skillInfo.category,
          niche: skillInfo.primarySkill,
          tags: skillInfo.tags,
          status: "active",
          published_at: hit.created_at || nowIso,
          created_at: nowIso,
        });
      }
    } else {
      errors.push(`HN Demand API: HTTP ${res.status}`);
    }
  } catch (err) {
    errors.push(`HN Demand API: ${err instanceof Error ? err.message : "Unknown error"}`);
  }

  // B. Arbeitnow Public Job Board JSON API -> Direct Supply + Real SaaS Companies (zero articles)
  try {
    const res = await fetch("https://www.arbeitnow.com/api/job-board-api");
    if (res.ok) {
      const data = await res.json();
      const jobs = Array.isArray(data?.data) ? data.data : [];

      for (const job of jobs.slice(0, 80)) {
        const title = cleanHtmlText(job.title || "");
        const url = unwrapDestinationUrl(job.url || "");
        const desc = cleanHtmlText(job.description || title);
        const companyName = cleanHtmlText(job.company_name || "");

        if (!title || !url || isArticleOrBiddingNoise(title, desc, url)) continue;

        const combined = `${title} ${companyName} ${job.location || ""} ${desc}`;
        const country = inferCountryFromText(combined, job.remote ? "Global / Remote" : "Europe");
        const skillInfo = inferSkillDetails(combined);

        // 1) Direct Supply lead when title matches Teachers, Coaches, Writers, Translators, VAs
        if (matchesTargetNicheTitle(title)) {
          leads.push({
            title: title.slice(0, 240),
            description: desc.slice(0, 600) || title,
            lead_type: "Supply",
            country,
            location: job.location || country,
            source: "Arbeitnow Supply",
            platform: "Arbeitnow",
            source_url: url,
            contact_url: url,
            company: companyName,
            skill: skillInfo.primarySkill,
            skill_needed: skillInfo.primarySkill,
            category: skillInfo.category,
            niche: skillInfo.primarySkill,
            tags: skillInfo.tags,
            status: "active",
            published_at: nowIso,
            created_at: nowIso,
          });
        }

        // 2) Real SaaS / EdTech / Coaching / Digital Platform prospect (company-level lead, NOT an article)
        const isSaasOrEdtechCompany =
          /\b(saas|software|platform|edtech|e-learning|learning|academy|coaching|education|language|ai|cloud|app)\b/i.test(
            `${companyName} ${desc.slice(0, 350)}`
          );

        if (companyName && isSaasOrEdtechCompany) {
          leads.push({
            title: `${companyName} — ${title}`.slice(0, 240),
            description: desc.slice(0, 600) || title,
            lead_type: "SaaS",
            country,
            location: job.location || country,
            source: "SaaS & EdTech Companies",
            platform: "Arbeitnow",
            source_url: `${url}#saas`,
            contact_url: url,
            company: companyName,
            skill: skillInfo.primarySkill,
            skill_needed: skillInfo.primarySkill,
            category: skillInfo.category,
            niche: skillInfo.primarySkill,
            tags: skillInfo.tags,
            status: "active",
            published_at: nowIso,
            created_at: nowIso,
          });
        }
      }
    } else {
      errors.push(`Arbeitnow API: HTTP ${res.status}`);
    }
  } catch (err) {
    errors.push(`Arbeitnow API: ${err instanceof Error ? err.message : "Unknown error"}`);
  }

  return { leads, errors };
}

async function fetchFreeFeeds(): Promise<{ leads: NormalizedLead[]; errors: string[] }> {
  const feeds = getRssFeedConfigs();
  const leads: NormalizedLead[] = [];
  const errors: string[] = [];

  const [jsonResult] = await Promise.all([
    fetchReliableJsonSources(),
    ...feeds.map(async (feed) => {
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
          if (isArticleOrBiddingNoise(item.title, item.summary, item.link)) {
            continue;
          }

          if (feed.leadType === "Demand" && !isValidDemandLead(item.title, item.summary, item.link)) {
            continue;
          }

          if (feed.requireTitleNicheMatch && !matchesTargetNicheTitle(item.title)) {
            continue;
          }

          const combinedText = `${item.title} ${item.company} ${item.summary}`;
          const country = inferCountryFromText(
            combinedText,
            feed.defaultCountry || "Global / Remote"
          );
          const skillInfo = inferSkillDetails(combinedText);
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
            contact_url: item.link,
            company: item.company,
            skill: skillInfo.primarySkill,
            skill_needed: skillInfo.primarySkill,
            category: skillInfo.category,
            niche: skillInfo.primarySkill,
            tags: skillInfo.tags,
            status: "active",
            published_at: item.published,
            created_at: nowIso,
          });
        }
      } catch (err) {
        errors.push(`${feed.name}: ${err instanceof Error ? err.message : "Unknown error"}`);
      }
    }),
  ]);

  return {
    leads: [...jsonResult.leads, ...leads],
    errors: [...jsonResult.errors, ...errors],
  };
      }
const GUARDED_SERP_QUERIES: Array<{ query: string; leadType: LeadType; country: string }> = [
  {
    query:
      '"looking for" ("quran tutor" OR "arabic teacher" OR "tajweed teacher") online -site:upwork.com -site:fiverr.com -site:freelancer.com',
    leadType: "Demand",
    country: "Global / Remote",
  },
  {
    query:
      '"looking for" ("online tutor" OR "math teacher" OR "english teacher") parent OR student -site:upwork.com -site:fiverr.com -site:freelancer.com',
    leadType: "Demand",
    country: "Global / Remote",
  },
  {
    query:
      '"looking for" ("life coach" OR "career coach" OR "business coach") client -site:upwork.com -site:fiverr.com -site:freelancer.com',
    leadType: "Demand",
    country: "Global / Remote",
  },
  {
    query:
      '"hiring" ("remote teacher" OR "online coach" OR "freelance writer" OR "translator") -site:upwork.com -site:fiverr.com -site:freelancer.com',
    leadType: "Supply",
    country: "Global / Remote",
  },
];

async function fetchGuardedPaidSerpLeads(allowedQueries: number): Promise<{
  leads: NormalizedLead[];
  queriesExecuted: number;
  errors: string[];
}> {
  if (allowedQueries <= 0) {
    return { leads: [], queriesExecuted: 0, errors: [] };
  }

  const batch = GUARDED_SERP_QUERIES.slice(0, allowedQueries);
  const leads: NormalizedLead[] = [];
  const errors: string[] = [];
  let queriesExecuted = 0;

  for (const item of batch) {
    try {
      const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(item.query)}&num=10&hl=en`;
      const res = await fetch("https://api.brightdata.com/request", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${BRIGHTDATA_API_KEY}`,
        },
        body: JSON.stringify({
          zone: BRIGHTDATA_SERP_ZONE,
          url: searchUrl,
          format: "json",
        }),
      });

      queriesExecuted += 1;

      if (!res.ok) {
        errors.push(`BrightData SERP (${item.leadType}): HTTP ${res.status}`);
        continue;
      }

      const raw = await res.json();
      const bodyObj = typeof raw?.body === "string" ? JSON.parse(raw.body) : raw?.body || raw;
      const organic: Array<{ title?: string; link?: string; description?: string; snippet?: string }> =
        bodyObj?.organic || bodyObj?.results || [];

      for (const hit of organic) {
        const title = cleanHtmlText(hit.title || "");
        const url = unwrapDestinationUrl(hit.link || "");
        const desc = cleanHtmlText(hit.description || hit.snippet || title);

        if (!title || !url || !/^https?:\/\//i.test(url)) continue;
        if (isArticleOrBiddingNoise(title, desc, url)) continue;
        if (item.leadType === "Demand" && !isValidDemandLead(title, desc, url)) continue;

        const combinedText = `${title} ${desc}`;
        const country = inferCountryFromText(combinedText, item.country);
        const skillInfo = inferSkillDetails(combinedText);
        const nowIso = new Date().toISOString();

        leads.push({
          title: title.slice(0, 240),
          description: desc.slice(0, 600),
          lead_type: item.leadType,
          country,
          location: country,
          source: "BrightData SERP (Guarded)",
          platform: "Google Search",
          source_url: url,
          contact_url: url,
          company: "",
          skill: skillInfo.primarySkill,
          skill_needed: skillInfo.primarySkill,
          category: skillInfo.category,
          niche: skillInfo.primarySkill,
          tags: skillInfo.tags,
          status: "active",
          published_at: nowIso,
          created_at: nowIso,
        });
      }
    } catch (err) {
      errors.push(`BrightData SERP error: ${err instanceof Error ? err.message : "Unknown error"}`);
    }
  }

  return { leads, queriesExecuted, errors };
}

function deduplicateLeads(items: NormalizedLead[]): NormalizedLead[] {
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const unique: NormalizedLead[] = [];

  for (const lead of items) {
    const normUrl = `${lead.lead_type}:${lead.source_url.toLowerCase().replace(/\/+$/, "")}`;
    const normTitle = `${lead.lead_type}:${lead.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}`;

    if (seenUrls.has(normUrl) || seenTitles.has(normTitle)) continue;
    seenUrls.add(normUrl);
    seenTitles.add(normTitle);
    unique.push(lead);
  }

  return unique;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (ADMIN_FETCH_SECRET) {
    const providedSecret =
      req.headers["x-admin-secret"] ||
      (typeof req.query.secret === "string" ? req.query.secret : "") ||
      (req.body && typeof req.body.secret === "string" ? req.body.secret : "");

    if (providedSecret !== ADMIN_FETCH_SECRET) {
      return res.status(401).json({ error: "Unauthorized fetch trigger" });
    }
  }

  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return res.status(500).json({ error: "Missing Supabase server credentials" });
  }

  try {
    const body = typeof req.body === "object" && req.body !== null ? req.body : {};
    const includePaidSearch = Boolean(body.includePaidSearch);
    const maxSearchQueries =
      typeof body.maxSearchQueries === "number" ? body.maxSearchQueries : 3;

    let lastPaidRunAt: string | null = null;
    if (includePaidSearch) {
      const { data: latestPaid } = await supabase
        .from("leads")
        .select("created_at")
        .eq("source", "BrightData SERP (Guarded)")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      lastPaidRunAt = latestPaid?.created_at || null;
    }

    const budget = resolvePaidSearchBudget({
      includePaidSearch,
      maxSearchQueries,
      lastPaidRunAt,
    });

    const freeResult = await fetchFreeFeeds();
    const paidResult = await fetchGuardedPaidSerpLeads(budget.allowedQueries);
    const combined = deduplicateLeads([...freeResult.leads, ...paidResult.leads]);

    const byType = {
      Demand: combined.filter((l) => l.lead_type === "Demand").length,
      Supply: combined.filter((l) => l.lead_type === "Supply").length,
      SaaS: combined.filter((l) => l.lead_type === "SaaS").length,
    };

    let savedCount = 0;
    if (combined.length > 0) {
      const { error: upsertError, data: upserted } = await supabase
        .from("leads")
        .upsert(combined, { onConflict: "source_url", ignoreDuplicates: true })
        .select("id");

      if (upsertError) {
        return res.status(500).json({
          error: "Supabase upsert failed",
          message: upsertError.message,
          code: upsertError.code,
          details: upsertError.details,
          hint: upsertError.hint,
        });
      }
      savedCount = upserted?.length ?? combined.length;
    }

    return res.status(200).json({
      ok: true,
      summary: {
        freeFetched: freeResult.leads.length,
        paidFetched: paidResult.leads.length,
        paidQueriesExecuted: paidResult.queriesExecuted,
        paidStatus: budget.reason,
        deduplicatedTotal: combined.length,
        byType,
        savedToSupabase: savedCount,
      },
      warnings: [...freeResult.errors, ...paidResult.errors],
    });
  } catch (err) {
    return res.status(500).json({
      error: "Unexpected fetch-leads failure",
      details: err instanceof Error ? err.message : "Unknown error",
    });
  }
       }
