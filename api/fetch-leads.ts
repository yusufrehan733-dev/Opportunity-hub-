import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";

type LeadType = "Demand" | "Supply" | "SaaS";

interface SearchResult {
  title: string;
  link: string;
  sourceUrl?: string;
  contactUrl?: string;
  email?: string;
  author?: string;
  authorHandle?: string;
  authorBio?: string;
  description?: string;
  snippet?: string;
  country?: string;
  source: string;
  sourceType?: string;
  searchQuery?: string;
  publishedAt?: string;
  forceLeadType?: LeadType;
}

interface ProcessedLead {
  lead_type: LeadType;
  title: string;
  description: string;
  skill_needed: string;
  niche: string;
  country: string;
  contact_email: string;
  contact_url: string;
  source: string;
  source_url: string;
  published_at: string;
  status: "new";
  tags: string[];
  raw_data: Record<string, string>;
}

interface SourceDiagnostic {
  source: string;
  leadType: LeadType;
  endpoint: string;
  httpStatus: number | "timeout_or_network_error";
  rawCount: number;
  keptCount: number;
}

const REQUEST_TIMEOUT_MS = 7000;
const MAX_DEMAND_AGE_MS = 72 * 60 * 60 * 1000;
const MAX_INSERT_PER_RUN = 150;
const BATCH_CONCURRENCY = 5;

const USER_AGENT =
  "Mozilla/5.0 (compatible; OpportunityHubFetcher/2.0; +https://opportunity-hub-umber.vercel.app)";

const COUNTRY_PATTERNS: Array<{ country: string; rx: RegExp }> = [
  { country: "United States", rx: /\b(united states|usa|u\.s\.a\.?|new york|california|texas|florida|chicago|seattle)\b/i },
  { country: "Canada", rx: /\b(canada|toronto|vancouver|montreal|ottawa|calgary)\b/i },
  { country: "United Kingdom", rx: /\b(united kingdom|uk|u\.k\.|england|london|manchester|birmingham)\b/i },
  { country: "United Arab Emirates", rx: /\b(united arab emirates|uae|dubai|abu dhabi|sharjah)\b/i },
  { country: "Saudi Arabia", rx: /\b(saudi arabia|ksa|riyadh|jeddah|makkah|madinah)\b/i },
  { country: "Qatar", rx: /\b(qatar|doha)\b/i },
  { country: "Kuwait", rx: /\b(kuwait)\b/i },
  { country: "Oman", rx: /\b(oman|muscat)\b/i },
  { country: "Bahrain", rx: /\b(bahrain|manama)\b/i },
  { country: "Australia", rx: /\b(australia|sydney|melbourne|brisbane|perth)\b/i },
  { country: "Pakistan", rx: /\b(pakistan|islamabad|rawalpindi|lahore|karachi)\b/i },
  { country: "India", rx: /\b(india|delhi|mumbai|bangalore|bengaluru|hyderabad)\b/i },
  { country: "Bangladesh", rx: /\b(bangladesh|dhaka)\b/i },
  { country: "Sweden", rx: /\b(sweden|stockholm)\b/i },
  { country: "Norway", rx: /\b(norway|oslo)\b/i },
  { country: "Denmark", rx: /\b(denmark|copenhagen)\b/i },
  { country: "Finland", rx: /\b(finland|helsinki)\b/i },
  { country: "Germany", rx: /\b(germany|berlin|munich)\b/i },
  { country: "France", rx: /\b(france|paris|lyon)\b/i },
  { country: "Turkey", rx: /\b(turkey|türkiye|istanbul|ankara)\b/i },
  { country: "Egypt", rx: /\b(egypt|cairo)\b/i },
  { country: "Malaysia", rx: /\b(malaysia|kuala lumpur)\b/i }
];

const NICHE_QUERIES = [
  "arabic tutor teacher",
  "quran tajweed tafseer hadith teacher",
  "sharia law fiqh usul al-din",
  "english french punjabi urdu tutor",
  "math physics chemistry biology sociology psychology",
  "history geography kids painting cooking writing",
  "wordpress web design graphic designer it",
  "life coach career coach business coach"
];

