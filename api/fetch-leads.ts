import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function readEnv(key: string): string {
  const val = process.env[key];
  return typeof val === "string" ? val.trim() : "";
}

const SUPABASE_URL = readEnv("SUPABASE_URL") || readEnv("NEXT_PUBLIC_SUPABASE_URL");
const SUPABASE_SERVICE_ROLE_KEY = readEnv("SUPABASE_SERVICE_ROLE_KEY");
const SEARLO_API_KEY = readEnv("SEARLO_API_KEY");

// Pace 1: 100 queries/day max (~30 days on 3,000 free Searlo credits at 1 credit /search/web call)
const SEARLO_DAILY_CAP = 100;
const MAX_QUERIES_PER_CLICK = 8;
const DAILY_QUERY_CEILING = 100;
const COOLDOWN_MS = 15 * 60 * 1000;
const DEMAND_MAX_AGE_HOURS = 720;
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

export function isFreshDemandLead(publishedIso?: string | null): boolean {
  if (!publishedIso) return true;
  const ms = new Date(publishedIso).getTime();
  if (Number.isNaN(ms)) return true;
  const age = Date.now() - ms;
  return age >= -10 * 60 * 1000 && age <= DEMAND_MAX_AGE_HOURS * 60 * 60 * 1000;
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
  return /\b(for\s+hire|i\s+am\s+(a|an)|i'?m\s+(a|an)|my\s+name\s+is|with\s+over\s+\d+\s+years|years['’]?\s+experience|available\s+for\s+(hire|tutoring|teaching|coaching|work|projects)|offering\s+(online\s+)?(quran|arabic|tutoring|teaching|coaching|writing|translation)|book\s+(a|your)\s+(free\s+)?(consultation|call|session|taster)|free\s+(consultation|discovery\s+call|taster\s+session)|schedule\s+a\s+(no[- ]cost|free)\s+consultation|my\s+(services|portfolio|approach|story|book|blog|rates|packages)|our\s+(services|team|agency|programmes|programs|clients)|join\s+my\s+mailing\s+list|sign\s+up\s+(to|for)\s+(our|my)\s+newsletter|testimonials|client\s+feedback|google\s+rating|based\s+on\s+\d+\s+reviews|trading\s+name\s+of|registered\s+in\s+england|company\s+no\.?|all\s+rights\s+reserved|privacy\s+policy|cookie\s+policy|register\s+as\s+a\s+tutor|are\s+you\s+looking\s+for\s+(a|an)|looking\s+for\s+a\s+\w+\s+who\s+doesn['’]?t|i\s+help\s+(people|brands|clients|professionals)|when\s+you\s+work\s+with\s+me|want\s+to\s+work\s+with\s+me|get\s+in\s+touch\s+for\s+your\s+free|become\s+a\s+full[- ]?time\s+freelance|coaching\s+hours|platforms?\s+to\s+join)\b/i.test(
    combined
  );
}

