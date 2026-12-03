import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";

type LeadType = "Demand" | "Supply" | "SaaS";
type SaasRole = "teacher" | "freelancer" | "coach";

interface SearchResult {
  title: string;
  link: string;
  sourceUrl?: string;
  contactUrl?: string;
  email?: string;
  author?: string;
  authorHandle?: string;
  authorBio?: string;
  country?: string;
  description?: string;
  snippet?: string;
  source: string;
  sourceType?: string;
  searchQuery?: string;
  publishedAt?: string;
  saasRole?: SaasRole;
  forceLeadType?: LeadType;
}

interface ProcessedLead {
  lead_type: LeadType;
  title: string;
  description: string;
  skill_needed: string;
  niche: string;
  country: string;
  budget_range: string;
  salary_range: string;
  contact_email: string;
  contact_url: string;
  source: string;
  source_url: string;
  published_at: string;
  status: string;
  tags: string[];
  raw_data: Record<string, string>;
}

const REQUEST_TIMEOUT_MS = 9000;
const MAX_RESULTS_PER_SOURCE = 45;
const MAX_INSERT_PER_RUN = 180;
const MAX_DEMAND_AGE_MS = 72 * 60 * 60 * 1000;

const USER_AGENT =
  "Mozilla/5.0 (compatible; OpportunityHubBot/1.0; +https://opportunity-hub-umber.vercel.app)";

const DEMAND_TEACHER_QUERIES = [
  "looking for an arabic tutor",
  "looking for arabic tutor",
  "need an arabic teacher",
  "need arabic tutor",
  "looking for quran tutor",
  "need quran teacher",
  "looking for tafseer teacher",
  "looking for tajweed teacher",
  "looking for sharia tutor",
  "need help with sharia",
  "looking for usul al-din",
  "usul al din teacher",
  "looking for law tutor",
  "need a law tutor",
  "looking for sociology tutor",
  "need a sociology tutor",
  "looking for psychology tutor",
  "need a psychology tutor",
  "looking for anthropology tutor",
  "need an anthropology tutor",
  "looking for world history tutor",
  "need a history tutor",
  "looking for geography tutor",
  "need a geography tutor",
  "looking for a math tutor",
  "need a math tutor",
  "looking for an english tutor",
  "need an english tutor",
  "looking for urdu tutor",
  "looking for french tutor",
  "looking for french teacher",
  "private lessons french",
  "looking for a tutor",
  "need a tutor",
  "anyone know a good tutor",
  "recommendations for a tutor"
];

const DEMAND_COACH_QUERIES = [
  "looking for a career coach",
  "looking for business coach",
  "looking for a life coach",
  "looking for executive coach",
  "looking for academic coach",
  "looking for writing coach",
  "need a coach"
];

const DEMAND_TRANSLATION_WRITING_LEGAL_QUERIES = [
  "looking for a translator",
  "need arabic translation",
  "need english to arabic",
  "need arabic to english",
  "need urdu translation",
  "need french translation",
  "looking for a freelance writer",
  "need a freelance writer",
  "need a content writer",
  "need a copywriter",
  "looking for an editor",
  "looking for a proofreader",
  "need legal writing",
  "need contract review"
];

const SAAS_ACTOR_QUERIES = [
  "arabic teacher tutor",
  "quran tajweed teacher",
  "french english urdu tutor",
  "career business life coach",
  "freelance translator editor writer"
];

function getSupabaseClient() {
  const supabaseUrl =
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  });
    }
const BLOCKED_HANDLES_AND_DOMAINS: RegExp[] = [
  /\bthemerl\.bsky\.social\b/i,
  /\bmerl\.reading\.ac\.uk\b/i,
  /\bpublicdomainrev\.bsky\.social\b/i,
  /\bpublicdomainreview\.org\b/i,
  /\btheonion\.com\b/i,
  /\bglobaltetrahedron\.bsky\.social\b/i,
  /\bsafety\.bsky\.app\b/i,
  /\bbsky\.app\b/i,
  /\b@?language_garage\b/i,
  /\bthelanguagegarage\.com\b/i,
  /\bdocs\.xfce\.org\b/i,
  /\bwhynoai\.info\b/i,
  /\bdeparturemono\.com\b/i,
  /\bcnn\.com\b/i,
  /\bturbovote\.org\b/i,
  /\bccianet\.org\b/i
];

