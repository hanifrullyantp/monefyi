import { createContext } from "react";

export const ReadinessSidebarContext = createContext<(() => void) | null>(null);
