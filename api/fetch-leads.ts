import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";

type LeadType = "Demand" | "Supply" | "SaaS";

interface RawLeadItem {
  leadType: LeadType;
  title: string;
  description: string;
  source: string;
  sourceUrl: string;
  contactUrl: string;
  contactEmail: string;
  author: string;
  authorHandle: string;
  country: string;
  skillNeeded: string;
  niche: string;
  publishedAt: string;
}

interface SourceDiag {
  source: string;
  leadType: LeadType;
  endpoint: string;
  httpStatus: number | "error";
  rawCount: number;
  keptCount: number;
}

const TIMEOUT_MS = 7000;
const MAX_LEADS_PER_RUN = 120;
const CONCURRENCY = 4;
const USER_AGENT = "OpportunityHub/1.0 (+https://opportunity-hub-umber.vercel.app)";

const TOPICS = [
  "tutor",
  "teacher",
  "coach",
  "arabic",
  "quran",
  "english",
  "wordpress",
  "designer"
];

const SPAM_OR_VOLUNTEER_RX =
  /\b(volunteer|unpaid|pro\s*bono|how to make money|passive income|get rich)\b/i;

function getSupabase() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
}

function cleanText(raw: string): string {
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

function findEmail(text: string): string {
  const match = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return match ? match[0].trim() : "";
}

function findUrl(text: string, fallback: string): string {
  const match = text.match(/https?:\/\/[^\s)>\]"']+/i);
  const candidate = match ? match[0].replace(/[.,;]+$/, "") : fallback.trim();
  return /^https?:\/\//i.test(candidate) ? candidate : "";
}

function hasAnyContact(item: RawLeadItem): boolean {
  return Boolean(
    item.contactEmail.trim() ||
      /^https?:\/\//i.test(item.contactUrl.trim()) ||
      /^https?:\/\//i.test(item.sourceUrl.trim()) ||
      item.authorHandle.trim().startsWith("@")
  );
}
async function runBounded<T, R>(
  list: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(list.length);
  let index = 0;

  async function worker(): Promise<void> {
    while (index < list.length) {
      const current = index++;
      results[current] = await fn(list[current]);
    }
  }

  const count = Math.min(limit, list.length);
  await Promise.all(Array.from({ length: count }, () => worker()));
  return results;
}

async function fetchJsonTracked<T>(
  source: string,
  leadType: LeadType,
  url: string,
  diagnostics: SourceDiag[]
): Promise<{ data: T | null; diagIdx: number }> {
  const diagIdx = diagnostics.length;
  diagnostics.push({
    source,
    leadType,
    endpoint: url,
    httpStatus: "error",
    rawCount: 0,
    keptCount: 0
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": USER_AGENT },
      signal: controller.signal
    });
    diagnostics[diagIdx].httpStatus = res.status;
    if (!res.ok) return { data: null, diagIdx };
    const parsed = (await res.json()) as T;
    return { data: parsed, diagIdx };
  } catch {
    diagnostics[diagIdx].httpStatus = "error";
    return { data: null, diagIdx };
  } finally {
    clearTimeout(timer);
  }
}

