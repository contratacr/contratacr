/**
 * Free text written without spaces («redes,sistemas contra incendio,alarmas») is shown readably: a space is added after
 * a comma or semicolon that is glued to the next word. Only at render time (the stored text is not touched); numbers
 * («1,5», «₡10,000») and links are left alone.
 */
export function readableText(text: string): string {
  return text.split(/(\bhttps?:\/\/\S+|\bwww\.\S+)/g)
    .map((part, i) => (i % 2 ? part : part.replace(/([,;])(?=\p{L})/gu, "$1 ")))
    .join("");
}
