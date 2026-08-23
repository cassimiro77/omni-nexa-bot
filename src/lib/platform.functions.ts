import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const UpdateOrgSchema = z.object({
  orgId: z.string().uuid(),
  plan: z.enum(["trial", "starter", "pro", "enterprise"]).optional(),
  status: z.enum(["active", "suspended", "canceled"]).optional(),
});

async function assertPlatformAdmin(
  supabase: import("@supabase/supabase-js").SupabaseClient,
  userId: string,
) {
  const { data } = await supabase.rpc("is_platform_admin", { _user_id: userId } as never);
  if (data !== true) throw new Error("Acesso restrito ao administrador da plataforma");
}

export const listPlatformOrgs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertPlatformAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [orgsRes, membersRes, contactsRes, messagesRes, settingsRes] = await Promise.all([
      supabaseAdmin.from("organizations").select("id, name, slug, plan, status, created_at, owner_user_id"),
      supabaseAdmin.from("organization_members").select("org_id, user_id, role"),
      supabaseAdmin.from("contacts").select("org_id, status, created_at"),
      supabaseAdmin.from("messages").select("org_id, created_at"),
      supabaseAdmin.from("settings").select("org_id, business_name, wa_phone_number_id, crm_enabled"),
    ]);

    const ownerIds = (orgsRes.data ?? []).map((o) => o.owner_user_id as string);
    const { data: profiles } = await supabaseAdmin
      .from("profiles").select("id, email, full_name").in("id", ownerIds.length ? ownerIds : ["00000000-0000-0000-0000-000000000000"]);

    const since = Date.now() - 30 * 24 * 3600_000;

    return (orgsRes.data ?? [])
      .map((o) => {
        const st = (settingsRes.data ?? []).find((s) => s.org_id === o.id);
        const owner = (profiles ?? []).find((p) => p.id === o.owner_user_id);
        const contacts = (contactsRes.data ?? []).filter((c) => c.org_id === o.id);
        const messages = (messagesRes.data ?? []).filter((m) => m.org_id === o.id);
        return {
          id: o.id as string,
          name: (st?.business_name as string | null) || (o.name as string),
          slug: o.slug as string,
          plan: o.plan as string,
          status: o.status as string,
          createdAt: o.created_at as string,
          ownerEmail: (owner?.email as string | null) ?? "—",
          members: (membersRes.data ?? []).filter((m) => m.org_id === o.id).length,
          contacts: contacts.length,
          messages: messages.length,
          messages30d: messages.filter((m) => new Date(m.created_at as string).getTime() >= since).length,
          whatsappConnected: !!st?.wa_phone_number_id,
          crmEnabled: !!st?.crm_enabled,
        };
      })
      .sort((a, b) => b.messages30d - a.messages30d);
  });

export const updatePlatformOrg = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => UpdateOrgSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertPlatformAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const patch: { plan?: string; status?: string } = {};
    if (data.plan) patch.plan = data.plan;
    if (data.status) patch.status = data.status;
    if (!Object.keys(patch).length) return { ok: true };
    const { error } = await supabaseAdmin.from("organizations").update(patch).eq("id", data.orgId);
    if (error) throw new Error(error.message);

    return { ok: true };
  });
