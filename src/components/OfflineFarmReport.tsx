import { useEffect } from "react";
import { formatOfflineMinutes, type OfflineFarmReport } from "@/game/offlineFarm";

type Props = {
  report: OfflineFarmReport | null;
  petImg?: string;
  onClose: () => void;
};

const MONO = "'JetBrains Mono', 'Consolas', monospace";

const ITEM_LABELS: Record<string, string> = {
  pokeball: "Pokébola",
  greatball: "Great Ball",
  ultraball: "Ultra Ball",
  stone_grass: "Stone de Planta",
  stone_fire: "Stone de Fogo",
  stone_water: "Stone de Água",
  stone_electric: "Stone Elétrica",
  stone_dark: "Stone Sombria",
  stone_dragon: "Stone de Dragão",
  esfera_safira: "Esfera de Safira",
  pepita: "Pepita de Ouro",
};

function fmt(value: number): string {
  return Math.max(0, Math.floor(value || 0)).toLocaleString("pt-BR");
}

function levelText(from: number, to: number): string {
  if (!from && !to) return "";
  if (to > from) return `Nv ${from} → ${to}`;
  return `Nv ${from}`;
}

/**
 * Relatório do Farm Offline. Os valores vêm do RPC claim_offline_farm —
 * o cliente só exibe; nada é recalculado aqui.
 */
