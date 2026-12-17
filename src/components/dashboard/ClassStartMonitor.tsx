"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { getUserCourseScope } from "@/lib/roleScope";
import { translateSupabaseError } from "@/lib/errorMessages";
import { useToast } from "@/components/dashboard/ToastContext";
import {
  AlarmClock,
  X,
  BellRing,
  ClipboardCheck,
  Clock,
  Loader2,
  AlertCircle,
} from "lucide-react";

interface SesionClaseRow {
  id: string;
  docente_id: string;
  curso_nombre: string | null;
  minutos_aviso: number;
  inicia_en: string;
  estado: "programada" | "completada" | "cancelada" | string;
}

interface HorarioClaseRow {
  id: string;
  curso_id: string | null;
  curso_nombre: string;
  docente_id: string | null;
  asignatura: string;
  dia_semana: number;
  hora_inicio: string;
  hora_fin: string;
  activo?: boolean;
}

function getGuayaquilNow(): {
  dayOfWeek: number;
  totalMinutes: number;
  hhmm: string;
  dateStr: string;
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());

  const yearStr = parts.find((p) => p.type === "year")?.value || "2026";
  const monthStr = parts.find((p) => p.type === "month")?.value || "01";
  const dayStr = parts.find((p) => p.type === "day")?.value || "01";
  const wdStr = parts.find((p) => p.type === "weekday")?.value || "";
  const hhStr = parts.find((p) => p.type === "hour")?.value || "00";
  const mmStr = parts.find((p) => p.type === "minute")?.value || "00";

  const wdMap: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };
  const hh = Number(hhStr) % 24;
  const mm = Number(mmStr);
  return {
    dayOfWeek: wdMap[wdStr] || 0,
    totalMinutes: hh * 60 + mm,
    hhmm: `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`,
    dateStr: `${yearStr}-${monthStr}-${dayStr}`,
  };
}

const MAX_EXPIRED_ALARM_MS = 15 * 60 * 1000;

function isSessionExpired(iniciaEn: string): boolean {
  const targetMs = new Date(iniciaEn).getTime();
  if (!Number.isFinite(targetMs)) return true;
  return Date.now() - targetMs > MAX_EXPIRED_ALARM_MS;
}

function purgeObsoleteLocalAlarms(todayStr: string) {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      if (k.startsWith("sga_block_alert_") && !k.startsWith(`sga_block_alert_${todayStr}_`)) {
        keysToRemove.push(k);
      } else if (
        (k.startsWith("sga_alarm_") || k.startsWith("class_alarm_") || k.startsWith("alarm_")) &&
        !k.includes(todayStr)
      ) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {}
}

function parseTimeToMinutes(hhmm: string): number {
  const m = String(hhmm || "").trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return -1;
  return Number(m[1]) * 60 + Number(m[2]);
}

function formatHHMM(date: Date): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function getDefaultAlarmTimeValue(): string {
  return formatHHMM(new Date(Date.now() + 5 * 60 * 1000));
}

