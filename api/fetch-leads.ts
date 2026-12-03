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
const MAX_RESULTS_PER_SOURCE = 25;
const MAX_INSERT_PER_RUN = 120;
const MAX_DEMAND_AGE_MS = 14 * 24 * 60 * 60 * 1000;

const USER_AGENT =
  "Mozilla/5.0 (compatible; OpportunityHubBot/1.0; +https://opportunity-hub-umber.vercel.app)";

const DEMAND_TEACHER_QUERIES = [
  "looking for quran tutor",
  "need a quran tutor",
  "need quran teacher",
  "looking for arabic tutor",
  "looking for math tutor",
  "looking for english tutor",
  "looking for a tutor",
  "need a tutor"
];

const DEMAND_COACH_QUERIES = [
  "looking for a career coach",
  "looking for business coach",
  "looking for a life coach",
  "looking for executive coach",
  "looking for a coach",
  "need a coach"
];

const DEMAND_TRANSLATION_WRITING_LEGAL_QUERIES = [
  "looking for a translator",
  "need arabic translation",
  "looking for a freelance writer",
  "need a freelance writer",
  "need a copywriter",
  "looking for an editor",
  "need contract review"
];

const SAAS_PRODUCT_QUERIES = [
  "ai tutoring platform saas",
  "online coaching software saas",
  "freelance invoice software saas",
  "translation management saas",
  "lms saas for tutors"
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
function clean(value: unknown): string {
  const raw = String(value ?? "");
  let out = "";
  let inWhitespace = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const code = ch.charCodeAt(0);
    const isSpace =
      ch === " " ||
      ch === "\n" ||
      ch === "\r" ||
      ch === "\t" ||
      code === 160;

    if (isSpace) {
      if (!inWhitespace) {
        out += " ";
        inWhitespace = true;
      }
    } else {
      out += ch;
      inWhitespace = false;
    }
  }

  return out.trim();
}

function decodeEntities(text: string): string {
  return String(text ?? "")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&#x27;", "'")
    .replaceAll("&#x2F;", "/")
    .replaceAll("&nbsp;", " ");
}

function stripAllTags(input: string): string {
  const raw = decodeEntities(String(input ?? ""));
  let out = "";
  let inTag = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "<") {
      inTag = true;
      out += " ";
    } else if (ch === ">") {
      inTag = false;
      out += " ";
    } else if (!inTag) {
      out += ch;
    }
  }

  return clean(out);
}

