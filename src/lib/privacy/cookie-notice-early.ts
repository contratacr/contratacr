/** The browser side of cookie-notice-prepaint.ts (the inline script), kept apart so the script text stays out of the bundle. */
export const ANSWER_KEY = "ccr:aviso-cookies-respuesta";
export const NOTICE_SHEET_VAR = "--ccr-hoja-con-aviso";
export const NOTICE_STRIP_VAR = "--ccr-aviso-franja-antes";

type EarlyAnswer = "continue" | "close";
type NoticeWindow = { __ccrCookieAnswer?: EarlyAnswer | null; __ccrCookieNoticeReady?: boolean };

/** Called once the component's own buttons work, and by those buttons: returns the tap still waiting, and forgets it. */
export function takeEarlyCookieAnswer(): EarlyAnswer | null {
  const w = window as unknown as NoticeWindow;
  w.__ccrCookieNoticeReady = true;
  let answer: string | null = w.__ccrCookieAnswer ?? null;
  w.__ccrCookieAnswer = null;
  try {
    answer ??= window.sessionStorage.getItem(ANSWER_KEY);
    window.sessionStorage.removeItem(ANSWER_KEY);
  } catch { /* Storage blocked: only this page's tap counts. */ }
  return answer === "continue" || answer === "close" ? answer : null;
}

/** Another page of the app: the room made for the first one no longer applies. */
export function clearCookieNoticeRoom() {
  for (const name of [NOTICE_SHEET_VAR, NOTICE_STRIP_VAR]) document.documentElement.style.removeProperty(name);
}
