"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function TeamSubNav({ base }: { base: string }) {
  const pathname = usePathname();
  const items = [
    { href: base, label: "Overview" },
    { href: `${base}/chat`, label: "Chat" },
  ];

  return (
    <div className="mt-4 flex gap-1 border-b border-line">
      {items.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`rounded-t-lg px-3 py-2 text-sm font-medium transition ${
              active ? "border-b-2 border-marigold text-marigold" : "text-ink-light hover:text-ink"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}