export function isValidDemandLead(title: string, description: string, url: string, publishedIso?: string | null): boolean {
  if (!isFreshDemandLead(publishedIso) || isArticleOrMarketplaceNoise(title, description, url)) return false;
  if (isSellerOrAgencyPitch(title, description)) return false;

  const combined = `${title} ${description}`.toLowerCase();
  if (/\[\s*for\s*hire\s*\]|\bcommission\s+only\b|\b(agency|agencies|studio|studios|recruiter|recruiting\s+firm|staffing\s+agency)\b/i.test(combined)) {
    return false;
  }

  return /\b(looking\s+for\s+(a|an|my|someone)|need\s+(a|an|help|someone)|seeking\s+(a|an)|in\s+search\s+of|want\s+(a|an)|recommend\s+(a|an)|recommendations\s+for|anyone\s+know\s+(a|an|any)|can\s+anyone\s+recommend|tutor|teacher|coach|mentor|writer|copywriter|editor|translator|virtual\s+assistant|wordpress)\b/i.test(
    combined
  );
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
export function inferSkillDetails(text: string): { primarySkill: string; category: string; tags: string[] } {
  const skillMap: Array<{ label: string; pattern: RegExp }> = [
    { label: "Quran & Islamic Studies", pattern: /\b(quran|tajweed|nazra|hifz|qari|qaria|islamic|ustadha)\b/i },
    { label: "Coaching & Mentorship", pattern: /\b(coach|coaching|mentor|mentoring|life\s+coach|career\s+coach|business\s+coach|adhd\s+coach|study\s+coach)\b/i },
    { label: "Teaching & Tutoring", pattern: /\b(tutor|tutoring|teacher|teaching|instructor|educator|homeschool|curriculum|math|science|igcse|gcse|ib|sat)\b/i },
    { label: "Language & Translation", pattern: /\b(arabic|esl|ielts|toefl|english|language|translat|localiz|interpret|urdu|french)\b/i },
    { label: "Writing & Editing", pattern: /\b(writer|writing|copywriter|ghostwriter|content|editor|proofread|legal\s+writ)\b/i },
    { label: "WordPress & Web", pattern: /\b(wordpress|shopify|webflow|web\s+design|ui\/ux)\b/i },
    { label: "Virtual Assistant", pattern: /\b(virtual\s+assistant|executive\s+assistant|\bva\b|admin\s+support|customer\s+support|community)\b/i },
  ];
  const matched = skillMap.filter((s) => s.pattern.test(text));
  const primary = matched[0]?.label || "Teaching & Tutoring";
  return { primarySkill: primary, category: primary, tags: matched.length ? matched.map((m) => m.label) : [primary] };
}

export function inferCountryFromText(text: string, fallback = "Global / Remote"): string {
  if (/\b(kuwait|kuwait\s+city|hawalli|salmiya|ahmadi|jahra|kwd)\b/i.test(text)) return "Kuwait";
  if (/\b(uae|united\s+arab\s+emirates|dubai|abu\s+dhabi|sharjah|ajman|aed)\b/i.test(text)) return "UAE";
  if (/\b(saudi|saudi\s+arabia|riyadh|jeddah|dammam|makkah|madinah|ksa|sar)\b/i.test(text)) return "Saudi Arabia";
  if (/\b(qatar|doha|al\s+wakrah|al\s+rayyan|qar)\b/i.test(text)) return "Qatar";
  if (/\b(bahrain|manama|riffa|muharraq|bhd)\b/i.test(text)) return "Bahrain";
  if (/\b(oman|muscat|salalah|sohar|omr)\b/i.test(text)) return "Oman";
  if (/\b(uk|united\s+kingdom|england|scotland|london|manchester|birmingham|leeds|gbp|£)\b/i.test(text)) return "UK";
  if (/\b(usa|united\s+states|new\s+york|texas|california|florida|chicago|est|pst|cst)\b/i.test(text)) return "US";
  if (/\b(canada|toronto|vancouver|montreal|calgary|ottawa|ontario|cad)\b/i.test(text)) return "Canada";
  if (/\b(australia|sydney|melbourne|brisbane|perth|aud)\b/i.test(text)) return "Australia";
  if (/\b(pakistan|rawalpindi|islamabad|lahore|karachi|pkr)\b/i.test(text)) return "Pakistan";
  return fallback;
}

export function matchesTargetNiche(text: string, targetNiche?: string | null): boolean {
  const filter = (targetNiche || "").trim().toLowerCase();
  if (!filter || filter === "all") return true;
  const skill = inferSkillDetails(text);
  return (
    skill.primarySkill.toLowerCase().includes(filter) ||
    skill.tags.some((t) => t.toLowerCase().includes(filter)) ||
    text.toLowerCase().includes(filter)
  );
}

export function matchesTargetCountry(resolvedCountry: string, rawText: string, targetCountry?: string | null): boolean {
  const filter = (targetCountry || "").trim().toLowerCase();
  if (!filter || filter === "all") return true;
  if (filter === "gulf" || filter === "gcc") {
    return new Set(["Kuwait", "UAE", "Saudi Arabia", "Qatar", "Bahrain", "Oman"]).has(resolvedCountry);
  }
  const cLower = resolvedCountry.toLowerCase();
  const tLower = rawText.toLowerCase();
  if (filter === "uk" || filter === "gb") return cLower === "uk" || /\b(uk|united kingdom|england|scotland|london)\b/i.test(tLower);
  if (filter === "us" || filter === "usa") return cLower === "us" || /\b(us|usa|united states)\b/i.test(tLower);
  if (filter === "uae") return cLower === "uae" || /\b(uae|dubai|abu dhabi|sharjah)\b/i.test(tLower);
  if (filter === "saudi" || filter === "ksa") return cLower === "saudi arabia" || /\b(saudi|ksa|riyadh|jeddah)\b/i.test(tLower);
  return cLower === filter || cLower.includes(filter) || tLower.includes(filter);
}

export function passesStrictLeadFilters(opts: {
  leadType: LeadType;
  title: string;
  description: string;
  url: string;
  publishedIso?: string | null;
  country: string;
  targetCountry?: string | null;
  targetNiche?: string | null;
}): boolean {
  const combined = `${opts.title} ${opts.description}`;
  if (!matchesTargetNiche(combined, opts.targetNiche)) return false;
  if (!matchesTargetCountry(opts.country, combined, opts.targetCountry)) return false;

  if (opts.leadType === "Demand") {
    return isGoldDemandLead(opts.title, opts.description, opts.url, opts.publishedIso);
  }
  if (opts.leadType === "SaaS") {
    return isFreshGeneralLead(opts.publishedIso) && isValidSpecialistProfileLead(opts.title, opts.description, opts.url);
  }
  return isFreshGeneralLead(opts.publishedIso) && !isArticleOrMarketplaceNoise(opts.title, opts.description, opts.url);
}

export function resolvePaidDemandBudget(params: {
  includePaidSearch?: boolean;
  maxSearchQueries?: number;
  lastPaidRunAt?: string | null;
  todayQueriesUsed?: number;
}): { allowedQueries: number; remainingToday: number; reason: string } {
  const remainingToday = Math.max(0, DAILY_QUERY_CEILING - (params.todayQueriesUsed ?? 0));
  if (!params.includePaidSearch) return { allowedQueries: 0, remainingToday, reason: "Paid Demand search disabled." };
  if (!SEARLO_API_KEY) return { allowedQueries: 0, remainingToday, reason: "SEARLO_API_KEY not configured." };
  if (remainingToday <= 0) return { allowedQueries: 0, remainingToday: 0, reason: `Daily query budget reached (${DAILY_QUERY_CEILING}/day).` };
  if (params.lastPaidRunAt) {
    const elapsed = Date.now() - new Date(params.lastPaidRunAt).getTime();
    if (!Number.isNaN(elapsed) && elapsed < COOLDOWN_MS) {
      return { allowedQueries: 0, remainingToday, reason: "Cooldown active (15m) to pace daily runs." };
    }
  }
  const requested = typeof params.maxSearchQueries === "number" ? params.maxSearchQueries : MAX_QUERIES_PER_CLICK;
  const clamped = Math.max(0, Math.min(Math.floor(requested), MAX_QUERIES_PER_CLICK, SEARLO_DAILY_CAP, remainingToday));
  return { allowedQueries: clamped, remainingToday: remainingToday - clamped, reason: `Approved (${clamped} queries; ${remainingToday - clamped} left today).` };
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
  return (envValue || "").split(",").map((u) => u.trim()).filter((u) => /^https?:\/\//i.test(u));
}

function getRssFeedConfigs(): FeedConfig[] {
  const demandEnv = parseEnvFeedUrls(readEnv("GOOGLE_ALERTS_DEMAND_FEEDS")).map((url, i) => ({
    name: `Demand Alert #${i + 1}`, platform: "Google Alerts RSS", url, leadType: "Demand" as const, defaultCountry: "Global / Remote",
  }));
  const supplyEnv = parseEnvFeedUrls(readEnv("GOOGLE_ALERTS_SUPPLY_FEEDS")).map((url, i) => ({
    name: `Supply Alert #${i + 1}`, platform: "Google Alerts RSS", url, leadType: "Supply" as const, defaultCountry: "Global / Remote",
  }));
  const saasEnv = parseEnvFeedUrls(readEnv("GOOGLE_ALERTS_SAAS_FEEDS")).map((url, i) => ({
    name: `SaaS Person Alert #${i + 1}`, platform: "Google Alerts RSS", url, leadType: "SaaS" as const, defaultCountry: "Global / Remote",
  }));

  return [
    ...demandEnv,
    ...supplyEnv,
    ...saasEnv,
    { name: "Remotive Supply", platform: "Remotive", url: "https://remotive.com/remote-jobs/feed", leadType: "Supply", requireTitleNicheMatch: true },
    { name: "WeWorkRemotely Supply", platform: "We Work Remotely", url: "https://weworkremotely.com/remote-jobs.rss", leadType: "Supply", requireTitleNicheMatch: true },
    { name: "Jobicy Supply", platform: "Jobicy", url: "https://jobicy.com/feed/newjobs", leadType: "Supply", requireTitleNicheMatch: true },
    { name: "Working Nomads Supply", platform: "Working Nomads", url: "https://www.workingnomads.com/jobs?format=rss", leadType: "Supply", requireTitleNicheMatch: true },
    { name: "Himalayas Supply", platform: "Himalayas", url: "https://himalayas.app/jobs/rss", leadType: "Supply", requireTitleNicheMatch: true },
  ];
}

function parseFeedEntries(xml: string) {
  const entries: Array<{ title: string; link: string; summary: string; author: string; published: string | null }> = [];
  for (const block of xml.match(/<(entry|item)\b[\s\S]*?<\/\1>/gi) || []) {
    const title = cleanHtmlText(block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");
    const rawLink = block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i)?.[1] || block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i)?.[1] || "";
    const link = unwrapDestinationUrl(cleanHtmlText(rawLink));
    const summary = cleanHtmlText(block.match(/<(content|summary|description)\b[^>]*>([\s\S]*?)<\/\1>/i)?.[2] || "").slice(0, 700);
    const author = cleanHtmlText(block.match(/<(?:author|dc:creator)\b[^>]*>([\s\S]*?)<\/(?:author|dc:creator)>/i)?.[1] || "").replace(/^\/u\//i, "").trim();
    const rawDate = block.match(/<(published|updated|pubDate)\b[^>]*>([\s\S]*?)<\/\1>/i)?.[2];
    const parsedDate = rawDate ? new Date(cleanHtmlText(rawDate)) : null;
    const published = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : null;
    if (title && link && /^https?:\/\//i.test(link)) entries.push({ title, link, summary, author, published });
  }
  return entries;
}

function formatIndividualSaasCard(opts: {
  personName: string;
  skill: string;
  country: string;
  contactEmail?: string;
  websiteUrl?: string;
  profileUrl: string;
}): string {
  const contactParts = [
    opts.contactEmail ? `Email: ${opts.contactEmail}` : "",
    opts.websiteUrl && opts.websiteUrl !== opts.profileUrl ? `Web: ${opts.websiteUrl}` : "",
    `Profile: ${opts.profileUrl}`,
  ].filter(Boolean);
  return `${opts.personName} | ${opts.skill} | ${opts.country} | ${contactParts.join(" • ")}`;
}

async function fetchFreeSaasProfiles(targetCountry = "ALL", targetNiche = "ALL"): Promise<{ leads: NormalizedLead[]; errors: string[] }> {
  const leads: NormalizedLead[] = [];
  const errors: string[] = [];
  const nowIso = new Date().toISOString();

  const nicheQueries = [
    "quran teacher",
    "arabic tutor",
    "online tutor",
    "math tutor",
    "ielts tutor",
    "life coach",
    "career coach",
    "freelance writer",
    "copywriter",
    "translator",
    "virtual assistant",
    "wordpress designer",
  ];

  await Promise.all(
    nicheQueries.map(async (q) => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 9000);
        const res = await fetch(
          `https://public.api.bsky.app/xrpc/app.bsky.actor.searchActors?q=${encodeURIComponent(q)}&limit=10`,
          { signal: controller.signal, headers: { Accept: "application/json" } }
        );
        clearTimeout(timer);
        if (!res.ok) return void errors.push(`Bluesky (${q}): HTTP ${res.status}`);

        const data = (await res.json()) as {
          actors?: Array<{ handle?: string; displayName?: string; description?: string; indexedAt?: string }>;
        };
        for (const actor of data.actors || []) {
          const handle = (actor.handle || "").trim();
          if (!handle) continue;
          const profileUrl = `https://bsky.app/profile/${handle}`;
          const personName = cleanHtmlText(actor.displayName || handle);
          const bio = cleanHtmlText(actor.description || "");
          if (!bio) continue;

          const combined = `${personName} ${bio}`;
          const country = inferCountryFromText(combined, "Global / Remote");
          const pubIso = actor.indexedAt || nowIso;
          if (!passesStrictLeadFilters({ leadType: "SaaS", title: personName, description: bio, url: profileUrl, publishedIso: pubIso, country, targetCountry, targetNiche })) continue;

          const skillInfo = inferSkillDetails(combined);
          const email = extractDirectEmail(bio);
          const websiteUrl = extractPortfolioUrl(bio, profileUrl);

          leads.push({
            title: `${personName} — ${skillInfo.primarySkill}`.slice(0, 240),
            description: formatIndividualSaasCard({ personName, skill: skillInfo.primarySkill, country, contactEmail: email, websiteUrl, profileUrl }),
            lead_type: "SaaS",
            country,
            location: country,
            source: "Bluesky Specialist Search",
            platform: "Bluesky",
            source_url: profileUrl,
            contact_url: websiteUrl,
            contact_email: email,
            contact_name: personName,
            name: personName,
            skill: skillInfo.primarySkill,
            skill_needed: skillInfo.primarySkill,
            category: skillInfo.category,
            niche: skillInfo.primarySkill,
            tags: skillInfo.tags,
            status: "active",
            published_at: pubIso,
            created_at: nowIso,
          });
        }
      } catch (err) {
        errors.push(`Bluesky (${q}): ${err instanceof Error ? err.message : "Unknown error"}`);
      }
    })
  );

  const mastodonQueries = ["tutor", "quran", "arabic", "coach", "writer", "translator", "virtual assistant", "wordpress"];
  await Promise.all(
    mastodonQueries.map(async (q) => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 9000);
        const res = await fetch(
          `https://mastodon.social/api/v2/search?q=${encodeURIComponent(q)}&type=accounts&limit=10`,
          { signal: controller.signal, headers: { Accept: "application/json" } }
        );
        clearTimeout(timer);
        if (!res.ok) return void errors.push(`Mastodon (${q}): HTTP ${res.status}`);

        const data = (await res.json()) as {
          accounts?: Array<{
            username?: string;
            display_name?: string;
            note?: string;
            url?: string;
            bot?: boolean;
            fields?: Array<{ name?: string; value?: string }>;
          }>;
        };
        for (const acc of data.accounts || []) {
          if (acc.bot) continue;
          const profileUrl = unwrapDestinationUrl(acc.url || "");
          if (!profileUrl || !/^https?:\/\//i.test(profileUrl)) continue;
          const personName = cleanHtmlText(acc.display_name || acc.username || "");
          const fieldsText = (acc.fields || []).map((f) => `${cleanHtmlText(f.name || "")}: ${cleanHtmlText(f.value || "")}`).join(" ");
          const bio = `${cleanHtmlText(acc.note || "")} ${fieldsText}`.trim();
          if (!personName || !bio) continue;

          const combined = `${personName} ${bio}`;
          const country = inferCountryFromText(combined, "Global / Remote");
          if (!passesStrictLeadFilters({ leadType: "SaaS", title: personName, description: bio, url: profileUrl, publishedIso: nowIso, country, targetCountry, targetNiche })) continue;

          const skillInfo = inferSkillDetails(combined);
          const email = extractDirectEmail(bio);
          const websiteUrl = extractPortfolioUrl(bio, profileUrl);

          leads.push({
            title: `${personName} — ${skillInfo.primarySkill}`.slice(0, 240),
            description: formatIndividualSaasCard({ personName, skill: skillInfo.primarySkill, country, contactEmail: email, websiteUrl, profileUrl }),
            lead_type: "SaaS",
            country,
            location: country,
            source: "Mastodon Specialist Search",
            platform: "Mastodon",
            source_url: profileUrl,
            contact_url: websiteUrl,
            contact_email: email,
            contact_name: personName,
            name: personName,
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
        errors.push(`Mastodon (${q}): ${err instanceof Error ? err.message : "Unknown error"}`);
      }
    })
  );

  return { leads: leads.slice(0, MAX_FREE_LEADS_PER_BUCKET), errors };
                                         }
async function fetchFreeFeeds(targetCountry = "ALL", targetNiche = "ALL"): Promise<{ leads: NormalizedLead[]; errors: string[] }> {
  const leads: NormalizedLead[] = [];
  const errors: string[] = [];

  const [saasProfileResult] = await Promise.all([
    fetchFreeSaasProfiles(targetCountry, targetNiche),
    Promise.all(
      getRssFeedConfigs().map(async (feed) => {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 12000);
          const res = await fetch(feed.url, {
            headers: { "User-Agent": "Mozilla/5.0 (compatible; OpportunityHub/1.0)", Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*" },
            signal: controller.signal,
          });
          clearTimeout(timer);
          if (!res.ok) return void errors.push(`${feed.name}: HTTP ${res.status}`);

          for (const item of parseFeedEntries(await res.text())) {
            if (feed.requireTitleNicheMatch && !matchesTargetNicheTitle(item.title)) continue;

            const combined = `${item.title} ${item.summary}`;
            const country = inferCountryFromText(combined, feed.defaultCountry || "Global / Remote");
            const nowIso = new Date().toISOString();
            const pubIso = item.published || nowIso;

            if (!passesStrictLeadFilters({ leadType: feed.leadType, title: item.title, description: item.summary, url: item.link, publishedIso: pubIso, country, targetCountry, targetNiche })) {
              continue;
            }

            const skillInfo = inferSkillDetails(combined);
            leads.push({
              title: item.title.slice(0, 240), description: item.summary || item.title, lead_type: feed.leadType,
              country, location: country, source: feed.name, platform: feed.platform, source_url: item.link,
              contact_url: feed.leadType === "SaaS" ? extractPortfolioUrl(combined, item.link) : item.link,
              contact_email: extractDirectEmail(combined), contact_name: item.author || "", name: item.author || "",
              skill: skillInfo.primarySkill, skill_needed: skillInfo.primarySkill, category: skillInfo.category,
              niche: skillInfo.primarySkill, tags: skillInfo.tags, status: "active", published_at: pubIso, created_at: nowIso,
            });
          }
        } catch (err) {
          errors.push(`${feed.name}: ${err instanceof Error ? err.message : "Unknown error"}`);
        }
      })
    ),
  ]);

  const allSaas = [...saasProfileResult.leads, ...leads.filter((l) => l.lead_type === "SaaS")].slice(0, MAX_FREE_LEADS_PER_BUCKET);

  return {
    leads: [
      ...leads.filter((l) => l.lead_type === "Demand").slice(0, MAX_FREE_LEADS_PER_BUCKET),
      ...leads.filter((l) => l.lead_type === "Supply").slice(0, MAX_FREE_LEADS_PER_BUCKET),
      ...allSaas,
    ],
    errors: [...errors, ...saasProfileResult.errors],
  };
}

