"use client";

import { useState } from "react";
import { Bell, ChevronDown, LogOut, Menu, Search, Settings, User } from "lucide-react";

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const [profileOpen, setProfileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-ink-200/70 bg-white/85 px-4 backdrop-blur sm:px-6">
      <button
        onClick={onMenu}
        className="rounded-md p-2 text-ink-600 hover:bg-ink-100 lg:hidden"
        aria-label="Open navigation"
      >
        <Menu className="size-5" />
      </button>

      <label className="relative hidden max-w-md flex-1 sm:block">
        <span className="sr-only">Search reports</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-500" />
        <input
          type="search"
          placeholder="Search reports, locations, items…"
          className="h-9 w-full rounded-lg bg-ink-100/70 pl-9 pr-3 text-sm text-ink-900 placeholder:text-ink-500 outline-none ring-brand-500 focus:bg-white focus:ring-2"
        />
      </label>

      <div className="ml-auto flex items-center gap-1">
        <button className="relative rounded-md p-2 text-ink-600 hover:bg-ink-100" aria-label="Notifications">
          <Bell className="size-5" />
          <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-rose-500 ring-2 ring-white" />
        </button>

        <div className="relative">
          <button
            onClick={() => setProfileOpen((v) => !v)}
            aria-expanded={profileOpen}
            aria-haspopup="menu"
            className="flex items-center gap-2 rounded-lg py-1 pl-1 pr-2 hover:bg-ink-100"
          >
            <span className="grid size-8 place-items-center rounded-full bg-brand-100 text-xs font-semibold text-brand-800">
              DS
            </span>
            <span className="hidden text-left md:block">
              <span className="block text-sm font-medium leading-tight text-ink-900">Demo Student</span>
              <span className="block text-xs leading-tight text-ink-500">Campus account</span>
            </span>
            <ChevronDown className="hidden size-4 text-ink-500 md:block" />
          </button>
          {profileOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-48 rounded-xl bg-white p-1.5 shadow-lg ring-1 ring-ink-200"
              onMouseLeave={() => setProfileOpen(false)}
            >
              {[
                { icon: User, label: "Profile" },
                { icon: Settings, label: "Settings" },
                { icon: LogOut, label: "Sign out" },
              ].map(({ icon: Icon, label }) => (
                <button
                  key={label}
                  role="menuitem"
                  onClick={() => setProfileOpen(false)}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-ink-700 hover:bg-ink-100"
                >
                  <Icon className="size-4 text-ink-500" />
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
