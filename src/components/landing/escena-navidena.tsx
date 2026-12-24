/** The Christmas picture of the greeting (saludo-navideno.tsx): a night with snow, a tree that lights up and a string of lights. */
const COLORES = ["#ffd34d", "#ff6b6b", "#5ad1ff", "#7be495", "#ff9f43"];

// The string of lights hangs in three curves from the top of the picture.
const GUIA = Array.from({ length: 3 }, (_, tramo) => {
  const x0 = -10 + tramo * 140;
  return Array.from({ length: 5 }, (_, k) => {
    const t = (k + 0.5) / 5;
    return { x: Math.round(x0 + t * 140), y: Math.round(8 + 4 * 24 * t * (1 - t)) };
  });
}).flat();

// The balls of the tree, from the bottom up: they light in this order.
const BOLAS = [
  [150, 196], [176, 201], [203, 202], [229, 200], [252, 195], [163, 170], [188, 175], [214, 175], [238, 169],
  [174, 146], [199, 150], [226, 146], [184, 122], [214, 121], [199, 101],
] as const;
const ESTRELLAS = [[34, 62], [70, 92], [98, 56], [126, 84], [288, 60], [316, 94], [346, 66], [376, 88], [58, 118], [342, 122], [260, 88], [16, 98]] as const;
const COPOS = Array.from({ length: 22 }, (_, k) => ({ x: (k * 61.8) % 100, t: 3 + ((k * 7) % 5), dur: 6 + ((k * 5) % 6), ret: -((k * 1.37) % 9) }));

