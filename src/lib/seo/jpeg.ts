import { inflateSync } from "node:zlib";

/**
 * La tarjeta con foto, en JPEG. El dibujante (`next/og`) solo entrega PNG, y un PNG de 1200x630 con una foto pesa
 * 600 KB o más: WhatsApp no muestra imágenes tan pesadas. En el Worker no hay sharp, así que el PNG se lee y se vuelve a
 * escribir aquí como JPEG básico (4:2:0), sin dependencias. Solo entiende lo que produce el dibujante: PNG de 8 bits, RGB
 * o RGBA, sin entrelazar.
 */
export function leerPng(bytes: Uint8Array): { ancho: number; alto: number; rgb: Uint8Array } {
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 8, ancho = 0, alto = 0, canales = 0;
  const partes: Uint8Array[] = [];
  while (pos + 8 <= bytes.length) {
    const largo = vista.getUint32(pos), tipo = vista.getUint32(pos + 4), datos = bytes.subarray(pos + 8, pos + 8 + largo);
    if (tipo === 0x49484452) { // IHDR
      ancho = vista.getUint32(pos + 8); alto = vista.getUint32(pos + 12);
      canales = datos[9] === 6 ? 4 : datos[9] === 2 ? 3 : 0;
      if (datos[8] !== 8 || !canales || datos[12]) throw new Error("PNG no admitido");
    } else if (tipo === 0x49444154) partes.push(datos); // IDAT
    pos += 12 + largo;
  }
  const crudo = inflateSync(Buffer.concat(partes));
  const paso = ancho * canales, fila = new Uint8Array(paso), previa = new Uint8Array(paso), rgb = new Uint8Array(ancho * alto * 3);
  for (let y = 0, p = 0, s = 0; y < alto; y++) {
    const filtro = crudo[p++];
    for (let x = 0; x < paso; x++) {
      const a = x >= canales ? fila[x - canales] : 0, b = previa[x], c = x >= canales ? previa[x - canales] : 0;
      let suma = 0;
      if (filtro === 1) suma = a;
      else if (filtro === 2) suma = b;
      else if (filtro === 3) suma = (a + b) >> 1;
      else if (filtro === 4) {
        const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
        suma = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      fila[x] = crudo[p++] + suma;
    }
    for (let x = 0; x < paso; x += canales) { rgb[s++] = fila[x]; rgb[s++] = fila[x + 1]; rgb[s++] = fila[x + 2]; }
    previa.set(fila);
  }
  return { ancho, alto, rgb };
}

// Tablas estándar del anexo K de la norma JPEG (ITU-T T.81).
const ZIGZAG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const Q_LUZ = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
const Q_COLOR = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99, ...Array<number>(32).fill(99)];
const DC_LUZ = { largos: [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], valores: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] };
const DC_COLOR = { largos: [0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0], valores: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] };
const hex = (texto: string) => texto.match(/../g)!.map((h) => parseInt(h, 16));
const AC_LUZ = {
  largos: [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d],
  valores: hex("0102030004110512213141061351610722711432" + "8191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9fa"),
};
const AC_COLOR = {
  largos: [0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77],
  valores: hex("0001020311040521310612415107617113223281" + "08144291a1b1c109233352f0156272d10a162434e125f11718191a262728292a35363738393a434445464748494a535455565758595a636465666768696a737475767778797a82838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae2e3e4e5e6e7e8e9eaf2f3f4f5f6f7f8f9fa"),
};
type Tabla = { largos: number[]; valores: number[] };
/** Código y largo de cada símbolo. */
function huffman({ largos, valores }: Tabla) {
  const codigo = new Uint16Array(256), largo = new Uint8Array(256);
  for (let l = 0, c = 0, k = 0; l < 16; l++, c <<= 1) for (let i = 0; i < largos[l]; i++, c++, k++) { codigo[valores[k]] = c; largo[valores[k]] = l + 1; }
  return { codigo, largo };
}
const COSENO = Float32Array.from({ length: 64 }, (_, i) => { const u = i >> 3, x = i & 7; return (u ? 0.5 : Math.SQRT1_2 / 2) * Math.cos(((2 * x + 1) * u * Math.PI) / 16); });