export function OfflineFarmReport({ report, petImg, onClose }: Props) {
  useEffect(() => {
    if (!report) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [report, onClose]);

  if (!report) return null;

  const items = Object.entries(report.items ?? {}).filter(([, qty]) => qty > 0);
  const petName = report.petSpecies
    ? report.petSpecies.charAt(0).toUpperCase() + report.petSpecies.slice(1)
    : "Líder do time";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Relatório do Farm Offline"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 33000,
        display: "grid",
        placeItems: "center",
        padding: 16,
        background: "rgba(3, 6, 15, .82)",
        backdropFilter: "blur(6px)",
      }}
    >
      <section
        onClick={(event) => event.stopPropagation()}
        style={{
          width: "min(560px, 100%)",
          maxHeight: "92vh",
          overflowY: "auto",
          borderRadius: 16,
          border: "2px solid #f5cf6b",
          background: "linear-gradient(165deg, #101a2b 0%, #0a1020 58%, #141021 100%)",
          boxShadow: "0 24px 80px rgba(0,0,0,.75), 0 0 45px rgba(245,207,107,.22)",
          color: "#eef6ff",
          padding: 18,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
          <div>
            <div style={{ color: "#f5cf6b", fontSize: 12, fontWeight: 900, letterSpacing: 2.2, fontFamily: MONO }}>
              🌙 FARM OFFLINE · VIP GOLD
            </div>
            <h2 style={{ margin: "6px 0 0", fontSize: 22, lineHeight: 1.1, fontWeight: 900 }}>
              Relatório de coleta
            </h2>
            <div style={{ marginTop: 6, color: "#9fb3c8", fontSize: 11.5, lineHeight: 1.5 }}>
              Você ficou fora por <strong style={{ color: "#eef6ff" }}>{formatOfflineMinutes(report.elapsedMinutes)}</strong>
              {report.capped ? " — limite de 4h aplicado." : "."}
              {" "}Recompensas pagas: {formatOfflineMinutes(report.minutes)}.
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar relatório"
            style={{
              flex: "0 0 auto",
              width: 34,
              height: 34,
              borderRadius: 8,
              border: "1px solid rgba(245,207,107,.65)",
              background: "rgba(245,207,107,.10)",
              color: "#f5cf6b",
              fontSize: 18,
              fontWeight: 900,
              cursor: "pointer",
            }}
          >
            ×
          </button>
        </div>

        <div style={{ display: "grid", gap: 9, marginTop: 16 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
              padding: "11px 12px",
              borderRadius: 9,
              border: "1px solid rgba(245,207,107,.35)",
              background: "rgba(245,207,107,.07)",
            }}
          >
            <span style={{ color: "#f5cf6b", fontSize: 12, fontWeight: 900, letterSpacing: 1.2, fontFamily: MONO }}>
              🪙 OURO COLETADO
            </span>
            <strong style={{ color: "#ffe38a", fontSize: 18, fontFamily: MONO }}>+{fmt(report.gold)}</strong>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
              padding: "11px 12px",
              borderRadius: 9,
              border: "1px solid rgba(126,230,255,.30)",
              background: "rgba(126,230,255,.06)",
            }}
          >
            <span style={{ color: "#7ee6ff", fontSize: 12, fontWeight: 900, letterSpacing: 1.2, fontFamily: MONO }}>
              🎓 XP DO TREINADOR
            </span>
            <span style={{ textAlign: "right" }}>
              <strong style={{ color: "#bff4ff", fontSize: 17, fontFamily: MONO }}>+{fmt(report.trainerXp)}</strong>
              <span style={{ display: "block", color: "#8ba0b2", fontSize: 9.5, fontFamily: MONO }}>
                {levelText(report.trainerLevelFrom, report.trainerLevelTo)}
              </span>
            </span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 11,
              padding: "11px 12px",
              borderRadius: 9,
              border: "1px solid rgba(127,240,162,.32)",
              background: "rgba(127,240,162,.06)",
            }}
          >
            {petImg ? (
              <img
                src={petImg}
                alt={petName}
                style={{ width: 44, height: 44, objectFit: "contain", imageRendering: "pixelated" }}
              />
            ) : (
              <span style={{ fontSize: 28 }}>⚡</span>
            )}
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", color: "#7ef2a2", fontSize: 12, fontWeight: 900, letterSpacing: 1.2, fontFamily: MONO }}>
                ⭐ XP DO POKÉMON
              </span>
              <span style={{ display: "block", color: "#d8ffe6", fontSize: 10.5, marginTop: 1 }}>
                {petName}
              </span>
            </span>
            <span style={{ textAlign: "right" }}>
              <strong style={{ color: "#a9ffc6", fontSize: 17, fontFamily: MONO }}>+{fmt(report.petXp)}</strong>
              <span style={{ display: "block", color: "#8ba0b2", fontSize: 9.5, fontFamily: MONO }}>
                {report.petSpecies ? levelText(report.petLevelFrom, report.petLevelTo) : "sem líder no time"}
              </span>
            </span>
          </div>
        </div>

        <div style={{ marginTop: 14 }}>
          <div style={{ color: "#f5cf6b", fontSize: 10, fontWeight: 900, letterSpacing: 1.8, fontFamily: MONO }}>
            📦 ITENS RECOLHIDOS
          </div>
          {items.length === 0 ? (
            <div style={{ marginTop: 6, color: "#8ba0b2", fontSize: 11 }}>
              Nenhum item neste período.
            </div>
          ) : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginTop: 7 }}>
              {items.map(([id, qty]) => (
                <span
                  key={id}
                  style={{
                    padding: "5px 8px",
                    borderRadius: 6,
                    border: "1px solid rgba(245,207,107,.35)",
                    background: "rgba(0,0,0,.28)",
                    color: "#ffe8b0",
                    fontSize: 10.5,
                    fontWeight: 700,
                  }}
                >
                  {ITEM_LABELS[id] ?? id.replace(/_/g, " ")} ×{qty}
                </span>
              ))}
            </div>
          )}
        </div>

        <div style={{ marginTop: 12, color: "#7e93a6", fontSize: 9.5, lineHeight: 1.5 }}>
          {fmt(report.kills)} abates simulados no período. As recompensas já foram
          gravadas no seu save; este relatório é apenas informativo.
        </div>

        <button
          type="button"
          onClick={onClose}
          style={{
            width: "100%",
            marginTop: 14,
            padding: "11px 0",
            border: "none",
            borderRadius: 8,
            cursor: "pointer",
            background: "linear-gradient(180deg, #ffe38a, #f5cf6b)",
            color: "#241a05",
            fontSize: 12,
            fontWeight: 900,
            letterSpacing: 1.8,
            fontFamily: MONO,
            boxShadow: "0 0 24px rgba(245,207,107,.35)",
          }}
        >
          FECHAR RELATÓRIO
        </button>
      </section>
    </div>
  );
}