const MARKETPLACE_EXCLUSIONS =
  "-site:upwork.com -site:fiverr.com -site:freelancer.com -site:peopleperhour.com -site:guru.com -site:teacheron.com -site:superprof.com -site:preply.com -site:wyzant.com -site:bark.com -site:thumbtack.com -site:italki.com";

const BUYER_COMMUNITY_SITES =
  "(site:reddit.com OR site:quora.com OR site:facebook.com OR site:linkedin.com/posts OR site:x.com OR site:threads.net)";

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
async function fetchSearloDemandLeads(slots: DemandSerpSlot[], targetCountry = "ALL", targetNiche = "ALL") {
  const leads: NormalizedLead[] = [];
  const errors: string[] = [];
  const yieldMap = new Map<string, YieldStat>();
  let queriesExecuted = 0;

  if (!SEARLO_API_KEY) {
    return { leads, queriesExecuted, yieldReport: [], errors: ["SEARLO_API_KEY not configured."] };
  }

  // Cap per-click Searlo calls to 8 and run sequentially with a brief pause to avoid free-tier HTTP 429 limits
  const boundedSlots = slots.slice(0, Math.min(8, SEARLO_DAILY_CAP));

  for (let i = 0; i < boundedSlots.length; i += 1) {
    const item = boundedSlots[i];
    const key = `${item.countryLabel}::${item.nicheLabel}`;
    const stat = yieldMap.get(key) || {
      country: item.countryLabel,
      niche: item.nicheLabel,
      queriesExecuted: 0,
      leadsFound: 0,
    };

    try {
      // Do NOT send dateRestrict: Searlo's free lane rejects it with HTTP 400 DATE_FILTER_UNAVAILABLE
      const params = new URLSearchParams({
        q: `${item.query} 2026`,
      });
      if (item.gl) params.set("gl", item.gl);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(`https://api.searlo.tech/api/v1/search/web?${params.toString()}`, {
        method: "GET",
        headers: {
          "x-api-key": SEARLO_API_KEY,
          Accept: "application/json",
        },
        signal: controller.signal,
      });
      clearTimeout(timer);

      queriesExecuted += 1;
      stat.queriesExecuted += 1;

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        errors.push(`Searlo (${key}): HTTP ${res.status} ${errText.slice(0, 120)}`);
        yieldMap.set(key, stat);
        if (res.status === 429) {
          // Stop further queries in this click if Searlo's shared free-tier rate pool is throttled
          break;
        }
        continue;
      }

      const data = await res.json();
      const hits = Array.isArray(data?.organic)
        ? data.organic
        : Array.isArray(data?.results)
          ? data.results
          : Array.isArray(data?.data?.organic)
            ? data.data.organic
            : Array.isArray(data?.data)
              ? data.data
              : [];

      const nowIso = new Date().toISOString();

      for (const hit of hits) {
        const title = cleanHtmlText(hit.title || "");
        const url = unwrapDestinationUrl(hit.link || hit.url || "");
        const rawSnippet = [
          hit.description || hit.snippet || "",
          hit.comments ? `${hit.comments} comments` : "",
          hit.replies ? `${hit.replies} replies` : "",
          hit.answers ? `${hit.answers} answers` : "",
        ]
          .filter(Boolean)
          .join(" • ");
        const desc = cleanHtmlText(rawSnippet || title);

        const rawDate = hit.date || hit.published_at || hit.published || null;
        const parsedMs = rawDate ? new Date(rawDate).getTime() : Date.now();
        const pubIso = Number.isNaN(parsedMs) ? nowIso : new Date(parsedMs).toISOString();

        if (!title || !url || !/^https?:\/\//i.test(url)) continue;

        const combined = `${title} ${desc}`;
        const country = inferCountryFromText(combined, item.countryLabel);

        if (!passesStrictLeadFilters({
          leadType: "Demand",
          title,
          description: desc,
          url,
          publishedIso: pubIso,
          country,
          targetCountry,
          targetNiche,
        })) {
          continue;
        }

        const skillInfo = inferSkillDetails(combined);
        stat.leadsFound += 1;

        leads.push({
          title: title.slice(0, 240),
          description: desc.slice(0, 600),
          lead_type: "Demand",
          country,
          location: country,
          source: `Searlo Gold Demand (${country} 30d)`,
          platform: "Searlo Web Search",
          source_url: url,
          contact_url: url,
          contact_email: extractDirectEmail(combined),
          contact_name: cleanHtmlText(hit.author || ""),
          name: cleanHtmlText(hit.author || ""),
          skill: skillInfo.primarySkill,
          skill_needed: skillInfo.primarySkill,
          category: skillInfo.category,
          niche: skillInfo.primarySkill,
          tags: skillInfo.tags,
          status: "active",
          published_at: pubIso,
          created_at: nowIso,
        });
      }

      yieldMap.set(key, stat);
    } catch (err) {
      errors.push(`Searlo (${key}): ${err instanceof Error ? err.message : "Unknown error"}`);
      yieldMap.set(key, stat);
    }

    if (i < boundedSlots.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 800));
    }
  }

  return {
    leads,
    queriesExecuted,
    yieldReport: Array.from(yieldMap.values()).sort((a, b) => b.leadsFound - a.leadsFound),
    errors,
  };
}

