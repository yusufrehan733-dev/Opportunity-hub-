import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";

function sendJson(res: any, statusCode: number, payload: any) {
  res.setHeader("Content-Type", "application/json");
  return res.status(statusCode).json(payload);
}

function getSupabaseAdmin() {
  const supabaseUrl =
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables."
    );
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function validPlan(plan: string) {
  return ["Basic", "Pro", "Premium", "Enterprise"].includes(plan);
}

function addDays(date: Date, days: number) {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + days);
  return next.toISOString();
}

function getStatus(user: any) {
  const now = new Date();
  const subEnd = user?.subscription_end
    ? new Date(user.subscription_end)
    : null;
  const trialEnd = user?.trial_end ? new Date(user.trial_end) : null;

  if (subEnd && subEnd > now) {
    return "active";
  }

  if (trialEnd && trialEnd > now) {
    return "trial";
  }

  if ((subEnd && subEnd <= now) || (trialEnd && trialEnd <= now)) {
    return "expired";
  }

  return "inactive";
}

function isUserActive(user: any) {
  const status = getStatus(user);
  return status === "trial" || status === "active";
}

function getOrigin(req: any) {
  const forwardedHost = req.headers?.["x-forwarded-host"];
  const host =
    (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) ||
    req.headers?.host ||
    "";

  const forwardedProto = req.headers?.["x-forwarded-proto"];
  const protocol =
    (Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto) ||
    "https";

  return `${protocol}://${host}`;
}

async function getUsers(supabase: any) {
  /*
   * These are the actual users columns we established.
   * Do NOT add active here.
   */
  const { data, error } = await supabase
    .from("users")
    .select("id,name,plan,trial_start,trial_end,subscription_end")
    .order("trial_start", { ascending: false });

  if (error) {
    throw error;
  }

  const authUsers: Record<string, string> = {};

  try {
    let page = 1;

    while (true) {
      const result = await supabase.auth.admin.listUsers({
        page,
        perPage: 1000,
      });

      if (result.error) {
        break;
      }

      const authList = result.data?.users || [];

      for (const authUser of authList) {
        if (authUser.id) {
          authUsers[authUser.id] = authUser.email || "";
        }
      }

      if (authList.length < 1000) {
        break;
      }

      page++;
    }
  } catch {
    // Auth email lookup is optional.
  }

  return (data || []).map((user: any) => {
    const status = getStatus(user);

    return {
      id: user.id,
      email: authUsers[user.id] || "No email linked",
      name: user.name || null,
      plan: user.plan || "Basic",
      status,
      is_active: isUserActive(user),
      subscription_end: user.subscription_end || null,
      trial_start: user.trial_start || null,
      trial_end: user.trial_end || null,
    };
  });
}

async function safeSelectTable(
  supabase: any,
  tableName: string,
  orderColumn?: string
) {
  try {
    let query = supabase.from(tableName).select("*");
    if (orderColumn) {
      query = query.order(orderColumn, { ascending: false });
    }
    const { data, error } = await query;
    if (error) {
      return [];
    }
    return data || [];
  } catch {
    return [];
  }
}

async function getLeads(supabase: any) {
  // Fetch all rows from public.leads without filtering out status = 'new'
  const { data, error } = await supabase
    .from("leads")
    .select("*")
    .limit(1000);

  if (error) {
    throw error;
  }

  const rows = Array.isArray(data) ? data : [];

  // Sort newest first in memory so missing/custom timestamp column names never fail the query
  rows.sort((a: any, b: any) => {
    const tA = new Date(a?.created_at || a?.inserted_at || 0).getTime();
    const tB = new Date(b?.created_at || b?.inserted_at || 0).getTime();
    return tB - tA;
  });

  return rows;
}

