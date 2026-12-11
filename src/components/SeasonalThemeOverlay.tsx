"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";

export type SeasonalThemeKey =
  | "ninguno"
  | "navidad"
  | "fiestas_quito"
  | "dia_maestro"
  | "batalla_pichincha"
  | "independencia"
  | "dia_bandera";

export type SeasonalThemeMode = "automatico" | "manual";

function getEcuadorMonthDay(): { month: number; day: number } {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Guayaquil",
      month: "numeric",
      day: "numeric",
    }).formatToParts(new Date());
    const month = Number(parts.find((p) => p.type === "month")?.value || 1);
    const day = Number(parts.find((p) => p.type === "day")?.value || 1);
    return { month, day };
  } catch {
    const now = new Date();
    return { month: now.getMonth() + 1, day: now.getDate() };
  }
}

export function resolveAutomaticEcuadorTheme(): SeasonalThemeKey {
  const { month, day } = getEcuadorMonthDay();
  if (month === 12 && day >= 1 && day <= 6) return "fiestas_quito";
  if ((month === 12 && day >= 7) || (month === 1 && day <= 6)) return "navidad";
  if (month === 4 && day === 13) return "dia_maestro";
  if (month === 5 && day >= 22 && day <= 25) return "batalla_pichincha";
  if (month === 8 && day >= 9 && day <= 11) return "independencia";
  if (month === 9 && day === 26) return "dia_bandera";
  return "ninguno";
}

const SNOWFLAKES = [
  { left: "4%", delay: "0s", duration: "11s", size: 6 },
  { left: "12%", delay: "2.5s", duration: "13s", size: 5 },
  { left: "21%", delay: "1s", duration: "10s", size: 7 },
  { left: "30%", delay: "4s", duration: "14s", size: 5 },
  { left: "39%", delay: "0.5s", duration: "12s", size: 6 },
  { left: "48%", delay: "3.2s", duration: "11s", size: 4 },
  { left: "57%", delay: "1.8s", duration: "13.5s", size: 6 },
  { left: "66%", delay: "5s", duration: "12s", size: 5 },
  { left: "75%", delay: "2.1s", duration: "10.5s", size: 7 },
  { left: "84%", delay: "3.7s", duration: "14s", size: 5 },
  { left: "92%", delay: "0.9s", duration: "11.5s", size: 6 },
];

const GARLAND_LIGHTS = Array.from({ length: 28 }, (_, i) => i);