const UNPAID_OR_SPAM_RX =
  /\b(volunteer|volunteers|unpaid|pro\s*bono|free\s+(tutoring|lessons|translation|editing|work)|\$0|how to make money|passive income|get rich|side hustle guide|top \d+ (ways|tools|websites) to earn)\b/i;

const ARTICLE_GUIDE_RX =
  /\b(ultimate guide|step-by-step guide|beginner'?s? guide|complete guide|what is\b|history of\b|tutorial:|how to start a blog|how to become a)\b/i;

const DEMAND_ASK_RX =
  /\b(looking for|need a|need an|seeking|hiring|anyone know a|recommend a|want to hire|searching for)\b.{0,90}\b(tutor|teacher|coach|translator|writer|editor|designer|developer|instructor|mentor|lessons?|session)\b/i;

const SUPPLY_ORG_RX =
  /\b(academy|school|college|university|institute|center|centre|agency|studio|company|hiring|vacancy|job opening|instructor needed|teacher needed|coach needed|writer needed)\b/i;

const PRACTITIONER_PROFILE_RX =
  /\b(teacher|tutor|coach|translator|writer|editor|designer|developer|instructor|mentor|freelancer|consultant)\b/i;

function getSupabaseClient() {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function extractEmail(text: string): string {
  const m = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return m ? m[0].trim() : "";
}

function extractUrls(text: string): string[] {
  return (text.match(/https?:\/\/[^\s)>\]"']+/gi) ?? []).map((u) =>
    u.replace(/[.,;]+$/, "")
  );
}

function extractContactUrl(text: string, fallbackUrl: string): string {
  const urls = extractUrls(text);
  const direct = urls.find((u) =>
    /calendly|cal\.com|tidycal|acuity|mailto:|forms\.gle|typeform|linkedin|github|linktr\.ee|portfolio/i.test(
      u
    )
  );
  return direct || urls[0] || fallbackUrl.trim();
}

function detectCountry(text: string): string {
  for (const item of COUNTRY_PATTERNS) {
    if (item.rx.test(text)) return item.country;
  }
  return "Global / Remote";
}

function isFreshTimestamp(isoOrEpoch?: string | number, nowMs = Date.now()): boolean {
  if (!isoOrEpoch) return false;
  const ts =
    typeof isoOrEpoch === "number" ? isoOrEpoch * 1000 : Date.parse(isoOrEpoch);
  if (Number.isNaN(ts)) return false;
  const age = nowMs - ts;
  return age >= -5 * 60 * 1000 && age <= MAX_DEMAND_AGE_MS;
}

function hasReachableContact(item: SearchResult): boolean {
  const text = `${item.description ?? ""} ${item.snippet ?? ""}`;
  const email = (item.email || extractEmail(text)).trim();
  const url = (item.contactUrl || item.sourceUrl || item.link || "").trim();
  const handle = (item.authorHandle ?? "").trim();
  return Boolean(email || /^https?:\/\//i.test(url) || handle.startsWith("@"));
}

function isCommonNoise(text: string): boolean {
  return UNPAID_OR_SPAM_RX.test(text) || ARTICLE_GUIDE_RX.test(text);
}
async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let idx = 0;

  async function next(): Promise<void> {
    while (idx < items.length) {
      const current = idx++;
      out[current] = await worker(items[current]);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => next());
  await Promise.all(workers);
  return out;
}

async function fetchJsonTracked<T>(
  source: string,
  leadType: LeadType,
  url: string,
  diagnostics: SourceDiagnostic[]
): Promise<{ data: T | null; diagIndex: number }> {
  const diagIndex = diagnostics.length;
  diagnostics.push({
    source,
    leadType,
    endpoint: url,
    httpStatus: "timeout_or_network_error",
    rawCount: 0,
    keptCount: 0
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": USER_AGENT },
      signal: controller.signal
    });
    diagnostics[diagIndex].httpStatus = res.status;
    if (!res.ok) return { data: null, diagIndex };
    const json = (await res.json()) as T;
    return { data: json, diagIndex };
  } catch {
    diagnostics[diagIndex].httpStatus = "timeout_or_network_error";
    return { data: null, diagIndex };
  } finally {
    clearTimeout(timer);
  }
}

function classifySkillAndNiche(text: string): {
  skill: string;
  niche: string;
  tags: string[];
} {
  const l = text.toLowerCase();

  if (/\b(tajweed|qur'?an|hifz)\b/.test(l)) {
    return { skill: "Tajweed & Quran", niche: "Islamic Sciences", tags: ["quran", "tajweed"] };
  }
  if (/\b(tafseer|tafsir)\b/.test(l)) {
    return { skill: "Tafseer", niche: "Islamic Sciences", tags: ["tafseer", "islamic-studies"] };
  }
  if (/\b(hadith|hadees)\b/.test(l)) {
    return { skill: "Hadith", niche: "Islamic Sciences", tags: ["hadith", "islamic-studies"] };
  }
  if (/\b(sharia|shariah|fiqh|usul al-?din|islamic law)\b/.test(l)) {
    return { skill: "Sharia & Usul al-Din", niche: "Islamic Sciences", tags: ["sharia", "usul-al-din", "fiqh"] };
  }
  if (/\b(arabic|fus-?ha)\b/.test(l)) {
    return { skill: "Arabic", niche: "Spoken Languages", tags: ["arabic", "language"] };
  }
  if (/\b(french|fran[cç]ais)\b/.test(l)) {
    return { skill: "French", niche: "Spoken Languages", tags: ["french", "language"] };
  }
  if (/\b(punjabi)\b/.test(l)) {
    return { skill: "Punjabi", niche: "Spoken Languages", tags: ["punjabi", "language"] };
  }
  if (/\b(urdu)\b/.test(l)) {
    return { skill: "Urdu", niche: "Spoken Languages", tags: ["urdu", "language"] };
  }
  if (/\b(english|ielts|toefl)\b/.test(l)) {
    return { skill: "English", niche: "Spoken Languages", tags: ["english", "language"] };
  }
  if (/\b(business coach|business coaching)\b/.test(l)) {
    return { skill: "Business Coaching", niche: "Professional Coaching", tags: ["coaching", "business"] };
  }
  if (/\b(career coach|career coaching)\b/.test(l)) {
    return { skill: "Career Coaching", niche: "Professional Coaching", tags: ["coaching", "career"] };
  }
  if (/\b(life coach|life coaching|coach|coaching)\b/.test(l)) {
    return { skill: "Life Coaching", niche: "Professional Coaching", tags: ["coaching", "life"] };
  }
  if (/\b(wordpress|web design|ui\/?ux)\b/.test(l)) {
    return { skill: "WordPress & Web Design", niche: "Digital Skills", tags: ["wordpress", "web-design"] };
  }
  if (/\b(virtual designer|graphic design|canva)\b/.test(l)) {
    return { skill: "Virtual Designer", niche: "Digital Skills", tags: ["design", "digital-skills"] };
  }
  if (/\b(it support|helpdesk|cybersecurity|devops|software|python|javascript)\b/.test(l)) {
    return { skill: "IT & Tech", niche: "Digital Skills", tags: ["it", "tech"] };
  }
  if (/\b(painting|acrylic|canvas|drawing|art)\b/.test(l)) {
    return { skill: "Canvas Painting", niche: "Creative Skills", tags: ["painting", "art"] };
  }
  if (/\b(cooking|baking|culinary|recipe)\b/.test(l)) {
    return { skill: "Cooking", niche: "Creative Skills", tags: ["cooking", "culinary"] };
  }
  if (/\b(writing|copywriter|editor|proofread|translat)\b/.test(l)) {
    return { skill: "Writing & Translation", niche: "Online Services", tags: ["writing", "translation"] };
  }
  if (/\b(kids|children|montessori|phonics)\b/.test(l)) {
    return { skill: "Children Learning", niche: "Online Teaching", tags: ["kids", "teaching"] };
  }
  if (/\b(math|mathematics|physics|chemistry|biology|sociology|psychology|history|geography)\b/.test(l)) {
    return { skill: "Academic Tutoring", niche: "Science & Academics", tags: ["academics", "tutoring"] };
  }

  return { skill: "General Teaching & Freelance", niche: "Online Teaching", tags: ["opportunity"] };
                           }
async function collectDemandLeads(
  nowMs: number,
  diagnostics: SourceDiagnostic[]
): Promise<SearchResult[]> {
  const minEpochSec = Math.floor((nowMs - MAX_DEMAND_AGE_MS) / 1000);
  const items: SearchResult[] = [];
  const seen = new Set<string>();

  await mapWithConcurrency(NICHE_QUERIES, BATCH_CONCURRENCY, async (q) => {
    const hnUrl = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(
      q
    )}&tags=(story,comment)&numericFilters=created_at_i>${minEpochSec}&hitsPerPage=15`;

    const { data: hnData, diagIndex: hnIdx } = await fetchJsonTracked<{
      hits?: Array<{
        objectID?: string;
        title?: string;
        story_title?: string;
        comment_text?: string;
        story_text?: string;
        url?: string;
        author?: string;
        created_at_i?: number;
      }>;
    }>("HN Algolia Demand", "Demand", hnUrl, diagnostics);

    const hnHits = hnData?.hits ?? [];
    diagnostics[hnIdx].rawCount = hnHits.length;

    for (const h of hnHits) {
      const text = stripHtml(h.comment_text || h.story_text || h.title || h.story_title || "");
      const link =
        h.url || (h.objectID ? `https://news.ycombinator.com/item?id=${h.objectID}` : "");
      if (!text || !link || isCommonNoise(text) || !DEMAND_ASK_RX.test(text)) continue;

      const candidate: SearchResult = {
        title: (h.title || h.story_title || text).slice(0, 110),
        link,
        sourceUrl: link,
        contactUrl: extractContactUrl(text, link),
        email: extractEmail(text),
        author: h.author || "Direct Poster",
        authorHandle: h.author ? `@${h.author}` : "",
        description: text,
        snippet: text.slice(0, 220),
        country: detectCountry(text),
        source: "HN",
        sourceType: "direct_request",
        searchQuery: q,
        publishedAt: h.created_at_i ? new Date(h.created_at_i * 1000).toISOString() : "",
        forceLeadType: "Demand"
      };

      if (!isFreshTimestamp(candidate.publishedAt, nowMs) || !hasReachableContact(candidate)) {
        continue;
      }
      if (seen.has(link)) continue;
      seen.add(link);
      items.push(candidate);
      diagnostics[hnIdx].keptCount += 1;
    }

    const devUrl = `https://dev.to/api/articles/latest?per_page=20&tag=${encodeURIComponent(
      q.split(" ")[0]
    )}`;
    const { data: devData, diagIndex: devIdx } = await fetchJsonTracked<
      Array<{
        id?: number;
        title?: string;
        description?: string;
        url?: string;
        published_at?: string;
        user?: { name?: string; username?: string; website_url?: string };
      }>
    >("DEV.to Demand", "Demand", devUrl, diagnostics);

    const devArticles = Array.isArray(devData) ? devData : [];
    diagnostics[devIdx].rawCount = devArticles.length;

    for (const a of devArticles) {
      const text = `${a.title ?? ""} ${a.description ?? ""}`.trim();
      const link = a.url || "";
      if (!text || !link || isCommonNoise(text) || !DEMAND_ASK_RX.test(text)) continue;

      const candidate: SearchResult = {
        title: (a.title || text).slice(0, 110),
        link,
        sourceUrl: link,
        contactUrl: a.user?.website_url || extractContactUrl(text, link),
        email: extractEmail(text),
        author: a.user?.name || a.user?.username || "Direct Poster",
        authorHandle: a.user?.username ? `@${a.user.username}` : "",
        description: text,
        snippet: text.slice(0, 220),
        country: detectCountry(text),
        source: "DEV.to",
        sourceType: "direct_request",
        searchQuery: q,
        publishedAt: a.published_at || "",
        forceLeadType: "Demand"
      };

      if (!isFreshTimestamp(candidate.publishedAt, nowMs) || !hasReachableContact(candidate)) {
        continue;
      }
      if (seen.has(link)) continue;
      seen.add(link);
      items.push(candidate);
      diagnostics[devIdx].keptCount += 1;
    }
  });

  return items;
    }
async function collectSupplyLeads(
  nowMs: number,
  diagnostics: SourceDiagnostic[]
): Promise<SearchResult[]> {
  const minEpochSec = Math.floor((nowMs - MAX_DEMAND_AGE_MS) / 1000);
  const items: SearchResult[] = [];
  const seen = new Set<string>();

  await mapWithConcurrency(NICHE_QUERIES, BATCH_CONCURRENCY, async (q) => {
    const url = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(
      `${q} hiring OR academy OR institute OR school`
    )}&tags=story&numericFilters=created_at_i>${minEpochSec}&hitsPerPage=15`;

    const { data, diagIndex } = await fetchJsonTracked<{
      hits?: Array<{
        objectID?: string;
        title?: string;
        story_text?: string;
        url?: string;
        author?: string;
        created_at_i?: number;
      }>;
    }>("HN Algolia Supply", "Supply", url, diagnostics);

    const hits = data?.hits ?? [];
    diagnostics[diagIndex].rawCount = hits.length;

    for (const h of hits) {
      const text = stripHtml(`${h.title ?? ""} ${h.story_text ?? ""}`).trim();
      const link =
        h.url || (h.objectID ? `https://news.ycombinator.com/item?id=${h.objectID}` : "");
      if (!text || !link || isCommonNoise(text) || !SUPPLY_ORG_RX.test(text)) continue;

      const candidate: SearchResult = {
        title: (h.title || text).slice(0, 110),
        link,
        sourceUrl: link,
        contactUrl: extractContactUrl(text, link),
        email: extractEmail(text),
        author: h.author || "Hiring Organization",
        authorHandle: h.author ? `@${h.author}` : "",
        description: text,
        snippet: text.slice(0, 220),
        country: detectCountry(text),
        source: "HN Supply",
        sourceType: "org_opening",
        searchQuery: q,
        publishedAt: h.created_at_i ? new Date(h.created_at_i * 1000).toISOString() : "",
        forceLeadType: "Supply"
      };

      if (!isFreshTimestamp(candidate.publishedAt, nowMs) || !hasReachableContact(candidate)) {
        continue;
      }
      if (seen.has(link)) continue;
      seen.add(link);
      items.push(candidate);
      diagnostics[diagIndex].keptCount += 1;
    }
  });

  return items;
}
async function collectSaasLeads(
  nowMs: number,
  diagnostics: SourceDiagnostic[]
): Promise<SearchResult[]> {
  const items: SearchResult[] = [];
  const seen = new Set<string>();

  await mapWithConcurrency(NICHE_QUERIES, BATCH_CONCURRENCY, async (q) => {
    const url = `https://dev.to/api/articles?per_page=20&tag=${encodeURIComponent(
      q.split(" ")[0]
    )}`;

    const { data, diagIndex } = await fetchJsonTracked<
      Array<{
        id?: number;
        title?: string;
        description?: string;
        url?: string;
        published_at?: string;
        user?: {
          name?: string;
          username?: string;
          website_url?: string;
        };
      }>
    >("DEV.to Practitioner SaaS", "SaaS", url, diagnostics);

    const rows = Array.isArray(data) ? data : [];
    diagnostics[diagIndex].rawCount = rows.length;

    for (const r of rows) {
      const u = r.user;
      if (!u) continue;
      const profileText = `${u.name ?? ""} ${u.username ?? ""} ${r.title ?? ""} ${r.description ?? ""}`.trim();
      if (isCommonNoise(profileText) || !PRACTITIONER_PROFILE_RX.test(profileText)) continue;

      const profileUrl = u.website_url || (u.username ? `https://dev.to/${u.username}` : r.url || "");
      const email = extractEmail(profileText);
      const handle = u.username ? `@${u.username}` : "";
      const key = `${handle}|${profileUrl}`.toLowerCase();

      if (!key || seen.has(key)) continue;

      const candidate: SearchResult = {
        title: (u.name || u.username || "Practitioner").trim(),
        link: profileUrl,
        sourceUrl: profileUrl,
        contactUrl: profileUrl,
        email,
        author: u.name || u.username || "Practitioner",
        authorHandle: handle,
        description: `${u.name || u.username} — ${q} practitioner`,
        snippet: (r.title || q).slice(0, 180),
        country: detectCountry(profileText),
        source: "DEV.to",
        sourceType: "practitioner_profile",
        searchQuery: q,
        publishedAt: r.published_at || new Date(nowMs).toISOString(),
        forceLeadType: "SaaS"
      };

      if (!hasReachableContact(candidate)) continue;
      seen.add(key);
      items.push(candidate);
      diagnostics[diagIndex].keptCount += 1;
    }
  });

  return items;
        }
