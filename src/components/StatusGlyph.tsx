// Ícones heráldicos do Status — SVG desenhado à mão, sem emojis.
import { useId, type CSSProperties, type ReactNode } from "react";

type GlyphProps = {
  size?: number;
  tone?: string;
  className?: string;
  style?: CSSProperties;
};

const GOLD = "#f3d38a";
const GOLD_LIGHT = "#fff4c8";
const GOLD_DEEP = "#b9853e";
const INK = "#1a0e2e";

function useGlyphId(prefix: string) {
  return `${prefix}-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

function Frame({ size = 24, className, style, children }: GlyphProps & { children: ReactNode }) {
  return <svg
    width={size}
    height={size}
    viewBox="0 0 48 48"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    focusable="false"
    className={className}
    style={style}
  >{children}</svg>;
}

export function CrestGlyph({ size = 24, className, style }: GlyphProps) {
  const id = useGlyphId("crest");
  const gold = `${id}-gold`;
  const core = `${id}-core`;
  return <Frame size={size} className={className} style={style}>
    <defs>
      <linearGradient id={gold} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
        <stop stopColor={GOLD_LIGHT} /><stop offset=".48" stopColor={GOLD} /><stop offset="1" stopColor={GOLD_DEEP} />
      </linearGradient>
      <radialGradient id={core} cx=".38" cy=".26" r=".85">
        <stop stopColor="#6e4ca8" /><stop offset="1" stopColor="#1b0c35" />
      </radialGradient>
    </defs>
    <circle cx="24" cy="24" r="20.5" fill={`url(#${core})`} stroke={`url(#${gold})`} strokeWidth="1.7" />
    <circle cx="24" cy="24" r="16.7" stroke={GOLD} strokeOpacity=".46" strokeWidth="1" strokeDasharray="1 3.6" />
    <path d="M24 9.5 35 15v11.6c0 8.4-5.8 13.4-11 15.9-5.2-2.5-11-7.5-11-15.9V15Z" fill="#100823" stroke={`url(#${gold})`} strokeWidth="1.35" />
    <path d="m24 16.2 2.4 6.6 6.6 2.4-6.6 2.4-2.4 6.6-2.4-6.6-6.6-2.4 6.6-2.4Z" fill={`url(#${gold})`} />
    <path d="M24 6.2 26 9l-2 2.8L22 9Z" fill={GOLD_LIGHT} />
    <path d="M11.6 34c2.6 5.1 7.2 8.5 12.4 9.6M36.4 34c-2.6 5.1-7.2 8.5-12.4 9.6" stroke={`url(#${gold})`} strokeWidth="1.1" strokeLinecap="round" opacity=".72" />
  </Frame>;
}

export function SwordGlyph({ size = 24, tone = "#ff8a8a", className, style }: GlyphProps) {
  const id = useGlyphId("sword");
  const gold = `${id}-gold`;
  const gem = `${id}-gem`;
  return <Frame size={size} className={className} style={style}>
    <defs>
      <linearGradient id={gold} x1="15" y1="5" x2="32" y2="43" gradientUnits="userSpaceOnUse">
        <stop stopColor={GOLD_LIGHT} /><stop offset=".55" stopColor={GOLD} /><stop offset="1" stopColor={GOLD_DEEP} />
      </linearGradient>
      <linearGradient id={gem} x1="20" y1="26" x2="28" y2="36" gradientUnits="userSpaceOnUse">
        <stop stopColor="#fff" /><stop offset=".4" stopColor={tone} /><stop offset="1" stopColor="#7a1f2f" />
      </linearGradient>
    </defs>
    <path d="M24 5.5 26.8 12v12.5h-5.6V12Z" fill={tone} fillOpacity=".14" stroke={`url(#${gold})`} strokeWidth="1.3" />
    <path d="M24 8.5v13" stroke={tone} strokeOpacity=".55" strokeWidth=".9" />
    <path d="M13.5 27.2h21c-1.5 2.1-3.6 3.1-6 3.1h-9c-2.4 0-4.5-1-6-3.1Z" fill={`url(#${gold})`} stroke={GOLD_DEEP} strokeWidth=".8" />
    <path d="M22.4 30.3h3.2v7.2h-3.2Z" fill="#2a1745" stroke={`url(#${gold})`} strokeWidth="1" />
    <path d="m24 38.2 2.2 3.2L24 44l-2.2-2.6Z" fill={`url(#${gold})`} stroke={GOLD_DEEP} strokeWidth=".7" />
    <path d="m24 22.5 1.6 2.4-1.6 2.4-1.6-2.4Z" fill={`url(#${gem})`} stroke={GOLD_LIGHT} strokeWidth=".6" />
    <path d="M15.8 24.8h16.4" stroke={GOLD} strokeOpacity=".45" strokeWidth=".8" strokeLinecap="round" />
  </Frame>;
}

export function ShieldGlyph({ size = 24, tone = "#8fd0ff", className, style }: GlyphProps) {
  const id = useGlyphId("shield");
  const gold = `${id}-gold`;
  const gem = `${id}-gem`;
  return <Frame size={size} className={className} style={style}>
    <defs>
      <linearGradient id={gold} x1="10" y1="5" x2="38" y2="43" gradientUnits="userSpaceOnUse">
        <stop stopColor={GOLD_LIGHT} /><stop offset=".52" stopColor={GOLD} /><stop offset="1" stopColor={GOLD_DEEP} />
      </linearGradient>
      <linearGradient id={gem} x1="18" y1="16" x2="30" y2="32" gradientUnits="userSpaceOnUse">
        <stop stopColor="#fff" /><stop offset=".45" stopColor={tone} /><stop offset="1" stopColor="#1d4f86" />
      </linearGradient>
    </defs>
    <path d="M24 5.8 38.2 11v12.4c0 9.4-6.3 15.4-14.2 18.8C16.1 38.8 9.8 32.8 9.8 23.4V11Z" fill={tone} fillOpacity=".16" stroke={`url(#${gold})`} strokeWidth="1.5" />
    <path d="M24 9.2 34.8 13v10.3c0 7.3-4.7 12.2-10.8 15.1-6.1-2.9-10.8-7.8-10.8-15.1V13Z" fill="#0e1a2e" stroke={GOLD} strokeOpacity=".38" strokeWidth=".9" />
    <path d="m24 15.2 3 7.2 7.2 3-7.2 3-3 7.2-3-7.2-7.2-3 7.2-3Z" fill={`url(#${gem})`} stroke={GOLD_LIGHT} strokeWidth=".8" />
    <circle cx="24" cy="25.4" r="2.1" fill="#eaf7ff" fillOpacity=".9" />
    <path d="M14 39.5c2.8 1.8 6.3 3.2 10 3.9M34 39.5c-2.8 1.8-6.3 3.2-10 3.9" stroke={`url(#${gold})`} strokeWidth="1" strokeLinecap="round" opacity=".6" />
  </Frame>;
}

export function StarGlyph({ size = 24, tone = "#9bf0b0", className, style }: GlyphProps) {
  const id = useGlyphId("star");
  const gold = `${id}-gold`;
  const core = `${id}-core`;
  return <Frame size={size} className={className} style={style}>
    <defs>
      <linearGradient id={gold} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
        <stop stopColor={GOLD_LIGHT} /><stop offset=".5" stopColor={GOLD} /><stop offset="1" stopColor={GOLD_DEEP} />
      </linearGradient>
      <radialGradient id={core} cx=".4" cy=".32" r=".75">
        <stop stopColor="#f7fff8" /><stop offset=".45" stopColor={tone} /><stop offset="1" stopColor="#1d6d47" />
      </radialGradient>
    </defs>
    <path d="m24 4.8 3.4 13.8 13.8 3.4-13.8 3.4L24 43.2l-3.4-11.8L6.8 24l13.8-3.4Z" fill={`url(#${core})`} stroke={`url(#${gold})`} strokeWidth="1.2" />
    <path d="m24 12.6 1.7 7.7 7.7 1.7-7.7 1.7-1.7 7.7-1.7-7.7-7.7-1.7 7.7-1.7Z" fill="#effff4" fillOpacity=".85" />
    <circle cx="39" cy="9" r="1.4" fill={GOLD_LIGHT} />
    <circle cx="9" cy="38" r="1.1" fill={GOLD} />
    <path d="M38.5 35.5v5M36 38h5" stroke={GOLD} strokeWidth="1" strokeLinecap="round" opacity=".8" />
  </Frame>;
}

export function BookGlyph({ size = 28, tone = "#ff8a8a", className, style }: GlyphProps) {
  const id = useGlyphId("book");
  const gold = `${id}-gold`;
  const gem = `${id}-gem`;
  return <Frame size={size} className={className} style={style}>
    <defs>
      <linearGradient id={gold} x1="7" y1="8" x2="41" y2="42" gradientUnits="userSpaceOnUse">
        <stop stopColor={GOLD_LIGHT} /><stop offset=".5" stopColor={GOLD} /><stop offset="1" stopColor={GOLD_DEEP} />
      </linearGradient>
      <linearGradient id={gem} x1="19" y1="14" x2="29" y2="28" gradientUnits="userSpaceOnUse">
        <stop stopColor="#fff" /><stop offset=".4" stopColor={tone} /><stop offset="1" stopColor="#511c34" />
      </linearGradient>
    </defs>
    <path d="M8.5 12.5c5.2-2.4 10.8-1.5 15.5 2.2 4.7-3.7 10.3-4.6 15.5-2.2v23.2c-5.2-2.1-10.6-1.3-15.5 2.5-4.9-3.8-10.3-4.6-15.5-2.5Z" fill="#14102b" stroke={`url(#${gold})`} strokeWidth="1.35" />
    <path d="M24 14.7v23.5" stroke={`url(#${gold})`} strokeWidth="1" />
    <path d="M12 17.2c3-.9 5.8-.2 8.5 1.5M12 21c3-.9 5.8-.2 8.5 1.5M12 24.8c3-.9 5.8-.2 8.5 1.5" stroke={GOLD} strokeOpacity=".45" strokeWidth=".8" strokeLinecap="round" />
    <path d="M36 17.2c-3-.9-5.8-.2-8.5 1.5M36 21c-3-.9-5.8-.2-8.5 1.5" stroke={GOLD} strokeOpacity=".45" strokeWidth=".8" strokeLinecap="round" />
    <path d="m24 11.4 2.4 4-2.4 4-2.4-4Z" fill={`url(#${gem})`} stroke={GOLD_LIGHT} strokeWidth=".7" />
    <path d="M33.5 9.5v9l-3-2-3 2v-9" fill={tone} fillOpacity=".5" stroke={GOLD} strokeWidth=".7" />
    <path d="m10.5 38.5 2.3-2.3M37.5 38.5l-2.3-2.3" stroke={GOLD} strokeWidth="1" strokeLinecap="round" opacity=".65" />
  </Frame>;
}

export function CloseGlyph({ size = 16, className, style }: GlyphProps) {
  const id = useGlyphId("close");
  const gold = `${id}-gold`;
  return <Frame size={size} className={className} style={style}>
    <defs><linearGradient id={gold} x1="12" y1="12" x2="36" y2="36" gradientUnits="userSpaceOnUse">
      <stop stopColor={GOLD_LIGHT} /><stop offset=".5" stopColor={GOLD} /><stop offset="1" stopColor={GOLD_DEEP} />
    </linearGradient></defs>
    <path d="m14 14 20 20M34 14 14 34" stroke={`url(#${gold})`} strokeWidth="2.2" strokeLinecap="round" />
    <circle cx="24" cy="24" r="17" stroke={GOLD} strokeOpacity=".28" strokeWidth="1" />
    <path d="m24 6 2 3-2 3-2-3Z" fill={GOLD} fillOpacity=".7" />
  </Frame>;
}

export function MoonGlyph({ size = 24, className, style }: GlyphProps) {
  const id = useGlyphId("moon");
  const gold = `${id}-gold`;
  return <Frame size={size} className={className} style={style}>
    <defs><linearGradient id={gold} x1="10" y1="5" x2="38" y2="43" gradientUnits="userSpaceOnUse">
      <stop stopColor={GOLD_LIGHT} /><stop offset=".5" stopColor={GOLD} /><stop offset="1" stopColor={GOLD_DEEP} />
    </linearGradient></defs>
    <path d="M32.5 6.5C21.8 8.7 14.4 18.4 17 28.4c2 7.6 9.6 12.3 17.5 11 4.1-.7 7.6-3 10-6.2-8.7 2.8-17.4-1.9-19.9-10.2-2.1-7.1 1.1-13.7 7.9-16.5Z" fill="#15102d" stroke={`url(#${gold})`} strokeWidth="1.3" />
    <path d="m34.5 13.5 1.2 3.4 3.4 1.2-3.4 1.2-1.2 3.4-1.2-3.4-3.4-1.2 3.4-1.2Z" fill={`url(#${gold})`} />
    <circle cx="11.5" cy="12.5" r="1.2" fill={GOLD_LIGHT} />
    <circle cx="40" cy="34" r="1" fill={GOLD} />
  </Frame>;
}

export function HourglassGlyph({ size = 18, className, style }: GlyphProps) {
  const id = useGlyphId("hour");
  const gold = `${id}-gold`;
  return <Frame size={size} className={className} style={style}>
    <defs><linearGradient id={gold} x1="15" y1="5" x2="33" y2="43" gradientUnits="userSpaceOnUse">
      <stop stopColor={GOLD_LIGHT} /><stop offset=".5" stopColor={GOLD} /><stop offset="1" stopColor={GOLD_DEEP} />
    </linearGradient></defs>
    <path d="M16 7h16M16 41h16" stroke={`url(#${gold})`} strokeWidth="1.6" strokeLinecap="round" />
    <path d="M18 8c0 7 6 9 6 16s-6 9-6 16M30 8c0 7-6 9-6 16s6 9 6 16" stroke={`url(#${gold})`} strokeWidth="1.1" />
    <path d="M20 35c2.4-1.4 5.6-1.4 8 0 0 2.4-1.7 4.6-4 4.6s-4-2.2-4-4.6Z" fill={GOLD} fillOpacity=".6" />
    <path d="M21 13c1.8 1.1 4.2 1.1 6 0" stroke={GOLD_LIGHT} strokeWidth=".8" strokeLinecap="round" opacity=".8" />
  </Frame>;
}

export function DiamondGlyph({ size = 12, tone = GOLD, className, style }: GlyphProps) {
  return <Frame size={size} className={className} style={style}>
    <path d="m24 6 12 18-12 18L12 24Z" fill={tone} fillOpacity=".18" stroke={tone} strokeWidth="1.4" />
    <path d="m24 12 7 12-7 12-7-12Z" fill={tone} fillOpacity=".65" />
  </Frame>;
}