function normalizeWords(input: string): string {
  const plain = stripAllTags(input).toLowerCase();
  let out = "";
  let prevSpace = true;

  for (let i = 0; i < plain.length; i++) {
    const ch = plain[i];
    const isWordChar =
      (ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9") || ch === "'";
    if (isWordChar) {
      out += ch;
      prevSpace = false;
    } else if (!prevSpace) {
      out += " ";
      prevSpace = true;
    }
  }

  return ` ${out.trim()} `;
}

function cleanUrl(rawUrl: string): string {
  const trimmed = clean(rawUrl);
  if (!trimmed) return "";

  const lower = trimmed.toLowerCase();
  if (lower.startsWith("mailto:")) {
    return "mailto:" + clean(trimmed.slice(7));
  }

  let candidate = trimmed;
  if (!lower.startsWith("http://") && !lower.startsWith("https://")) {
    candidate = "https://" + trimmed;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
    return parsed.toString();
  } catch {
    return "";
  }
}

function isValidDirectEmail(email: string): boolean {
  const val = clean(email).toLowerCase();
  const atIndex = val.indexOf("@");
  if (atIndex <= 0 || atIndex !== val.lastIndexOf("@")) return false;

  const local = val.slice(0, atIndex);
  const domain = val.slice(atIndex + 1);
  if (!local || !domain || !domain.includes(".")) return false;
  if (local.startsWith(".") || local.endsWith(".")) return false;
  if (domain.startsWith(".") || domain.endsWith(".")) return false;
  if (domain.includes("..")) return false;
  return true;
}

function isParkedOrJunkUrl(url: string): boolean {
  const lower = clean(url).toLowerCase();
  if (!lower) return true;

  if (lower.includes("bsky.app/profile/") && !lower.includes("/post/")) {
    return true;
  }

  const blockedHosts = [
    "godaddy.com",
    "sedo.com",
    "afternic.com",
    "dan.com",
    "hugedomains.com",
    "namecheap.com",
    "bluehost.com",
    "wix.com/domain",
    "squarespace.com/domains",
    "example.com",
    "localhost",
    "127.0.0.1",
    "bit.ly",
    "tinyurl.com",
    "t.co"
  ];

  return blockedHosts.some(host => lower.includes(host));
}

function isDirectContactUrl(url: string): boolean {
  const cleaned = cleanUrl(url);
  if (!cleaned) return false;
  if (cleaned.toLowerCase().startsWith("mailto:")) {
    return isValidDirectEmail(cleaned.slice(7));
  }
  return !isParkedOrJunkUrl(cleaned);
}

function isFreshWithin72Hours(rawDate?: string): boolean {
  const val = clean(rawDate || "");
  if (!val) return true;
  const parsed = Date.parse(val);
  if (Number.isNaN(parsed)) return true;
  const now = Date.now();
  const age = now - parsed;
  return age >= -60000 && age <= MAX_DEMAND_AGE_MS;
}

function isAcademyOrAgencyOrCompanyDemand(
  author: string,
  text: string,
  url: string
): boolean {
  const combined = normalizeWords(`${author} ${text} ${url}`);
  const blockedOrgTerms = [
    " academy ",
    " institute ",
    " university ",
    " college ",
    " school ",
    " schools ",
    " madrasa ",
    " madrassa ",
    " agency ",
    " agencies ",
    " staffing ",
    " recruiter ",
    " recruiting ",
    " law firm ",
    " attorneys ",
    " studio ",
    " inc ",
    " llc ",
    " ltd ",
    " corp ",
    " foundation ",
    " center ",
    " centre ",
    " platform ",
    " marketplace ",
    " our company ",
    " our team ",
    " our agency ",
    " our school ",
    " our schools ",
    " we are hiring ",
    " we're hiring ",
    " join our team ",
    " now hiring "
  ];
  return blockedOrgTerms.some(term => combined.includes(term));
}

function getCountry(text: string): string {
  const t = normalizeWords(text);

  const countryMap: Array<[string, string[]]> = [
    ["United States", [" united states ", " usa ", " us ", " new york ", " california ", " texas ", " florida ", " chicago "]],
    ["United Kingdom", [" united kingdom ", " uk ", " london ", " manchester ", " birmingham ", " scotland "]],
    ["Canada", [" canada ", " toronto ", " vancouver ", " montreal "]],
    ["Australia", [" australia ", " sydney ", " melbourne "]],
    ["Pakistan", [" pakistan ", " rawalpindi ", " islamabad ", " lahore ", " karachi "]],
    ["India", [" india ", " mumbai ", " delhi ", " bangalore ", " bengaluru ", " hyderabad "]],
    ["United Arab Emirates", [" uae ", " dubai ", " abu dhabi ", " sharjah "]],
    ["Saudi Arabia", [" saudi arabia ", " riyadh ", " jeddah "]],
    ["Germany", [" germany ", " berlin ", " munich "]],
    ["France", [" france ", " paris "]]
  ];

  for (const [country, patterns] of countryMap) {
    if (patterns.some(p => t.includes(p))) {
      return country;
    }
  }

  return "Remote / Global";
}

function isAcademyOrOrganization(
  name: string,
  bio: string,
  url: string
): boolean {
  const combined = normalizeWords(`${name} ${bio} ${url}`);
  const orgTerms = [
    " academy ",
    " institute ",
    " university ",
    " college ",
    " school ",
    " madrasa ",
    " madrassa ",
    " agency ",
    " studio ",
    " inc ",
    " llc ",
    " ltd ",
    " corp ",
    " foundation ",
    " center ",
    " centre ",
    " platform ",
    " marketplace "
  ];
  return orgTerms.some(term => combined.includes(term));
}

function isCourseBookOrArticleSpam(text: string): boolean {
  const t = normalizeWords(text);
  const spamTerms = [
    " buy my course ",
    " enroll now ",
    " limited spots course ",
    " free webinar ",
    " crypto signal ",
    " forex signal ",
    " get rich ",
    " passive income course ",
    " new teaching from ",
    " let go and let god "
  ];
  return spamTerms.some(term => t.includes(term));
}

function detectSkillNeeded(text: string, role?: SaasRole): string {
  const t = normalizeWords(text);

  if (
    t.includes(" quran ") ||
    t.includes(" tajweed ") ||
    t.includes(" arabic ") ||
    t.includes(" urdu ") ||
    t.includes(" islamic ")
  ) {
    return "Languages & Islamic Studies Teaching";
  }

  if (
    t.includes(" legal ") ||
    t.includes(" contract ") ||
    t.includes(" paralegal ") ||
    t.includes(" lawyer ") ||
    t.includes(" attorney ")
  ) {
    return "Freelancing & Business";
  }

  if (
    t.includes(" history ") ||
    t.includes(" historian ") ||
    t.includes(" math ") ||
    t.includes(" physics ") ||
    t.includes(" chemistry ") ||
    t.includes(" biology ") ||
    t.includes(" science ") ||
    t.includes(" english ") ||
    t.includes(" esl ") ||
    t.includes(" ielts ") ||
    t.includes(" tutor ") ||
    t.includes(" teacher ") ||
    t.includes(" phonics ") ||
    t.includes(" reading ") ||
    role === "teacher"
  ) {
    return "Education & Teaching";
  }

  if (
    t.includes(" coach ") ||
    t.includes(" coaching ") ||
    t.includes(" mentor ") ||
    role === "coach"
  ) {
    return "Coaching & Mentorship";
  }

  if (
    t.includes(" writer ") ||
    t.includes(" editor ") ||
    t.includes(" designer ") ||
    t.includes(" developer ") ||
    t.includes(" freelance ") ||
    t.includes(" translation ") ||
    t.includes(" translator ") ||
    role === "freelancer"
  ) {
    return "Writing, Design & Freelance Services";
  }

  return "Freelancing & Business";
}

function stripTrailingPunctuation(token: string): string {
  let out = token.trim();
  const endChars = [".", ",", ";", "!", "?", ")", "]", "}", ">", '"', "'"];
  const startChars = ["(", "[", "{", "<", '"', "'"];
  while (out.length > 0 && endChars.includes(out[out.length - 1])) {
    out = out.slice(0, -1);
  }
  while (out.length > 0 && startChars.includes(out[0])) {
    out = out.slice(1);
  }
  return out;
}

function extractDirectContactFromBio(raw: string): {
  email: string;
  contactUrl: string;
} {
  const plain = stripAllTags(raw);
  const tokens = clean(plain).split(" ").map(stripTrailingPunctuation).filter(Boolean);

  let validEmail = "";
  let bestUrl = "";

  const allowedTlds = [
    ".com",
    ".org",
    ".net",
    ".io",
    ".co",
    ".me",
    ".edu",
    ".uk",
    ".ca",
    ".au",
    ".de",
    ".fr",
    ".in",
    ".pk",
    ".us",
    ".info",
    ".biz",
    ".ai",
    ".app",
    ".site",
    ".online",
    ".coach",
    ".tutor",
    ".studio",
    ".link",
    ".ee",
    ".cc"
  ];

  for (const token of tokens) {
    if (!validEmail && token.includes("@") && isValidDirectEmail(token)) {
      validEmail = token;
    }

    if (!bestUrl) {
      let candidate = "";
      const lower = token.toLowerCase();
      if (lower.startsWith("http://") || lower.startsWith("https://")) {
        candidate = token;
      } else if (
        !token.includes("@") &&
        allowedTlds.some(tld => lower.endsWith(tld) || lower.includes(tld + "/"))
      ) {
        candidate = "https://" + token;
      }

      if (candidate) {
        const cleaned = cleanUrl(candidate);
        if (cleaned && isDirectContactUrl(cleaned)) {
          bestUrl = cleaned;
        }
      }
    }
  }

  return {
    email: clean(validEmail),
    contactUrl: bestUrl
  };
}

function hasTwoPlusLetters(value: string): boolean {
  let count = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) {
      count++;
      if (count >= 2) return true;
    }
  }
  return false;
}