function normalizeLead(item: SearchResult, nowMs: number): ProcessedLead | null {
  const leadType: LeadType = item.forceLeadType ?? "Demand";
  const text = `${item.title} ${item.description ?? ""} ${item.snippet ?? ""}`.trim();
  if (!text || isCommonNoise(text) || !hasReachableContact(item)) return null;

  const { skill, niche, tags } = classifySkillAndNiche(`${text} ${item.searchQuery ?? ""}`);
  const sourceUrl = (item.sourceUrl || item.link || "").trim();
  const contactUrl = (item.contactUrl || extractContactUrl(text, sourceUrl)).trim();
  const contactEmail = (item.email || extractEmail(text)).trim();
  const country = (item.country || detectCountry(text)).trim() || "Global / Remote";

  return {
    lead_type: leadType,
    title: item.title.slice(0, 120).trim(),
    description: text.slice(0, 500).trim(),
    skill_needed: skill,
    niche,
    country,
    contact_email: contactEmail,
    contact_url: contactUrl,
    source: item.source,
    source_url: sourceUrl,
    published_at: item.publishedAt || new Date(nowMs).toISOString(),
    status: "new",
    tags: Array.from(new Set([leadType.toLowerCase(), ...tags])),
    raw_data: {
      author: item.author ?? "",
      authorHandle: item.authorHandle ?? "",
      sourceType: item.sourceType ?? "",
      searchQuery: item.searchQuery ?? "",
      earningModel: "Uncapped / Direct"
    }
  };
}

