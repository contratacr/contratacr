import { Navbar } from "@/components/layout/navbar";
import { LoadFailed } from "./load-failed";

/** A whole page whose data could not be loaded: the site header and the message. Answers 200, never 404 or noindex. */
export function LoadFailedScreen() {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <Navbar />
      <main className="flex flex-1 flex-col bg-white">
        <LoadFailed className="min-h-[calc(100dvh-64px)]" />
      </main>
    </div>
  );
}