function quickTag(text: string, fallbackTopic: string): { skill: string; niche: string } {
  const l = `${text} ${fallbackTopic}`.toLowerCase();
  if (/\b(quran|tajweed|tafseer|hadith|sharia|fiqh)\b/.test(l)) {
    return { skill: "Islamic Studies & Quran", niche: "Islamic Sciences" };
  }
  if (/\b(arabic|urdu|punjabi|french|english)\b/.test(l)) {
    return { skill: "Language Tutoring", niche: "Spoken Languages" };
  }
  if (/\b(coach|coaching)\b/.test(l)) {
    return { skill: "Coaching", niche: "Professional Coaching" };
  }
  if (/\b(wordpress|web design|designer|design|painting|cooking)\b/.test(l)) {
    return { skill: "Creative & Digital", niche: "Digital & Creative Skills" };
  }
  return { skill: fallbackTopic || "Teaching & Freelance", niche: "Online Teaching" };
}
async function fetchDemandLeads(
  nowIso: string,
  diagnostics: SourceDiag[]
): Promise<RawLeadItem[]> {
  const leads: RawLeadItem[] = [];
  const seen = new Set<string>();

  await runBounded(TOPICS, CONCURRENCY, async (topic) => {
    const hnUrl = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(
      `${topic} need OR looking OR hire OR tutor OR coach`
    )}&tags=(story,comment)&hitsPerPage=15`;

    const { data: hnJson, diagIdx: hnIdx } = await fetchJsonTracked<{
      hits?: Array<{
        objectID?: string;
        title?: string;
        story_title?: string;
        comment_text?: string;
        story_text?: string;
        url?: string;
        author?: string;
        created_at?: string;
      }>;
    }>("HN Demand", "Demand", hnUrl, diagnostics);

    const hnHits = hnJson?.hits ?? [];
    diagnostics[hnIdx].rawCount += hnHits.length;

    for (const h of hnHits) {
      const text = cleanText(h.comment_text || h.story_text || h.title || h.story_title || "");
      const url = h.url || (h.objectID ? `https://news.ycombinator.com/item?id=${h.objectID}` : "");
      if (!text || !url || SPAM_OR_VOLUNTEER_RX.test(text) || seen.has(url)) continue;

      const tagged = quickTag(text, topic);
      const item: RawLeadItem = {
        leadType: "Demand",
        title: (h.title || h.story_title || text).slice(0, 110),
        description: text.slice(0, 450),
        source: "HN",
        sourceUrl: url,
        contactUrl: findUrl(text, url),
        contactEmail: findEmail(text),
        author: h.author || "Direct Lead",
        authorHandle: h.author ? `@${h.author}` : "",
        country: "Global / Remote",
        skillNeeded: tagged.skill,
        niche: tagged.niche,
        publishedAt: h.created_at || nowIso
      };

      if (!hasAnyContact(item)) continue;
      seen.add(url);
      leads.push(item);
      diagnostics[hnIdx].keptCount += 1;
    }

    const devUrl = `https://dev.to/api/articles?per_page=15&tag=${encodeURIComponent(topic)}`;
    const { data: devJson, diagIdx: devIdx } = await fetchJsonTracked<
      Array<{
        title?: string;
        description?: string;
        url?: string;
        published_at?: string;
        user?: { name?: string; username?: string; website_url?: string };
      }>
    >("DEV.to Demand", "Demand", devUrl, diagnostics);

    const devRows = Array.isArray(devJson) ? devJson : [];
    diagnostics[devIdx].rawCount += devRows.length;

    for (const r of devRows) {
      const text = cleanText(`${r.title ?? ""} ${r.description ?? ""}`);
      const url = r.url || "";
      if (!text || !url || SPAM_OR_VOLUNTEER_RX.test(text) || seen.has(url)) continue;
      if (!/\b(looking for|need|seeking|hire|hiring|tutor|coach|freelance)\b/i.test(text)) {
        continue;
      }

      const tagged = quickTag(text, topic);
      const item: RawLeadItem = {
        leadType: "Demand",
        title: (r.title || text).slice(0, 110),
        description: text.slice(0, 450),
        source: "DEV.to",
        sourceUrl: url,
        contactUrl: r.user?.website_url || findUrl(text, url),
        contactEmail: findEmail(text),
        author: r.user?.name || r.user?.username || "Direct Lead",
        authorHandle: r.user?.username ? `@${r.user.username}` : "",
        country: "Global / Remote",
        skillNeeded: tagged.skill,
        niche: tagged.niche,
        publishedAt: r.published_at || nowIso
      };

      if (!hasAnyContact(item)) continue;
      seen.add(url);
      leads.push(item);
      diagnostics[devIdx].keptCount += 1;
    }
  });

  return leads;
  }
async function fetchSupplyLeads(
  nowIso: string,
  diagnostics: SourceDiag[]
): Promise<RawLeadItem[]> {
  const leads: RawLeadItem[] = [];
  const seen = new Set<string>();

  await runBounded(TOPICS, CONCURRENCY, async (topic) => {
    const hnUrl = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(
      `${topic} hiring OR team OR academy OR school OR institute`
    )}&tags=story&hitsPerPage=15`;

    const { data: hnJson, diagIdx } = await fetchJsonTracked<{
      hits?: Array<{
        objectID?: string;
        title?: string;
        story_text?: string;
        url?: string;
        author?: string;
        created_at?: string;
      }>;
    }>("HN Supply", "Supply", hnUrl, diagnostics);

    const hits = hnJson?.hits ?? [];
    diagnostics[diagIdx].rawCount += hits.length;

    for (const h of hits) {
      const text = cleanText(`${h.title ?? ""} ${h.story_text ?? ""}`);
      const url = h.url || (h.objectID ? `https://news.ycombinator.com/item?id=${h.objectID}` : "");
      if (!text || !url || SPAM_OR_VOLUNTEER_RX.test(text) || seen.has(url)) continue;

      const tagged = quickTag(text, topic);
      const item: RawLeadItem = {
        leadType: "Supply",
        title: (h.title || text).slice(0, 110),
        description: text.slice(0, 450),
        source: "HN Supply",
        sourceUrl: url,
        contactUrl: findUrl(text, url),
        contactEmail: findEmail(text),
        author: h.author || "Organization",
        authorHandle: h.author ? `@${h.author}` : "",
        country: "Global / Remote",
        skillNeeded: tagged.skill,
        niche: tagged.niche,
        publishedAt: h.created_at || nowIso
      };

      if (!hasAnyContact(item)) continue;
      seen.add(url);
      leads.push(item);
      diagnostics[diagIdx].keptCount += 1;
    }
  });

  return leads;
                            }