function deduplicateLeads(items: NormalizedLead[]): NormalizedLead[] {
  const seenUrls = new Set<string>();
  const seenContactUrls = new Set<string>();
  const seenTitleSource = new Set<string>();
  const seenTitles = new Set<string>();

  return items.filter((lead) => {
    const cleanUrl = (lead.source_url || "").trim();
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) return false;
    lead.source_url = cleanUrl;

    const normalizedUrl = cleanUrl.toLowerCase().replace(/\/+$/, "");
    const titleKey = `${lead.lead_type}:${lead.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}`;
    const titleSourceKey = `${lead.title.toLowerCase().trim()}::${(lead.source || "").toLowerCase().trim()}`;

    if (seenUrls.has(normalizedUrl) || seenTitles.has(titleKey) || seenTitleSource.has(titleSourceKey)) {
      return false;
    }

    const rawContact = (lead.contact_url || "").trim();
    const candidateContact = /^https?:\/\//i.test(rawContact) ? rawContact : cleanUrl;
    const normalizedContact = candidateContact.toLowerCase().replace(/\/+$/, "");

    lead.contact_url = seenContactUrls.has(normalizedContact) ? cleanUrl : candidateContact;

    seenUrls.add(normalizedUrl);
    seenContactUrls.add(lead.contact_url.toLowerCase().replace(/\/+$/, ""));
    seenTitleSource.add(titleSourceKey);
    seenTitles.add(titleKey);
    return true;
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const db = getSupabaseClient();
  if (!db) {
    return res.status(500).json({
      ok: false,
      error: "Missing Supabase server credentials",
      details: "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel Environment Variables and redeploy.",
    });
  }

  try {
    const rawBody =
      typeof req.body === "string"
        ? (() => {
            try {
              return JSON.parse(req.body);
            } catch {
              return {};
            }
          })()
        : req.body;
    const body = typeof rawBody === "object" && rawBody !== null ? rawBody : {};

    const includePaidSearch = body.includePaidSearch === undefined ? Boolean(SEARLO_API_KEY) : Boolean(body.includePaidSearch);
    const maxSearchQueries =
      typeof body.maxSearchQueries === "number" && Number.isFinite(body.maxSearchQueries)
        ? body.maxSearchQueries
        : MAX_QUERIES_PER_CLICK;
    const targetCountry = typeof body.targetCountry === "string" && body.targetCountry.trim() ? body.targetCountry.trim() : "ALL";
    const targetNiche = typeof body.targetNiche === "string" && body.targetNiche.trim() ? body.targetNiche.trim() : "ALL";

    let lastPaidRunAt: string | null = null;
    let todayQueriesUsed = 0;

    if (includePaidSearch) {
      try {
        const startOfDayIso = new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString();
        const [{ data: latestPaid }, { data: todayLogs }] = await Promise.all([
          db
            .from("leads")
            .select("created_at")
            .like("source", "Searlo Gold Demand%")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
          db.from("fetch_yield_logs").select("queries_executed").gte("run_at", startOfDayIso),
        ]);
        lastPaidRunAt = latestPaid?.created_at || null;
        todayQueriesUsed = (todayLogs || []).reduce((sum, r) => sum + (Number(r.queries_executed) || 0), 0);
      } catch {
        // Non-fatal pacing lookup fallback; continue with default 0 used today
      }
    }

    const effectiveMaxQueries = Math.min(maxSearchQueries, MAX_QUERIES_PER_CLICK, SEARLO_DAILY_CAP);
    const budget = resolvePaidDemandBudget({
      includePaidSearch,
      maxSearchQueries: effectiveMaxQueries,
      lastPaidRunAt,
      todayQueriesUsed,
    });
    const rotationIndex = Math.floor(new Date().getUTCHours() / 8);
    const slots = selectDemandQueryBatch(budget.allowedQueries, targetCountry, rotationIndex, targetNiche);

    const [freeResult, paidResult] = await Promise.all([
      fetchFreeFeeds(targetCountry, targetNiche),
      budget.allowedQueries > 0
        ? fetchSearloDemandLeads(slots, targetCountry, targetNiche)
        : Promise.resolve({
            leads: [] as NormalizedLead[],
            queriesExecuted: 0,
            yieldReport: [] as YieldStat[],
            errors: [] as string[],
          }),
    ]);

    const combined = deduplicateLeads([...freeResult.leads, ...paidResult.leads]);

    let savedCount = 0;
    if (combined.length > 0) {
      const { error: upsertError, data: upserted } = await db
        .from("leads")
        .upsert(combined, { onConflict: "source_url", ignoreDuplicates: true })
        .select("id");
      if (upsertError) {
        return res.status(500).json({
          ok: false,
          error: "Supabase upsert failed",
          details: upsertError.message,
          hint: upsertError.hint || "",
          code: upsertError.code,
        });
      }
      savedCount = upserted?.length ?? combined.length;
    }

    if (paidResult.yieldReport.length > 0) {
      try {
        await db.from("fetch_yield_logs").insert(
          paidResult.yieldReport.map((y) => ({
            country: y.country,
            niche: y.niche,
            queries_executed: y.queriesExecuted,
            leads_found: y.leadsFound,
          }))
        );
      } catch {
        // Ignore yield log write errors so main JSON response still succeeds
      }
    }

    const summary = {
      demandFreshnessWindow: `${DEMAND_MAX_AGE_HOURS}h`,
      targetCountry,
      targetNiche,
      rotationBatch: (rotationIndex % 3) + 1,
      freeFetched: freeResult.leads.length,
      paidDemandFetched: paidResult.leads.length,
      paidQueriesExecuted: paidResult.queriesExecuted,
      remainingDailyQueries: budget.remainingToday,
      paidStatus: budget.reason,
      deduplicatedTotal: combined.length,
      byType: {
        Demand: combined.filter((l) => l.lead_type === "Demand").length,
        Supply: combined.filter((l) => l.lead_type === "Supply").length,
        SaaS: combined.filter((l) => l.lead_type === "SaaS").length,
      },
      savedToSupabase: savedCount,
    };

    const warnings = [...freeResult.errors, ...paidResult.errors];
    console.log("fetch-leads summary:", JSON.stringify(summary), "warnings:", JSON.stringify(warnings));

    return res.status(200).json({
      ok: true,
      summary,
      yieldReport: paidResult.yieldReport,
      warnings,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: "Unexpected fetch-leads failure",
      details: err instanceof Error ? err.message : "Unknown error",
    });
  }
            }
export function inferSkillDetails(text: string): { primarySkill: string; category: string; tags: string[] } {
  const skillMap: Array<{ label: string; pattern: RegExp }> = [
    { label: "Quran & Islamic Studies", pattern: /\b(quran|tajweed|nazra|hifz|qari|qaria|islamic|ustadha)\b/i },
    { label: "Coaching & Mentorship", pattern: /\b(coach|coaching|mentor|mentoring|life\s+coach|career\s+coach|business\s+coach|adhd\s+coach|study\s+coach)\b/i },
    { label: "Teaching & Tutoring", pattern: /\b(tutor|tutoring|teacher|teaching|instructor|educator|homeschool|curriculum|math|science|igcse|gcse|ib|sat)\b/i },
    { label: "Language & Translation", pattern: /\b(arabic|esl|ielts|toefl|english|language|translat|localiz|interpret|urdu|french)\b/i },
    { label: "Writing & Editing", pattern: /\b(writer|writing|copywriter|ghostwriter|content|editor|proofread|legal\s+writ)\b/i },
    { label: "WordPress & Web", pattern: /\b(wordpress|shopify|webflow|web\s+design|ui\/ux)\b/i },
    { label: "Virtual Assistant", pattern: /\b(virtual\s+assistant|executive\s+assistant|\bva\b|admin\s+support|customer\s+support|community)\b/i },
  ];
  const matched = skillMap.filter((s) => s.pattern.test(text));
  const primary = matched[0]?.label || "Teaching & Tutoring";
  return { primarySkill: primary, category: primary, tags: matched.length ? matched.map((m) => m.label) : [primary] };
}

export function inferCountryFromText(text: string, fallback = "Global / Remote"): string {
  if (/\b(kuwait|kuwait\s+city|hawalli|salmiya|ahmadi|jahra|kwd)\b/i.test(text)) return "Kuwait";
  if (/\b(uae|united\s+arab\s+emirates|dubai|abu\s+dhabi|sharjah|ajman|aed)\b/i.test(text)) return "UAE";
  if (/\b(saudi|saudi\s+arabia|riyadh|jeddah|dammam|makkah|madinah|ksa|sar)\b/i.test(text)) return "Saudi Arabia";
  if (/\b(qatar|doha|al\s+wakrah|al\s+rayyan|qar)\b/i.test(text)) return "Qatar";
  if (/\b(bahrain|manama|riffa|muharraq|bhd)\b/i.test(text)) return "Bahrain";
  if (/\b(oman|muscat|salalah|sohar|omr)\b/i.test(text)) return "Oman";
  if (/\b(uk|united\s+kingdom|england|scotland|london|manchester|birmingham|leeds|gbp|£)\b/i.test(text)) return "UK";
  if (/\b(usa|united\s+states|new\s+york|texas|california|florida|chicago|est|pst|cst)\b/i.test(text)) return "US";
  if (/\b(canada|toronto|vancouver|montreal|calgary|ottawa|ontario|cad)\b/i.test(text)) return "Canada";
  if (/\b(australia|sydney|melbourne|brisbane|perth|aud)\b/i.test(text)) return "Australia";
  if (/\b(pakistan|rawalpindi|islamabad|lahore|karachi|pkr)\b/i.test(text)) return "Pakistan";
  return fallback;
}

export function matchesTargetNiche(text: string, targetNiche?: string | null): boolean {
  const filter = (targetNiche || "").trim().toLowerCase();
  if (!filter || filter === "all") return true;
  const skill = inferSkillDetails(text);
  return (
    skill.primarySkill.toLowerCase().includes(filter) ||
    skill.tags.some((t) => t.toLowerCase().includes(filter)) ||
    text.toLowerCase().includes(filter)
  );
}

export function matchesTargetCountry(resolvedCountry: string, rawText: string, targetCountry?: string | null): boolean {
  const filter = (targetCountry || "").trim().toLowerCase();
  if (!filter || filter === "all") return true;
  if (filter === "gulf" || filter === "gcc") {
    return new Set(["Kuwait", "UAE", "Saudi Arabia", "Qatar", "Bahrain", "Oman"]).has(resolvedCountry);
  }
  const cLower = resolvedCountry.toLowerCase();
  const tLower = rawText.toLowerCase();
  if (filter === "uk" || filter === "gb") return cLower === "uk" || /\b(uk|united kingdom|england|scotland|london)\b/i.test(tLower);
  if (filter === "us" || filter === "usa") return cLower === "us" || /\b(us|usa|united states)\b/i.test(tLower);
  if (filter === "uae") return cLower === "uae" || /\b(uae|dubai|abu dhabi|sharjah)\b/i.test(tLower);
  if (filter === "saudi" || filter === "ksa") return cLower === "saudi arabia" || /\b(saudi|ksa|riyadh|jeddah)\b/i.test(tLower);
  return cLower === filter || cLower.includes(filter) || tLower.includes(filter);
}

export function passesStrictLeadFilters(opts: {
  leadType: LeadType;
  title: string;
  description: string;
  url: string;
  publishedIso?: string | null;
  country: string;
  targetCountry?: string | null;
  targetNiche?: string | null;
}): boolean {
  const combined = `${opts.title} ${opts.description}`;
  if (!matchesTargetNiche(combined, opts.targetNiche)) return false;
  if (!matchesTargetCountry(opts.country, combined, opts.targetCountry)) return false;

  if (opts.leadType === "Demand") {
    return isGoldDemandLead(opts.title, opts.description, opts.url, opts.publishedIso);
  }
  if (opts.leadType === "SaaS") {
    return isFreshGeneralLead(opts.publishedIso) && isValidSpecialistProfileLead(opts.title, opts.description, opts.url);
  }
  return isFreshGeneralLead(opts.publishedIso) && !isArticleOrMarketplaceNoise(opts.title, opts.description, opts.url);
}

export function resolvePaidDemandBudget(params: {
  includePaidSearch?: boolean;
  maxSearchQueries?: number;
  lastPaidRunAt?: string | null;
  todayQueriesUsed?: number;
}): { allowedQueries: number; remainingToday: number; reason: string } {
  const remainingToday = Math.max(0, DAILY_QUERY_CEILING - (params.todayQueriesUsed ?? 0));
  if (!params.includePaidSearch) return { allowedQueries: 0, remainingToday, reason: "Paid Demand search disabled." };
  if (!SEARLO_API_KEY) return { allowedQueries: 0, remainingToday, reason: "SEARLO_API_KEY not configured." };
  if (remainingToday <= 0) return { allowedQueries: 0, remainingToday: 0, reason: `Daily query budget reached (${DAILY_QUERY_CEILING}/day).` };
  if (params.lastPaidRunAt) {
    const elapsed = Date.now() - new Date(params.lastPaidRunAt).getTime();
    if (!Number.isNaN(elapsed) && elapsed < COOLDOWN_MS) {
      return { allowedQueries: 0, remainingToday, reason: "Cooldown active (15m) to pace daily runs." };
    }
  }
  const requested = typeof params.maxSearchQueries === "number" ? params.maxSearchQueries : MAX_QUERIES_PER_CLICK;
  const clamped = Math.max(0, Math.min(Math.floor(requested), MAX_QUERIES_PER_CLICK, SEARLO_DAILY_CAP, remainingToday));
  return { allowedQueries: clamped, remainingToday: remainingToday - clamped, reason: `Approved (${clamped} queries; ${remainingToday - clamped} left today).` };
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
  return (envValue || "").split(",").map((u) => u.trim()).filter((u) => /^https?:\/\//i.test(u));
}

function getRssFeedConfigs(): FeedConfig[] {
  const demandEnv = parseEnvFeedUrls(readEnv("GOOGLE_ALERTS_DEMAND_FEEDS")).map((url, i) => ({
    name: `Demand Alert #${i + 1}`, platform: "Google Alerts RSS", url, leadType: "Demand" as const, defaultCountry: "Global / Remote",
  }));
  const supplyEnv = parseEnvFeedUrls(readEnv("GOOGLE_ALERTS_SUPPLY_FEEDS")).map((url, i) => ({
    name: `Supply Alert #${i + 1}`, platform: "Google Alerts RSS", url, leadType: "Supply" as const, defaultCountry: "Global / Remote",
  }));
  const saasEnv = parseEnvFeedUrls(readEnv("GOOGLE_ALERTS_SAAS_FEEDS")).map((url, i) => ({
    name: `SaaS Person Alert #${i + 1}`, platform: "Google Alerts RSS", url, leadType: "SaaS" as const, defaultCountry: "Global / Remote",
  }));

  return [
    ...demandEnv,
    ...supplyEnv,
    ...saasEnv,
    { name: "Remotive Supply", platform: "Remotive", url: "https://remotive.com/remote-jobs/feed", leadType: "Supply", requireTitleNicheMatch: true },
    { name: "WeWorkRemotely Supply", platform: "We Work Remotely", url: "https://weworkremotely.com/remote-jobs.rss", leadType: "Supply", requireTitleNicheMatch: true },
    { name: "Jobicy Supply", platform: "Jobicy", url: "https://jobicy.com/feed/newjobs", leadType: "Supply", requireTitleNicheMatch: true },
    { name: "Working Nomads Supply", platform: "Working Nomads", url: "https://www.workingnomads.com/jobs?format=rss", leadType: "Supply", requireTitleNicheMatch: true },
    { name: "Himalayas Supply", platform: "Himalayas", url: "https://himalayas.app/jobs/rss", leadType: "Supply", requireTitleNicheMatch: true },
  ];
}

function parseFeedEntries(xml: string) {
  const entries: Array<{ title: string; link: string; summary: string; author: string; published: string | null }> = [];
  for (const block of xml.match(/<(entry|item)\b[\s\S]*?<\/\1>/gi) || []) {
    const title = cleanHtmlText(block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "");
    const rawLink = block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i)?.[1] || block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i)?.[1] || "";
    const link = unwrapDestinationUrl(cleanHtmlText(rawLink));
    const summary = cleanHtmlText(block.match(/<(content|summary|description)\b[^>]*>([\s\S]*?)<\/\1>/i)?.[2] || "").slice(0, 700);
    const author = cleanHtmlText(block.match(/<(?:author|dc:creator)\b[^>]*>([\s\S]*?)<\/(?:author|dc:creator)>/i)?.[1] || "").replace(/^\/u\//i, "").trim();
    const rawDate = block.match(/<(published|updated|pubDate)\b[^>]*>([\s\S]*?)<\/\1>/i)?.[2];
    const parsedDate = rawDate ? new Date(cleanHtmlText(rawDate)) : null;
    const published = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : null;
    if (title && link && /^https?:\/\//i.test(link)) entries.push({ title, link, summary, author, published });
  }
  return entries;
}

function formatIndividualSaasCard(opts: {
  personName: string;
  skill: string;
  country: string;
  contactEmail?: string;
  websiteUrl?: string;
  profileUrl: string;
}): string {
  const contactParts = [
    opts.contactEmail ? `Email: ${opts.contactEmail}` : "",
    opts.websiteUrl && opts.websiteUrl !== opts.profileUrl ? `Web: ${opts.websiteUrl}` : "",
    `Profile: ${opts.profileUrl}`,
  ].filter(Boolean);
  return `${opts.personName} | ${opts.skill} | ${opts.country} | ${contactParts.join(" • ")}`;
}

async function fetchFreeSaasProfiles(targetCountry = "ALL", targetNiche = "ALL"): Promise<{ leads: NormalizedLead[]; errors: string[] }> {
  const leads: NormalizedLead[] = [];
  const errors: string[] = [];
  const nowIso = new Date().toISOString();

  const nicheQueries = [
    "quran teacher",
    "arabic tutor",
    "online tutor",
    "math tutor",
    "ielts tutor",
    "life coach",
    "career coach",
    "freelance writer",
    "copywriter",
    "translator",
    "virtual assistant",
    "wordpress designer",
  ];

  await Promise.all(
    nicheQueries.map(async (q) => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 9000);
        const res = await fetch(
          `https://public.api.bsky.app/xrpc/app.bsky.actor.searchActors?q=${encodeURIComponent(q)}&limit=10`,
          { signal: controller.signal, headers: { Accept: "application/json" } }
        );
        clearTimeout(timer);
        if (!res.ok) return void errors.push(`Bluesky (${q}): HTTP ${res.status}`);

        const data = (await res.json()) as {
          actors?: Array<{ handle?: string; displayName?: string; description?: string; indexedAt?: string }>;
        };
        for (const actor of data.actors || []) {
          const handle = (actor.handle || "").trim();
          if (!handle) continue;
          const profileUrl = `https://bsky.app/profile/${handle}`;
          const personName = cleanHtmlText(actor.displayName || handle);
          const bio = cleanHtmlText(actor.description || "");
          if (!bio) continue;

          const combined = `${personName} ${bio}`;
          const country = inferCountryFromText(combined, "Global / Remote");
          const pubIso = actor.indexedAt || nowIso;
          if (!passesStrictLeadFilters({ leadType: "SaaS", title: personName, description: bio, url: profileUrl, publishedIso: pubIso, country, targetCountry, targetNiche })) continue;

          const skillInfo = inferSkillDetails(combined);
          const email = extractDirectEmail(bio);
          const websiteUrl = extractPortfolioUrl(bio, profileUrl);

          leads.push({
            title: `${personName} — ${skillInfo.primarySkill}`.slice(0, 240),
            description: formatIndividualSaasCard({ personName, skill: skillInfo.primarySkill, country, contactEmail: email, websiteUrl, profileUrl }),
            lead_type: "SaaS",
            country,
            location: country,
            source: "Bluesky Specialist Search",
            platform: "Bluesky",
            source_url: profileUrl,
            contact_url: websiteUrl,
            contact_email: email,
            contact_name: personName,
            name: personName,
            skill: skillInfo.primarySkill,
            skill_needed: skillInfo.primarySkill,
            category: skillInfo.category,
            niche: skillInfo.primarySkill,
            tags: skillInfo.tags,
            status: "active",
            published_at: pubIso,
            created_at: nowIso,
          });
        }
      } catch (err) {
        errors.push(`Bluesky (${q}): ${err instanceof Error ? err.message : "Unknown error"}`);
      }
    })
  );

  const mastodonQueries = ["tutor", "quran", "arabic", "coach", "writer", "translator", "virtual assistant", "wordpress"];
  await Promise.all(
    mastodonQueries.map(async (q) => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 9000);
        const res = await fetch(
          `https://mastodon.social/api/v2/search?q=${encodeURIComponent(q)}&type=accounts&limit=10`,
          { signal: controller.signal, headers: { Accept: "application/json" } }
        );
        clearTimeout(timer);
        if (!res.ok) return void errors.push(`Mastodon (${q}): HTTP ${res.status}`);

        const data = (await res.json()) as {
          accounts?: Array<{
            username?: string;
            display_name?: string;
            note?: string;
            url?: string;
            bot?: boolean;
            fields?: Array<{ name?: string; value?: string }>;
          }>;
        };
        for (const acc of data.accounts || []) {
          if (acc.bot) continue;
          const profileUrl = unwrapDestinationUrl(acc.url || "");
          if (!profileUrl || !/^https?:\/\//i.test(profileUrl)) continue;
          const personName = cleanHtmlText(acc.display_name || acc.username || "");
          const fieldsText = (acc.fields || []).map((f) => `${cleanHtmlText(f.name || "")}: ${cleanHtmlText(f.value || "")}`).join(" ");
          const bio = `${cleanHtmlText(acc.note || "")} ${fieldsText}`.trim();
          if (!personName || !bio) continue;

          const combined = `${personName} ${bio}`;
          const country = inferCountryFromText(combined, "Global / Remote");
          if (!passesStrictLeadFilters({ leadType: "SaaS", title: personName, description: bio, url: profileUrl, publishedIso: nowIso, country, targetCountry, targetNiche })) continue;

          const skillInfo = inferSkillDetails(combined);
          const email = extractDirectEmail(bio);
          const websiteUrl = extractPortfolioUrl(bio, profileUrl);

          leads.push({
            title: `${personName} — ${skillInfo.primarySkill}`.slice(0, 240),
            description: formatIndividualSaasCard({ personName, skill: skillInfo.primarySkill, country, contactEmail: email, websiteUrl, profileUrl }),
            lead_type: "SaaS",
            country,
            location: country,
            source: "Mastodon Specialist Search",
            platform: "Mastodon",
            source_url: profileUrl,
            contact_url: websiteUrl,
            contact_email: email,
            contact_name: personName,
            name: personName,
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
        errors.push(`Mastodon (${q}): ${err instanceof Error ? err.message : "Unknown error"}`);
      }
    })
  );

  return { leads: leads.slice(0, MAX_FREE_LEADS_PER_BUCKET), errors };
  async function fetchFreeFeeds(targetCountry = "ALL", targetNiche = "ALL"): Promise<{ leads: NormalizedLead[]; errors: string[] }> {
  const leads: NormalizedLead[] = [];
  const errors: string[] = [];

  const [saasProfileResult] = await Promise.all([
    fetchFreeSaasProfiles(targetCountry, targetNiche),
    Promise.all(
      getRssFeedConfigs().map(async (feed) => {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 12000);
          const res = await fetch(feed.url, {
            headers: { "User-Agent": "Mozilla/5.0 (compatible; OpportunityHub/1.0)", Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*" },
            signal: controller.signal,
          });
          clearTimeout(timer);
          if (!res.ok) return void errors.push(`${feed.name}: HTTP ${res.status}`);

          for (const item of parseFeedEntries(await res.text())) {
            if (feed.requireTitleNicheMatch && !matchesTargetNicheTitle(item.title)) continue;

            const combined = `${item.title} ${item.summary}`;
            const country = inferCountryFromText(combined, feed.defaultCountry || "Global / Remote");
            const nowIso = new Date().toISOString();
            const pubIso = item.published || nowIso;

            if (!passesStrictLeadFilters({ leadType: feed.leadType, title: item.title, description: item.summary, url: item.link, publishedIso: pubIso, country, targetCountry, targetNiche })) {
              continue;
            }

            const skillInfo = inferSkillDetails(combined);
            leads.push({
              title: item.title.slice(0, 240), description: item.summary || item.title, lead_type: feed.leadType,
              country, location: country, source: feed.name, platform: feed.platform, source_url: item.link,
              contact_url: feed.leadType === "SaaS" ? extractPortfolioUrl(combined, item.link) : item.link,
              contact_email: extractDirectEmail(combined), contact_name: item.author || "", name: item.author || "",
              skill: skillInfo.primarySkill, skill_needed: skillInfo.primarySkill, category: skillInfo.category,
              niche: skillInfo.primarySkill, tags: skillInfo.tags, status: "active", published_at: pubIso, created_at: nowIso,
            });
          }
        } catch (err) {
          errors.push(`${feed.name}: ${err instanceof Error ? err.message : "Unknown error"}`);
        }
      })
    ),
  ]);

  const allSaas = [...saasProfileResult.leads, ...leads.filter((l) => l.lead_type === "SaaS")].slice(0, MAX_FREE_LEADS_PER_BUCKET);

  return {
    leads: [
      ...leads.filter((l) => l.lead_type === "Demand").slice(0, MAX_FREE_LEADS_PER_BUCKET),
      ...leads.filter((l) => l.lead_type === "Supply").slice(0, MAX_FREE_LEADS_PER_BUCKET),
      ...allSaas,
    ],
    errors: [...errors, ...saasProfileResult.errors],
  };
}

