import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface ModulePlaceholderProps {
  phase: "Tahap 3" | "Tahap 4";
  title: string;
  description: string;
  tables: string[];
  endpoints: string[];
}

export function ModulePlaceholder({
  phase,
  title,
  description,
  tables,
  endpoints,
}: ModulePlaceholderProps) {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight uppercase text-white">
            {title}
          </h1>
          <p className="mt-1 text-sm text-neutral-400">{description}</p>
        </div>
        <Badge variant="warning">Scheduled for {phase}</Badge>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>PostgreSQL Tables Ready</CardTitle>
            <CardDescription>
              Skema tabel sudah tersedia di <code>001_initial_schema.sql</code>
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {tables.map((t) => (
              <span
                key={t}
                className="rounded-full border border-white/10 bg-white/5 px-3 py-1 font-mono text-xs text-neutral-200"
              >
                {t}
              </span>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Planned Go API Endpoints</CardTitle>
            <CardDescription>
              Kontrak REST API yang akan dibangun di {phase}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {endpoints.map((ep) => (
              <div
                key={ep}
                className="rounded-xl border border-white/8 bg-[#0C0C0F] px-3.5 py-2 font-mono text-xs text-[#FFA23A]"
              >
                {ep}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