async function fetchSaasLeads(
  nowIso: string,
  diagnostics: SourceDiag[]
): Promise<RawLeadItem[]> {
  const leads: RawLeadItem[] = [];
  const seen = new Set<string>();

  await runBounded(TOPICS, CONCURRENCY, async (topic) => {
    const devUrl = `https://dev.to/api/articles?per_page=15&tag=${encodeURIComponent(topic)}`;
    const { data: devJson, diagIdx } = await fetchJsonTracked<
      Array<{
        title?: string;
        description?: string;
        url?: string;
        published_at?: string;
        user?: { name?: string; username?: string; website_url?: string };
      }>
    >("DEV.to SaaS", "SaaS", devUrl, diagnostics);

    const rows = Array.isArray(devJson) ? devJson : [];
    diagnostics[diagIdx].rawCount += rows.length;

    for (const r of rows) {
      const u = r.user;
      if (!u) continue;
      const combined = cleanText(
        `${u.name ?? ""} ${u.username ?? ""} ${r.title ?? ""} ${r.description ?? ""}`
      );
      if (!combined || SPAM_OR_VOLUNTEER_RX.test(combined)) continue;

      const profileUrl = findUrl(
        combined,
        u.website_url || (u.username ? `https://dev.to/${u.username}` : r.url || "")
      );
      const handle = u.username ? `@${u.username}` : "";
      const key = `${handle}|${profileUrl}`.toLowerCase();
      if (!key || seen.has(key)) continue;

      const tagged = quickTag(combined, topic);
      const item: RawLeadItem = {
        leadType: "SaaS",
        title: (u.name || u.username || "Practitioner").slice(0, 110),
        description: `${u.name || u.username} — ${topic} lead (${r.title ?? ""})`.slice(0, 450),
        source: "DEV.to",
        sourceUrl: profileUrl,
        contactUrl: profileUrl,
        contactEmail: findEmail(combined),
        author: u.name || u.username || "Practitioner",
        authorHandle: handle,
        country: "Global / Remote",
        skillNeeded: tagged.skill,
        niche: tagged.niche,
        publishedAt: r.published_at || nowIso
      };

      if (!hasAnyContact(item)) continue;
      seen.add(key);
      leads.push(item);
      diagnostics[diagIdx].keptCount += 1;
    }
  });

  return leads;
      }
function dedupeByKey(items: RawLeadItem[]): RawLeadItem[] {
  const seenContactUrls = new Set<string>();
  const seenSourceUrls = new Set<string>();
  const seenSourceTitles = new Set<string>();
  const out: RawLeadItem[] = [];

  for (const item of items) {
    const contactKey = item.contactUrl.trim().toLowerCase();
    const sourceUrlKey = item.sourceUrl.trim().toLowerCase();
    const sourceTitleKey = `${item.source.trim().toLowerCase()}|${item.title
      .trim()
      .toLowerCase()}`;

    if (contactKey && seenContactUrls.has(contactKey)) continue;
    if (sourceUrlKey && seenSourceUrls.has(sourceUrlKey)) continue;
    if (seenSourceTitles.has(sourceTitleKey)) continue;

    if (contactKey) seenContactUrls.add(contactKey);
    if (sourceUrlKey) seenSourceUrls.add(sourceUrlKey);
    seenSourceTitles.add(sourceTitleKey);
    out.push(item);
  }

  return out.slice(0, MAX_LEADS_PER_RUN);
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (req.method !== "POST" && req.method !== "GET") {
    res.status(405).json({ ok: false, error: "Method not allowed" });
    return;
  }

  const nowIso = new Date().toISOString();
  const diagnostics: SourceDiag[] = [];

  try {
    const [demand, supply, saas] = await Promise.all([
      fetchDemandLeads(nowIso, diagnostics),
      fetchSupplyLeads(nowIso, diagnostics),
      fetchSaasLeads(nowIso, diagnostics)
    ]);

    const merged = dedupeByKey([...demand, ...supply, ...saas]);

    const byType: Record<LeadType, number> = { Demand: 0, Supply: 0, SaaS: 0 };
    for (const item of merged) {
      byType[item.leadType] += 1;
    }

    const rowsToInsert = merged.map((item) => ({
      external_id: `${item.leadType}:${item.source}:${item.sourceUrl}`.slice(0, 240),
      lead_type: item.leadType,
      title: item.title,
      description: item.description,
      skill_needed: item.skillNeeded,
      niche: item.niche,
      country: item.country,
      contact_email: item.contactEmail,
      contact_url: item.contactUrl,
      source: item.source,
      source_url: item.sourceUrl,
      published_at: item.publishedAt,
      status: "new",
      tags: [item.leadType.toLowerCase(), item.source.toLowerCase()],
      raw_data: {
        author: item.author,
        authorHandle: item.authorHandle,
        earningModel: "Uncapped / Direct"
      }
    }));

    let savedCount = 0;

    if (rowsToInsert.length > 0) {
      const supabase = getSupabase();

      for (const row of rowsToInsert) {
        const { error } = await supabase
          .from("leads")
          .upsert(row, { onConflict: "external_id" });

        if (!error) {
          savedCount += 1;
          continue;
        }

        if (error.code === "23505" || /duplicate key/i.test(error.message)) {
          continue;
        }

        throw new Error(`Supabase upsert error: ${error.message}`);
      }
    }

    res.status(200).json({
      ok: true,
      fetchedAt: nowIso,
      insertedCount: savedCount,
      byType,
      diagnostics,
      leads: rowsToInsert
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    res.status(500).json({ ok: false, error: message, diagnostics });
  }
      }
