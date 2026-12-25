import Link from "next/link";
import {
  Bell,
  Search,
} from "lucide-react";

import { logout } from "@/app/login/actions";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { MobileNavigation, type MobileNavigationGroup, type MobileNavigationItem } from "@/components/mobile-navigation";
import { SidebarNavigation, type SidebarNavigationGroup, type SidebarNavigationItem } from "@/components/sidebar-navigation";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { BrandLogo } from "@/components/brand-logo";
import styles from "./brand-shell.module.css";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { DocumentPermissionsProvider } from "@/components/documents/document-permissions";
import { hasPermission, homeForRole } from "@/lib/permissions";
import { getTranslations } from "@/lib/i18n/server";
import { visibleNavigationForRole } from "@/lib/navigation";

type AppShellProps = {
  activeHref: string;
  eyebrow: string;
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
};

export async function AppShell({
  activeHref,
  eyebrow,
  title,
  children,
  action,
}: AppShellProps) {
  const user = await requireUser();
  const { locale, t } = await getTranslations();
  const visibleNavigation = visibleNavigationForRole(user.role, user.permissions);
  const homeHref = homeForRole(user.role, user.permissions);
  const dashboard = visibleNavigation.dashboard
    ? ({ ...visibleNavigation.dashboard, label: t(visibleNavigation.dashboard.key) } satisfies SidebarNavigationItem)
    : null;
  const navigationGroups = visibleNavigation.groups.map((group) => ({
    ...group,
    label: t(group.key),
    children: group.children.map((item) => ({ ...item, label: t(item.key) })),
  })) satisfies SidebarNavigationGroup[];
  const mobileDashboard = dashboard satisfies MobileNavigationItem | null;
  const mobileGroups = navigationGroups satisfies MobileNavigationGroup[];

  return (
    <main className={`${styles.shell} min-h-screen`}>
      <div className="flex min-h-screen">
        <aside className={`${styles.sidebar} hidden shrink-0 px-4 py-5 lg:flex lg:flex-col`}>
          <Link href={homeHref} className={styles.brand} aria-label="Iceberry OS">
            <BrandLogo dark />
          </Link>

          <SidebarNavigation key={activeHref} dashboard={dashboard} groups={navigationGroups} activeHref={activeHref} />

          <div className={styles.footer}><span className="font-semibold text-[#008fc9]">Iceberry</span><span className="text-[#ed145b]"> OS</span></div>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          <header className={`${styles.header} sticky top-0 z-30 px-4 py-4 md:px-8`}>
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <MobileNavigation key={activeHref} dashboard={mobileDashboard} groups={mobileGroups} activeHref={activeHref} homeHref={homeHref} />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#0077ac]">{eyebrow}</p>
                  <h2 className="break-words text-xl font-semibold md:text-2xl">
                    {title}
                  </h2>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="hidden h-10 items-center gap-2 rounded-lg border border-[#d3d9cf] bg-white px-3 text-sm text-[#65705f] md:flex">
                  <Search className="size-4" />
                  {t("app.searchPlaceholder")}
                </div>
                {action}
                <LanguageSwitcher
                  locale={locale}
                  labels={{ label: t("language.label"), tr: t("language.tr"), en: t("language.en") }}
                />
                <Button size="icon" variant="outline" className="size-10 bg-white" aria-label="Bildirimler" title="Bildirimler">
                  <Bell className="size-4" />
                </Button>
                {user ? (
                  <div className="hidden text-right sm:block">
                    <p className="text-sm font-semibold">{user.name}</p>
                    <p className="text-xs text-[#65705f]">
                      {t(`roles.${user.role}`, user.role)}
                    </p>
                  </div>
                ) : null}
                {user ? (
                  <form action={logout}>
                    <Button variant="outline">{t("app.logout")}</Button>
                  </form>
                ) : null}
                <Avatar className="size-10">
                  <AvatarFallback className="bg-[#eaf6fc] font-semibold text-[#0077ac]">
                    {user?.name
                      .split(" ")
                      .map((part) => part[0])
                      .join("")
                      .slice(0, 2) ?? "IB"}
                  </AvatarFallback>
                </Avatar>
              </div>
            </div>
          </header>

          <div className="p-4 md:p-8"><DocumentPermissionsProvider canManage={hasPermission(user.role, "documents", user.permissions) && hasPermission(user.role, "documents.manage", user.permissions)}>{children}</DocumentPermissionsProvider></div>
        </section>
      </div>
    </main>
  );
}
