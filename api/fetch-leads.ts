import { createClient, SupabaseClient } from '@supabase/supabase-js';

export type LeadType = 'Supply' | 'Demand' | 'SaaS';

export interface NormalizedLead {
  lead_type: LeadType;
  source_name: string;
  source_url: string;
  title: string;
  organization_or_author: string;
  country_or_location: string;
  contact_info: string;
  summary: string;
  raw_fingerprint: string;
}

export interface SourceDiag {
  source: string;
  leadType: LeadType;
  rawCount: number;
  keptCount: number;
  insertedCount: number;
  duplicateCount: number;
  error?: string;
}

export interface PipelineResult {
  leads: NormalizedLead[];
  diagnostics: SourceDiag[];
  totalInserted: number;
  totalDuplicates: number;
}

const EDUCATOR_ROLE_KEYWORDS = [
  'teacher',
  'tutor',
  'coach',
  'instructor',
  'trainer',
  'mentor',
  'educator',
  'curriculum',
  'language',
  'arabic',
  'quran',
  'english',
  'math',
  'science',
  'coding',
  'workshop',
  'course',
];

const BLOCKED_PLATFORM_DOMAINS = [
  'indeed.com',
  'upwork.com',
  'fiverr.com',
  'freelancer.com',
  'facebook.com/groups',
];

const DEMAND_INTENT_PHRASES = [
  'looking for a',
  'looking for an',
  'looking for someone',
  'need a tutor',
  'need a teacher',
  'need a coach',
  'need an instructor',
  'seeking a tutor',
  'seeking a teacher',
  'seeking a coach',
  'seeking an instructor',
  'recommendations for',
  'anyone recommend',
  'want to hire',
  'hiring a tutor',
  'hiring a teacher',
  'hiring a coach',
];

const SCAM_OR_NOISE_PATTERNS = [
  /registration fee/i,
  /pay to apply/i,
  /whatsapp only.*earn/i,
  /dm me fast/i,
  /100% guaranteed income/i,
];

export function getSupabaseClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY/SUPABASE_ANON_KEY');
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