function isRealPersonName(name: string): boolean {
  const n = clean(name);
  if (!n || n.length < 2 || n.length > 50) return false;
  const blockedNames = [
    "admin",
    "staff",
    "team",
    "support",
    "editorial",
    "bot",
    "unknown",
    "medium",
    "wordpress",
    "scouthub",
    "deleted",
    "automoderator",
    "official",
    "news",
    "daily",
    "weekly",
    "radar",
    "hub",
    "studio",
    "agency",
    "academy",
    "institute",
    "school",
    "madrasa",
    "books",
    "courses",
    "shop",
    "store"
  ];
  if (blockedNames.includes(n.toLowerCase())) {
    return false;
  }
  if (isAcademyOrOrganization(n, "", "")) {
    return false;
  }
  return hasTwoPlusLetters(n);
}

function isBookCourseOrProductPage(text: string, url: string): boolean {
  const combined = normalizeWords(`${text} ${url}`);

  const productDocAndBookTerms = [
    " show hn ",
    " launch hn ",
    " ebook ",
    " e book ",
    " print version ",
    " cover of the book ",
    " show me a sample ",
    " i want the ebook ",
    " subscribe to the newsletter ",
    " about the author ",
    " paperback ",
    " hardcover ",
    " kindle ",
    " audible ",
    " isbn ",
    " chapters ",
    " table of contents ",
    " buy the book ",
    " buy now ",
    " order now ",
    " add to cart ",
    " checkout ",
    " refund ",
    " operations manual ",
    " documentation ",
    " sdk "
  ];

  return productDocAndBookTerms.some(term => combined.includes(term));
}

function isSelfPromoProviderPost(text: string): boolean {
  const t = normalizeWords(text);
  const selfPromoTerms = [
    " i am a tutor ",
    " i'm a tutor ",
    " i am a teacher ",
    " i'm a teacher ",
    " i am a coach ",
    " i'm a coach ",
    " i am a translator ",
    " i'm a translator ",
    " i am a freelance ",
    " i'm a freelance ",
    " offering tutoring ",
    " offering coaching ",
    " my tutoring ",
    " my coaching ",
    " book a session ",
    " dm me for lessons ",
    " available for hire ",
    " open for commissions "
  ];
  return selfPromoTerms.some(term => t.includes(term));
}