const MARKETPLACE_EXCLUSIONS =
  '-site:upwork.com -site:fiverr.com -site:freelancer.com -site:peopleperhour.com -site:guru.com -site:teacheron.com -site:superprof.com -site:preply.com -site:wyzant.com -site:bark.com -site:thumbtack.com -site:italki.com -"looking for students" -"looking for clients" -"for hire"';

const BUYER_COMMUNITY_SITES =
  "(site:reddit.com OR site:quora.com OR site:facebook.com OR site:linkedin.com/posts OR site:x.com OR site:threads.net)";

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
async function fetchSearloDemandLeads(slots: DemandSerpSlot[], targetCountry = "ALL", targetNiche = "ALL") {
  const leads: NormalizedLead[] = [];
  const errors: string[] = [];
  const yieldMap = new Map<string, YieldStat>();
  let queriesExecuted = 0;

  if (!SEARLO_API_KEY) {
    return { leads, queriesExecuted, yieldReport: [], errors: ["SEARLO_API_KEY not configured."] };
  }

  // Cap per-click Searlo calls to 8 and run sequentially with a brief pause to avoid free-tier HTTP 429 limits
  const boundedSlots = slots.slice(0, Math.min(8, SEARLO_DAILY_CAP));

  for (let i = 0; i < boundedSlots.length; i += 1) {
    const item = boundedSlots[i];
    const key = `${item.countryLabel}::${item.nicheLabel}`;
    const stat = yieldMap.get(key) || {
      country: item.countryLabel,
      niche: item.nicheLabel,
      queriesExecuted: 0,
      leadsFound: 0,
    };

    try {
      // Do NOT send dateRestrict: Searlo's free lane rejects it with HTTP 400 DATE_FILTER_UNAVAILABLE
      const params = new URLSearchParams({
        q: `${item.query} 2026`,
      });
      if (item.gl) params.set("gl", item.gl);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(`https://api.searlo.tech/api/v1/search/web?${params.toString()}`, {
        method: "GET",
        headers: {
          "x-api-key": SEARLO_API_KEY,
          Accept: "application/json",
        },
        signal: controller.signal,
      });
      clearTimeout(timer);

      queriesExecuted += 1;
      stat.queriesExecuted += 1;

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        errors.push(`Searlo (${key}): HTTP ${res.status} ${errText.slice(0, 120)}`);
        yieldMap.set(key, stat);
        if (res.status === 429) {
          // Stop further queries in this click if Searlo's shared free-tier rate pool is throttled
          break;
        }
        continue;
      }

      const data = await res.json();
      const hits = Array.isArray(data?.organic)
        ? data.organic
        : Array.isArray(data?.results)
          ? data.results
          : Array.isArray(data?.data?.organic)
            ? data.data.organic
            : Array.isArray(data?.data)
              ? data.data
              : [];

      const nowIso = new Date().toISOString();

      for (const hit of hits) {
        const title = cleanHtmlText(hit.title || "");
        const url = unwrapDestinationUrl(hit.link || hit.url || "");
        const rawSnippet = [
          hit.description || hit.snippet || "",
          hit.comments ? `${hit.comments} comments` : "",
          hit.replies ? `${hit.replies} replies` : "",
          hit.answers ? `${hit.answers} answers` : "",
        ]
          .filter(Boolean)
          .join(" • ");
        const desc = cleanHtmlText(rawSnippet || title);

        if (!title || !url || !/^https?:\/\//i.test(url)) continue;

        const rawDate = hit.date || hit.published_at || hit.published || null;
        const pubIso = extractVerifiedFreshIso(rawDate, `${title} ${desc}`);
        if (!pubIso) continue;

        const combined = `${title} ${desc}`;
        const country = inferCountryFromText(combined, item.countryLabel);

        if (!passesStrictLeadFilters({
          leadType: "Demand",
          title,
          description: desc,
          url,
          publishedIso: pubIso,
          country,
          targetCountry,
          targetNiche,
        })) {
          continue;
        }

        const skillInfo = inferSkillDetails(combined);
        stat.leadsFound += 1;

        leads.push({
          title: title.slice(0, 240),
          description: desc.slice(0, 600),
          lead_type: "Demand",
          country,
          location: country,
          source: `Searlo Gold Demand (${country} 72h)`,
          platform: "Searlo Web Search",
          source_url: url,
          contact_url: url,
          contact_email: extractDirectEmail(combined),
          contact_name: cleanHtmlText(hit.author || ""),
          name: cleanHtmlText(hit.author || ""),
          skill: skillInfo.primarySkill,
          skill_needed: skillInfo.primarySkill,
          category: skillInfo.category,
          niche: skillInfo.primarySkill,
          tags: skillInfo.tags,
          status: "active",
          published_at: pubIso,
          created_at: nowIso,
        });
      }

      yieldMap.set(key, stat);
    } catch (err) {
      errors.push(`Searlo (${key}): ${err instanceof Error ? err.message : "Unknown error"}`);
      yieldMap.set(key, stat);
    }

    if (i < boundedSlots.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 800));
    }
  }

  return {
    leads,
    queriesExecuted,
    yieldReport: Array.from(yieldMap.values()).sort((a, b) => b.leadsFound - a.leadsFound),
    errors,
  };
}

