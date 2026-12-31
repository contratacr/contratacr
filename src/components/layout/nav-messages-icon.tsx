"use client";
import { usePathname } from "next/navigation";
import { Contador } from "@/components/ui/contador";
import { MessageSquareText } from "lucide-react";
import { useLocale } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useDirectMessageUnread } from "@/hooks/use-direct-message-unread";

/** Computers (owner 2026-12-12): Mensajes always one click away next to the bell, with its unread count, as the phone's
 * bottom bar does (same icon and badge). The account menu keeps its «Mensajes» row too. */
export function NavMessagesIcon() {
  // Inside «Mensajes» the icon would only lead to where you already are (owner 2026-12-31).
  const inMessages = /(^|\/)mensajes(\/|$)/.test(usePathname() ?? "");
  const en = useLocale() === "en";
  const unread = useDirectMessageUnread(true);
  const label = en ? "Messages" : "Mensajes";
  if (inMessages) return null;
  return (
    <Link href="/mensajes" data-nav-messages aria-label={unread > 0 ? `${label} (${unread})` : label} title={label}
      className="relative grid h-10 w-10 place-items-center rounded-xl text-[#1A2744] transition-colors hover:bg-[#f3f4f6] hover:text-[#009FD9]">
      <span className="relative inline-flex">
        <MessageSquareText className="h-5 w-5" />
        <Contador valor={unread} sobreIcono />
      </span>
    </Link>
  );
}