export function escribirJpeg({ ancho, alto, rgb }: { ancho: number; alto: number; rgb: Uint8Array }, calidad = 84): Uint8Array<ArrayBuffer> {
  const escala = calidad < 50 ? 5000 / calidad : 200 - calidad * 2;
  const ajustar = (t: number[]) => t.map((q) => Math.min(255, Math.max(1, Math.floor((q * escala + 50) / 100))));
  const qLuz = ajustar(Q_LUZ), qColor = ajustar(Q_COLOR);
  let salida = new Uint8Array(1 << 18), n = 0;
  const byte = (b: number) => { if (n === salida.length) { const mas = new Uint8Array(n * 2); mas.set(salida); salida = mas; } salida[n++] = b; };
  const segmento = (marca: number, datos: number[]) => { byte(0xff); byte(marca); byte((datos.length + 2) >> 8); byte((datos.length + 2) & 255); datos.forEach(byte); };
  byte(0xff); byte(0xd8);
  segmento(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  segmento(0xdb, [0, ...ZIGZAG.map((z) => qLuz[z]), 1, ...ZIGZAG.map((z) => qColor[z])]);
  segmento(0xc0, [8, alto >> 8, alto & 255, ancho >> 8, ancho & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  ([[0x00, DC_LUZ], [0x10, AC_LUZ], [0x01, DC_COLOR], [0x11, AC_COLOR]] as const).forEach(([id, t]) => segmento(0xc4, [id, ...t.largos, ...t.valores]));
  segmento(0xda, [3, 1, 0x00, 2, 0x11, 3, 0x11, 0, 63, 0]);
  let acumulado = 0, bits = 0;
  const escribir = (valor: number, largo: number) => {
    acumulado = (acumulado << largo) | valor; bits += largo;
    while (bits >= 8) { const b = (acumulado >> (bits - 8)) & 255; byte(b); if (b === 255) byte(0); bits -= 8; }
    acumulado &= (1 << bits) - 1;
  };
  const luz = { dc: huffman(DC_LUZ), ac: huffman(AC_LUZ), q: qLuz }, color = { dc: huffman(DC_COLOR), ac: huffman(AC_COLOR), q: qColor };
  const bloque = new Float32Array(64), medio = new Float32Array(64), cuantos = new Int32Array(64);
  const numero = (v: number) => { const largo = 32 - Math.clz32(Math.abs(v)); return { largo, bits: v < 0 ? v + (1 << largo) - 1 : v }; };
  const codificar = (t: typeof luz, dcPrevio: number) => {
    for (let y = 0; y < 8; y++) for (let u = 0; u < 8; u++) { let s = 0; for (let x = 0; x < 8; x++) s += bloque[y * 8 + x] * COSENO[u * 8 + x]; medio[y * 8 + u] = s; }
    for (let u = 0; u < 8; u++) for (let v = 0; v < 8; v++) { let s = 0; for (let y = 0; y < 8; y++) s += medio[y * 8 + u] * COSENO[v * 8 + y]; cuantos[v * 8 + u] = Math.round(s / t.q[v * 8 + u]); }
    const dc = numero(cuantos[0] - dcPrevio);
    escribir(t.dc.codigo[dc.largo], t.dc.largo[dc.largo]); if (dc.largo) escribir(dc.bits, dc.largo);
    let ceros = 0;
    for (let k = 1; k < 64; k++) {
      const v = cuantos[ZIGZAG[k]];
      if (!v) { ceros++; continue; }
      for (; ceros > 15; ceros -= 16) escribir(t.ac.codigo[0xf0], t.ac.largo[0xf0]);
      const ac = numero(v), simbolo = (ceros << 4) | ac.largo;
      escribir(t.ac.codigo[simbolo], t.ac.largo[simbolo]); escribir(ac.bits, ac.largo); ceros = 0;
    }
    if (ceros) escribir(t.ac.codigo[0], t.ac.largo[0]);
    return cuantos[0];
  };
  let dcY = 0, dcB = 0, dcR = 0;
  const cb = new Float32Array(64), cr = new Float32Array(64), y16 = new Float32Array(256);
  for (let my = 0; my < alto; my += 16) for (let mx = 0; mx < ancho; mx += 16) {
    cb.fill(0); cr.fill(0);
    for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
      const o = (Math.min(alto - 1, my + j) * ancho + Math.min(ancho - 1, mx + i)) * 3, r = rgb[o], g = rgb[o + 1], b = rgb[o + 2], c = (j >> 1) * 8 + (i >> 1);
      y16[j * 16 + i] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
      cb[c] += (-0.168736 * r - 0.331264 * g + 0.5 * b) / 4; cr[c] += (0.5 * r - 0.418688 * g - 0.081312 * b) / 4;
    }
    for (let q = 0; q < 4; q++) {
      const ox = (q & 1) * 8, oy = (q >> 1) * 8;
      for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) bloque[j * 8 + i] = y16[(oy + j) * 16 + ox + i];
      dcY = codificar(luz, dcY);
    }
    bloque.set(cb); dcB = codificar(color, dcB);
    bloque.set(cr); dcR = codificar(color, dcR);
  }
  if (bits) escribir((1 << (8 - bits)) - 1, 8 - bits);
  byte(0xff); byte(0xd9);
  return salida.slice(0, n);
}