function isSocialOrArticleNoise(text: string, url: string): boolean {
  const combined = normalizeWords(`${text} ${url}`);
  const noiseTerms = [
    " let go and let god ",
    " new teaching from ",
    " losing streak ",
    " power play ",
    " penalty kill ",
    " tdor ",
    " trans day of remembrance ",
    " groupworthy ",
    " shared truth ",
    " you don't have to maintain contact ",
    " wordpress com ",
    " blogspot com ",
    " medium com ",
    " substack com ",
    " dev to ",
    " hashnode ",
    " nytimes com ",
    " athletic ",
    " blog ",
    " blogs ",
    " article ",
    " articles ",
    " guide ",
    " guides ",
    " tutorial ",
    " news ",
    " careers ",
    " jobs ",
    " greenhouse io ",
    " lever co ",
    " ashbyhq com ",
    " workdayjobs com ",
    " linkedin com jobs ",
    " indeed com ",
    " remotive com ",
    " jobicy com ",
    " essay ",
    " op ed ",
    " press release ",
    " benchmark ",
    " case study ",
    " how we built ",
    " why i left ",
    " job description ",
    " job posting ",
    " about the role ",
    " we're seeking ",
    " we are seeking ",
    " business developer ",
    " full time ",
    " part time ",
    " base salary ",
    " salary ",
    " equity ",
    " benefits package ",
    " equal opportunity employer "
  ];
  return noiseTerms.some(term => combined.includes(term));
}

function isGenuineIndividualDemand(text: string, url: string): boolean {
  if (isSocialOrArticleNoise(text, url)) {
    return false;
  }
  if (isBookCourseOrProductPage(text, url) || isSelfPromoProviderPost(text)) {
    return false;
  }

  const t = normalizeWords(text);

  const individualRequesterSignals = [
    " looking for ",
    " i need ",
    " we need ",
    " need a ",
    " need an ",
    " seeking ",
    " anyone know ",
    " recommendation for ",
    " recommendations for ",
    " recommend a ",
    " recommend an ",
    " hire a ",
    " hire an ",
    " looking to hire ",
    " want to hire ",
    " paying for "
  ];

  const targetIndividualHelpRoles = [
    " tutor ",
    " tutors ",
    " tutoring ",
    " teacher ",
    " teachers ",
    " quran ",
    " tajweed ",
    " arabic ",
    " coach ",
    " coaches ",
    " coaching ",
    " mentor ",
    " translator ",
    " translation ",
    " writer ",
    " copywriter ",
    " editor ",
    " editors ",
    " legal ",
    " contract "
  ];

  return (
    individualRequesterSignals.some(sig => t.includes(sig)) &&
    targetIndividualHelpRoles.some(role => t.includes(role))
  );
                }