const INSTITUTIONAL_BIO_PATTERNS: RegExp[] = [
  /\b(museum|online journal|not-for-profit|non-?profit|prints shop|news source|trust and safety|official account|moderation team)\b/i
];

const VOLUNTEER_OR_UNPAID_PATTERNS: RegExp[] = [
  /\bvolunteers?\b/i,
  /\blooking for volunteers\b/i,
  /\balways looking for volunteers\b/i,
  /\bunpaid\b/i,
  /\bpro\s*bono\b/i,
  /\bfree\s+(help|translation|review|editing|tutoring)\b/i,
  /\b\$0\b/i
];

const OPENSOURCE_LOCALIZATION_PATTERNS: RegExp[] = [
  /\bxfce\b.*\btranslat/i,
  /\bxfce4-panel\b/i,
  /#(translation|localisation|localization|noai)\b/i,
  /\bneed someone fluent in the language to review\b/i,
  /\bshared with a .* friend\b/i
];

const FONT_AND_TECH_ADVICE_PATTERNS: RegExp[] = [
  /#(font|monospaced|monospacedfont|terminus|ttf|otf|terminal|editor|cleanvisuals)\b/i,
  /\b(departure mono|qbasic|bitmap font|glyph shape|monospaced)\b/i,
  /\blooking for #?recommendations?\b.*\b(font|theme|editor|terminal|ide|linux|distro)\b/i
];

const VOCAB_AND_LESSON_PATTERNS: RegExp[] = [
  /#(learnfrench|frenchvocabulary)\b/i,
  /\bhow to talk about\b/i,
  /\bvisit .* to learn more\b/i,
  /\bmaster (basic|intermediate|advanced) .* vocabulary\b/i
];