export function EscenaNavidena() {
  return (
    <div aria-hidden="true" className="ccr-navidad-escena">
      <svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMax slice" className="absolute inset-0 h-full w-full">
        <defs>
          <linearGradient id="nav-cielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#07142f" /><stop offset=".6" stopColor="#0f3b70" /><stop offset="1" stopColor="#1f7fb5" /></linearGradient>
          <linearGradient id="nav-arbol" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#23875a" /><stop offset=".55" stopColor="#156443" /><stop offset="1" stopColor="#0d4530" /></linearGradient>
          <radialGradient id="nav-brillo"><stop offset="0" stopColor="#fff3b8" stopOpacity=".95" /><stop offset=".35" stopColor="#ffd34d" stopOpacity=".45" /><stop offset="1" stopColor="#ffd34d" stopOpacity="0" /></radialGradient>
          <linearGradient id="nav-nieve" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#cfe6f5" /></linearGradient>
        </defs>
        <rect width="400" height="240" fill="url(#nav-cielo)" />
        {ESTRELLAS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 3 ? 1 : 1.6} fill="#fff" className="ccr-navidad-titila" style={{ animationDelay: `${-(i * 0.7) % 3}s` }} />)}
        <path d="M0 188 Q60 150 130 178 T270 172 T400 160 V240 H0 Z" fill="#8fc3e2" opacity=".55" />
        {/* Two houses with the light on. */}
        <g><path d="M44 178 h44 v28 h-44 Z" fill="#7a3b34" /><path d="M36 180 L66 154 L96 180 Z" fill="#fff" /><path d="M46 180 L66 162 L86 180 Z" fill="#5d2b26" /><rect x="52" y="184" width="11" height="11" rx="1.5" fill="#ffd76a" /><rect x="70" y="184" width="10" height="22" rx="1.5" fill="#ffc247" /></g>
        <g><path d="M312 174 h48 v32 h-48 Z" fill="#345b7d" /><path d="M303 176 L336 146 L369 176 Z" fill="#fff" /><path d="M314 176 L336 156 L358 176 Z" fill="#26455f" /><rect x="319" y="181" width="12" height="12" rx="1.5" fill="#ffd76a" /><rect x="341" y="181" width="12" height="12" rx="1.5" fill="#ffd76a" /></g>
        <path d="M0 206 Q90 186 200 200 T400 196 V240 H0 Z" fill="url(#nav-nieve)" />
        {/* The tree. */}
        <circle cx="200" cy="70" r="62" fill="url(#nav-brillo)" className="ccr-navidad-resplandor" />
        <ellipse cx="200" cy="219" rx="66" ry="7" fill="#7fb2d1" opacity=".6" />
        <rect x="191" y="204" width="18" height="16" rx="2" fill="#6b4226" />
        <g fill="url(#nav-arbol)">
          <path d="M200 142 C222 172 244 190 270 202 Q235 214 200 211 Q165 214 130 202 C156 190 178 172 200 142 Z" />
          <path d="M200 112 C218 142 236 160 258 174 Q230 184 200 182 Q170 184 142 174 C164 160 182 142 200 112 Z" />
          <path d="M200 76 C214 108 228 130 246 148 Q224 157 200 155 Q176 157 154 148 C172 130 186 108 200 76 Z" />
        </g>
        <g fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" opacity=".92"><path d="M154 148 Q176 157 200 155 T246 148" /><path d="M142 174 Q170 184 200 182 T258 174" /><path d="M130 202 Q165 214 200 211 T270 202" /></g>
        {BOLAS.map(([x, y], i) => (
          <g key={i} className="ccr-navidad-luz" style={{ animationDelay: `${0.35 + i * 0.08}s, ${1.8 + ((i * 0.53) % 2)}s`, transformOrigin: `${x}px ${y}px` }}>
            <circle cx={x} cy={y} r="8" fill={COLORES[i % 5]} opacity=".28" /><circle cx={x} cy={y} r="4" fill={COLORES[i % 5]} /><circle cx={x - 1.3} cy={y - 1.4} r="1.2" fill="#fff" opacity=".9" />
          </g>
        ))}
        <path className="ccr-navidad-estrella" d="M200 54 L205.6 66.3 L219 67.8 L209 76.9 L211.8 90.1 L200 83.4 L188.2 90.1 L191 76.9 L181 67.8 L194.4 66.3 Z" fill="#ffd84f" stroke="#fff6cf" strokeWidth="1.4" strokeLinejoin="round" />
        {/* Presents. */}
        <g><rect x="142" y="207" width="26" height="20" rx="2.5" fill="#009FD9" /><rect x="152.5" y="207" width="5" height="20" fill="#fff" /><path d="M155 207 C146 196 142 206 155 207 C168 206 164 196 155 207 Z" fill="#fff" /></g>
        <g><rect x="233" y="210" width="30" height="18" rx="2.5" fill="#d6404b" /><rect x="245.5" y="210" width="5" height="18" fill="#ffd84f" /><path d="M248 210 C238 198 234 209 248 210 C262 209 258 198 248 210 Z" fill="#ffd84f" /></g>
        <rect x="216" y="215" width="15" height="14" rx="2" fill="#7be495" /><rect x="222" y="215" width="3" height="14" fill="#fff" />
        {/* The string of lights. */}
        <path d="M-10 8 Q60 56 130 8 Q200 56 270 8 Q340 56 410 8" fill="none" stroke="#5f86ad" strokeWidth="1.8" />
        {GUIA.map((p, i) => (
          <g key={i} className="ccr-navidad-foco" style={{ animationDelay: `${(i % 3) * 0.6}s` }}>
            <circle cx={p.x} cy={p.y + 8} r="12" fill={COLORES[i % 5]} opacity=".3" /><rect x={p.x - 2} y={p.y - 1} width="4" height="4.5" rx="1" fill="#5f86ad" />
            <path d={`M${p.x} ${p.y + 2.5} C${p.x + 6} ${p.y + 5} ${p.x + 4.5} ${p.y + 12} ${p.x} ${p.y + 15} C${p.x - 4.5} ${p.y + 12} ${p.x - 6} ${p.y + 5} ${p.x} ${p.y + 2.5} Z`} fill={COLORES[i % 5]} />
          </g>
        ))}
      </svg>
      {COPOS.map((c, i) => <span key={i} className="ccr-navidad-copo" style={{ left: `${c.x}%`, width: c.t, height: c.t, animationDuration: `${c.dur}s`, animationDelay: `${c.ret}s` }} />)}
    </div>
  );
}
