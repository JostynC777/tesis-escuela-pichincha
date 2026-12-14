"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { getUserCourseScope } from "@/lib/roleScope";
import { translateSupabaseError } from "@/lib/errorMessages";
import { useToast } from "@/components/dashboard/ToastContext";
import {
  Play,
  Timer,
  X,
  BellRing,
  ClipboardCheck,
  Clock,
  Loader2,
} from "lucide-react";

interface SesionClaseRow {
  id: string;
  docente_id: string;
  curso_nombre: string | null;
  minutos_aviso: number;
  inicia_en: string;
  estado: "programada" | "completada" | "cancelada" | string;
}

const PRESET_MINUTES = [
  { value: 1, label: "1 min (prueba)" },
  { value: 5, label: "5 min" },
  { value: 10, label: "10 min" },
  { value: 15, label: "15 min" },
];

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function playGentleChime() {
  try {
    if (typeof window === "undefined") return;
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.12, now + startOffset + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    playTone(523.25, 0, 0.35);
    playTone(659.25, 0.22, 0.45);
  } catch {}
}

export function ClassStartMonitor({ isDocente }: { isDocente: boolean }) {
  const router = useRouter();
  const { showToast } = useToast();

  const [authUserId, setAuthUserId] = useState<string>("");
  const [profileId, setProfileId] = useState<string>("");
  const [cursoNombre, setCursoNombre] = useState<string>("Curso Asignado");
  const [activeSession, setActiveSession] = useState<SesionClaseRow | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);

  const [showScheduleModal, setShowScheduleModal] = useState<boolean>(false);
  const [selectedMinutes, setSelectedMinutes] = useState<number>(10);
  const [saving, setSaving] = useState<boolean>(false);
  const [showAlarmModal, setShowAlarmModal] = useState<boolean>(false);

  const triggeredSessionRef = useRef<string | null>(null);

  const candidateIdsRef = useRef<string[]>([]);

  const loadActiveSession = useCallback(async (ids: string[]) => {
    if (ids.length === 0) return;
    try {
      const { data, error } = await (supabase as any)
        .from("sesiones_clase")
        .select("*")
        .in("docente_id", ids)
        .eq("estado", "programada")
        .order("inicia_en", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!error && data) {
        setActiveSession(data as SesionClaseRow);
      } else if (!error) {
        setActiveSession(null);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!isDocente) return;
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    async function init() {
      try {
        const [scope, authRes] = await Promise.all([
          getUserCourseScope(),
          supabase.auth.getUser(),
        ]);

        if (cancelled) return;
        const uid = authRes?.data?.user?.id || "";
        const pid = scope.profileId || "";
        setAuthUserId(uid);
        setProfileId(pid);

        const ids = Array.from(new Set([uid, pid].filter(Boolean)));
        candidateIdsRef.current = ids;

        if (scope.allowedCourseIds && scope.allowedCourseIds.length > 0) {
          const { data: cData } = await supabase
            .from("cursos")
            .select("nombre")
            .eq("id", scope.allowedCourseIds[0])
            .maybeSingle();
          const courseRow = cData as { nombre?: string } | null;
          if (!cancelled && courseRow?.nombre) {
            setCursoNombre(courseRow.nombre);
          }
        }

        await loadActiveSession(ids);

        if (ids.length > 0 && !cancelled) {
          channel = supabase
            .channel(`sesiones_clase_monitor_${ids[0]}`)
            .on(
              "postgres_changes",
              {
                event: "*",
                schema: "public",
                table: "sesiones_clase",
              },
              (payload: any) => {
                const row = (payload.new || payload.old) as SesionClaseRow | undefined;
                if (!row || !ids.includes(row.docente_id)) return;

                if (payload.eventType === "DELETE" || row.estado !== "programada") {
                  setActiveSession((prev) =>
                    prev && prev.id === row.id ? null : prev
                  );
                  setShowAlarmModal(false);
                  if (triggeredSessionRef.current === row.id) {
                    triggeredSessionRef.current = null;
                  }
                  return;
                }

                if (row.estado === "programada") {
                  if (new Date(row.inicia_en).getTime() > Date.now()) {
                    triggeredSessionRef.current = null;
                    setShowAlarmModal(false);
                  }
                  setActiveSession(row);
                }
              }
            )
            .subscribe();
        }
      } catch {}
    }

    init();

    return () => {
      cancelled = true;
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [isDocente, loadActiveSession]);

  useEffect(() => {
    if (!activeSession || activeSession.estado !== "programada") {
      setRemainingSeconds(0);
      return;
    }

    const updateTimer = () => {
      const targetMs = new Date(activeSession.inicia_en).getTime();
      const diffSec = Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
      setRemainingSeconds(diffSec);

      if (
        Date.now() >= targetMs &&
        triggeredSessionRef.current !== activeSession.id
      ) {
        triggeredSessionRef.current = activeSession.id;
        playGentleChime();
        setShowAlarmModal(true);

        if (
          typeof window !== "undefined" &&
          "Notification" in window &&
          Notification.permission === "granted"
        ) {
          try {
            new Notification("Inicio de Clase", {
              body: "La clase ha iniciado — Es momento de tomar lista",
            });
          } catch {}
        }
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [activeSession]);

  if (!isDocente) return null;

  const handleScheduleClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const ownerIds = candidateIdsRef.current;
    if (ownerIds.length === 0) {
      showToast("No se pudo identificar tu sesión docente.", "error");
      return;
    }

    if (
      typeof window !== "undefined" &&
      "Notification" in window &&
      Notification.permission === "default"
    ) {
      try {
        await Notification.requestPermission();
      } catch {}
    }

    setSaving(true);
    try {
      await (supabase as any)
        .from("sesiones_clase")
        .update({ estado: "cancelada" })
        .in("docente_id", ownerIds)
        .eq("estado", "programada");

      const iniciaEn = new Date(
        Date.now() + selectedMinutes * 60 * 1000
      ).toISOString();

      let primaryId = authUserId || profileId;
      let insertRes = await (supabase as any)
        .from("sesiones_clase")
        .insert([
          {
            docente_id: primaryId,
            curso_nombre: cursoNombre,
            minutos_aviso: selectedMinutes,
            inicia_en: iniciaEn,
            estado: "programada",
          },
        ])
        .select("*")
        .single();

      if (
        insertRes.error &&
        profileId &&
        profileId !== primaryId &&
        (insertRes.error.code === "23503" ||
          /foreign key/i.test(String(insertRes.error.message || "")))
      ) {
        insertRes = await (supabase as any)
          .from("sesiones_clase")
          .insert([
            {
              docente_id: profileId,
              curso_nombre: cursoNombre,
              minutos_aviso: selectedMinutes,
              inicia_en: iniciaEn,
              estado: "programada",
            },
          ])
          .select("*")
          .single();
      }

      if (insertRes.error) throw insertRes.error;

      triggeredSessionRef.current = null;
      setShowAlarmModal(false);
      setActiveSession(insertRes.data as SesionClaseRow);
      setShowScheduleModal(false);
      showToast(
        `Inicio de clase programado en ${selectedMinutes} minuto(s).`,
        "success"
      );
    } catch (err) {
      showToast(
        translateSupabaseError(err, "No se pudo programar el inicio de clase."),
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCancelSession = async () => {
    if (!activeSession || saving) return;
    setSaving(true);
    try {
      const { error } = await (supabase as any)
        .from("sesiones_clase")
        .update({ estado: "cancelada" })
        .eq("id", activeSession.id);
      if (error) throw error;
      triggeredSessionRef.current = null;
      setShowAlarmModal(false);
      setActiveSession(null);
      showToast("Temporizador de inicio de clase cancelado.", "info");
    } catch (err) {
      showToast(
        translateSupabaseError(err, "No se pudo cancelar la sesión."),
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleGoToAttendance = async () => {
    if (!activeSession || saving) return;
    setSaving(true);
    try {
      await (supabase as any)
        .from("sesiones_clase")
        .update({ estado: "completada" })
        .eq("id", activeSession.id);
      triggeredSessionRef.current = null;
      setShowAlarmModal(false);
      setActiveSession(null);
      router.push("/dashboard/teacher/attendance");
    } catch (err) {
      showToast(
        translateSupabaseError(err, "No se pudo completar la sesión."),
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  const handlePostpone5Min = async () => {
    if (!activeSession || saving) return;
    setSaving(true);
    try {
      const nextTime = new Date(Date.now() + 5 * 60 * 1000).toISOString();
      const { data, error } = await (supabase as any)
        .from("sesiones_clase")
        .update({
          inicia_en: nextTime,
          minutos_aviso: 5,
          estado: "programada",
        })
        .eq("id", activeSession.id)
        .select("*")
        .single();

      if (error) throw error;
      triggeredSessionRef.current = null;
      setShowAlarmModal(false);
      setActiveSession(data as SesionClaseRow);
      showToast("Clase pospuesta 5 minutos adicionales.", "info");
    } catch (err) {
      showToast(
        translateSupabaseError(err, "No se pudo posponer la clase."),
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {activeSession ? (
        <div
          className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 print:hidden ${
            remainingSeconds <= 60
              ? "bg-[#FFFBEB] border-[#FDE68A] text-[#D97706]"
              : "bg-[#ECFDF5] border-[#BBF7D0] text-[#15803D]"
          }`}
        >
          <Timer className="w-3.5 h-3.5 shrink-0" />
          <span className="font-mono">
            Clase inicia en {formatCountdown(remainingSeconds)}
          </span>
          <button
            type="button"
            disabled={saving}
            onClick={handleCancelSession}
            className="ml-1 px-2 py-0.5 rounded-lg bg-white/80 hover:bg-white text-slate-700 border border-slate-200 text-[10px] font-bold transition-colors disabled:opacity-50"
          >
            Cancelar
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setSelectedMinutes(10);
            setShowScheduleModal(true);
          }}
          className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold whitespace-nowrap shrink-0 shadow-xs transition-colors print:hidden"
        >
          <Play className="w-3.5 h-3.5" />
          <span>Iniciar Clase</span>
        </button>
      )}

      {showScheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2">
                <Timer className="w-4 h-4 text-[#103B8C]" />
                <h3 className="text-sm font-black text-slate-900">
                  Programar Inicio de Clase
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleScheduleClass} className="p-5 space-y-4">
              <div className="text-xs text-slate-600">
                Curso activo:{" "}
                <strong className="text-slate-900">{cursoNombre}</strong>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  Avisar y abrir asistencia en:
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {PRESET_MINUTES.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setSelectedMinutes(opt.value)}
                      className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
                        selectedMinutes === opt.value
                          ? "bg-[#103B8C] text-white border-[#103B8C]"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowScheduleModal(false)}
                  disabled={saving}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow-sm disabled:opacity-50"
                >
                  {saving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Programando...</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Programar inicio de clase</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showAlarmModal && activeSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden p-6 space-y-5 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[#ECFDF5] border border-[#BBF7D0] text-[#15803D] flex items-center justify-center mx-auto">
              <BellRing className="w-7 h-7" />
            </div>

            <div className="space-y-1.5">
              <span className="inline-block px-3 py-0.5 rounded-full bg-blue-50 text-[#103B8C] border border-blue-200 text-[11px] font-black uppercase">
                {activeSession.curso_nombre || cursoNombre}
              </span>
              <h3 className="text-lg font-black text-slate-900">
                La clase ha iniciado — Es momento de tomar lista
              </h3>
              <p className="text-xs text-slate-500">
                El temporizador llegó a 00:00. Puedes pasar directamente al registro de asistencia diaria de tus estudiantes.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={handlePostpone5Min}
                className="min-h-[42px] w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-bold transition-colors disabled:opacity-50"
              >
                <Clock className="w-4 h-4 text-[#D97706]" />
                <span>Posponer 5 min</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={handleGoToAttendance}
                className="min-h-[42px] w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-50"
              >
                <ClipboardCheck className="w-4 h-4" />
                <span>{saving ? "Abriendo..." : "Ir a Tomar Lista"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
