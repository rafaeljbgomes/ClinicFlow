"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ComponentType } from "react";
import {
  BellIcon,
  CalendarClockIcon,
  ClipboardListIcon,
  HeartPulseIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  MenuIcon,
  ServerIcon,
  SettingsIcon,
  UsersIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api-client";
import type { Role, UserView } from "@/lib/types";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
};

const psychologistNav: NavItem[] = [
  { href: "/dashboard", label: "Today", icon: LayoutDashboardIcon },
  { href: "/dashboard/patients", label: "Patients", icon: UsersIcon },
  { href: "/dashboard/appointments", label: "Calendar", icon: CalendarClockIcon },
  { href: "/dashboard/clinical", label: "Clinical", icon: ClipboardListIcon },
  { href: "/dashboard/notifications", label: "Messages", icon: BellIcon },
  { href: "/dashboard/settings", label: "Settings", icon: SettingsIcon },
];

const adminNav: NavItem[] = [
  { href: "/dashboard/system", label: "System", icon: ServerIcon },
  { href: "/dashboard/notifications", label: "Event history", icon: BellIcon },
  { href: "/dashboard/settings", label: "Settings", icon: SettingsIcon },
];

const patientNav: NavItem[] = [
  { href: "/dashboard/access-limited", label: "Account", icon: HeartPulseIcon },
  { href: "/dashboard/settings", label: "Settings", icon: SettingsIcon },
];

export function DashboardShell({ children, user }: { children: React.ReactNode; user: UserView }) {
  const router = useRouter();
  const pathname = usePathname();
  const isAdmin = user?.role === "ADMIN";
  const navItems = isAdmin ? adminNav : user.role === "PATIENT" ? patientNav : psychologistNav;

  // The BFF ends the Keycloak session; the end-session page then clears Keycloak's cookies and returns
  // to /login.
  async function logout() {
    try {
      const { logoutUrl } = await apiFetch<{ logoutUrl: string }>("/api/auth/logout", { method: "POST" });
      window.location.assign(logoutUrl);
    } catch {
      toast.error("Sign out failed. Please try again.");
      router.refresh();
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <DesktopSidebar
        isLoading={false}
        navItems={navItems}
        pathname={pathname}
        user={user}
        onLogout={logout}
      />

      <MobileHeader
        isLoading={false}
        navItems={navItems}
        pathname={pathname}
        user={user}
        onLogout={logout}
      />

      <div className="min-h-screen xl:pl-60">
        {/* Centred, so a wide display shares the spare space between both sides (DESIGN.md). */}
        <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-8 px-4 py-5 sm:px-6 sm:py-6 xl:px-10 xl:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}

function DesktopSidebar({
  isLoading,
  navItems,
  pathname,
  user,
  onLogout,
}: {
  isLoading: boolean;
  navItems: NavItem[];
  pathname: string;
  user?: UserView;
  onLogout: () => Promise<void>;
}) {
  return (
    <aside className="fixed left-0 top-0 hidden h-screen w-60 xl:block">
      <div className="flex h-full flex-col border-r border-border bg-surface-subtle px-3 py-4">
        <BrandBlock role={user?.role} />

        <nav aria-label="Main" className="mt-5 flex flex-1 flex-col gap-0.5">
          {navItems.map((item) => (
            <NavLink key={item.href} item={item} pathname={pathname} />
          ))}
        </nav>

        <div className="mt-6 flex items-center gap-1 border-t border-border pt-3">
          <div className="min-w-0 flex-1">
            {isLoading ? <Skeleton className="h-12 rounded-lg" /> : <AccountMenu user={user} onLogout={onLogout} />}
          </div>
          <ThemeToggle variant="ghost" />
        </div>
      </div>
    </aside>
  );
}

function MobileHeader({
  isLoading,
  navItems,
  pathname,
  user,
  onLogout,
}: {
  isLoading: boolean;
  navItems: NavItem[];
  pathname: string;
  user?: UserView;
  onLogout: () => Promise<void>;
}) {
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-background px-3 xl:hidden">
      <Sheet>
        <SheetTrigger render={<Button variant="ghost" size="icon" />}>
          <MenuIcon />
          <span className="sr-only">Open navigation</span>
        </SheetTrigger>
        <SheetContent side="left" className="flex w-72 p-4">
          <SheetHeader className="text-left">
            <SheetTitle>ClinicFlow</SheetTitle>
            <SheetDescription>{user?.role === "ADMIN" ? "System console" : "Practice workspace"}</SheetDescription>
          </SheetHeader>
          <nav aria-label="Main" className="mt-6 flex flex-1 flex-col gap-0.5">
            {navItems.map((item) => (
              <NavLink key={item.href} item={item} pathname={pathname} />
            ))}
          </nav>
          <div className="flex items-center gap-1 border-t border-border pt-3">
            <div className="min-w-0 flex-1">
              {isLoading ? <Skeleton className="h-12 rounded-lg" /> : <AccountMenu user={user} onLogout={onLogout} />}
            </div>
            <ThemeToggle variant="ghost" />
          </div>
        </SheetContent>
      </Sheet>

      <Link href={homeForRole(user?.role)} className="rounded-md px-1 text-[0.9375rem] font-semibold tracking-[-0.01em]">
        ClinicFlow
      </Link>

      {isLoading ? (
        <Skeleton className="size-9 rounded-full" />
      ) : (
        <AccountMenu user={user} onLogout={onLogout} compact />
      )}
    </header>
  );
}

function BrandBlock({ role }: { role?: Role }) {
  return (
    <Link href={homeForRole(role)} className="block rounded-md px-2.5 py-1">
      <span className="block text-[0.9375rem] font-semibold tracking-[-0.01em]">ClinicFlow</span>
      <span className="block text-xs text-muted-foreground">
        {role === "ADMIN" ? "System console" : "Practice workspace"}
      </span>
    </Link>
  );
}

function AccountMenu({
  compact = false,
  user,
  onLogout,
}: {
  compact?: boolean;
  user?: UserView;
  onLogout: () => Promise<void>;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant={compact ? "outline" : "ghost"} size={compact ? "icon-sm" : "default"} className={compact ? undefined : "h-auto w-full justify-start px-2 py-1.5"} />}>
        <AvatarInitials name={user?.fullName} compact={compact} />
        {!compact ? <span className="min-w-0 text-left"><span className="block truncate text-sm font-semibold">{user?.fullName ?? "Account"}</span><span className="block truncate text-xs font-normal text-muted-foreground">{user?.email ?? "Account settings"}</span></span> : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Account</DropdownMenuLabel>
          <DropdownMenuItem render={<Link href="/dashboard/settings" />}>Settings</DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={onLogout}>
            <LogOutIcon />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AvatarInitials({ compact = false, name }: { compact?: boolean; name?: string }) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground",
        compact ? "size-7" : "size-8"
      )}
    >
      {initials(name)}
    </span>
  );
}

function NavLink({ item, pathname }: { item: NavItem; pathname: string }) {
  const active = pathname === item.href;
  const Icon = item.icon;

  return (
    <Link
      href={item.href}
      className={cn(
        "flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium text-muted-foreground transition-colors duration-150 ease-out hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        active && "bg-muted font-semibold text-foreground"
      )}
      aria-current={active ? "page" : undefined}
    >
      <Icon className="size-4" />
      {item.label}
    </Link>
  );
}

function initials(name?: string) {
  if (!name) return "CF";
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function homeForRole(role?: Role) {
  if (role === "ADMIN") return "/dashboard/system";
  if (role === "PATIENT") return "/dashboard/access-limited";
  return "/dashboard";
}
