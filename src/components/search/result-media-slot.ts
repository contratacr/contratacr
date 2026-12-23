/**
 * The media slot of a computer result card: the same place and size on EVERY card, with a photo, a logo or initials
 * (owner 2026-12-22; smaller the same day: «que quepan más en pantalla»). A plain module on purpose: a server component that imports a constant from a "use client" module
 * gets a reference to it, not the string.
 */
export const RESULT_MEDIA_SLOT = "lg:h-[136px] lg:w-[136px] xl:h-[148px] xl:w-[148px]";
