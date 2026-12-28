import { PanelLeft } from "lucide-react";
import { useContext } from "react";
import { useUIStore } from "@/lib/store/uiStore";
import { ReadinessSidebarContext } from "../ReadinessSidebarContext";

export default function SidebarButton() {
  const openMobile = useContext(ReadinessSidebarContext);
  const expanded = useUIStore(state => state.isAdminSidebarOpen);
  const toggle = useUIStore(state => state.toggleAdminSidebar);
  return <button type="button" aria-label="Alihkan menu admin" title="Alihkan menu admin" data-sidebar-open={expanded}
    onClick={() => { if (window.matchMedia("(min-width: 1024px)").matches) toggle(); else openMobile?.(); }}>
    <PanelLeft size={17} aria-hidden="true" />
  </button>;
}