async function fetchJson(
  url: string,
  extraHeaders?: Record<string, string>
): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
        ...(extraHeaders || {})
      },
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} for ${url}`);
    }

    return (await response.json()) as Record<string, unknown>;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJsonArray(url: string): Promise<Array<Record<string, unknown>>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json"
      },
      signal: controller.signal
    });

    if (!response.ok) {
      return [];
    }

    const data = await response.json();
    return Array.isArray(data) ? (data as Array<Record<string, unknown>>) : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function isUrlReachableAndActive(url: string): Promise<boolean> {
  const cleaned = cleanUrl(url);
  if (!cleaned || !isDirectContactUrl(cleaned)) return false;

  const lower = cleaned.toLowerCase();
  if (
    lower.includes("mastodon.social/") ||
    (lower.includes("bsky.app/profile/") && lower.includes("/post/"))
  ) {
    return true;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1400);

  try {
    const response = await fetch(cleaned, {
      method: "GET",
      redirect: "follow",
      headers: {
        "User-Agent": USER_AGENT,
        Range: "bytes=0-1024"
      },
      signal: controller.signal
    });

    if (!response.ok || response.status >= 400) {
      return false;
    }

    const finalUrl = cleanUrl(response.url || cleaned);
    if (finalUrl && isParkedOrJunkUrl(finalUrl)) {
      return false;
    }

    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function collectFreshDemandFromMastodonTags(
  tags: string[],
  sourceName: string
): Promise<SearchResult[]> {
  const collected: SearchResult[] = [];
  const seen = new Set<string>();

  const batches = await Promise.all(
    tags.map(tag =>
      fetchJsonArray(
        `https://mastodon.social/api/v1/timelines/tag/${encodeURIComponent(tag)}?limit=40`
      )
    )
  );

  for (const status of batches.flat()) {
    const account = (status?.account as Record<string, unknown>) || {};
    const bodyText = stripAllTags(String(status?.content || ""));
    const createdAt = clean(status?.created_at || "");
    const statusUrl = cleanUrl(String(status?.url || status?.uri || ""));
    const acct = clean(account?.acct || account?.username || "");
    const displayName = clean(account?.display_name || acct || "");

    if (!bodyText || !statusUrl) continue;
    if (!isFreshWithin72Hours(createdAt)) continue;
    if (isAcademyOrAgencyOrCompanyDemand(displayName, bodyText, statusUrl)) continue;
    if (isCourseBookOrArticleSpam(bodyText)) continue;
    if (!isGenuineIndividualDemand(bodyText, statusUrl)) continue;

    const extracted = extractDirectContactFromBio(bodyText);
    const contactUrl = extracted.contactUrl || statusUrl;
    const email = extracted.email;

    const dedupeKey = `${statusUrl.toLowerCase()}|${bodyText.slice(0, 50).toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    collected.push({
      title: bodyText.slice(0, 110),
      link: contactUrl,
      sourceUrl: statusUrl,
      contactUrl,
      email,
      author: displayName || acct,
      country: getCountry(bodyText) || "Remote / Global",
      description: bodyText,
      snippet: bodyText,
      publishedAt: createdAt,
      source: sourceName,
      sourceType: "mastodon-tag-timeline",
      forceLeadType: "Demand"
    });
  }

  return collected.slice(0, MAX_RESULTS_PER_SOURCE);
}

async function collectFreshDemandFromBlueskyPosts(
  queries: string[],
  sourceName: string
): Promise<SearchResult[]> {
  const token = clean(process.env.BLUESKY_ACCESS_TOKEN || "");
  const endpointBase = token
    ? "https://bsky.social/xrpc/app.bsky.feed.searchPosts"
    : "https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts";
  const headers = token ? { Authorization: `Bearer ${token}` } : undefined;

  const collected: SearchResult[] = [];
  const seen = new Set<string>();

  const batches = await Promise.all(
    queries.map(async q => {
      try {
        const url =
          `${endpointBase}?q=` + encodeURIComponent(q) + "&sort=latest&limit=25";
        const data = await fetchJson(url, headers);
        return Array.isArray(data?.posts) ? data.posts : [];
      } catch {
        return [];
      }
    })
  );

  for (const post of batches.flat() as Array<Record<string, unknown>>) {
    const record = (post?.record as Record<string, unknown>) || {};
    const author = (post?.author as Record<string, unknown>) || {};
    const bodyText = stripAllTags(record?.text || "");
    const createdAt = clean(record?.createdAt || post?.indexedAt || "");
    const handle = clean(author?.handle || "");
    const displayName = clean(author?.displayName || handle || "");
    const uri = clean(post?.uri || "");
    const rkey = uri.split("/").pop() || "";

    if (!bodyText || !handle || !rkey) continue;
    if (!isFreshWithin72Hours(createdAt)) continue;
    if (isAcademyOrAgencyOrCompanyDemand(displayName, bodyText, "")) continue;
    if (isCourseBookOrArticleSpam(bodyText)) continue;
    if (!isGenuineIndividualDemand(bodyText, "")) continue;

    const postUrl = `https://bsky.app/profile/${handle}/post/${rkey}`;
    const extracted = extractDirectContactFromBio(bodyText);
    const contactUrl = extracted.contactUrl || postUrl;
    const email = extracted.email;

    const dedupeKey = `${postUrl.toLowerCase()}|${bodyText.slice(0, 50).toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    collected.push({
      title: bodyText.slice(0, 110),
      link: contactUrl,
      sourceUrl: postUrl,
      contactUrl,
      email,
      author: displayName || handle,
      country: getCountry(bodyText) || "Remote / Global",
      description: bodyText,
      snippet: bodyText,
      publishedAt: createdAt,
      source: sourceName,
      sourceType: "bsky-demand-post",
      forceLeadType: "Demand"
    });
  }

  return collected.slice(0, MAX_RESULTS_PER_SOURCE);
}

async function collectDemandTeachers(): Promise<SearchResult[]> {
  const [bsky, masto] = await Promise.all([
    collectFreshDemandFromBlueskyPosts(DEMAND_TEACHER_QUERIES, "Demand Teachers"),
    collectFreshDemandFromMastodonTags(
      ["tutor", "tutoring", "teacher", "arabic", "quran"],
      "Demand Teachers"
    )
  ]);
  return [...bsky, ...masto].slice(0, MAX_RESULTS_PER_SOURCE);
}

async function collectDemandCoaches(): Promise<SearchResult[]> {
  const [bsky, masto] = await Promise.all([
    collectFreshDemandFromBlueskyPosts(DEMAND_COACH_QUERIES, "Demand Coaches"),
    collectFreshDemandFromMastodonTags(
      ["coach", "coaching", "careercoach", "lifecoach", "mentor"],
      "Demand Coaches"
    )
  ]);
  return [...bsky, ...masto].slice(0, MAX_RESULTS_PER_SOURCE);
}

async function collectDemandFreelancers(): Promise<SearchResult[]> {
  const [bsky, masto] = await Promise.all([
    collectFreshDemandFromBlueskyPosts(
      DEMAND_TRANSLATION_WRITING_LEGAL_QUERIES,
      "Demand Translation Writing Legal"
    ),
    collectFreshDemandFromMastodonTags(
      ["freelance", "writer", "editor", "translator", "copywriter"],
      "Demand Translation Writing Legal"
    )
  ]);
  return [...bsky, ...masto].slice(0, MAX_RESULTS_PER_SOURCE);
}

async function collectSupplyProfilesFromBluesky(
  role: SaasRole,
  sourceName: string
): Promise<SearchResult[]> {
  const queriesByRole: Record<SaasRole, string[]> = {
    teacher: [
      "quran tutor",
      "tajweed tutor",
      "arabic tutor",
      "urdu tutor",
      "english tutor",
      "math tutor",
      "private tutor",
      "kids tutor",
      "esl tutor",
      "ielts tutor",
      "reading tutor",
      "phonics teacher"
    ],
    freelancer: [
      "freelance writer",
      "content writer",
      "copywriter",
      "ghostwriter",
      "freelance editor",
      "proofreader",
      "translator",
      "web designer",
      "graphic designer",
      "illustrator"
    ],
    coach: [
      "career coach",
      "business coach",
      "life coach",
      "executive coach",
      "academic coach",
      "writing coach",
      "wellness coach",
      "mindset coach"
    ]
  };

  const seen = new Set<string>();
  const rawCandidates: SearchResult[] = [];

  const batches = await Promise.all(
    (queriesByRole[role] || []).map(async q => {
      try {
        const data = await fetchJson(
          `https://public.api.bsky.app/xrpc/app.bsky.actor.searchActors?q=${encodeURIComponent(q)}&limit=40`
        );
        const actors = Array.isArray(data?.actors) ? data.actors : [];
        return actors as Array<Record<string, unknown>>;
      } catch (error) {
        console.error(`[${sourceName}] Bluesky query failed:`, q, error);
        return [];
      }
    })
  );

  for (const actor of batches.flat()) {
    const displayName = clean(actor?.displayName || actor?.handle || "");
    const bio = clean(actor?.description || "");
    const handle = clean(actor?.handle || "");
    if (!bio || !isRealPersonName(displayName)) continue;
    if (isCourseBookOrArticleSpam(bio)) continue;
    if (isAcademyOrOrganization(displayName, bio, "")) continue;

    const extracted = extractDirectContactFromBio(bio);
    const fallbackProfileUrl = handle ? `https://bsky.app/profile/${handle}` : "";
    const contactUrl = extracted.contactUrl || fallbackProfileUrl;
    if (!extracted.email && !contactUrl) continue;

    const key = (extracted.email || contactUrl).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    rawCandidates.push({
      title: `${displayName} — ${bio.slice(0, 80)}`,
      link: contactUrl || `mailto:${extracted.email}`,
      sourceUrl: contactUrl || `mailto:${extracted.email}`,
      contactUrl,
      email: extracted.email,
      author: displayName,
      country: getCountry(bio) || "Remote / Global",
      description: bio,
      snippet: bio,
      source: sourceName,
      sourceType: "social-profile",
      saasRole: role,
      forceLeadType: "Supply"
    });
  }

  const verified: SearchResult[] = [];
  const toCheck = rawCandidates.slice(0, 10);

  await Promise.all(
    toCheck.map(async item => {
      if (item.email && !item.contactUrl) {
        verified.push(item);
        return;
      }
      const ok = await isUrlReachableAndActive(item.contactUrl || item.link);
      if (ok) {
        verified.push(item);
      }
    })
  );

  return verified;
}

