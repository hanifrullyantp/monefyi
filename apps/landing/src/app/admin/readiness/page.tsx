"use client";

import { PanelLeftOpen } from "lucide-react";
import { useUIStore } from "@/lib/store/uiStore";
import { cn } from "@/lib/utils/cn";
import DeveloperCommandCenter from "@/components/admin/developer-command-center/DeveloperCommandCenter";

export default function AdminReadinessPage() {
  const isAdminSidebarOpen = useUIStore((state) => state.isAdminSidebarOpen);
  const toggleAdminSidebar = useUIStore((state) => state.toggleAdminSidebar);

  return (
    <div className="relative h-full min-h-0 overflow-hidden">
      <div className="fixed right-3 top-3 z-50 hidden lg:block">
        <button
          type="button"
          onClick={toggleAdminSidebar}
          aria-label={isAdminSidebarOpen ? "Ciutkan sidebar admin" : "Lebarkan sidebar admin"}
          aria-pressed={!isAdminSidebarOpen}
          className={cn(
            "rounded-lg border border-slate-700 bg-slate-950/90 p-2 text-slate-300 shadow-lg backdrop-blur transition-colors hover:bg-slate-800 hover:text-white",
            !isAdminSidebarOpen && "border-emerald-500/50 text-emerald-300"
          )}
          title={isAdminSidebarOpen ? "Ciutkan sidebar admin" : "Lebarkan sidebar admin"}
        >
          <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <DeveloperCommandCenter />
    </div>
  );
}
