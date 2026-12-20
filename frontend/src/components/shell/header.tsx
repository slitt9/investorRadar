"use client";

import Link from "next/link";
import { Activity } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { MarketStatusPill } from "@/components/shell/market-status-pill";

export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/40 bg-[rgb(var(--surface-1)/0.35)] backdrop-blur-xl">
      <div className="flex h-16 items-center justify-end gap-4 px-4 lg:px-6">
        <Link href="/iv-walls" className="mr-auto flex items-center gap-2 rounded-xl border border-border/40 px-3 py-2 text-sm font-medium lg:hidden"><Activity className="h-4 w-4 text-blue" /> IV Walls</Link>
        <MarketStatusPill />
        <Avatar>
          <AvatarFallback>SR</AvatarFallback>
        </Avatar>
      </div>
    </header>
  );
}