async function collectSaasToolsFromHackerNews(): Promise<SearchResult[]> {
  const seen = new Set<string>();
  const results: SearchResult[] = [];

  const batches = await Promise.all(
    SAAS_PRODUCT_QUERIES.map(async q => {
      try {
        const data = await fetchJson(
          `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&tags=story&hitsPerPage=10`
        );
        return Array.isArray(data?.hits)
          ? (data.hits as Array<Record<string, unknown>>)
          : [];
      } catch {
        return [];
      }
    })
  );

  for (const hit of batches.flat()) {
    const title = clean(hit?.title || "");
    const url = cleanUrl(String(hit?.url || ""));
    const author = clean(hit?.author || "HN Founder");
    if (!title || !url || isParkedOrJunkUrl(url)) continue;
    if (isSocialOrArticleNoise(title, url)) continue;

    const key = url.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    results.push({
      title,
      link: url,
      sourceUrl: url,
      contactUrl: url,
      author,
      country: "Remote / Global",
      description: title,
      snippet: title,
      source: "Hacker News SaaS",
      sourceType: "hn-story",
      forceLeadType: "SaaS"
    });
  }

  return results.slice(0, 12);
}

async function collectAllSources(): Promise<{
  results: SearchResult[];
  errors: string[];
}> {
  const errors: string[] = [];
  const tasks: Array<{ name: string; fn: () => Promise<SearchResult[]> }> = [
    { name: "Demand Teachers", fn: collectDemandTeachers },
    { name: "Demand Coaches", fn: collectDemandCoaches },
    { name: "Demand Translation Writing Legal", fn: collectDemandFreelancers },
    {
      name: "Supply Teachers",
      fn: () => collectSupplyProfilesFromBluesky("teacher", "Supply Teachers")
    },
    {
      name: "Supply Coaches",
      fn: () => collectSupplyProfilesFromBluesky("coach", "Supply Coaches")
    },
    {
      name: "Supply Freelancers",
      fn: () =>
        collectSupplyProfilesFromBluesky("freelancer", "Supply Freelancers")
    },
    { name: "SaaS Tools", fn: collectSaasToolsFromHackerNews }
  ];

  const settled = await Promise.allSettled(tasks.map(t => t.fn()));
  const allResults: SearchResult[] = [];

  settled.forEach((outcome, idx) => {
    const label = tasks[idx].name;
    if (outcome.status === "fulfilled") {
      allResults.push(...outcome.value);
    } else {
      errors.push(`${label}: ${String(outcome.reason || "failed")}`);
    }
  });

  return { results: allResults, errors };
      }
