"use client";

import { useTranslations } from "next-intl";

function InstagramIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="2" width="20" height="20" rx="5" ry="5"/>
      <circle cx="12" cy="12" r="4"/>
      <circle cx="17.5" cy="6.5" r="0.5" fill="currentColor" stroke="none"/>
    </svg>
  );
}
function TikTokIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/>
    </svg>
  );
}
function FacebookIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
    </svg>
  );
}
const SOCIAL_LINKS = [
  { label: "Facebook", href: "https://www.facebook.com/share/18tY9mAhub/?mibextid=wwXIfr", Icon: FacebookIcon },
  { label: "Instagram", href: "https://www.instagram.com/contratacr/", Icon: InstagramIcon },
  { label: "TikTok", href: "https://www.tiktok.com/@contratacr", Icon: TikTokIcon },
];

// One set of destinations and artwork for the website and the mobile drawer.
export function SocialLinks({ className, testId = "footer-social-links", compact = false, showLabel = true, only }: { className?: string; testId?: string; compact?: boolean; showLabel?: boolean; only?: string }) {
  const t = useTranslations("footer");
  return (<nav aria-label={t("followUs")} data-testid={testId} className={className ?? "flex flex-wrap items-center gap-x-2 gap-y-2 md:gap-3"}>
            {showLabel && <span className={compact ? "mr-auto text-[13px] font-medium text-[#64748b]" : "w-full text-xs font-medium text-[#64748b] md:mr-1 md:w-auto md:text-sm"}>{t("followUs")}</span>}
            {SOCIAL_LINKS.filter((link) => !only || link.label === only).map(({ label, href, Icon }) => (
              <a key={label} href={href} aria-label={label} target="_blank" rel="noopener noreferrer" className={only ? "inline-flex min-h-11 flex-1 items-center gap-3 text-[14px] font-medium text-[#52627a] transition-colors hover:text-[#162543] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009fd9]" : "inline-flex h-11 w-11 items-center justify-center text-[#162543] transition-colors hover:text-[#0083b0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009fd9]"}>
                <Icon />
                {only && <span>{label}</span>}
              </a>
            ))}
          </nav>);
}