export function SeasonalThemeOverlay() {
  const [modo, setModo] = useState<SeasonalThemeMode>("automatico");
  const [temaManual, setTemaManual] = useState<SeasonalThemeKey>("ninguno");

  const loadThemeConfig = useCallback(async () => {
    try {
      const { data, error } = await (supabase as any)
        .from("configuracion_temas")
        .select("modo, tema_activo")
        .eq("id", 1)
        .maybeSingle();

      if (!error && data) {
        const m = String(data.modo || "automatico").toLowerCase();
        const t = String(data.tema_activo || "ninguno").toLowerCase();
        setModo(m === "manual" ? "manual" : "automatico");
        setTemaManual(t as SeasonalThemeKey);
      }
    } catch {
    }
  }, []);

  useEffect(() => {
    loadThemeConfig();
    if (typeof window !== "undefined") {
      window.addEventListener("seasonal-theme-updated", loadThemeConfig);
      return () =>
        window.removeEventListener("seasonal-theme-updated", loadThemeConfig);
    }
  }, [loadThemeConfig]);

  const activeTheme: SeasonalThemeKey = useMemo(() => {
    if (modo === "manual") return temaManual;
    return resolveAutomaticEcuadorTheme();
  }, [modo, temaManual]);

  if (activeTheme === "ninguno") return null;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-40 pointer-events-none overflow-hidden print:hidden"
    >
      {activeTheme === "navidad" && (
        <>
          <style>{`
            @keyframes sgaSnowFall {
              0% {
                transform: translateY(-10vh) translateX(0px);
                opacity: 0;
              }
              15% {
                opacity: 0.7;
              }
              85% {
                opacity: 0.65;
              }
              100% {
                transform: translateY(105vh) translateX(18px);
                opacity: 0;
              }
            }
            @keyframes sgaTwinkle {
              0%, 100% { opacity: 0.45; transform: scale(0.95); }
              50% { opacity: 1; transform: scale(1.15); }
            }
          `}</style>

          <div className="w-full h-1.5 bg-gradient-to-r from-emerald-700 via-rose-600 to-emerald-700 opacity-85" />

          <div className="w-full flex items-center justify-between px-4 pt-1">
            {GARLAND_LIGHTS.map((idx) => {
              const colorClass =
                idx % 4 === 0
                  ? "bg-rose-500 shadow-rose-400/60"
                  : idx % 4 === 1
                  ? "bg-amber-400 shadow-amber-300/60"
                  : idx % 4 === 2
                  ? "bg-emerald-500 shadow-emerald-400/60"
                  : "bg-sky-400 shadow-sky-300/60";
              return (
                <span
                  key={idx}
                  style={{
                    animation: `sgaTwinkle ${2 + (idx % 3) * 0.6}s ease-in-out ${(idx % 5) * 0.25}s infinite`,
                  }}
                  className={`w-1.5 h-1.5 rounded-full shadow-sm ${colorClass}`}
                />
              );
            })}
          </div>

          <div className="flex justify-center mt-1.5">
            <div className="px-3.5 py-1 rounded-full bg-emerald-900/85 text-amber-100 border border-amber-300/40 text-[10px] font-bold tracking-wide shadow-sm backdrop-blur-sm">
              Felices Fiestas • Unidad Educativa Pichincha
            </div>
          </div>

          {SNOWFLAKES.map((flake, i) => (
            <span
              key={i}
              style={{
                left: flake.left,
                width: `${flake.size}px`,
                height: `${flake.size}px`,
                animation: `sgaSnowFall ${flake.duration} linear ${flake.delay} infinite`,
              }}
              className="absolute -top-4 rounded-full bg-sky-200/80 shadow-[0_0_6px_rgba(186,230,253,0.9)]"
            />
          ))}
        </>
      )}

      {activeTheme === "fiestas_quito" && (
        <>
          <div className="w-full h-1.5 flex">
            <div className="flex-1 bg-blue-700" />
            <div className="flex-1 bg-rose-600" />
            <div className="flex-1 bg-blue-700" />
          </div>
          <div className="flex justify-center mt-1.5">
            <div className="px-3.5 py-1 rounded-full bg-blue-900/85 text-white border border-rose-400/50 text-[10px] font-bold tracking-wide shadow-sm">
              ¡Viva Quito! • Fiestas de Quito
            </div>
          </div>
        </>
      )}

      {activeTheme === "dia_maestro" && (
        <>
          <div className="w-full h-1.5 bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-600" />
          <div className="flex justify-center mt-1.5">
            <div className="px-3.5 py-1 rounded-full bg-amber-900/85 text-amber-100 border border-amber-300/50 text-[10px] font-bold tracking-wide shadow-sm">
              Feliz Día del Maestro Ecuatoriano
            </div>
          </div>
        </>
      )}

      {(activeTheme === "batalla_pichincha" ||
        activeTheme === "independencia" ||
        activeTheme === "dia_bandera") && (
        <>
          <div className="w-full h-1.5 flex">
            <div className="flex-[2] bg-yellow-400" />
            <div className="flex-1 bg-blue-700" />
            <div className="flex-1 bg-rose-600" />
          </div>
          <div className="flex justify-center mt-1.5">
            <div className="px-3.5 py-1 rounded-full bg-slate-900/85 text-amber-100 border border-yellow-400/40 text-[10px] font-bold tracking-wide shadow-sm">
              {activeTheme === "batalla_pichincha" &&
                "24 de Mayo • Batalla de Pichincha"}
              {activeTheme === "independencia" &&
                "10 de Agosto • Primer Grito de la Independencia"}
              {activeTheme === "dia_bandera" &&
                "26 de Septiembre • Día de la Bandera"}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