function classifyLeadType(item: SearchResult): LeadType {
  if (item.forceLeadType) {
    return item.forceLeadType;
  }
  const text = `${item.title} ${item.description ?? ""} ${item.snippet ?? ""}`;
  if (isGenuineIndividualDemand(text, item.sourceUrl || item.link)) {
    return "Demand";
  }
  if (item.sourceType === "social-profile" || item.saasRole) {
    return "Supply";
  }
  return "SaaS";
}

function processCollectedResults(results: SearchResult[]): ProcessedLead[] {
  const processed: ProcessedLead[] = [];
  const seenKeys = new Set<string>();

  for (const item of results) {
    if (processed.length >= MAX_INSERT_PER_RUN) break;

    const leadType = classifyLeadType(item);
    const fullText = clean(
      `${item.title} ${item.description ?? ""} ${item.snippet ?? ""}`
    );
    if (!fullText) continue;

    if (leadType === "Demand") {
      if (
        isAcademyOrAgencyOrCompanyDemand(
          item.author || "",
          fullText,
          item.sourceUrl || item.link
        )
      ) {
        continue;
      }
      if (!isGenuineIndividualDemand(fullText, item.sourceUrl || item.link)) {
        continue;
      }
    }

    const skillNeeded = detectSkillNeeded(fullText, item.saasRole);
    const contactUrl = cleanUrl(item.contactUrl || item.link || "");
    const sourceUrl = cleanUrl(item.sourceUrl || item.link || contactUrl);
    const contactEmail = clean(item.email || "");

    const dedupeKey = `${leadType}|${(sourceUrl || contactUrl || contactEmail).toLowerCase()}|${fullText
      .slice(0, 60)
      .toLowerCase()}`;
    if (!sourceUrl && !contactUrl && !contactEmail) continue;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    processed.push({
      lead_type: leadType,
      title: clean(item.title).slice(0, 120) || fullText.slice(0, 110),
      description: fullText.slice(0, 1200),
      skill_needed: skillNeeded,
      niche: skillNeeded,
      country: item.country || getCountry(fullText),
      budget_range: "",
      salary_range: "",
      contact_email: contactEmail,
      contact_url: contactUrl || sourceUrl,
      source: item.source,
      source_url: sourceUrl || contactUrl,
      published_at: item.publishedAt || new Date().toISOString(),
      status: "new",
      tags: [leadType.toLowerCase(), skillNeeded.toLowerCase()],
      raw_data: {
        author: clean(item.author || ""),
        sourceType: clean(item.sourceType || "")
      }
    });
  }

  return processed;
}

function tableForLeadType(leadType: LeadType): string {
  if (leadType === "Supply") return "supply_leads";
  if (leadType === "SaaS") return "saas_leads";
  return "demand_leads";
}

