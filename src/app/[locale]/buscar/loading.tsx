import { SearchLoadingFrame } from "@/components/search/search-loading-frame";

// The frame lives in search-loading-frame.tsx: SearchPendingScreen draws the same one from the tap itself.
export default function Loading() {
  return <SearchLoadingFrame />;
}