function deduplicateLeads(leads: ProcessedLead[]): ProcessedLead[] {
  const seen = new Set<string>();
  const out: ProcessedLead[] = [];

  for (const lead of leads) {
    const key = `${lead.lead_type}|${lead.source_url.toLowerCase()}|${lead.title.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(lead);
  }

  return out;
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (req.method !== "POST" && req.method !== "GET") {
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }

  const nowMs = Date.now();
  const diagnostics: SourceDiagnostic[] = [];

  try {
    const [rawDemand, rawSupply, rawSaas] = await Promise.all([
      collectDemandLeads(nowMs, diagnostics),
      collectSupplyLeads(nowMs, diagnostics),
      collectSaasLeads(nowMs, diagnostics)
    ]);

    const normalized = [...rawDemand, ...rawSupply, ...rawSaas]
      .map((item) => normalizeLead(item, nowMs))
      .filter((row): row is ProcessedLead => row !== null);

    const deduped = deduplicateLeads(normalized).slice(0, MAX_INSERT_PER_RUN);

    const byType: Record<LeadType, number> = { Demand: 0, Supply: 0, SaaS: 0 };
    for (const row of deduped) {
      byType[row.lead_type] += 1;
    }

    if (deduped.length > 0) {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from("leads")
        .upsert(deduped, { onConflict: "source_url" });
      if (error) {
        throw new Error(`Supabase upsert failed: ${error.message}`);
      }
    }

    res.status(200).json({
      ok: true,
      fetchedAt: new Date(nowMs).toISOString(),
      insertedCount: deduped.length,
      byType,
      diagnostics,
      leads: deduped
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected fetch error";
    res.status(500).json({ ok: false, error: message, diagnostics });
  }
}
