"use client";
import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { NATIVE_ONBOARDING_AUTH_SESSION_KEY, NATIVE_ONBOARDING_EN_CAMINO_KEY, NATIVE_ONBOARDING_EXTERNAL_LINK_EVENT } from "@/lib/mobile-onboarding";
import { useNativeApp } from "@/hooks/use-native-app";
import { campaignAppPath } from "@/lib/mobile/campaign-app-link";
import { appLinkPathname, setAppLinkPending } from "@/lib/mobile/app-link-pending";

/** Client navigation keeps the listener alive when a second app link arrives
 * during a route change; a full document reload can lose that native event. */
export function CampaignAppLinks() {
  const native = useNativeApp();
  const router = useRouter();
  const pathname = usePathname();
  /** Where the app was when the link arrived; null when no link is on its way. */
  const from = useRef<string | null>(null);
  useEffect(() => {
    const pending = window as unknown as { __ccrAppLinkPending?: string };
    // The link's own address, or ANY other one than where the link found the app: the site may answer with a redirect
    // (an old service id, 26 Dec 2026), and then the exact address never arrives and the logo stayed on forever.
    if (pending.__ccrAppLinkPending && (appLinkPathname(pending.__ccrAppLinkPending) === appLinkPathname(pathname)
      || (from.current !== null && from.current !== appLinkPathname(pathname)))) {
      from.current = null;
      const destination = pending.__ccrAppLinkPending;
      const frame = requestAnimationFrame(() => {
        if (pending.__ccrAppLinkPending === destination) setAppLinkPending();
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [pathname]);
  useEffect(() => {
    if (!native) return;
    let disposed = false;
    let receivedLiveLink = false;
    const pending = window as unknown as { __ccrAppLinkPending?: string; __ccrLaunchHandled?: boolean; __ccrLaunchQuiet?: boolean };
    const needsLaunch = !pending.__ccrLaunchHandled;
    if (needsLaunch && !pending.__ccrLaunchQuiet) setAppLinkPending("resolving-launch");
    let remove: (() => Promise<void>) | undefined;
    // A redirect may also end on the very screen the app was on (the same link tapped twice): the path does not change, but
    // the router writes its entry of the history again when it arrives.
    let watch = 0;
    const watchArrival = (path: string) => {
      window.clearInterval(watch);
      const state = history.state, href = location.href;
      watch = window.setInterval(() => {
        if (pending.__ccrAppLinkPending === path && history.state === state && location.href === href) return;
        window.clearInterval(watch);
        if (pending.__ccrAppLinkPending === path) requestAnimationFrame(() => { if (pending.__ccrAppLinkPending === path) setAppLinkPending(); });
      }, 100);
    };
    const navigate = ({ url }: { url: string }, cold = false) => {
      const path = campaignAppPath(url);
      if (disposed || !path) return;
      // The OS may deliver the same URL through both launch and live events.
      if (pending.__ccrAppLinkPending === path) return;
      // A valid external destination takes precedence over the first-run cover.
      // This only bypasses the welcome UI, never destination authentication.
      const route = path.split(/[?#]/)[0].replace(/^\/(es|en)(?=\/|$)/, "") || "/";
      if (route !== "/") {
        sessionStorage.setItem(NATIVE_ONBOARDING_AUTH_SESSION_KEY, "1");
        sessionStorage.removeItem(NATIVE_ONBOARDING_EN_CAMINO_KEY);
        window.dispatchEvent(new Event(NATIVE_ONBOARDING_EXTERNAL_LINK_EVENT));
      }
      if (path !== location.pathname + location.search + location.hash) {
        if (appLinkPathname(path) !== appLinkPathname(location.pathname)) {
          from.current = appLinkPathname(location.pathname);
          setAppLinkPending(path);
          watchArrival(path);
        } else setAppLinkPending();
        if (cold) router.replace(path);
        else router.push(path);
      } else setAppLinkPending();
    };
    void import("@capacitor/app").then(async ({ App }) => {
      const listener = await App.addListener("appUrlOpen", event => { receivedLiveLink = true; navigate(event); });
      if (disposed) { await listener.remove(); return; }
      remove = () => listener.remove();
      // One cold-launch replay per document; never persist signed URLs.
      if (needsLaunch) {
        const launch = await App.getLaunchUrl();
        if (disposed) return;
        pending.__ccrLaunchHandled = true;
        if (launch && !receivedLiveLink) navigate(launch, true);
        if (pending.__ccrAppLinkPending === "resolving-launch") setAppLinkPending();
      }
    }).catch(() => {
      if (!disposed && pending.__ccrAppLinkPending === "resolving-launch") setAppLinkPending();
    });
    return () => { disposed = true; window.clearInterval(watch); void remove?.(); };
  }, [native, router]);
  return null;
}