const HUMOR_AND_MEME_PATTERNS: RegExp[] = [
  /\bneed a laugh\b/i,
  /\blick the science\b/i,
  /\bhilarious\b/i,
  /\bomfg\b/i,
  /\bscreenshot from tumbl/i,
  /\bamerica['’]s finest news source\b/i
];

const NEWS_POLITICS_CRIME_PATTERNS: RegExp[] = [
  /#(scotus|firingsquad|deathpenalty|nidalhasan|forthood|shooting|violence|unitedstates)\b/i,
  /\b(execution|firing squad|supreme court appeal|gunman|reschedules .* execution)\b/i,
  /\bseeking to (pause|overturn|block|halt|appeal|dismiss)\b/i,
  /\b(midterm elections?|age assurance law|phishing attack|community guidelines)\b/i
];

const INSTITUTIONAL_EVENT_AND_PROMO_PATTERNS: RegExp[] = [
  /#(givingtuesday|onthisday|otd|pdin2027|caturday|sundayreads|longreads)\b/i,
  /\b(end-of-year fundraiser|donate chosen gifts|secret santa scheme|call for papers|symposium|submissions welcome|online shop|framed prints|t-shirts and mugs|cyber monday sale)\b/i,
  /\babsolute units podcast\b/i
];

const DEMAND_CLIENT_INTENT_PATTERNS: RegExp[] = [
  /\b(looking for|we're looking for|we are looking for|searching for|need|hiring|seeking|anyone know a good|recommendations for a)\b.{0,80}\b(editor|editors|teacher|teachers|tutor|tutors|coach|coaches|translator|translators|writer|writers|copywriter|proofreader|instructor|mentor|lessons?|session|sessions|contract review|legal writing)\b/i,
  /\b(private lessons?|one-on-one|1-on-1|developmental editing|copy editing)\b/i,
  /\b(i am paying|paying for|paid gig|budget|hourly rate)\b/i
];

const SELF_PROMO_PROVIDER_PATTERNS: RegExp[] = [
  /\b(i am a|i'm a|we are)\s+(certified\s+|experienced\s+|native\s+)?(teacher|tutor|coach|translator|editor|writer)\b/i,
  /\b(book a trial|dm me for lessons|offering lessons|accepting new students)\b/i
];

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

async function fetchJsonWithTimeout<T>(url: string, headers: Record<string, string> = {}): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": USER_AGENT,
        ...headers
      },
      signal: controller.signal
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function extractEmail(text: string): string {
  const match = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return match ? match[0] : "";
}

function extractUrls(text: string): string[] {
  return text.match(/https?:\/\/[^\s)>\]"']+/gi) ?? [];
}

function extractContactUrl(text: string, fallbackUrl: string): string {
  const urls = extractUrls(text);
  const booking = urls.find((u) =>
    /calendly|cal\.com|book|tidycal|acuity|ko-fi|buymeacoffee|linktr\.ee/i.test(u)
  );
  return booking || urls[0] || fallbackUrl;
}

function extractBudgetOrRate(text: string): string {
  const match = text.match(/(\$\s?\d+(?:\s?[-–]\s?\$?\d+)?(?:\s?\/?\s?(?:hr|hour|word|page|month|session))?)/i);
  return match ? match[1].trim() : "Negotiable / Not specified";
}

function isFreshDemandTimestamp(publishedAtIso?: string, nowMs = Date.now()): boolean {
  if (!publishedAtIso) return false;
  const ts = Date.parse(publishedAtIso);
  if (Number.isNaN(ts)) return false;
  const ageMs = nowMs - ts;
  return ageMs >= -5 * 60 * 1000 && ageMs <= MAX_DEMAND_AGE_MS;
}

function isValidDemandResult(item: SearchResult, nowMs = Date.now()): boolean {
  if (!isFreshDemandTimestamp(item.publishedAt, nowMs)) {
    return false;
  }

  const combined = `${item.title} ${item.description ?? ""} ${item.snippet ?? ""}`.trim();
  if (!combined) return false;

  const identityBlob = `${item.author ?? ""} ${item.authorHandle ?? ""} ${item.link} ${item.sourceUrl ?? ""} ${combined}`;
  if (BLOCKED_HANDLES_AND_DOMAINS.some((rx) => rx.test(identityBlob))) {
    return false;
  }

  const bio = item.authorBio ?? "";
  if (bio && INSTITUTIONAL_BIO_PATTERNS.some((rx) => rx.test(bio))) {
    return false;
  }

  const hashtagCount = (combined.match(/#[a-z0-9_]+/gi) ?? []).length;
  if (hashtagCount >= 6) {
    return false;
  }

  const noiseGroups = [
    VOLUNTEER_OR_UNPAID_PATTERNS,
    OPENSOURCE_LOCALIZATION_PATTERNS,
    FONT_AND_TECH_ADVICE_PATTERNS,
    VOCAB_AND_LESSON_PATTERNS,
    HUMOR_AND_MEME_PATTERNS,
    NEWS_POLITICS_CRIME_PATTERNS,
    INSTITUTIONAL_EVENT_AND_PROMO_PATTERNS
  ];

  for (const group of noiseGroups) {
    if (group.some((rx) => rx.test(combined))) {
      return false;
    }
  }

  if (SELF_PROMO_PROVIDER_PATTERNS.some((rx) => rx.test(combined))) {
    return false;
  }

  return DEMAND_CLIENT_INTENT_PATTERNS.some((rx) => rx.test(combined));
}

function classifySkillAndNiche(text: string): { skill: string; niche: string; tags: string[] } {
  const lower = text.toLowerCase();

  if (/\b(quran|qur'an|tajweed|tafseer|sharia|shariah|usul al-din|usul al din|fiqh|aqidah)\b/.test(lower)) {
    return { skill: "Quran & Islamic Studies", niche: "Education / Tutoring", tags: ["quran", "sharia", "tutor"] };
  }
  if (/\b(arabic|fus-ha|fusha)\b/.test(lower)) {
    return { skill: "Arabic Language", niche: "Language Tutoring", tags: ["arabic", "language", "tutor"] };
  }
  if (/\b(french|fran[cç]ais|guadeloupe)\b/.test(lower)) {
    return { skill: "French Language", niche: "Language Tutoring", tags: ["french", "language", "tutor"] };
  }
  if (/\b(urdu)\b/.test(lower)) {
    return { skill: "Urdu Language", niche: "Language Tutoring", tags: ["urdu", "language", "tutor"] };
  }
  if (/\b(english|ielts|toefl)\b/.test(lower)) {
    return { skill: "English Language", niche: "Language Tutoring", tags: ["english", "language", "tutor"] };
  }
  if (/\b(math|mathematics|calculus|algebra|statistics)\b/.test(lower)) {
    return { skill: "Mathematics", niche: "Academic Tutoring", tags: ["math", "academic", "tutor"] };
  }
  if (/\b(sociology|psychology|anthropology|social science)\b/.test(lower)) {
    return { skill: "Social Sciences", niche: "Academic Tutoring", tags: ["social-sciences", "tutor"] };
  }
  if (/\b(history|geography|humanities|philosophy|literature)\b/.test(lower)) {
    return { skill: "Humanities", niche: "Academic Tutoring", tags: ["humanities", "tutor"] };
  }
  if (/\b(law|legal writing|contract review)\b/.test(lower)) {
    return { skill: "Legal & Contract Writing", niche: "Legal / Consulting", tags: ["legal", "contracts"] };
  }
  if (/\b(coach|coaching|career coach|business coach|life coach|executive coach|academic coach|writing coach)\b/.test(lower)) {
    return { skill: "Coaching & Mentoring", niche: "Coaching", tags: ["coaching", "mentor"] };
  }
  if (/\b(translat|interpreter)\b/.test(lower)) {
    return { skill: "Translation", niche: "Translation & Localization", tags: ["translation", "language"] };
  }
  if (/\b(editor|proofreader|copywriter|content writer|freelance writer|editing)\b/.test(lower)) {
    return { skill: "Writing & Editing", niche: "Editorial & Content", tags: ["editing", "writing"] };
  }

  return { skill: "Tutoring & Freelance Services", niche: "Education & Services", tags: ["tutor", "freelance"] };
  }
const SAAS_MASTODON_INSTANCES = [
  "https://mastodon.social",
  "https://fosstodon.org",
  "https://mas.to"
];

const SAAS_BLOCKED_HANDLES: RegExp[] = [
  /^safety\.bsky\.app$/i,
  /^bsky\.app$/i,
  /^theonion\.com$/i
];

async function fetchBlueskySaasResults(): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  const seen = new Set<string>();

  for (const query of SAAS_ACTOR_QUERIES) {
    if (results.length >= MAX_RESULTS_PER_SOURCE) break;

    const url = `https://public.api.bsky.app/xrpc/app.bsky.actor.searchActors?q=${encodeURIComponent(
      query
    )}&limit=15`;
    const payload = await fetchJsonWithTimeout<{
      actors?: Array<{
        did?: string;
        handle?: string;
        displayName?: string;
        description?: string;
      }>;
    }>(url);

    for (const actor of payload?.actors ?? []) {
      const handle = (actor.handle ?? "").trim();
      if (!handle || SAAS_BLOCKED_HANDLES.some((rx) => rx.test(handle))) continue;

      const key = `bsky:${actor.did ?? handle}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const bio = (actor.description ?? "").trim();
      const profileUrl = `https://bsky.app/profile/${handle}`;

      results.push({
        title: actor.displayName?.trim() || handle,
        link: profileUrl,
        sourceUrl: profileUrl,
        contactUrl: extractContactUrl(bio, profileUrl),
        email: extractEmail(bio),
        author: actor.displayName?.trim() || handle,
        authorHandle: `@${handle}`,
        authorBio: bio,
        description: bio,
        snippet: bio,
        source: "Bluesky",
        sourceType: "actor_profile",
        searchQuery: query,
        publishedAt: new Date().toISOString(),
        forceLeadType: "SaaS"
      });

      if (results.length >= MAX_RESULTS_PER_SOURCE) break;
    }
  }

  return results;
}

async function fetchMastodonSaasAndSupplyResults(): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  const seen = new Set<string>();

  for (const instance of SAAS_MASTODON_INSTANCES) {
    for (const query of SAAS_ACTOR_QUERIES) {
      if (results.length >= MAX_RESULTS_PER_SOURCE) break;

      const endpoint = `${instance}/api/v1/accounts/search?q=${encodeURIComponent(
        query
      )}&limit=10`;
      const accounts = await fetchJsonWithTimeout<
        Array<{
          id?: string;
          acct?: string;
          username?: string;
          display_name?: string;
          note?: string;
          url?: string;
        }>
      >(endpoint);

      for (const acc of accounts ?? []) {
        const acct = (acc.acct || acc.username || "").trim();
        if (!acct) continue;

        const key = `masto:${instance}:${acc.id ?? acct}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const plainNote = stripHtml(acc.note ?? "");
        const profileUrl = acc.url || `${instance}/@${acct}`;
        const isSupply = /\b(available for hire|open for work|taking clients|portfolio|freelance)\b/i.test(
          plainNote
        );

        results.push({
          title: acc.display_name?.trim() || acct,
          link: profileUrl,
          sourceUrl: profileUrl,
          contactUrl: extractContactUrl(plainNote, profileUrl),
          email: extractEmail(plainNote),
          author: acc.display_name?.trim() || acct,
          authorHandle: acct.includes("@")
            ? `@${acct}`
            : `@${acct}@${new URL(instance).host}`,
          authorBio: plainNote,
          description: plainNote,
          snippet: plainNote,
          source: "Mastodon",
          sourceType: "account_profile",
          searchQuery: query,
          publishedAt: new Date().toISOString(),
          forceLeadType: isSupply ? "Supply" : "SaaS"
        });

        if (results.length >= MAX_RESULTS_PER_SOURCE) break;
      }
    }
  }

  return results;
          }
const DEMAND_MASTODON_INSTANCES = [
  "https://mastodon.social",
  "https://mas.to",
  "https://kolektiva.social",
  "https://masto.ai"
];

function getAllDemandQueries(): string[] {
  return [
    ...DEMAND_TEACHER_QUERIES,
    ...DEMAND_COACH_QUERIES,
    ...DEMAND_TRANSLATION_WRITING_LEGAL_QUERIES
  ];
}

async function fetchMastodonDemandResults(nowMs = Date.now()): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  const seen = new Set<string>();
  const queries = getAllDemandQueries();

  for (const instance of DEMAND_MASTODON_INSTANCES) {
    for (const query of queries) {
      if (results.length >= MAX_RESULTS_PER_SOURCE) break;

      const endpoint = `${instance}/api/v2/search?q=${encodeURIComponent(
        query
      )}&type=statuses&limit=15`;
      const payload = await fetchJsonWithTimeout<{
        statuses?: Array<{
          id?: string;
          uri?: string;
          url?: string;
          created_at?: string;
          content?: string;
          account?: {
            acct?: string;
            username?: string;
            display_name?: string;
            note?: string;
          };
        }>;
      }>(endpoint);

      for (const status of payload?.statuses ?? []) {
        const text = stripHtml(status.content ?? "");
        const publishedAt = status.created_at ?? "";
        const author =
          status.account?.display_name?.trim() ||
          status.account?.acct ||
          status.account?.username ||
          "Unknown";
        const authorHandle = status.account?.acct || status.account?.username || "";
        const authorBio = stripHtml(status.account?.note ?? "");
        const link = status.url || status.uri || instance;

        const candidate: SearchResult = {
          title: text.slice(0, 110),
          link,
          sourceUrl: link,
          contactUrl: extractContactUrl(text, link),
          email: extractEmail(text),
          author,
          authorHandle: authorHandle.startsWith("@")
            ? authorHandle
            : `@${authorHandle}`,
          authorBio,
          description: text,
          snippet: text.slice(0, 240),
          source: "Mastodon",
          sourceType: "status_post",
          searchQuery: query,
          publishedAt,
          forceLeadType: "Demand"
        };

        if (!isValidDemandResult(candidate, nowMs)) continue;

        const key = link || `masto:${status.id ?? text.slice(0, 80)}`;
        if (seen.has(key)) continue;
        seen.add(key);

        results.push(candidate);
        if (results.length >= MAX_RESULTS_PER_SOURCE) break;
      }
    }
  }

  return results;
}

async function fetchBlueskyDemandResults(nowMs = Date.now()): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  const seen = new Set<string>();
  const queries = getAllDemandQueries();

  for (const query of queries) {
    if (results.length >= MAX_RESULTS_PER_SOURCE) break;

    const endpoint = `https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=${encodeURIComponent(
      query
    )}&limit=15`;
    const payload = await fetchJsonWithTimeout<{
      posts?: Array<{
        uri?: string;
        cid?: string;
        author?: {
          handle?: string;
          displayName?: string;
          description?: string;
        };
        record?: {
          text?: string;
          createdAt?: string;
        };
      }>;
    }>(endpoint);

    for (const post of payload?.posts ?? []) {
      const text = (post.record?.text ?? "").trim();
      const publishedAt = post.record?.createdAt ?? "";
      const handle = (post.author?.handle ?? "").trim();
      const author = post.author?.displayName?.trim() || handle || "Unknown";
      const rkey = post.uri?.split("/").pop() ?? post.cid ?? "";
      const link = handle && rkey ? `https://bsky.app/profile/${handle}/post/${rkey}` : "";

      const candidate: SearchResult = {
        title: text.slice(0, 110),
        link,
        sourceUrl: link,
        contactUrl: extractContactUrl(text, link),
        email: extractEmail(text),
        author,
        authorHandle: handle ? `@${handle}` : "",
        authorBio: post.author?.description ?? "",
        description: text,
        snippet: text.slice(0, 240),
        source: "Bluesky",
        sourceType: "post",
        searchQuery: query,
        publishedAt,
        forceLeadType: "Demand"
      };

      if (!isValidDemandResult(candidate, nowMs)) continue;

      const key = link || post.uri || `bsky:${text.slice(0, 80)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      results.push(candidate);
      if (results.length >= MAX_RESULTS_PER_SOURCE) break;
    }
  }

  return results;
}

async function fetchRedditDemandResults(nowMs = Date.now()): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  const seen = new Set<string>();
  const queries = getAllDemandQueries().slice(0, 14);

  for (const query of queries) {
    if (results.length >= MAX_RESULTS_PER_SOURCE) break;

    const endpoint = `https://www.reddit.com/search.json?q=${encodeURIComponent(
      query
    )}&sort=new&t=week&limit=15`;
    const payload = await fetchJsonWithTimeout<{
      data?: {
        children?: Array<{
          data?: {
            id?: string;
            title?: string;
            selftext?: string;
            author?: string;
            subreddit?: string;
            permalink?: string;
            created_utc?: number;
          };
        }>;
      };
    }>(endpoint);

    for (const child of payload?.data?.children ?? []) {
      const post = child.data;
      if (!post) continue;

      const title = (post.title ?? "").trim();
      const body = (post.selftext ?? "").trim();
      const combinedText = `${title} ${body}`.trim();
      const publishedAt = post.created_utc
        ? new Date(post.created_utc * 1000).toISOString()
        : "";
      const link = post.permalink ? `https://www.reddit.com${post.permalink}` : "";
      const author = post.author ?? "Unknown";

      const candidate: SearchResult = {
        title: title || combinedText.slice(0, 110),
        link,
        sourceUrl: link,
        contactUrl: extractContactUrl(combinedText, link),
        email: extractEmail(combinedText),
        author,
        authorHandle: post.subreddit ? `r/${post.subreddit}` : `u/${author}`,
        description: combinedText,
        snippet: combinedText.slice(0, 240),
        source: "Reddit",
        sourceType: "thread",
        searchQuery: query,
        publishedAt,
        forceLeadType: "Demand"
      };

      if (!isValidDemandResult(candidate, nowMs)) continue;

      const key = link || `reddit:${post.id ?? combinedText.slice(0, 80)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      results.push(candidate);
      if (results.length >= MAX_RESULTS_PER_SOURCE) break;
    }
  }

  return results;
          }
function normalizeSearchResultToLead(item: SearchResult, nowMs = Date.now()): ProcessedLead | null {
  const leadType: LeadType =
    item.forceLeadType ??
    (item.sourceType === "actor_profile" ? "SaaS" : "Demand");

  const combinedText = `${item.title} ${item.description ?? ""} ${item.snippet ?? ""}`.trim();
  if (!combinedText) return null;

  if (leadType === "Demand" && !isValidDemandResult(item, nowMs)) {
    return null;
  }

  const classification = classifySkillAndNiche(combinedText);
  const sourceUrl = (item.sourceUrl || item.link || "").trim();
  const publishedAt = item.publishedAt || new Date().toISOString();

  const rawData: Record<string, string> = {
    author: item.author ?? "",
    authorHandle: item.authorHandle ?? "",
    sourceType: item.sourceType ?? "",
    searchQuery: item.searchQuery ?? "",
    snippet: item.snippet ?? ""
  };

  return {
    lead_type: leadType,
    title: (item.title || combinedText.slice(0, 110)).trim(),
    description: combinedText,
    skill_needed: classification.skill,
    niche: classification.niche,
    country: (item.country || "Global / Remote").trim(),
    budget_range: leadType === "Demand" ? extractBudgetOrRate(combinedText) : "Service / Subscription",
    salary_range: "N/A",
    contact_email: (item.email || extractEmail(combinedText)).trim(),
    contact_url: (item.contactUrl || extractContactUrl(combinedText, sourceUrl)).trim(),
    source: item.source,
    source_url: sourceUrl,
    published_at: publishedAt,
    status: "new",
    tags: Array.from(new Set([leadType.toLowerCase(), item.source.toLowerCase(), ...classification.tags])),
    raw_data: rawData
  };
}

function deduplicateProcessedLeads(leads: ProcessedLead[]): ProcessedLead[] {
  const seenKeys = new Set<string>();
  const deduped: ProcessedLead[] = [];

  for (const lead of leads) {
    const urlKey = lead.source_url.trim().toLowerCase();
    const titleKey = `${lead.lead_type.toLowerCase()}|${lead.title.trim().toLowerCase()}`;
    const key = urlKey || titleKey;
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    deduped.push(lead);
  }

  return deduped;
}

async function upsertLeadsToSupabase(leads: ProcessedLead[]): Promise<{
  insertedCount: number;
  byType: Record<LeadType, number>;
}> {
  const byType: Record<LeadType, number> = {
    Demand: 0,
    Supply: 0,
    SaaS: 0
  };

  for (const lead of leads) {
    byType[lead.lead_type] += 1;
  }

  const boundedLeads = leads.slice(0, MAX_INSERT_PER_RUN);
  if (boundedLeads.length === 0) {
    return { insertedCount: 0, byType };
  }

  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("leads")
    .upsert(boundedLeads, { onConflict: "source_url" });

  if (error) {
    throw new Error(`Supabase upsert failed: ${error.message}`);
  }

  return {
    insertedCount: boundedLeads.length,
    byType
  };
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

  try {
    const [
      bskySaas,
      mastoSaasSupply,
      mastoDemand,
      bskyDemand,
      redditDemand
    ] = await Promise.all([
      fetchBlueskySaasResults(),
      fetchMastodonSaasAndSupplyResults(),
      fetchMastodonDemandResults(nowMs),
      fetchBlueskyDemandResults(nowMs),
      fetchRedditDemandResults(nowMs)
    ]);

    const rawCandidates: SearchResult[] = [
      ...bskySaas,
      ...mastoSaasSupply,
      ...mastoDemand,
      ...bskyDemand,
      ...redditDemand
    ];

    const normalized: ProcessedLead[] = [];
    for (const item of rawCandidates) {
      const lead = normalizeSearchResultToLead(item, nowMs);
      if (lead) {
        normalized.push(lead);
      }
    }

    const dedupedLeads = deduplicateProcessedLeads(normalized);
    const { insertedCount, byType } = await upsertLeadsToSupabase(dedupedLeads);

    res.status(200).json({
      ok: true,
      fetchedAt: new Date(nowMs).toISOString(),
      maxDemandAgeHours: MAX_DEMAND_AGE_MS / (60 * 60 * 1000),
      totalCandidates: rawCandidates.length,
      dedupedCount: dedupedLeads.length,
      insertedCount,
      byType,
      bySource: {
        blueskySaas: bskySaas.length,
        mastodonSaasOrSupply: mastoSaasSupply.length,
        mastodonDemand: mastoDemand.length,
        blueskyDemand: bskyDemand.length,
        redditDemand: redditDemand.length
      },
      leads: dedupedLeads
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected error while fetching leads";
    res.status(500).json({
      ok: false,
      error: message
    });
  }
      }