function buildTodayTargetDate(timeHHMM: string): Date | null {
  const match = timeHHMM.trim().match(/^(\d{2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  const target = new Date();
  target.setHours(hours, minutes, 0, 0);
  return target;
}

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
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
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
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        now + startOffset + duration
      );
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
  const [scheduleBlocks, setScheduleBlocks] = useState<HorarioClaseRow[]>([]);
  const [clockTick, setClockTick] = useState<number>(() => Date.now());
  const [activeSession, setActiveSession] = useState<SesionClaseRow | null>(
    null
  );
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);

  const [showScheduleModal, setShowScheduleModal] = useState<boolean>(false);
  const [selectedTime, setSelectedTime] = useState<string>(
    getDefaultAlarmTimeValue
  );
  const [modalNowMs, setModalNowMs] = useState<number>(() => Date.now());
  const [saving, setSaving] = useState<boolean>(false);
  const [showAlarmModal, setShowAlarmModal] = useState<boolean>(false);
  const [triggeredBlock, setTriggeredBlock] = useState<HorarioClaseRow | null>(
    null
  );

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
        const row = data as SesionClaseRow;
        if (isSessionExpired(row.inicia_en)) {
          await (supabase as any)
            .from("sesiones_clase")
            .update({ estado: "cancelada" })
            .eq("id", row.id);
          setActiveSession(null);
          setShowAlarmModal(false);
        } else {
          setActiveSession(row);
        }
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
        const nowInfo = getGuayaquilNow();
        purgeObsoleteLocalAlarms(nowInfo.dateStr);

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

        if (ids.length > 0) {
          const { data: hcOwn } = await (supabase as any)
            .from("horarios_clases")
            .select("*")
            .in("docente_id", ids)
            .eq("activo", true);

          let mergedBlocks: HorarioClaseRow[] = (hcOwn || []) as HorarioClaseRow[];

          if (
            mergedBlocks.length === 0 &&
            scope.allowedCourseIds &&
            scope.allowedCourseIds.length === 1
          ) {
            const { data: hcCourse } = await (supabase as any)
              .from("horarios_clases")
              .select("*")
              .eq("curso_id", scope.allowedCourseIds[0])
              .is("docente_id", null)
              .eq("activo", true);
            if (hcCourse && hcCourse.length > 0) {
              mergedBlocks = hcCourse as HorarioClaseRow[];
            }
          }

          if (!cancelled) {
            setScheduleBlocks(mergedBlocks);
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
                const row = (payload.new || payload.old) as
                  | SesionClaseRow
                  | undefined;
                if (!row || !ids.includes(row.docente_id)) return;

                if (
                  payload.eventType === "DELETE" ||
                  row.estado !== "programada"
                ) {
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
    if (!showScheduleModal) return;
    setModalNowMs(Date.now());
    const timer = setInterval(() => setModalNowMs(Date.now()), 5000);
    return () => clearInterval(timer);
  }, [showScheduleModal]);

  useEffect(() => {
    if (!activeSession || activeSession.estado !== "programada") {
      setRemainingSeconds(0);
      return;
    }

    const updateTimer = () => {
      const targetMs = new Date(activeSession.inicia_en).getTime();
      if (isSessionExpired(activeSession.inicia_en)) {
        setRemainingSeconds(0);
        setShowAlarmModal(false);
        setActiveSession(null);
        void (supabase as any)
          .from("sesiones_clase")
          .update({ estado: "cancelada" })
          .eq("id", activeSession.id);
        return;
      }

      const diffSec = Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
      setRemainingSeconds(diffSec);

      if (
        Date.now() >= targetMs &&
        triggeredSessionRef.current !== activeSession.id
      ) {
        triggeredSessionRef.current = activeSession.id;
        setTriggeredBlock(null);
        playGentleChime();
        setShowAlarmModal(true);

        if (
          typeof window !== "undefined" &&
          "Notification" in window &&
          Notification.permission === "granted"
        ) {
          try {
            new Notification("Alarma de Clase", {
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

  const alarmEvaluation = useMemo(() => {
    const targetDate = buildTodayTargetDate(selectedTime);
    if (!targetDate) {
      return {
        valid: false,
        targetDate: null as Date | null,
        minutesRemaining: 0,
        isPast: false,
      };
    }
    const diffMs = targetDate.getTime() - modalNowMs;
    if (diffMs <= 0) {
      return {
        valid: false,
        targetDate,
        minutesRemaining: 0,
        isPast: true,
      };
    }
    const mins = Math.max(1, Math.ceil(diffMs / 60000));
    return {
      valid: true,
      targetDate,
      minutesRemaining: mins,
      isPast: false,
    };
  }, [selectedTime, modalNowMs]);

  useEffect(() => {
    if (!isDocente) return;
    const t = setInterval(() => setClockTick(Date.now()), 15000);
    return () => clearInterval(t);
  }, [isDocente]);

  useEffect(() => {
    if (!isDocente || scheduleBlocks.length === 0) return;
    const now = getGuayaquilNow();
    purgeObsoleteLocalAlarms(now.dateStr);
    if (now.dayOfWeek < 1 || now.dayOfWeek > 5) return;

    for (const b of scheduleBlocks) {
      if (b.dia_semana !== now.dayOfWeek) continue;
      const startMin = parseTimeToMinutes(b.hora_inicio);
      if (startMin < 0) continue;
      if (now.totalMinutes >= startMin - 10 && now.totalMinutes <= startMin + 15) {
        const key = `sga_block_alert_${now.dateStr}_${b.id}`;
        try {
          if (typeof window !== "undefined" && window.localStorage) {
            if (window.localStorage.getItem(key)) continue;
            window.localStorage.setItem(key, "1");
          }
        } catch {}
        setTriggeredBlock(b);
        playGentleChime();
        setShowAlarmModal(true);
        if (
          typeof window !== "undefined" &&
          "Notification" in window &&
          Notification.permission === "granted"
        ) {
          try {
            new Notification(`Clase: ${b.curso_nombre} — ${b.asignatura}`, {
              body: `Horario ${b.hora_inicio} - ${b.hora_fin}. Es momento de tomar asistencia.`,
            });
          } catch {}
        }
        break;
      }
    }
  }, [isDocente, scheduleBlocks, clockTick]);

  const detectedClass = useMemo(() => {
    void clockTick;
    if (scheduleBlocks.length === 0) return null;
    const now = getGuayaquilNow();
    if (now.dayOfWeek < 1 || now.dayOfWeek > 5) return null;

    const todayBlocks = scheduleBlocks.filter(
      (b) => b.dia_semana === now.dayOfWeek
    );
    if (todayBlocks.length === 0) return null;

    for (const b of todayBlocks) {
      const startMin = parseTimeToMinutes(b.hora_inicio);
      const endMin = parseTimeToMinutes(b.hora_fin);
      if (startMin >= 0 && endMin > startMin) {
        if (now.totalMinutes >= startMin && now.totalMinutes < endMin) {
          return { block: b, status: "in_progress" as const, minutesUntil: 0 };
        }
      }
    }

    let bestUpcoming: {
      block: HorarioClaseRow;
      status: "upcoming";
      minutesUntil: number;
    } | null = null;
    for (const b of todayBlocks) {
      const startMin = parseTimeToMinutes(b.hora_inicio);
      if (startMin > now.totalMinutes) {
        const diff = startMin - now.totalMinutes;
        if (diff <= 10 && (!bestUpcoming || diff < bestUpcoming.minutesUntil)) {
          bestUpcoming = {
            block: b,
            status: "upcoming",
            minutesUntil: diff,
          };
        }
      }
    }

    return bestUpcoming;
  }, [scheduleBlocks, clockTick]);

  if (!isDocente) return null;

  const handleScheduleClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !alarmEvaluation.valid || !alarmEvaluation.targetDate) return;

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

      const iniciaEn = alarmEvaluation.targetDate.toISOString();
      const minutosAviso = Math.max(1, alarmEvaluation.minutesRemaining);

      const primaryId = authUserId || profileId;
      let insertRes = await (supabase as any)
        .from("sesiones_clase")
        .insert([
          {
            docente_id: primaryId,
            curso_nombre: cursoNombre,
            minutos_aviso: minutosAviso,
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
              minutos_aviso: minutosAviso,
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
      showToast(`Alarma programada para las ${selectedTime}.`, "success");
    } catch (err) {
      showToast(
        translateSupabaseError(err, "No se pudo activar la alarma de clase."),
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
      showToast("Alarma de clase cancelada.", "info");
    } catch (err) {
      showToast(
        translateSupabaseError(err, "No se pudo cancelar la alarma."),
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleGoToAttendance = async () => {
    if (saving) return;
    if (triggeredBlock) {
      const targetUrl = `/dashboard/teacher/attendance?curso=${encodeURIComponent(
        triggeredBlock.curso_nombre
      )}&asignatura=${encodeURIComponent(triggeredBlock.asignatura)}`;
      setShowAlarmModal(false);
      setTriggeredBlock(null);
      router.push(targetUrl);
      return;
    }
    if (!activeSession) return;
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
      showToast("Alarma pospuesta 5 minutos adicionales.", "info");
    } catch (err) {
      showToast(
        translateSupabaseError(err, "No se pudo posponer la alarma."),
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  const activeTargetLabel = activeSession
    ? formatHHMM(new Date(activeSession.inicia_en))
    : "";

  return (
    <>
      {detectedClass && (
        <div
          className={`flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold print:hidden ${
            detectedClass.status === "in_progress"
              ? "bg-[#ECFDF5] border-[#BBF7D0] text-[#15803D]"
              : "bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]"
          }`}
        >
          <span
            className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wide ${
              detectedClass.status === "in_progress"
                ? "bg-emerald-700 text-white"
                : "bg-amber-600 text-white"
            }`}
          >
            {detectedClass.status === "in_progress"
              ? "Clase en curso"
              : `Inicia en ${detectedClass.minutesUntil} min`}
          </span>
          <span className="font-bold text-slate-900">
            {detectedClass.block.curso_nombre}
          </span>
          <span className="text-slate-600 font-semibold">
            {detectedClass.block.asignatura}
          </span>
          <span className="font-mono text-[11px] text-slate-500">
            ({detectedClass.block.hora_inicio}–{detectedClass.block.hora_fin})
          </span>
          <button
            type="button"
            onClick={() =>
              router.push(
                `/dashboard/teacher/attendance?curso=${encodeURIComponent(
                  detectedClass.block.curso_nombre
                )}&asignatura=${encodeURIComponent(
                  detectedClass.block.asignatura
                )}`
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#103B8C] hover:bg-[#0D2F70] text-white text-[11px] font-bold shadow-xs transition-colors whitespace-nowrap"
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Tomar Asistencia Ahora</span>
          </button>
        </div>
      )}

      {activeSession ? (
        <div
          className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 print:hidden ${
            remainingSeconds <= 60
              ? "bg-[#FFFBEB] border-[#FDE68A] text-[#D97706]"
              : "bg-[#ECFDF5] border-[#BBF7D0] text-[#15803D]"
          }`}
        >
          <AlarmClock className="w-3.5 h-3.5 shrink-0" />
          <span className="font-mono">
            Alarma {activeTargetLabel} • faltan {formatCountdown(remainingSeconds)}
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
            setModalNowMs(Date.now());
            setSelectedTime(getDefaultAlarmTimeValue());
            setShowScheduleModal(true);
          }}
          title="Programar alarma manual"
          className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-bold whitespace-nowrap shrink-0 transition-colors print:hidden"
        >
          <AlarmClock className="w-3.5 h-3.5 text-[#103B8C]" />
          <span className="hidden xl:inline">Alarma</span>
        </button>
      )}

      {showScheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2">
                <AlarmClock className="w-4 h-4 text-[#103B8C]" />
                <h3 className="text-sm font-black text-slate-900">
                  Alarma de Inicio de Clase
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
              <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
                <span>
                  Curso: <strong className="text-slate-900">{cursoNombre}</strong>
                </span>
                <span className="font-mono font-bold text-slate-700">
                  Actual: {formatHHMM(new Date(modalNowMs))}
                </span>
              </div>

              <div className="space-y-2 text-center">
                <label
                  htmlFor="alarm-time-input"
                  className="block text-xs font-bold text-slate-700"
                >
                  Hora exacta de inicio de clase
                </label>
                <input
                  id="alarm-time-input"
                  type="time"
                  value={selectedTime}
                  onChange={(e) => setSelectedTime(e.target.value)}
                  required
                  className="w-full px-4 py-3 rounded-2xl border-2 border-slate-300 focus:border-[#103B8C] bg-slate-50 focus:bg-white text-center font-mono text-2xl font-black text-slate-900 outline-none"
                />
              </div>

              {alarmEvaluation.isPast ? (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    La hora seleccionada ya pasó. Elige una hora posterior a la actual.
                  </span>
                </div>
              ) : alarmEvaluation.valid ? (
                <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#BBF7D0] text-[#15803D] text-xs font-bold text-center">
                  La alarma sonará a las {selectedTime} (en{" "}
                  {alarmEvaluation.minutesRemaining} min)
                </div>
              ) : null}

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
                  disabled={saving || !alarmEvaluation.valid}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow-sm disabled:opacity-50"
                >
                  {saving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Activando...</span>
                    </>
                  ) : (
                    <>
                      <AlarmClock className="w-3.5 h-3.5" />
                      <span>Activar Alarma</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showAlarmModal && (triggeredBlock || activeSession) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden p-6 space-y-5 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[#ECFDF5] border border-[#BBF7D0] text-[#15803D] flex items-center justify-center mx-auto">
              <BellRing className="w-7 h-7" />
            </div>

            <div className="space-y-1.5">
              <span className="inline-block px-3 py-0.5 rounded-full bg-blue-50 text-[#103B8C] border border-blue-200 text-[11px] font-black uppercase">
                {triggeredBlock
                  ? `${triggeredBlock.curso_nombre} • ${triggeredBlock.asignatura}`
                  : activeSession?.curso_nombre || cursoNombre}
              </span>
              <h3 className="text-lg font-black text-slate-900">
                {triggeredBlock
                  ? "Clase programada — Es momento de tomar lista"
                  : "La clase ha iniciado — Es momento de tomar lista"}
              </h3>
              <p className="text-xs text-slate-500">
                {triggeredBlock
                  ? `Horario de ${triggeredBlock.hora_inicio} a ${triggeredBlock.hora_fin}. Puedes pasar directamente al registro de asistencia.`
                  : `La alarma de las ${activeTargetLabel} ha sonado. Puedes pasar directamente al registro de asistencia diaria.`}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
              {triggeredBlock ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowAlarmModal(false);
                    setTriggeredBlock(null);
                  }}
                  className="min-h-[42px] w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-bold transition-colors"
                >
                  <span>Cerrar</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handlePostpone5Min}
                  className="min-h-[42px] w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-bold transition-colors disabled:opacity-50"
                >
                  <Clock className="w-4 h-4 text-[#D97706]" />
                  <span>Posponer 5 min</span>
                </button>
              )}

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
