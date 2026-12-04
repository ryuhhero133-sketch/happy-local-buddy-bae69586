// Small heraldic engravings made for the production centre, not emoji glyphs.
import { useId } from "react";
export type LandGlyphName = "rest" | "warehouse" | "check" | "down" | "clock" | "history" |
  "leaf" | "lock" | "mining" | "play" | "plus" | "sync" | "settings" | "shield" | "sprout" | "team" | "close" | "energy";
const ART: Record<LandGlyphName, string> = {
  rest: "M8 29h32v8H8zM10 24V12h4v17m0-9h9v9m0-5h15v5m-28 8v5m28-5v5",
  warehouse: "m8 16 16-8 16 8v22H8Zm0 0 16 8 16-8M24 24v14M13 19v10l5 2V21",
  check: "m12 24 8 9 17-19M9 9h9m12 30h9",
  down: "m12 19 12 12 12-12M24 9v6",
  clock: "M24 7a17 17 0 1 0 0 34 17 17 0 0 0 0-34Zm0 6v12l8 5M24 3v4m0 34v4M3 24h4m34 0h4",
  history: "M12 11h24v29H12Zm5-5h14v9H17Zm1 16h12m-12 6h12m-12 6h7M7 15v20m34-20v20",
  leaf: "M38 8C15 8 7 15 9 28c2 12 18 15 25 3 4-7 3-16 4-23ZM10 39l21-22M20 29l-1-10m7 4 8-1",
  lock: "M14 22v-8a10 10 0 0 1 20 0v8M10 22h28v20H10Zm14 7v7m-3-6a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
  mining: "m12 35 21-23 4 4-21 23Zm-1-18c9-11 21-12 29-3l-4 4c-7-5-15-5-23 1Z",
  play: "m18 11 19 13-19 13ZM9 12v24",
  plus: "M24 10v28M10 24h28m6-19h9m0 0v9M5 34v9h9",
  sync: "M10 21a15 15 0 0 1 26-9l4 5M38 27a15 15 0 0 1-26 9l-4-5M40 7v10H30M8 41V31h10",
  settings: "M8 12h32M8 24h32M8 36h32M17 7v10M31 19v10M20 31v10",
  shield: "m24 5 15 6v14c0 10-9 15-15 18-6-3-15-8-15-18V11ZM16 24l6 7 11-14",
  sprout: "M24 40V21C14 23 8 18 7 9c10-1 17 4 17 12 0-9 7-13 17-13-1 9-7 15-17 13M15 40h18m-22 4h26",
  team: "M18 10a6 6 0 1 0 0 12 6 6 0 0 0 0-12Zm15 3a5 5 0 1 1-1 10M7 38v-6c0-10 22-10 22 0v6ZM32 27c7 0 10 3 10 8v3h-8",
  close: "m14 14 20 20M34 14 14 34M24 6l2 3-2 3-2-3",
  energy: "m27 5-16 23h11l-1 15 16-24H25Z",
};
export function LandGlyph({ name, size = 22, className }: { name: LandGlyphName; size?: number; className?: string }) {
  const id = `land-glyph-${useId().replace(/[^a-z0-9]/gi, "")}`;
  return <svg width={size} height={size} viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
    <defs><linearGradient id={id} x1="6" y1="4" x2="40" y2="44" gradientUnits="userSpaceOnUse"><stop stopColor="#fff5c1" /><stop offset=".5" stopColor="#eac775" /><stop offset="1" stopColor="#a46b30" /></linearGradient></defs>
    <path d={ART[name]} stroke={`url(#${id})`} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}