function deduplicateLeads(items: NormalizedLead[]): NormalizedLead[] {
  const seenUrls = new Set<string>();
  const seenContactUrls = new Set<string>();
  const seenTitleSource = new Set<string>();
  const seenTitles = new Set<string>();

  return items.filter((lead) => {
    const cleanUrl = (lead.source_url || "").trim();
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) return false;
    lead.source_url = cleanUrl;

    const normalizedUrl = cleanUrl.toLowerCase().replace(/\/+$/, "");
    const titleKey = `${lead.lead_type}:${lead.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}`;
    const titleSourceKey = `${lead.title.toLowerCase().trim()}::${(lead.source || "").toLowerCase().trim()}`;

    if (seenUrls.has(normalizedUrl) || seenTitles.has(titleKey) || seenTitleSource.has(titleSourceKey)) {
      return false;
    }

    const rawContact = (lead.contact_url || "").trim();
    const candidateContact = /^https?:\/\//i.test(rawContact) ? rawContact : cleanUrl;
    const normalizedContact = candidateContact.toLowerCase().replace(/\/+$/, "");

    lead.contact_url = seenContactUrls.has(normalizedContact) ? cleanUrl : candidateContact;

    seenUrls.add(normalizedUrl);
    seenContactUrls.add(lead.contact_url.toLowerCase().replace(/\/+$/, ""));
    seenTitleSource.add(titleSourceKey);
    seenTitles.add(titleKey);
    return true;
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const db = getSupabaseClient();
  if (!db) {
    return res.status(500).json({
      ok: false,
      error: "Missing Supabase server credentials",
      details: "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel Environment Variables and redeploy.",
    });
  }

  try {
    const rawBody =
      typeof req.body === "string"
        ? (() => {
            try {
              return JSON.parse(req.body);
            } catch {
              return {};
            }
          })()
        : req.body;
    const body = typeof rawBody === "object" && rawBody !== null ? rawBody : {};

    const includePaidSearch = body.includePaidSearch === undefined ? Boolean(SEARLO_API_KEY) : Boolean(body.includePaidSearch);
    const maxSearchQueries =
      typeof body.maxSearchQueries === "number" && Number.isFinite(body.maxSearchQueries)
        ? body.maxSearchQueries
        : MAX_QUERIES_PER_CLICK;
    const targetCountry = typeof body.targetCountry === "string" && body.targetCountry.trim() ? body.targetCountry.trim() : "ALL";
    const targetNiche = typeof body.targetNiche === "string" && body.targetNiche.trim() ? body.targetNiche.trim() : "ALL";

    let lastPaidRunAt: string | null = null;
    let todayQueriesUsed = 0;

    if (includePaidSearch) {
      try {
        const startOfDayIso = new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString();
        const [{ data: latestPaid }, { data: todayLogs }] = await Promise.all([
          db
            .from("leads")
            .select("created_at")
            .like("source", "Searlo Gold Demand%")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
          db.from("fetch_yield_logs").select("queries_executed").gte("run_at", startOfDayIso),
        ]);
        lastPaidRunAt = latestPaid?.created_at || null;
        todayQueriesUsed = (todayLogs || []).reduce((sum, r) => sum + (Number(r.queries_executed) || 0), 0);
      } catch {
        // Non-fatal pacing lookup fallback; continue with default 0 used today
      }
    }

    const effectiveMaxQueries = Math.min(maxSearchQueries, MAX_QUERIES_PER_CLICK, SEARLO_DAILY_CAP);
    const budget = resolvePaidDemandBudget({
      includePaidSearch,
      maxSearchQueries: effectiveMaxQueries,
      lastPaidRunAt,
      todayQueriesUsed,
    });
    const rotationIndex = Math.floor(new Date().getUTCHours() / 8);
    const slots = selectDemandQueryBatch(budget.allowedQueries, targetCountry, rotationIndex, targetNiche);

    const [freeResult, paidResult] = await Promise.all([
      fetchFreeFeeds(targetCountry, targetNiche),
      budget.allowedQueries > 0
        ? fetchSearloDemandLeads(slots, targetCountry, targetNiche)
        : Promise.resolve({
            leads: [] as NormalizedLead[],
            queriesExecuted: 0,
            yieldReport: [] as YieldStat[],
            errors: [] as string[],
          }),
    ]);

    const combined = deduplicateLeads([...freeResult.leads, ...paidResult.leads]);

    let savedCount = 0;
    if (combined.length > 0) {
      const { error: upsertError, data: upserted } = await db
        .from("leads")
        .upsert(combined, { onConflict: "source_url", ignoreDuplicates: true })
        .select("id");
      if (upsertError) {
        return res.status(500).json({
          ok: false,
          error: "Supabase upsert failed",
          details: upsertError.message,
          hint: upsertError.hint || "",
          code: upsertError.code,
        });
      }
      savedCount = upserted?.length ?? combined.length;
    }

    if (paidResult.yieldReport.length > 0) {
      try {
        await db.from("fetch_yield_logs").insert(
          paidResult.yieldReport.map((y) => ({
            country: y.country,
            niche: y.niche,
            queries_executed: y.queriesExecuted,
            leads_found: y.leadsFound,
          }))
        );
      } catch {
        // Ignore yield log write errors so main JSON response still succeeds
      }
    }

    const summary = {
      demandFreshnessWindow: `${DEMAND_MAX_AGE_HOURS}h`,
      targetCountry,
      targetNiche,
      rotationBatch: (rotationIndex % 3) + 1,
      freeFetched: freeResult.leads.length,
      paidDemandFetched: paidResult.leads.length,
      paidQueriesExecuted: paidResult.queriesExecuted,
      remainingDailyQueries: budget.remainingToday,
      paidStatus: budget.reason,
      deduplicatedTotal: combined.length,
      byType: {
        Demand: combined.filter((l) => l.lead_type === "Demand").length,
        Supply: combined.filter((l) => l.lead_type === "Supply").length,
        SaaS: combined.filter((l) => l.lead_type === "SaaS").length,
      },
      savedToSupabase: savedCount,
    };

    const warnings = [...freeResult.errors, ...paidResult.errors];
    console.log("fetch-leads summary:", JSON.stringify(summary), "warnings:", JSON.stringify(warnings));

    return res.status(200).json({
      ok: true,
      summary,
      yieldReport: paidResult.yieldReport,
      warnings,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: "Unexpected fetch-leads failure",
      details: err instanceof Error ? err.message : "Unknown error",
    });
  }
 }