export default async function handler(req: any, res: any) {
  try {
    const supabase = getSupabaseAdmin();
    const method = String(req.method || "GET").toUpperCase();

    if (method === "GET") {
      const [users, leads, referrals, resellers, invites, subscriptionLinks] =
        await Promise.all([
          getUsers(supabase),
          getLeads(supabase),
          safeSelectTable(supabase, "referrals", "created_at"),
          safeSelectTable(supabase, "resellers", "created_at"),
          safeSelectTable(supabase, "invites", "created_at"),
          safeSelectTable(supabase, "subscription_links", "created_at"),
        ]);

      const countsByType = {
        Supply: leads.filter(
          (l: any) => String(l?.lead_type || "").toLowerCase() === "supply"
        ).length,
        Demand: leads.filter(
          (l: any) => String(l?.lead_type || "").toLowerCase() === "demand"
        ).length,
        SaaS: leads.filter(
          (l: any) => String(l?.lead_type || "").toLowerCase() === "saas"
        ).length,
      };

      return sendJson(res, 200, {
        success: true,
        ok: true,
        users,
        leads,
        countsByType,
        referrals,
        resellers,
        invites,
        subscriptionLinks,
      });
    }

    const body =
      typeof req.body === "string" && req.body.trim()
        ? JSON.parse(req.body)
        : req.body || {};

    const action = String(body.action || "").trim();

    /*
     * CREATE INVITE / REFERRAL LINK
     */
    if (
      action === "create_invite" ||
      action === "create_referral_link" ||
      action === "createReferralLink" ||
      action === "create_link" ||
      action === "create_referral"
    ) {
      const email = String(body.email || "")
        .trim()
        .toLowerCase();
      const plan = String(body.plan || "Basic").trim();

      if (!email) {
        return sendJson(res, 400, {
          success: false,
          error: "Email is required.",
        });
      }

      if (!validPlan(plan)) {
        return sendJson(res, 400, {
          success: false,
          error: "Invalid plan.",
        });
      }

      const { data: existing, error: existingError } = await supabase
        .from("invites")
        .select("*")
        .eq("email", email)
        .is("used_at", null)
        .limit(1)
        .maybeSingle();

      if (
        existingError &&
        !existingError.message.toLowerCase().includes("no rows")
      ) {
        throw existingError;
      }

      if (existing) {
        const inviteUrl =
          `${getOrigin(req)}/invite-register/` +
          encodeURIComponent(existing.token);

        return sendJson(res, 200, {
          success: true,
          invite: existing,
          invite_url: inviteUrl,
        });
      }

      const token = crypto.randomBytes(24).toString("hex");

      const { data: invite, error } = await supabase
        .from("invites")
        .insert({
          email,
          token,
          plan,
          trial_days: 14,
        })
        .select("*")
        .single();

      if (error) {
        throw error;
      }

      const inviteUrl =
        `${getOrigin(req)}/invite-register/` + encodeURIComponent(token);

      return sendJson(res, 200, {
        success: true,
        invite,
        invite_url: inviteUrl,
      });
    }

    /*
     * USER ACTIONS
     */
    if (action === "user_action") {
      const id = String(body.id || "").trim();
      const userAction = String(body.userAction || "").trim();

      if (!id) {
        return sendJson(res, 400, {
          success: false,
          error: "User ID is required.",
        });
      }

      if (!userAction) {
        return sendJson(res, 400, {
          success: false,
          error: "User action is required.",
        });
      }

      let updates: any = {};
      const now = new Date();

      if (userAction === "cancel") {
        updates = {
          trial_end: now.toISOString(),
          subscription_end: null,
        };
      } else if (userAction === "activate") {
        updates = {
          subscription_end: addDays(now, 30),
        };
      } else {
        return sendJson(res, 400, {
          success: false,
          error: "Unknown user action.",
        });
      }

      const { data: updatedUser, error: updateError } = await supabase
        .from("users")
        .update(updates)
        .eq("id", id)
        .select("id,name,plan,trial_start,trial_end,subscription_end")
        .single();

      if (updateError) {
        throw updateError;
      }

      return sendJson(res, 200, {
        success: true,
        user: {
          ...updatedUser,
          status: getStatus(updatedUser),
          is_active: isUserActive(updatedUser),
        },
      });
    }

    /*
     * Unknown action
     */
    return sendJson(res, 400, {
      success: false,
      error: "Unknown admin action.",
    });
  } catch (error: any) {
    console.error("Admin API error:", error);

    return sendJson(res, 500, {
      success: false,
      error: error?.message || "Admin API failed.",
    });
  }
                          }
