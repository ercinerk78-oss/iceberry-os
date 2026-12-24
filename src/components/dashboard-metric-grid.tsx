import Link from "next/link";
import type { ComponentType } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import styles from "./brand-shell.module.css";

export type DashboardMetric = {
  title: string; value: number; href: string; change: string; description: string;
  icon: ComponentType<{ className?: string }>; tone: string;
};

export function DashboardMetricGrid({ metrics }: { metrics: DashboardMetric[] }) {
  const number = new Intl.NumberFormat("tr-TR");
  return <section className={`${styles.metrics} grid gap-3 sm:grid-cols-2 xl:grid-cols-5`}>
    {metrics.map(metric => <Link key={metric.title} href={metric.href} className="block">
      <Card className="h-full rounded-lg border-[#dfe4dc] bg-white shadow-none transition hover:-translate-y-0.5 hover:shadow-md">
        <CardHeader className="block space-y-3 px-4 pb-2">
          <div className="flex min-h-9 items-start justify-between gap-2">
            <div className={`flex size-9 shrink-0 items-center justify-center rounded-lg ring-1 ${metric.tone}`}><metric.icon className="size-4" /></div>
            <Badge variant="secondary" className="h-auto min-h-5 min-w-0 max-w-[96px] shrink whitespace-normal break-words bg-[#f2f6f9] text-right text-[10px] leading-4 text-[#526371]">{metric.change}</Badge>
          </div>
          <CardTitle className="text-sm font-medium text-[#526371]">{metric.title}</CardTitle>
        </CardHeader>
        <CardContent className="px-4"><div className="text-3xl font-semibold tabular-nums">{number.format(metric.value)}</div><p className="mt-2 text-xs leading-5 text-[#6a7884]">{metric.description}</p></CardContent>
      </Card>
    </Link>)}
  </section>;
}