export function stripHtml(html: string | undefined | null): string {
  if (!html) return '';
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isBlockedUrl(url: string | undefined | null): boolean {
  if (!url) return true;
  const lower = url.toLowerCase();
  return BLOCKED_PLATFORM_DOMAINS.some((domain) => lower.includes(domain));
}

export function matchesEducatorRole(text: string): boolean {
  const lower = text.toLowerCase();
  return EDUCATOR_ROLE_KEYWORDS.some((kw) => lower.includes(kw));
}

export function isNoisyOrScam(text: string): boolean {
  return SCAM_OR_NOISE_PATTERNS.some((rx) => rx.test(text));
}

export function extractDirectContact(text: string, fallbackUrl: string): string {
  const emailMatch = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  if (emailMatch) return emailMatch[0];
  const urlMatch = text.match(/https?:\/\/[^\s)>"']+/i);
  if (urlMatch && !isBlockedUrl(urlMatch[0])) return urlMatch[0];
  return fallbackUrl;
}
export async function fetchSupplyLeads(): Promise<{
  leads: NormalizedLead[];
  diags: SourceDiag[];
}> {
  const leads: NormalizedLead[] = [];
  const diags: SourceDiag[] = [];

  // 1. Himalayas (remote & multi-country roles, excluding AI training gig noise)
  try {
    const res = await fetch(
      'https://himalayas.app/jobs/api/search?q=teacher&ai_training=hide&limit=50'
    );
    const data = await res.json();
    const rawJobs: any[] = Array.isArray(data?.jobs) ? data.jobs : [];
    const kept = rawJobs.filter((j) => {
      const url = j.applicationLink || (j.guid ? `https://himalayas.app/jobs/${j.guid}` : '');
      const blob = `${j.title || ''} ${j.excerpt || ''} ${stripHtml(j.description)}`;
      return !isBlockedUrl(url) && !isNoisyOrScam(blob) && matchesEducatorRole(blob);
    });

    for (const j of kept) {
      const locArray = Array.isArray(j.locationRestrictions) ? j.locationRestrictions : [];
      const location = locArray.length > 0 ? locArray.join(', ') : 'Global / Remote';
      const sourceUrl = j.applicationLink || `https://himalayas.app/jobs/${j.guid || ''}`;
      leads.push({
        lead_type: 'Supply',
        source_name: 'Himalayas',
        source_url: sourceUrl,
        title: String(j.title || 'Educator Role').trim(),
        organization_or_author: String(j.companyName || 'Organization').trim(),
        country_or_location: location,
        contact_info: extractDirectContact(stripHtml(j.description), sourceUrl),
        summary: stripHtml(j.excerpt || j.description).slice(0, 280),
        raw_fingerprint: `Supply|Himalayas|${sourceUrl}|${j.title || ''}`,
      });
    }
    diags.push({
      source: 'Himalayas',
      leadType: 'Supply',
      rawCount: rawJobs.length,
      keptCount: kept.length,
      insertedCount: 0,
      duplicateCount: 0,
    });
  } catch (err: any) {
    diags.push({
      source: 'Himalayas',
      leadType: 'Supply',
      rawCount: 0,
      keptCount: 0,
      insertedCount: 0,
      duplicateCount: 0,
      error: err?.message || 'Himalayas fetch failed',
    });
  }

  // 2. Arbeitnow (EU / UK / remote ATS postings)
  try {
    const res = await fetch('https://www.arbeitnow.com/api/job-board-api?page=1');
    const data = await res.json();
    const rawJobs: any[] = Array.isArray(data?.data) ? data.data : [];
    const kept = rawJobs.filter((j) => {
      const url = j.url || '';
      const blob = `${j.title || ''} ${j.company_name || ''} ${stripHtml(j.description)}`;
      return !isBlockedUrl(url) && !isNoisyOrScam(blob) && matchesEducatorRole(blob);
    });

    for (const j of kept) {
      const loc = j.location || (j.remote ? 'Remote / Europe' : 'Europe');
      leads.push({
        lead_type: 'Supply',
        source_name: 'Arbeitnow',
        source_url: String(j.url),
        title: String(j.title || 'Teaching / Coaching Role').trim(),
        organization_or_author: String(j.company_name || 'Employer').trim(),
        country_or_location: String(loc).trim(),
        contact_info: extractDirectContact(stripHtml(j.description), String(j.url)),
        summary: stripHtml(j.description).slice(0, 280),
        raw_fingerprint: `Supply|Arbeitnow|${j.url}|${j.title || ''}`,
      });
    }
    diags.push({
      source: 'Arbeitnow',
      leadType: 'Supply',
      rawCount: rawJobs.length,
      keptCount: kept.length,
      insertedCount: 0,
      duplicateCount: 0,
    });
  } catch (err: any) {
    diags.push({
      source: 'Arbeitnow',
      leadType: 'Supply',
      rawCount: 0,
      keptCount: 0,
      insertedCount: 0,
      duplicateCount: 0,
      error: err?.message || 'Arbeitnow fetch failed',
    });
  }

  // 3. Remotive (remote job feed)
  try {
    const res = await fetch('https://remotive.com/api/remote-jobs?limit=100');
    const data = await res.json();
    const rawJobs: any[] = Array.isArray(data?.jobs) ? data.jobs : [];
    const kept = rawJobs.filter((j) => {
      const url = j.url || '';
      const blob = `${j.title || ''} ${j.category || ''} ${stripHtml(j.description)}`;
      return !isBlockedUrl(url) && !isNoisyOrScam(blob) && matchesEducatorRole(blob);
    });

    for (const j of kept) {
      leads.push({
        lead_type: 'Supply',
        source_name: 'Remotive',
        source_url: String(j.url),
        title: String(j.title || 'Remote Educator').trim(),
        organization_or_author: String(j.company_name || 'Company').trim(),
        country_or_location: String(j.candidate_required_location || 'Global / Remote').trim(),
        contact_info: extractDirectContact(stripHtml(j.description), String(j.url)),
        summary: stripHtml(j.description).slice(0, 280),
        raw_fingerprint: `Supply|Remotive|${j.url}|${j.title || ''}`,
      });
    }
    diags.push({
      source: 'Remotive',
      leadType: 'Supply',
      rawCount: rawJobs.length,
      keptCount: kept.length,
      insertedCount: 0,
      duplicateCount: 0,
    });
  } catch (err: any) {
    diags.push({
      source: 'Remotive',
      leadType: 'Supply',
      rawCount: 0,
      keptCount: 0,
      insertedCount: 0,
      duplicateCount: 0,
      error: err?.message || 'Remotive fetch failed',
    });
  }

  // 4. Remote OK (JSON feed; element 0 is legal/meta notice)
  try {
    const res = await fetch('https://remoteok.com/api');
    const data = await res.json();
    const rawJobs: any[] = Array.isArray(data)
      ? data.filter((item) => item && typeof item === 'object' && item.position)
      : [];
    const kept = rawJobs.filter((j) => {
      const url = j.url || (j.slug ? `https://remoteok.com/l/${j.slug}` : '');
      const blob = `${j.position || ''} ${(j.tags || []).join(' ')} ${stripHtml(j.description)}`;
      return !isBlockedUrl(url) && !isNoisyOrScam(blob) && matchesEducatorRole(blob);
    });

    for (const j of kept) {
      const sourceUrl = String(j.url || `https://remoteok.com/l/${j.slug}`);
      leads.push({
        lead_type: 'Supply',
        source_name: 'Remote OK',
        source_url: sourceUrl,
        title: String(j.position).trim(),
        organization_or_author: String(j.company || 'Company').trim(),
        country_or_location: String(j.location || 'Global / Remote').trim(),
        contact_info: extractDirectContact(stripHtml(j.description), sourceUrl),
        summary: stripHtml(j.description).slice(0, 280),
        raw_fingerprint: `Supply|Remote OK|${sourceUrl}|${j.position}`,
      });
    }
    diags.push({
      source: 'Remote OK',
      leadType: 'Supply',
      rawCount: rawJobs.length,
      keptCount: kept.length,
      insertedCount: 0,
      duplicateCount: 0,
    });
  } catch (err: any) {
    diags.push({
      source: 'Remote OK',
      leadType: 'Supply',
      rawCount: 0,
      keptCount: 0,
      insertedCount: 0,
      duplicateCount: 0,
      error: err?.message || 'Remote OK fetch failed',
    });
  }

  // 5. Jobicy (remote job JSON feed)
  try {
    const res = await fetch('https://jobicy.com/api/v2/remote-jobs?count=100');
    const data = await res.json();
    const rawJobs: any[] = Array.isArray(data?.jobs) ? data.jobs : [];
    const kept = rawJobs.filter((j) => {
      const url = j.url || '';
      const blob = `${j.jobTitle || ''} ${j.jobExcerpt || ''} ${stripHtml(j.jobDescription)}`;
      return !isBlockedUrl(url) && !isNoisyOrScam(blob) && matchesEducatorRole(blob);
    });

    for (const j of kept) {
      const loc = Array.isArray(j.jobGeo) ? j.jobGeo.join(', ') : String(j.jobGeo || 'Global / Remote');
      leads.push({
        lead_type: 'Supply',
        source_name: 'Jobicy',
        source_url: String(j.url),
        title: String(j.jobTitle || 'Remote Teaching / Coaching Role').trim(),
        organization_or_author: String(j.companyName || 'Company').trim(),
        country_or_location: loc.trim(),
        contact_info: extractDirectContact(stripHtml(j.jobDescription), String(j.url)),
        summary: stripHtml(j.jobExcerpt || j.jobDescription).slice(0, 280),
        raw_fingerprint: `Supply|Jobicy|${j.url}|${j.jobTitle || ''}`,
      });
    }
    diags.push({
      source: 'Jobicy',
      leadType: 'Supply',
      rawCount: rawJobs.length,
      keptCount: kept.length,
      insertedCount: 0,
      duplicateCount: 0,
    });
  } catch (err: any) {
    diags.push({
      source: 'Jobicy',
      leadType: 'Supply',
      rawCount: 0,
      keptCount: 0,
      insertedCount: 0,
      duplicateCount: 0,
      error: err?.message || 'Jobicy fetch failed',
    });
  }

  return { leads, diags };
      }
export interface RawDemandCandidate {
  sourceName: string;
  sourceUrl: string;
  titleOrText: string;
  authorOrRequester?: string;
  location?: string;
  contactHint?: string;
}

export function hasExplicitRequestIntent(text: string): boolean {
  const lower = text.toLowerCase();
  const hasPhrase = DEMAND_INTENT_PHRASES.some((phrase) => lower.includes(phrase));
  const hasSubject =
    matchesEducatorRole(lower) ||
    lower.includes('freelancer') ||
    lower.includes('mentor') ||
    lower.includes('lesson');
  return hasPhrase && hasSubject;
}

export async function fetchDemandLeads(
  externalCandidates: RawDemandCandidate[] = []
): Promise<{
  leads: NormalizedLead[];
  diags: SourceDiag[];
}> {
  const leads: NormalizedLead[] = [];
  const diags: SourceDiag[] = [];

  // Pull public discussion/community request items (e.g., Reddit search JSON when accessible)
  const candidates: RawDemandCandidate[] = [...externalCandidates];

  try {
    const query = encodeURIComponent('"looking for" (tutor OR teacher OR coach OR instructor)');
    const res = await fetch(
      `https://www.reddit.com/search.json?q=${query}&sort=new&limit=35`,
      {
        headers: {
          'User-Agent': 'OpportunityHubLeadCollector/1.0 (contact@opportunityhub.local)',
          Accept: 'application/json',
        },
      }
    );

    if (res.ok) {
      const json = await res.json();
      const children: any[] = Array.isArray(json?.data?.children) ? json.data.children : [];
      for (const child of children) {
        const post = child?.data;
        if (!post) continue;
        const permalink = post.permalink ? `https://www.reddit.com${post.permalink}` : post.url || '';
        const combinedText = `${post.title || ''} ${post.selftext || ''}`.trim();
        candidates.push({
          sourceName: 'Reddit',
          sourceUrl: permalink,
          titleOrText: combinedText,
          authorOrRequester: post.author ? `u/${post.author}` : 'Community Member',
          location: post.subreddit_name_prefixed || 'Global / Online',
          contactHint: permalink,
        });
      }
    }
  } catch {
    // Non-fatal: Reddit may rate-limit server IPs; remaining validated candidates still run
  }

  const kept = candidates.filter((c) => {
    const text = stripHtml(c.titleOrText);
    return (
      Boolean(c.sourceUrl) &&
      !isBlockedUrl(c.sourceUrl) &&
      !isNoisyOrScam(text) &&
      hasExplicitRequestIntent(text)
    );
  });

  for (const item of kept) {
    const cleanText = stripHtml(item.titleOrText);
    const sourceUrl = item.sourceUrl.trim();
    leads.push({
      lead_type: 'Demand',
      source_name: item.sourceName || 'Community Request Feed',
      source_url: sourceUrl,
      title: cleanText.slice(0, 120),
      organization_or_author: (item.authorOrRequester || 'Requester').trim(),
      country_or_location: (item.location || 'Global / Remote').trim(),
      contact_info: item.contactHint || extractDirectContact(cleanText, sourceUrl),
      summary: cleanText.slice(0, 280),
      raw_fingerprint: `Demand|${item.sourceName}|${sourceUrl}|${cleanText.slice(0, 80)}`,
    });
  }

  diags.push({
    source: 'Demand Request Filter',
    leadType: 'Demand',
    rawCount: candidates.length,
    keptCount: kept.length,
    insertedCount: 0,
    duplicateCount: 0,
  });

  return { leads, diags };
}
export function deduplicateInMemory(leads: NormalizedLead[]): NormalizedLead[] {
  const seen = new Set<string>();
  const unique: NormalizedLead[] = [];
  for (const lead of leads) {
    const key = lead.raw_fingerprint.toLowerCase().trim();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(lead);
  }
  return unique;
}

export async function saveLeadsToSupabase(
  supabase: SupabaseClient,
  leads: NormalizedLead[],
  diags: SourceDiag[]
): Promise<{ totalInserted: number; totalDuplicates: number }> {
  const diagMap = new Map<string, SourceDiag>();
  for (const d of diags) {
    diagMap.set(`${d.leadType}:${d.source}`, d);
  }

  let totalInserted = 0;
  let totalDuplicates = 0;

  for (const lead of leads) {
    const diagKey = `${lead.lead_type}:${lead.source_name}`;
    const matchedDiag =
      diagMap.get(diagKey) ||
      (lead.lead_type === 'Demand' ? diagMap.get('Demand:Demand Request Filter') : undefined);

    const { error } = await supabase.from('leads').insert(lead);

    if (!error) {
      totalInserted += 1;
      if (matchedDiag) matchedDiag.insertedCount += 1;
      continue;
    }

    // PostgreSQL unique_violation (23505) across any of the 5 unique constraints on `leads`
    if (error.code === '23505') {
      totalDuplicates += 1;
      if (matchedDiag) matchedDiag.duplicateCount += 1;
      continue;
    }

    console.error(`[Supabase Insert Error] ${lead.source_name} (${lead.lead_type}):`, error.message);
  }

  return { totalInserted, totalDuplicates };
}
import { Request, Response } from 'express';

export async function runAllLeadPipelines(
  externalDemandCandidates: RawDemandCandidate[] = []
): Promise<PipelineResult> {
  const supabase = getSupabaseClient();

  const [supplyRes, demandRes, saasRes] = await Promise.all([
    fetchSupplyLeads(),
    fetchDemandLeads(externalDemandCandidates),
    fetchSaasLeads(),
  ]);

  const combined = [...supplyRes.leads, ...demandRes.leads, ...saasRes.leads];
  const uniqueLeads = deduplicateInMemory(combined);
  const diagnostics = [...supplyRes.diags, ...demandRes.diags, ...saasRes.diags];

  const { totalInserted, totalDuplicates } = await saveLeadsToSupabase(
    supabase,
    uniqueLeads,
    diagnostics
  );

  return {
    leads: uniqueLeads,
    diagnostics,
    totalInserted,
    totalDuplicates,
  };
}

export async function fetchLeadsHandler(req: Request, res: Response): Promise<void> {
  try {
    const demandCandidates = Array.isArray(req.body?.demandCandidates)
      ? req.body.demandCandidates
      : [];

    const result = await runAllLeadPipelines(demandCandidates);
    res.status(200).json({
      ok: true,
      summary: {
        fetchedUnique: result.leads.length,
        totalInserted: result.totalInserted,
        totalDuplicates: result.totalDuplicates,
      },
      diagnostics: result.diagnostics,
      leads: result.leads,
    });
  } catch (err: any) {
    res.status(500).json({
      ok: false,
      error: err?.message || 'Failed to execute lead ingestion pipeline',
    });
  }
}
