import { create } from "zustand";
import type { Citation } from "@/lib/ask";

// The clicked citation. Shared UI state: chips deep inside an answer set it, the code
// viewer beside the chat reads it. Holds the citation itself, not its label, because
// every question starts again at c1.
type CitationStore = {
  selected: Citation | null;
  select: (citation: Citation | null) => void;
};

export const useCitationStore = create<CitationStore>((set) => ({
  selected: null,
  select: (selected) => set({ selected }),
}));