async function insertProcessedLead(
  supabase: ReturnType<typeof getSupabaseClient>,
  lead: ProcessedLead
): Promise<{ inserted: boolean; duplicate: boolean; error?: string }> {
  const table = tableForLeadType(lead.lead_type);
  const directContact = lead.contact_email || lead.contact_url || lead.source_url;
  const authorName = clean(lead.raw_data?.author || "");

  if (lead.lead_type === "SaaS") {
    const existingSaas = await supabase
      .from("saas_leads")
      .select("id")
      .eq("source_url", lead.source_url || lead.contact_url)
      .limit(1);

    if (existingSaas.data && existingSaas.data.length > 0) {
      return { inserted: false, duplicate: true };
    }

    const saasPayload: Record<string, string> = {
      name: authorName || lead.title,
      platform: lead.source,
      niche: lead.skill_needed,
      contect: directContact,
      description: lead.description,
      country: lead.country,
      landing_url: lead.contact_url || lead.source_url,
      contact_url: lead.contact_url || lead.source_url,
      source_url: lead.source_url || lead.contact_url,
      status: lead.status || "new"
    };

    const { error } = await supabase.from(table).insert(saasPayload);
    if (!error) return { inserted: true, duplicate: false };
    const msg = String(error.message || "").toLowerCase();
    if (msg.includes("duplicate") || msg.includes("unique")) {
      return { inserted: false, duplicate: true };
    }
    return { inserted: false, duplicate: false, error: error.message };
  }

  if (lead.lead_type === "Supply") {
    const existingSupply = await supabase
      .from("supply_leads")
      .select("id")
      .eq("source_url", lead.source_url || lead.contact_url)
      .limit(1);

    if (existingSupply.data && existingSupply.data.length > 0) {
      return { inserted: false, duplicate: true };
    }

    const supplyPayload: Record<string, string> = {
      name: authorName || lead.title,
      provider_name: authorName || lead.title,
      source: lead.source,
      skill_offered: lead.skill_needed,
      niche: lead.skill_needed,
      category: lead.skill_needed,
      title: lead.title,
      description: lead.description,
      country: lead.country,
      contact_email: lead.contact_email || "",
      contact_url: lead.contact_url || lead.source_url,
      source_url: lead.source_url || lead.contact_url,
      status: lead.status || "new"
    };

    const { error } = await supabase.from("supply_leads").insert(supplyPayload);
    if (!error) return { inserted: true, duplicate: false };
    const msg = String(error.message || "").toLowerCase();
    if (msg.includes("duplicate") || msg.includes("unique")) {
      return { inserted: false, duplicate: true };
    }
    return { inserted: false, duplicate: false, error: error.message };
  }

  const existingDemand = await supabase
    .from("demand_leads")
    .select("id")
    .eq("source_url", lead.source_url || lead.contact_url)
    .limit(1);

  if (existingDemand.data && existingDemand.data.length > 0) {
    return { inserted: false, duplicate: true };
  }

  const demandPayload: Record<string, string> = {
    type: "demand",
    source: lead.source,
    client_name: authorName || "Individual Client",
    skill_needed: lead.skill_needed,
    category: lead.skill_needed,
    title: lead.title,
    description: lead.description,
    country: lead.country,
    budget: lead.budget_range || lead.salary_range || "",
    contact_email: lead.contact_email || "",
    contact_url: lead.contact_url || lead.source_url,
    source_url: lead.source_url || lead.contact_url,
    status: "new"
  };

  const firstTry = await supabase.from("demand_leads").insert(demandPayload);
  if (!firstTry.error) {
    return { inserted: true, duplicate: false };
  }

  const firstMsg = String(firstTry.error.message || "").toLowerCase();
  if (firstMsg.includes("duplicate") || firstMsg.includes("unique")) {
    return { inserted: false, duplicate: true };
  }

  const fallbackPayload: Record<string, string> = {
    type: "Demand",
    source: lead.source,
    client_name: authorName || "Individual Client",
    skill_needed: lead.skill_needed,
    category: lead.skill_needed,
    title: lead.title,
    description: lead.description,
    country: lead.country,
    contact_email: lead.contact_email || "",
    contact_url: lead.contact_url || lead.source_url,
    source_url: lead.source_url || lead.contact_url
  };

  const secondTry = await supabase.from("demand_leads").insert(fallbackPayload);
  if (!secondTry.error) {
    return { inserted: true, duplicate: false };
  }

  const secondMsg = String(secondTry.error.message || "").toLowerCase();
  if (secondMsg.includes("duplicate") || secondMsg.includes("unique")) {
    return { inserted: false, duplicate: true };
  }

  console.error(
    "[Insert Error - demand_leads]",
    firstTry.error.message,
    "|",
    secondTry.error.message
  );
  return {
    inserted: false,
    duplicate: false,
    error: `${firstTry.error.message} | ${secondTry.error.message}`
  };
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed. Use POST."
    });
  }

  try {
    const supabase = getSupabaseClient();
    const { results, errors } = await collectAllSources();
    const processed = processCollectedResults(results);

    let insertedCount = 0;
    let duplicateCount = 0;
    let insertErrorCount = 0;
    const sampleInsertErrors: string[] = [];

    const insertedByType = {
      Demand: 0,
      Supply: 0,
      SaaS: 0
    };

    for (const lead of processed) {
      const outcome = await insertProcessedLead(supabase, lead);
      if (outcome.inserted) {
        insertedCount++;
        insertedByType[lead.lead_type]++;
      } else if (outcome.duplicate) {
        duplicateCount++;
      } else {
        insertErrorCount++;
        if (
          outcome.error &&
          sampleInsertErrors.length < 3 &&
          !sampleInsertErrors.includes(outcome.error)
        ) {
          sampleInsertErrors.push(`${lead.lead_type}: ${outcome.error}`);
        }
      }
    }

    return res.status(200).json({
      success: true,
      added: insertedCount,
      demand: insertedByType.Demand,
      supply: insertedByType.Supply,
      saas: insertedByType.SaaS,
      stats: {
        found: results.length,
        accepted: processed.length,
        inserted: insertedCount,
        duplicate: duplicateCount,
        duplicates: duplicateCount,
        stale: 0,
        wrongType: 0,
        noContact: 0,
        noSkill: 0,
        blocked: Math.max(0, results.length - processed.length),
        insertErrors: insertErrorCount,
        insertedByType
      },
      sampleInsertErrors,
      sourceErrors: errors
    });
  } catch (error: unknown) {
    const message =
      error && typeof error === "object" && "message" in error
        ? String((error as { message?: string }).message || "Lead collector failed.")
        : "Lead collector failed.";
    return res.status(500).json({
      success: false,
      message
    });
  }
      }
