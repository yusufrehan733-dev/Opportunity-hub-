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
  skill: string;
  skill_needed: string;
  category: string;
  niche: string;
  tags: string[];
  status: string;
  published_at: string;
  created_at: string;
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

export function isValidDemandLead(title: string, description: string): boolean {
  const combined = `${title} ${description}`.toLowerCase();

  const rejectPatterns: RegExp[] = [
    /\[\s*for\s*hire\s*\]/i,
    /\bi\s+am\s+(a|an)\s+(experienced\s+)?(quran|arabic|english|math|science)?\s*(tutor|teacher|coach|writer|translator|developer|designer|va)\b/i,
    /\bavailable\s+for\s+(hire|tutoring|teaching|coaching|work|projects)\b/i,
    /\boffering\s+(online\s+)?(quran|arabic|tutoring|teaching|coaching|writing|translation)\s+(classes|lessons|services)\b/i,
    /\b(academy|institute|coaching\s+center|tuition\s+center)\s+(admissions|enroll|register|hiring\s+commission)\b/i,
    /\bcommission\s+basis\b/i,
    /\bregister\s+as\s+a\s+tutor\b/i,
  ];

  if (rejectPatterns.some((rx) => rx.test(combined))) {
    return false;
  }

  const intentSignals: RegExp[] = [
    /\b(looking\s+for|need\s+(a|an)|hiring|seeking|in\s+search\s+of|want\s+(a|an)|recommend\s+(a|an))\b/i,
    /\b(tutor|teacher|ustad|ustadha|qari|qaria|coach|mentor|writer|copywriter|translator|legal\s+writer|virtual\s+assistant|wordpress)\b/i,
  ];

  return intentSignals.every((rx) => rx.test(combined));
}

export function inferSkillDetails(text: string): {
  primarySkill: string;
  category: string;
  tags: string[];
} {
  const lower = text.toLowerCase();
  const skillMap: Array<{ label: string; category: string; pattern: RegExp }> = [
    {
      label: "Quran & Tajweed",
      category: "Quran & Islamic Studies",
      pattern: /\b(quran|tajweed|nazra|hifz|qari|qaria)\b/i,
    },
    {
      label: "Arabic",
      category: "Language & Translation",
      pattern: /\b(arabic)\b/i,
    },
    {
      label: "Tutoring & Teaching",
      category: "Teaching & Education",
      pattern: /\b(tutor|tutoring|teacher|teaching|instructor|educator|homeschool)\b/i,
    },
    {
      label: "Coaching",
      category: "Coaching & Mentorship",
      pattern: /\b(coach|coaching|mentor|mentoring)\b/i,
    },
    {
      label: "Languages & ESL",
      category: "Language & Translation",
      pattern: /\b(esl|ielts|toefl|english\s+teacher|language\s+tutor|urdu|french|spanish)\b/i,
    },
    {
      label: "Writing & Editing",
      category: "Freelancing & Business",
      pattern: /\b(writer|writing|copywriter|content|editor|proofread)\b/i,
    },
    {
      label: "Legal Writing",
      category: "Freelancing & Business",
      pattern: /\b(legal\s+writ|paralegal|contract\s+draft)\b/i,
    },
    {
      label: "Translation",
      category: "Language & Translation",
      pattern: /\b(translat|localiz|interpret)\b/i,
    },
    {
      label: "WordPress & Web",
      category: "Technology",
      pattern: /\b(wordpress|shopify|webflow|web\s+design|ui\/ux)\b/i,
    },
    {
      label: "Virtual Assistant",
      category: "Freelancing & Business",
      pattern: /\b(virtual\s+assistant|\bva\b|admin\s+support|customer\s+support)\b/i,
    },
  ];

  const matched = skillMap.filter((s) => s.pattern.test(lower));
  if (matched.length === 0) {
    return {
      primarySkill: "Teaching & Services",
      category: "Freelancing & Business",
      tags: ["General"],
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
  additiveKeywordBoost?: RegExp;
}

function getFreeFeedConfigs(): FeedConfig[] {
  const customDemandUrls = (process.env.GOOGLE_ALERTS_DEMAND_FEEDS || "")
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean);

  const customDemandFeeds: FeedConfig[] = customDemandUrls.map((url, idx) => ({
    name: `Google Alerts Demand #${idx + 1}`,
    platform: "Google Alerts RSS",
    url,
    leadType: "Demand",
    defaultCountry: "Global / Remote",
  }));

  return [
    ...customDemandFeeds,
    // Free Demand feeds (tutors, Quran/Arabic teachers, coaches, writers, translators, VA)
    {
      name: "Reddit r/tutor Demand",
      platform: "Reddit",
      url: "https://www.reddit.com/r/tutor/new/.rss",
      leadType: "Demand",
    },
    {
      name: "Reddit r/learn_arabic Demand",
      platform: "Reddit",
      url: "https://www.reddit.com/r/learn_arabic/new/.rss",
      leadType: "Demand",
    },
    {
      name: "Reddit r/forhire Demand",
      platform: "Reddit",
      url: "https://www.reddit.com/r/forhire/search.rss?q=hiring+OR+looking+for+tutor+OR+teacher+OR+coach+OR+writer+OR+translator&restrict_sr=1&sort=new",
      leadType: "Demand",
    },
    {
      name: "Reddit r/HireaWriter Demand",
      platform: "Reddit",
      url: "https://www.reddit.com/r/HireaWriter/search.rss?q=hiring+OR+looking+for&restrict_sr=1&sort=new",
      leadType: "Demand",
    },

    // Supply feeds preserved + additive Teachers & Coaches
    {
      name: "Remotive Supply",
      platform: "Remotive",
      url: "https://remotive.com/remote-jobs/feed",
      leadType: "Supply",
      additiveKeywordBoost:
        /\b(teacher|teaching|tutor|tutoring|coach|coaching|instructor|educator|curriculum|academic|writer|editor|translator|support|virtual\s+assistant|wordpress)\b/i,
    },
    {
      name: "WeWorkRemotely Supply",
      platform: "We Work Remotely",
      url: "https://weworkremotely.com/remote-jobs.rss",
      leadType: "Supply",
      additiveKeywordBoost:
        /\b(teacher|teaching|tutor|coach|coaching|educator|writer|copywriter|translator|support|virtual\s+assistant|wordpress)\b/i,
    },
    {
      name: "Reddit r/Teachers Supply",
      platform: "Reddit",
      url: "https://www.reddit.com/r/Teachers/search.rss?q=hiring+OR+online+teacher+OR+remote+tutor+OR+coach&restrict_sr=1&sort=new",
      leadType: "Supply",
    },

    // SaaS / Specialist feeds preserved + additive Teachers & Coaches
    {
      name: "Reddit Online Teachers SaaS",
      platform: "Reddit",
      url: "https://www.reddit.com/r/OnlineESLTeaching/new/.rss",
      leadType: "SaaS",
    },
    {
      name: "Reddit Coaching & Educators SaaS",
      platform: "Reddit",
      url: "https://www.reddit.com/r/lifecoaching/new/.rss",
      leadType: "SaaS",
    },
    {
      name: "Reddit Freelance Writers SaaS",
      platform: "Reddit",
      url: "https://www.reddit.com/r/freelanceWriters/new/.rss",
      leadType: "SaaS",
    },
  ];
}

function parseFeedEntries(
  xml: string
): Array<{ title: string; link: string; summary: string; published: string }> {
  const entries: Array<{ title: string; link: string; summary: string; published: string }> = [];
  const blocks = xml.match(/<(entry|item)\b[\s\S]*?<\/\1>/gi) || [];

  for (const block of blocks) {
    const titleMatch = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    const atomLinkMatch = block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
    const rssLinkMatch = block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i);
    const summaryMatch = block.match(/<(content|summary|description)\b[^>]*>([\s\S]*?)<\/\1>/i);
    const dateMatch = block.match(/<(published|updated|pubDate)\b[^>]*>([\s\S]*?)<\/\1>/i);

    const rawLink = atomLinkMatch?.[1] || rssLinkMatch?.[1] || "";
    const title = cleanHtmlText(titleMatch?.[1] || "");
    const link = unwrapDestinationUrl(cleanHtmlText(rawLink));
    const summary = cleanHtmlText(summaryMatch?.[2] || "").slice(0, 600);
    const published = dateMatch?.[2]
      ? new Date(cleanHtmlText(dateMatch[2])).toISOString()
      : new Date().toISOString();

    if (title && link && /^https?:\/\//i.test(link)) {
      entries.push({ title, link, summary, published });
    }
  }

  return entries;
}

