/**
 * Enter sends, and Shift+Enter makes a new line. On a phone there is no Shift+Enter: its keyboard turns the capitals on by itself (at the start, after a
 * period), the browser says that as `shiftKey`, and the key that shows «send» made a new line instead (iPhone simulator, 2026-12-27).
 */
export function teclaEnvia(event: { key: string; shiftKey: boolean; nativeEvent: { isComposing?: boolean } }): boolean {
  if (event.key !== "Enter" || event.nativeEvent.isComposing) return false;
  return !event.shiftKey || (typeof window !== "undefined" && window.matchMedia("(hover: none) and (pointer: coarse)").matches);
}
