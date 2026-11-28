"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/admin", label: "Integraciones" },
  { href: "/admin/plataformas", label: "Plataformas" },
  { href: "/admin/preferencias", label: "Gustos" },
  { href: "/admin/deportes", label: "Deportes" },
  { href: "/admin/youtube", label: "YouTube" },
  { href: "/admin/series", label: "Series que sigo" },
  { href: "/admin/canales", label: "Canales de TV" },
];

export function AdminNav() {
  const path = usePathname();
  return (
    <nav aria-label="Backoffice" className="scroll-rail -mx-4 mt-4 flex gap-1 overflow-x-auto px-4 md:mx-0 md:mt-8 md:flex-col md:px-0">
      {LINKS.map((l) => {
        const active = l.href === "/admin" ? path === "/admin" : path.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`shrink-0 rounded-lg px-3 py-2 text-sm font-medium ${active ? "bg-surface-2 text-ink" : "text-muted hover:text-ink"}`}
          >
            {l.label}
          </Link>
        );
      })}
      <Link href="/" className="shrink-0 rounded-lg px-3 py-2 text-sm font-medium text-accent md:mt-4">
        Ver la landing
      </Link>
    </nav>
  );
}
