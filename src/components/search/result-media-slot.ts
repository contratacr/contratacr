/**
 * The media slot of a computer result card: the same place and size on EVERY card, with a photo, a logo or initials
 * (owner 2026-12-22). A plain module on purpose: a server component that imports a constant from a "use client" module
 * gets a reference to it, not the string.
 */
export const RESULT_MEDIA_SLOT = "lg:h-[168px] lg:w-[168px] xl:h-[208px] xl:w-[208px]";
