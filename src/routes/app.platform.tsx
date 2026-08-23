import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Building2, MessageSquare, Users, Phone } from "lucide-react";
import { listPlatformOrgs, updatePlatformOrg } from "@/lib/platform.functions";
import { useIsPlatformAdmin } from "@/hooks/use-platform-admin";

export const Route = createFileRoute("/app/platform")({
  head: () => ({
    meta: [
      { title: "Plataforma SaaS — NexaBot" },
      { name: "description", content: "Painel do administrador da plataforma NexaBot: todos os workspaces, planos e consumo." },
      { property: "og:title", content: "Plataforma SaaS — NexaBot" },
      { property: "og:description", content: "Gestão de todas as empresas assinantes do NexaBot." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PlatformPage,
});

const PLANS = ["trial", "starter", "pro", "enterprise"] as const;
const STATUSES = ["active", "suspended", "canceled"] as const;

function PlatformPage() {
  const qc = useQueryClient();
  const { data: isPlatformAdmin, isLoading: checking } = useIsPlatformAdmin();
  const fetchOrgs = useServerFn(listPlatformOrgs);
  const saveOrg = useServerFn(updatePlatformOrg);

  const { data: orgs, isLoading } = useQuery({
    queryKey: ["platform-orgs"],
    enabled: isPlatformAdmin === true,
    queryFn: () => fetchOrgs(),
  });

  async function patch(orgId: string, field: "plan" | "status", value: string) {
    try {
      await saveOrg({ data: { orgId, [field]: value } as never });
      toast.success("Workspace atualizado");
      qc.invalidateQueries({ queryKey: ["platform-orgs"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao atualizar");
    }
  }

  if (checking) return <div className="p-8 text-sm text-muted-foreground">Verificando acesso…</div>;
  if (!isPlatformAdmin) {
    return (
      <div className="p-8">
        <h1 className="text-2xl font-semibold tracking-tight">Plataforma</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Área exclusiva do administrador da plataforma NexaBot.
        </p>
      </div>
    );
  }

  const totals = (orgs ?? []).reduce(
    (acc, o) => ({
      orgs: acc.orgs + 1,
      active: acc.active + (o.status === "active" ? 1 : 0),
      contacts: acc.contacts + o.contacts,
      messages30d: acc.messages30d + o.messages30d,
    }),
    { orgs: 0, active: 0, contacts: 0, messages30d: 0 },
  );

  return (
    <div className="p-8">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Plataforma SaaS</h1>
        <p className="text-sm text-muted-foreground">
          Todas as empresas assinantes. Cada workspace é isolado — só você enxerga esta visão.
        </p>
      </header>

      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat icon={Building2} label="Workspaces" value={totals.orgs} />
        <Stat icon={Phone} label="Ativos" value={totals.active} />
        <Stat icon={Users} label="Contatos" value={totals.contacts} />
        <Stat icon={MessageSquare} label="Mensagens (30d)" value={totals.messages30d} />
      </div>

      <div className="rounded-xl border border-border bg-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-background/50 text-xs text-muted-foreground">
            <tr>
              <th className="text-left px-4 py-3">Empresa</th>
              <th className="text-left px-4 py-3">Responsável</th>
              <th className="text-left px-4 py-3">Plano</th>
              <th className="text-left px-4 py-3">Status</th>
              <th className="text-left px-4 py-3">Usuários</th>
              <th className="text-left px-4 py-3">Contatos</th>
              <th className="text-left px-4 py-3">Msgs 30d</th>
              <th className="text-left px-4 py-3">Conexões</th>
            </tr>
          </thead>
          <tbody>
            {(orgs ?? []).map((o) => (
              <tr key={o.id} className="border-t border-border">
                <td className="px-4 py-3">
                  <div className="font-medium">{o.name}</div>
                  <div className="text-xs text-muted-foreground">/{o.slug}</div>
                </td>
                <td className="px-4 py-3 text-muted-foreground">{o.ownerEmail}</td>
                <td className="px-4 py-3">
                  <select value={o.plan} onChange={(e) => patch(o.id, "plan", e.target.value)}
                    className="rounded-md border border-input bg-input/40 px-2 py-1 text-xs">
                    {PLANS.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </td>
                <td className="px-4 py-3">
                  <select value={o.status} onChange={(e) => patch(o.id, "status", e.target.value)}
                    className="rounded-md border border-input bg-input/40 px-2 py-1 text-xs">
                    {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </td>
                <td className="px-4 py-3">{o.members}</td>
                <td className="px-4 py-3">{o.contacts}</td>
                <td className="px-4 py-3">{o.messages30d}</td>
                <td className="px-4 py-3 text-xs">
                  <span className={o.whatsappConnected ? "text-primary" : "text-muted-foreground"}>WhatsApp</span>
                  {" · "}
                  <span className={o.crmEnabled ? "text-primary" : "text-muted-foreground"}>CRM</span>
                </td>
              </tr>
            ))}
            {!isLoading && orgs?.length === 0 && (
              <tr><td colSpan={8} className="px-4 py-6 text-center text-muted-foreground">Nenhum workspace ainda.</td></tr>
            )}
            {isLoading && (
              <tr><td colSpan={8} className="px-4 py-6 text-center text-muted-foreground">Carregando…</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof Building2; label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Icon className="h-4 w-4" /> {label}
      </div>
      <div className="mt-2 text-2xl font-semibold">{value}</div>
    </div>
  );
}