async function fetchFreeFeeds(): Promise<{ leads: NormalizedLead[]; errors: string[] }> {
  const feeds = getFreeFeedConfigs();
  const leads: NormalizedLead[] = [];
  const errors: string[] = [];

  await Promise.all(
    feeds.map(async (feed) => {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12000);
        const res = await fetch(feed.url, {
          headers: {
            "User-Agent": "OpportunityHubBot/1.0 (+https://opportunity-hub-umber.vercel.app)",
            Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml",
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
          const combinedText = `${item.title} ${item.summary}`;

          if (feed.leadType === "Demand" && !isValidDemandLead(item.title, item.summary)) {
            continue;
          }

          if (feed.additiveKeywordBoost && !feed.additiveKeywordBoost.test(combinedText)) {
            continue;
          }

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
    })
  );

  return { leads, errors };
}
const GUARDED_SERP_QUERIES: Array<{ query: string; leadType: LeadType; country: string }> = [
  {
    query: '"looking for" ("quran tutor" OR "arabic teacher" OR "tajweed teacher") online',
    leadType: "Demand",
    country: "Global / Remote",
  },
  {
    query: '"looking for" ("online tutor" OR "math teacher" OR "english teacher") parent OR student',
    leadType: "Demand",
    country: "Global / Remote",
  },
  {
    query: '"looking for" ("life coach" OR "career coach" OR "business coach") client',
    leadType: "Demand",
    country: "Global / Remote",
  },
  {
    query: '"hiring" ("remote teacher" OR "online coach" OR "freelance writer" OR "translator")',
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
        if (item.leadType === "Demand" && !isValidDemandLead(title, desc)) continue;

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
    const normUrl = lead.source_url.toLowerCase().replace(/\/+$/, "");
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
