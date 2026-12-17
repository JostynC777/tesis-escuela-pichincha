"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { supabase } from "@/lib/supabase";
import { getUserCourseScope, normalizeCursoKey } from "@/lib/roleScope";
import { EncabezadoOficialPrint } from "@/components/dashboard/EncabezadoOficialPrint";
import { translateSupabaseError } from "@/lib/errorMessages";
import { Curso, Estudiante } from "@/types/database.types";
import {
  QrCode,
  Users,
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  Sparkles,
  ShieldCheck,
  School,
  ArrowLeft,
  Calendar,
  Save,
  Download,
  AlertCircle,
  Radio,
  FileSpreadsheet,
  Check,
  UserCheck,
  Info,
  Smartphone,
  Wifi,
  Filter,
  Loader2,
  Edit3,
  BookOpen,
} from "lucide-react";

export type EstadoAsistencia =
  | "PRESENTE"
  | "ATRASO"
  | "FALTA"
  | "FALTA_INJUSTIFICADA"
  | "FALTA_JUSTIFICADA"
  | "AUSENTE"
  | "JUSTIFICADO";
export type MetodoAsistencia = "QR" | "MANUAL";

const MESES_REPORTE = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

export interface StudentRowState {
  id: string; // ID del estudiante
  cedula: string;
  nombres: string;
  apellidos: string;
  nombres_completos: string;
  codigo_qr: string;
  curso_id: string;
  curso_nombre?: string;
  asignatura?: string;
  asistencia_id?: string;
  estado: EstadoAsistencia;
  metodo: MetodoAsistencia;
  hora: string | null;
  dispositivo: string;
  recienActualizado?: boolean;
}

export default function HybridAttendancePage() {
  const [courses, setCourses] = useState<Curso[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>("");
  const [courseSubjectsMap, setCourseSubjectsMap] = useState<Record<string, string[]>>({});
  const [courseSubjectIdMap, setCourseSubjectIdMap] = useState<Record<string, Record<string, string>>>({});
  const [selectedSubject, setSelectedSubject] = useState<string>("GENERAL");
  const [studentsState, setStudentsState] = useState<StudentRowState[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Estados de Realtime y sincronización
  const [realtimeActive, setRealtimeActive] = useState<boolean>(false);
  const [lastRealtimeEvent, setLastRealtimeEvent] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [editMode, setEditMode] = useState<boolean>(false);
  const [exportingMonthly, setExportingMonthly] = useState<boolean>(false);
  const [docenteNombre, setDocenteNombre] = useState<string>("Docente");
  const [reportMonth, setReportMonth] = useState<number>(new Date().getMonth());
  const [reportYear, setReportYear] = useState<number>(new Date().getFullYear());

  // Estado del generador QR de sesión docente
  const [qrActive, setQrActive] = useState<boolean>(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [sessionToken, setSessionToken] = useState<string>("");
  const [timeLeft, setTimeLeft] = useState<number>(60);
  const [isExpired, setIsExpired] = useState<boolean>(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const todayIso = useMemo(
    () =>
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Guayaquil",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date()),
    []
  );
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Guayaquil",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date())
  );
  const activeDateFormatted = useMemo(() => {
    const [y, m, d] = selectedDate.split("-").map(Number);
    if (!y || !m || !d) return selectedDate;
    return new Date(y, m - 1, d).toLocaleDateString("es-EC", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  }, [selectedDate]);

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // 1. Cargar cursos asignados desde Supabase (fail-closed por rol)
  useEffect(() => {
    async function loadCourses() {
      try {
        const [scope, { data }] = await Promise.all([
          getUserCourseScope(),
          supabase.from("cursos").select("*").order("orden"),
        ]);
        if (scope.nombresCompletos) setDocenteNombre(scope.nombresCompletos);
        const allCourses = (data || []) as unknown as Curso[];
        const visibleCourses =
          scope.allowedCourseIds !== null
            ? allCourses.filter((c) => scope.allowedCourseIds!.includes(c.id))
            : allCourses;

        const candidateIds = Array.from(
          new Set([scope.profileId, scope.authUserId].filter(Boolean))
        );

        let dacQuery = supabase
          .from("docente_asignatura_curso")
          .select("curso_id, activo, asignatura:asignaturas(id, nombre), curso:cursos(id, nombre)");

        if (!scope.isAdmin && candidateIds.length > 0) {
          dacQuery = dacQuery.in("docente_id", candidateIds);
        }

        const { data: dacRows } = await dacQuery;
        const subjectsByCourse: Record<string, string[]> = {};
        const subjectIdsByCourse: Record<string, Record<string, string>> = {};
        const courseKeyToIds = new Map<string, string[]>();
        visibleCourses.forEach((c) => {
          const k = normalizeCursoKey(c.nombre);
          if (k) {
            const arr = courseKeyToIds.get(k) || [];
            arr.push(c.id);
            courseKeyToIds.set(k, arr);
          }
        });

        (dacRows || [])
          .filter((r: any) => r.activo !== false && r.asignatura?.nombre)
          .forEach((r: any) => {
            const subjName = String(r.asignatura.nombre).trim();
            const subjId = r.asignatura?.id ? String(r.asignatura.id) : "";
            const targetIds = new Set<string>();
            if (r.curso_id) targetIds.add(String(r.curso_id));
            const k = normalizeCursoKey(r.curso?.nombre);
            if (k && courseKeyToIds.has(k)) {
              courseKeyToIds.get(k)!.forEach((cid) => targetIds.add(cid));
            }
            targetIds.forEach((cid) => {
              const cur = subjectsByCourse[cid] || [];
              if (!cur.includes(subjName)) cur.push(subjName);
              subjectsByCourse[cid] = cur;
              if (subjId) {
                subjectIdsByCourse[cid] = subjectIdsByCourse[cid] || {};
                subjectIdsByCourse[cid][subjName] = subjId;
              }
            });
          });
        setCourseSubjectIdMap(subjectIdsByCourse);

        const params =
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search)
            : null;
        const qCurso = params?.get("curso")?.trim() || "";
        const qAsignatura = params?.get("asignatura")?.trim() || "";

        if (visibleCourses.length > 0) {
          const matchedCourse = qCurso
            ? visibleCourses.find(
                (c) =>
                  normalizeCursoKey(c.nombre) === normalizeCursoKey(qCurso)
              )
            : null;
          const targetCourse = matchedCourse || visibleCourses[0];
          const targetId = targetCourse.id;

          const initialSubjs = [...(subjectsByCourse[targetId] || [])];
          let chosenSubj =
            initialSubjs.length > 0 ? initialSubjs[0] : "GENERAL";

          if (qAsignatura) {
            const normQ = qAsignatura
              .normalize("NFD")
              .replace(/[\u0300-\u036f]/g, "")
              .toLowerCase()
              .trim();
            const foundSubj = initialSubjs.find((s) => {
              const ns = s
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .toLowerCase()
                .trim();
              return ns === normQ || ns.includes(normQ) || normQ.includes(ns);
            });
            if (foundSubj) {
              chosenSubj = foundSubj;
            } else {
              initialSubjs.push(qAsignatura);
              subjectsByCourse[targetId] = initialSubjs;
              chosenSubj = qAsignatura;
            }
          }

          setCourseSubjectsMap(subjectsByCourse);
          setCourses(visibleCourses);
          setSelectedCourseId(targetId);
          setSelectedSubject(chosenSubj);
        } else {
          setCourseSubjectsMap(subjectsByCourse);
          setCourses(visibleCourses);
          setSelectedCourseId("");
          setStudentsState([]);
          setLoading(false);
        }
      } catch (e) {
        console.error("Error al cargar cursos:", e);
        setLoading(false);
      }
    }
    loadCourses();
  }, []);

  const availableSubjects = useMemo(() => {
    const list = courseSubjectsMap[selectedCourseId] || [];
    return list.length > 0 ? list : ["GENERAL"];
  }, [courseSubjectsMap, selectedCourseId]);

  useEffect(() => {
    if (!availableSubjects.includes(selectedSubject)) {
      setSelectedSubject(availableSubjects[0] || "GENERAL");
    }
  }, [availableSubjects, selectedSubject]);

  const handleSelectCourse = (courseId: string) => {
    setSelectedCourseId(courseId);
    const nextSubjs = courseSubjectsMap[courseId] || [];
    setSelectedSubject(nextSubjs.length > 0 ? nextSubjs[0] : "GENERAL");
  };

  const selectedSubjectId = useMemo(() => {
    if (!selectedCourseId || !selectedSubject) return null;
    return courseSubjectIdMap[selectedCourseId]?.[selectedSubject] || null;
  }, [courseSubjectIdMap, selectedCourseId, selectedSubject]);

  const pickBestAttendanceByStudent = (
    rows: any[],
    targetSubject: string,
    targetSubjectId: string | null
  ): Map<string, any> => {
    const map = new Map<string, any>();
    const normTarget = String(targetSubject || "GENERAL").trim().toUpperCase();

    const isExactMatch = (row: any) => {
      if (targetSubjectId && row.asignatura_id === targetSubjectId) return true;
      const rSubj = String(row.asignatura || "").trim().toUpperCase();
      return normTarget !== "GENERAL" && rSubj === normTarget;
    };

    const isGeneralOrNull = (row: any) => {
      if (row.asignatura_id === null || row.asignatura_id === undefined) {
        const rSubj = String(row.asignatura || "").trim().toUpperCase();
        return !rSubj || rSubj === "GENERAL" || rSubj === normTarget;
      }
      return false;
    };

    const getTimestamp = (row: any) => {
      const ts = row.created_at || `${row.fecha || ""}T${row.hora || "00:00:00"}`;
      const ms = new Date(ts).getTime();
      return Number.isFinite(ms) ? ms : 0;
    };

    for (const row of rows || []) {
      if (!row?.estudiante_id) continue;
      const exact = isExactMatch(row);
      const general = isGeneralOrNull(row);
      if (!exact && !general && normTarget !== "GENERAL") continue;

      const sid = String(row.estudiante_id);
      const prev = map.get(sid);
      if (!prev) {
        map.set(sid, row);
        continue;
      }
      const prevExact = isExactMatch(prev);
      if (exact && !prevExact) {
        map.set(sid, row);
      } else if (exact === prevExact && getTimestamp(row) >= getTimestamp(prev)) {
        map.set(sid, row);
      }
    }
    return map;
  };

  const fetchAttendanceData = async (
    courseId: string,
    targetDate: string = selectedDate,
    targetSubject: string = selectedSubject
  ) => {
    if (!courseId) return;
    setLoading(true);

    try {
      const { data: studentsData, error: stErr } = await supabase
        .from("estudiantes")
        .select("*")
        .eq("curso_id", courseId)
        .order("apellidos");

      if (stErr) throw stErr;

      const { data: attendanceData, error: atErr } = await (supabase
        .from("asistencias") as any)
        .select("*")
        .eq("curso_id", courseId)
        .eq("fecha", targetDate);

      if (atErr) throw atErr;

      const subjId = courseSubjectIdMap[courseId]?.[targetSubject] || null;
      const attendanceMap = pickBestAttendanceByStudent(
        attendanceData || [],
        targetSubject,
        subjId
      );

      const selectedCourse = courses.find((c) => c.id === courseId);
      const rows: StudentRowState[] = (studentsData || []).map((st: any) => {
        const existingAtt = attendanceMap.get(st.id);
        return {
          id: st.id,
          cedula: st.cedula,
          nombres: st.nombres,
          apellidos: st.apellidos,
          nombres_completos: `${st.apellidos} ${st.nombres}`,
          codigo_qr: st.codigo_qr || `PICH-${st.cedula}`,
          curso_id: st.curso_id,
          curso_nombre: selectedCourse?.nombre || "Curso Asignado",
          asignatura: existingAtt?.asignatura || targetSubject || "GENERAL",
          asistencia_id: existingAtt ? existingAtt.id : undefined,
          estado: existingAtt
            ? (String(existingAtt.estado || "PRESENTE").trim().toUpperCase() as EstadoAsistencia)
            : "AUSENTE",
          metodo: existingAtt ? (existingAtt.metodo as MetodoAsistencia) : "MANUAL",
          hora: existingAtt?.hora ? String(existingAtt.hora).slice(0, 8) : null,
          dispositivo: existingAtt?.dispositivo_origen || (existingAtt ? "Web" : "—"),
        };
      });

      setStudentsState(rows);
    } catch (err: any) {
      console.error("Error al cargar asistencias:", err);
      triggerToast("Error al sincronizar asistencias: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedCourseId) {
      fetchAttendanceData(selectedCourseId, selectedDate, selectedSubject);
    }
  }, [selectedCourseId, courses, selectedDate, selectedSubject]);

  // 3. Suscripción a Supabase Realtime para la tabla 'asistencias'
  useEffect(() => {
    if (!selectedCourseId) return;

    const channel = supabase
      .channel(`asistencias-live-${selectedCourseId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "asistencias",
        },
        (payload: any) => {
          const newOrUpdated = payload.new;
          if (!newOrUpdated) return;

          const rowSubject = newOrUpdated.asignatura || "GENERAL";
          const matchesSubject =
            (selectedSubjectId && newOrUpdated.asignatura_id === selectedSubjectId) ||
            newOrUpdated.asignatura_id == null ||
            rowSubject === selectedSubject ||
            rowSubject === "GENERAL";
          if (
            newOrUpdated.curso_id === selectedCourseId &&
            newOrUpdated.fecha === selectedDate &&
            matchesSubject
          ) {
            setStudentsState((prev) =>
              prev.map((student) => {
                if (student.id === newOrUpdated.estudiante_id) {
                  return {
                    ...student,
                    asistencia_id: newOrUpdated.id,
                    asignatura: rowSubject,
                    estado: String(newOrUpdated.estado || "PRESENTE").trim().toUpperCase() as EstadoAsistencia,
                    metodo: newOrUpdated.metodo as MetodoAsistencia,
                    hora: newOrUpdated.hora ? String(newOrUpdated.hora).slice(0, 8) : null,
                    dispositivo: newOrUpdated.dispositivo_origen || "App Android",
                    recienActualizado: true,
                  };
                }
                return student;
              })
            );

            const source = newOrUpdated.dispositivo_origen?.includes("com.jcumbajin")
              ? "App Android"
              : "Dispositivo";

            const msg = `Escaneo QR detectado en tiempo real desde ${source} (${newOrUpdated.estado})`;
            setLastRealtimeEvent(msg);
            triggerToast(msg);

            setTimeout(() => {
              setStudentsState((prev) =>
                prev.map((s) => (s.id === newOrUpdated.estudiante_id ? { ...s, recienActualizado: false } : s))
              );
            }, 3000);
          }
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setRealtimeActive(true);
        } else if (status === "CLOSED" || status === "CHANNEL_ERROR") {
          setRealtimeActive(false);
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedCourseId, selectedDate, selectedSubject]);

  // Generador QR de sesión para proyectar en aula
  const generateQRCode = async () => {
    const courseObj = courses.find((c) => c.id === selectedCourseId);
    const uniqueSessionId = `LLOA-${(courseObj?.nombre || "CURSO").replace(/[^a-zA-Z0-9]/g, "")}-${Math.floor(100000 + Math.random() * 900000)}`;
    setSessionToken(uniqueSessionId);
    setTimeLeft(60);
    setIsExpired(false);
    setQrActive(true);

    const payload = JSON.stringify({
      institucion: "Escuela de Educacion Basica Pichincha",
      amie: "17H01429",
      parroquia: "Lloa",
      curso_id: selectedCourseId,
      curso: courseObj?.nombre || "5.º EGB",
      asignatura: selectedSubject || "GENERAL",
      sesionId: uniqueSessionId,
      fecha: todayIso,
      validoHastaSegundos: 60,
    });

    try {
      const url = await QRCode.toDataURL(payload, {
        width: 320,
        margin: 2,
        color: {
          dark: "#1E3A8A",
          light: "#FFFFFF",
        },
      });
      setQrDataUrl(url);
    } catch (err) {
      console.error("Error al generar codigo QR institucional:", err);
    }
  };

  useEffect(() => {
    if (qrActive && !isExpired) {
      timerRef.current = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            clearInterval(timerRef.current as NodeJS.Timeout);
            setIsExpired(true);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [qrActive, isExpired, sessionToken]);

  const persistAttendanceRecords = async (
    items: Array<{
      asistencia_id?: string;
      estudiante_id: string;
      curso_id: string;
      fecha: string;
      hora: string;
      estado: EstadoAsistencia;
      metodo: MetodoAsistencia;
      dispositivo_origen: string;
    }>
  ): Promise<{ savedRows: any[]; updatedCount: number; insertedCount: number }> => {
    const activeSubject = selectedSubject || "GENERAL";
    const { data: existingRows, error: fetchErr } = await (supabase
      .from("asistencias") as any)
      .select("id, estudiante_id, asignatura, asignatura_id, fecha, hora, created_at")
      .eq("curso_id", selectedCourseId)
      .eq("fecha", selectedDate);

    if (fetchErr) throw fetchErr;

    const bestExistingMap = pickBestAttendanceByStudent(
      existingRows || [],
      activeSubject,
      selectedSubjectId
    );
    const existingIdByStudent = new Map<string, string>();
    bestExistingMap.forEach((row, sid) => {
      existingIdByStudent.set(sid, String(row.id));
    });

    const toUpdate: Array<{ id: string; payload: Record<string, any> }> = [];
    const toInsert: Array<Record<string, any>> = [];

    for (const item of items) {
      const normalizedEstado = String(item.estado || "PRESENTE")
        .trim()
        .toUpperCase() as EstadoAsistencia;
      const existingId =
        item.asistencia_id || existingIdByStudent.get(item.estudiante_id);

      const payload = {
        estudiante_id: item.estudiante_id,
        curso_id: item.curso_id,
        asignatura: activeSubject,
        fecha: item.fecha,
        hora: item.hora,
        estado: normalizedEstado,
        metodo: item.metodo,
        dispositivo_origen: item.dispositivo_origen,
      };

      if (existingId) {
        toUpdate.push({ id: existingId, payload });
      } else {
        toInsert.push(payload);
      }
    }

    const savedRows: any[] = [];

    for (const upd of toUpdate) {
      let { data: updatedRow, error: updErr } = await (supabase.from("asistencias") as any)
        .update(upd.payload)
        .eq("id", upd.id)
        .select("*")
        .single();
      if (updErr && /asignatura/i.test(updErr.message || "")) {
        const { asignatura: _omit, ...withoutSubj } = upd.payload;
        const retry = await (supabase.from("asistencias") as any)
          .update(withoutSubj)
          .eq("id", upd.id)
          .select("*")
          .single();
        updatedRow = retry.data;
        updErr = retry.error;
      }
      if (updErr) throw updErr;
      if (updatedRow) savedRows.push(updatedRow);
    }

    if (toInsert.length > 0) {
      let { data: insertedRows, error: insErr } = await (supabase.from("asistencias") as any)
        .insert(toInsert)
        .select("*");
      if (insErr && /asignatura/i.test(insErr.message || "")) {
        const cleanInserts = toInsert.map(({ asignatura: _omit, ...rest }) => rest);
        const retry = await (supabase.from("asistencias") as any)
          .insert(cleanInserts)
          .select("*");
        insertedRows = retry.data;
        insErr = retry.error;
      }
      if (insErr) throw insErr;
      if (Array.isArray(insertedRows)) savedRows.push(...insertedRows);
    }

    return {
      savedRows,
      updatedCount: toUpdate.length,
      insertedCount: toInsert.length,
    };
  };

  const handleUpdateStudentStatus = async (
    studentId: string,
    nuevoEstado: EstadoAsistencia
  ) => {
    const normalizedEstado = String(nuevoEstado).trim().toUpperCase() as EstadoAsistencia;
    const currentTime = new Date().toTimeString().slice(0, 8);
    const targetStudent = studentsState.find((s) => s.id === studentId);
    if (!targetStudent || !selectedCourseId) return;

    const hadExisting = Boolean(targetStudent.asistencia_id);

    setStudentsState((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              estado: normalizedEstado,
              metodo: "MANUAL",
              hora: currentTime,
              dispositivo: "Web Administrativa",
            }
          : s
      )
    );

    try {
      const { savedRows, updatedCount } = await persistAttendanceRecords([
        {
          asistencia_id: targetStudent.asistencia_id,
          estudiante_id: studentId,
          curso_id: selectedCourseId,
          fecha: selectedDate,
          hora: currentTime,
          estado: normalizedEstado,
          metodo: "MANUAL",
          dispositivo_origen: "Web Administrativa",
        },
      ]);

      const savedRow = savedRows[0];
      if (savedRow) {
        setStudentsState((prev) =>
          prev.map((s) =>
            s.id === studentId
              ? {
                  ...s,
                  asistencia_id: savedRow.id,
                  estado: String(savedRow.estado).trim().toUpperCase() as EstadoAsistencia,
                  metodo: (savedRow.metodo || "MANUAL") as MetodoAsistencia,
                  hora: savedRow.hora ? String(savedRow.hora).slice(0, 8) : currentTime,
                  dispositivo: savedRow.dispositivo_origen || "Web Administrativa",
                }
              : s
          )
        );
      }

      const labelMap: Record<string, string> = {
        PRESENTE: "Presente (P)",
        ATRASO: "Atraso (A)",
        FALTA: "Falta (F)",
        FALTA_INJUSTIFICADA: "Falta Injustificada (FI)",
        FALTA_JUSTIFICADA: "Falta Justificada (FJ)",
      };
      const estadoLabel = labelMap[normalizedEstado] || normalizedEstado;
      const actionVerb = hadExisting || updatedCount > 0 ? "actualizada" : "registrada";
      triggerToast(
        `Asistencia de ${targetStudent.apellidos.split(" ")[0]} ${actionVerb} como ${estadoLabel}`
      );
    } catch (err: any) {
      console.error("Error al registrar asistencia:", err);
      triggerToast(
        translateSupabaseError(err, "Error al guardar en base de datos.")
      );
      fetchAttendanceData(selectedCourseId, selectedDate);
    }
  };

  const handleMarkAllPresent = async () => {
    if (studentsState.length === 0 || !selectedCourseId) return;
    setIsSaving(true);
    const currentTime = new Date().toTimeString().slice(0, 8);

    try {
      const records = studentsState.map((st) => ({
        asistencia_id: st.asistencia_id,
        estudiante_id: st.id,
        curso_id: selectedCourseId,
        fecha: selectedDate,
        hora: currentTime,
        estado: "PRESENTE" as EstadoAsistencia,
        metodo: "MANUAL" as MetodoAsistencia,
        dispositivo_origen: "Web Docente",
      }));

      const { updatedCount, insertedCount } = await persistAttendanceRecords(records);
      triggerToast(
        `Todos marcados como Presentes (${insertedCount} nuevos, ${updatedCount} actualizados)`
      );
      await fetchAttendanceData(selectedCourseId, selectedDate);
    } catch (err: any) {
      console.error("Error en asistencia masiva:", err);
      triggerToast(
        translateSupabaseError(err, "Error al marcar asistencia masiva.")
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveDailyAttendance = async () => {
    if (studentsState.length === 0 || !selectedCourseId) return;
    setIsSaving(true);
    const currentTime = new Date().toTimeString().slice(0, 8);
    try {
      const markedRows = studentsState.filter((st) => Boolean(st.asistencia_id));
      const targetRows = markedRows.length > 0 ? markedRows : studentsState;
      const records = targetRows.map((st) => ({
        asistencia_id: st.asistencia_id,
        estudiante_id: st.id,
        curso_id: selectedCourseId,
        fecha: selectedDate,
        hora: st.hora || currentTime,
        estado: (st.asistencia_id
          ? String(st.estado).trim().toUpperCase()
          : "PRESENTE") as EstadoAsistencia,
        metodo: (st.metodo || "MANUAL") as MetodoAsistencia,
        dispositivo_origen: st.dispositivo === "—" ? "Web Docente" : st.dispositivo,
      }));
      const { updatedCount, insertedCount } = await persistAttendanceRecords(records);
      triggerToast(
        updatedCount > 0
          ? `Asistencia actualizada (${updatedCount} actualizado(s), ${insertedCount} nuevo(s))`
          : `Asistencia guardada (${selectedDate}): ${insertedCount} estudiante(s)`
      );
      setEditMode(false);
      await fetchAttendanceData(selectedCourseId, selectedDate);
    } catch (err: any) {
      triggerToast(
        translateSupabaseError(err, "Error al guardar la asistencia diaria.")
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownloadMonthlyReport = async () => {
    if (!selectedCourseId || studentsState.length === 0) return;
    setExportingMonthly(true);
    try {
      const monthStr = String(reportMonth + 1).padStart(2, "0");
      const lastDay = new Date(reportYear, reportMonth + 1, 0).getDate();
      const fromDate = `${reportYear}-${monthStr}-01`;
      const toDate = `${reportYear}-${monthStr}-${String(lastDay).padStart(2, "0")}`;

      let { data: monthRecords, error } = await (supabase
        .from("asistencias") as any)
        .select("estudiante_id, fecha, estado, asignatura, asignatura_id")
        .eq("curso_id", selectedCourseId)
        .gte("fecha", fromDate)
        .lte("fecha", toDate);

      if (error && /asignatura/i.test(error.message || "")) {
        const fallback = await supabase
          .from("asistencias")
          .select("estudiante_id, fecha, estado")
          .eq("curso_id", selectedCourseId)
          .gte("fecha", fromDate)
          .lte("fecha", toDate);
        monthRecords = fallback.data;
        error = fallback.error;
      }

      if (error) throw error;

      const normSelSubj = String(selectedSubject || "GENERAL").trim().toUpperCase();
      monthRecords = (monthRecords || []).filter((r: any) => {
        if (selectedSubjectId && r.asignatura_id === selectedSubjectId) return true;
        if (r.asignatura_id == null) return true;
        const rSubj = String(r.asignatura || "").trim().toUpperCase();
        return !rSubj || rSubj === "GENERAL" || rSubj === normSelSubj;
      });

      const courseObj = courses.find((c) => c.id === selectedCourseId);
      const res = await fetch("/api/export/asistencia", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cursoNombre: courseObj?.nombre || "Curso",
          asignaturaNombre: selectedSubject || "GENERAL",
          docenteNombre,
          year: reportYear,
          month: reportMonth,
          students: studentsState.map((s) => ({
            id: s.id,
            nombre: `${s.apellidos} ${s.nombres}`.trim(),
          })),
          records: monthRecords || [],
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.error || "Error al generar el reporte mensual.");
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Asistencia_${MESES_REPORTE[reportMonth]}_${reportYear}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      triggerToast("Reporte mensual descargado en formato oficial");
    } catch (err: any) {
      triggerToast(
        translateSupabaseError(err, "Error al generar el reporte mensual.")
      );
    } finally {
      setExportingMonthly(false);
    }
  };

  // Métricas
  const total = studentsState.length;
  const recordedCount = studentsState.filter((s) => Boolean(s.asistencia_id)).length;
  const presentes = studentsState.filter((s) => s.asistencia_id && s.estado === "PRESENTE").length;
  const atrasos = studentsState.filter((s) => s.asistencia_id && s.estado === "ATRASO").length;
  const ausentes = studentsState.filter(
    (s) =>
      s.asistencia_id &&
      (s.estado === "FALTA" ||
        s.estado === "FALTA_INJUSTIFICADA" ||
        s.estado === "FALTA_JUSTIFICADA" ||
        s.estado === "AUSENTE")
  ).length;
  const qrCount = studentsState.filter(
    (s) => s.asistencia_id && s.metodo === "QR" && s.estado === "PRESENTE"
  ).length;
  const tasaAsistencia = recordedCount > 0 ? Math.round(((presentes + atrasos) / total) * 100) : 0;

  return (
    <div className="space-y-8 animate-fadeIn pb-12">
      <div className="hidden print:block mb-4">
        <EncabezadoOficialPrint />
      </div>
      {/* Toast de Alerta */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 p-4 rounded-2xl bg-slate-900 text-white shadow-2xl flex items-center gap-3 border border-slate-700 animate-slide-up text-xs font-semibold">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Cabecera y Navegación */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 mb-1">
            <Link
              href="/dashboard/teacher"
              className="hover:text-blue-700 flex items-center gap-1 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Panel Docente</span>
            </Link>
            <span>/</span>
            <span className="text-blue-800 font-bold">Asistencia Híbrida Realtime</span>
          </div>

          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#103B8C] text-white flex items-center justify-center shadow-sm">
              <School className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-black text-slate-900 tracking-tight">
                  Monitor de Asistencia en Tiempo Real
                </h1>
                {realtimeActive ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-bold">
                    <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
                    <span>Realtime Conectado</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">
                    <Wifi className="w-3 h-3 text-slate-400" />
                    <span>Conectando...</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 font-medium capitalize mt-0.5">
                Unidad Educativa &quot;Pichincha&quot; • {activeDateFormatted}
              </p>
            </div>
          </div>
        </div>

        {/* Acciones Rápidas */}
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <select
            aria-label="Seleccionar mes de reporte"
            value={reportMonth}
            onChange={(e) => setReportMonth(Number(e.target.value))}
            className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
          >
            {MESES_REPORTE.map((mName, idx) => (
              <option key={mName} value={idx}>
                {mName} {reportYear}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleDownloadMonthlyReport}
            disabled={exportingMonthly || total === 0}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#15803D] hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{exportingMonthly ? "Generando..." : "Imprimir / Descargar Reporte Mensual"}</span>
          </button>

          <button
            type="button"
            onClick={handleSaveDailyAttendance}
            disabled={isSaving || total === 0}
            className="min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm"
          >
            <Save className="w-4 h-4" />
            <span>Guardar Asistencia Diaria</span>
          </button>

          <button
            onClick={handleMarkAllPresent}
            disabled={isSaving || total === 0}
            className="min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-50 text-slate-800 text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm"
          >
            <UserCheck className="w-4 h-4" />
            <span>Marcar Todos Presentes</span>
          </button>

          <button
            onClick={() => fetchAttendanceData(selectedCourseId, selectedDate)}
            className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center p-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 transition-colors"
            title="Refrescar nómina"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Selector de Curso y Banner de Sincronizacion Movil */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-start gap-3">
            <Filter className="w-4 h-4 text-blue-700 shrink-0 mt-1" />
            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                Grado / Curso Asignado:
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {courses.map((c) => {
                  const isActive = c.id === selectedCourseId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleSelectCourse(c.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                        isActive
                          ? "bg-[#103B8C] text-white border-[#103B8C] shadow-xs"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {c.nombre}
                    </button>
                  );
                })}
                {courses.length === 0 && (
                  <span className="text-xs text-slate-400 font-semibold">
                    Sin cursos asignados
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <BookOpen className="w-4 h-4 text-blue-700 shrink-0 mt-1" />
            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                Asignatura / Materia:
              </label>
              <select
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(e.target.value)}
                className="text-xs font-bold px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-600 text-slate-800 min-w-[210px]"
              >
                {availableSubjects.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj === "GENERAL" ? "GENERAL (Jornada completa)" : subj}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 p-3 rounded-xl bg-blue-50/80 border border-blue-200 text-xs">
          <Smartphone className="w-5 h-5 text-blue-700 shrink-0" />
          <div>
            <span className="font-bold text-blue-950 block">
              Sincronización Bidireccional con App Android
            </span>
            <span className="text-[11px] text-blue-700">
              Escaneos desde <code className="font-mono font-bold">com.jcumbajin.sgapichincha</code> se reflejan al instante.
            </span>
          </div>
        </div>
      </div>

      {/* Tarjetas de Métricas de Asistencia Diaria */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
        <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Matriculados
          </span>
          <span className="text-2xl font-black text-slate-900 mt-1 block">{total}</span>
          <span className="text-[10px] text-slate-400">Total en curso</span>
        </div>

        <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm">
          <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider block">
            Presentes
          </span>
          <span className="text-2xl font-black text-emerald-700 mt-1 block">{presentes}</span>
          <span className="text-[10px] text-emerald-600 font-semibold">{tasaAsistencia}% asistencia</span>
        </div>

        <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm">
          <span className="text-[10px] font-bold text-amber-600 uppercase tracking-wider block">
            Atrasos
          </span>
          <span className="text-2xl font-black text-amber-600 mt-1 block">{atrasos}</span>
          <span className="text-[10px] text-slate-400">Llegadas tarde</span>
        </div>

        <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm">
          <span className="text-[10px] font-bold text-rose-600 uppercase tracking-wider block">
            Ausentes
          </span>
          <span className="text-2xl font-black text-rose-700 mt-1 block">{ausentes}</span>
          <span className="text-[10px] text-rose-500 font-semibold">Pendientes</span>
        </div>

        <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm col-span-2 md:col-span-1">
          <span className="text-[10px] font-bold text-blue-600 uppercase tracking-wider block">
            Escaneos QR
          </span>
          <span className="text-2xl font-black text-blue-800 mt-1 block">{qrCount}</span>
          <span className="text-[10px] text-blue-600 font-semibold">App Móvil</span>
        </div>
      </div>

      {/* Proyector de Código QR Dinámico en Pantalla de Aula */}
      <div className="p-6 rounded-2xl bg-gradient-to-r from-blue-900 via-blue-800 to-indigo-950 text-white shadow-lg flex flex-col md:flex-row items-center justify-between gap-6">
        <div className="space-y-2 text-center md:text-left">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-blue-200 text-xs font-bold">
            <Radio className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
            <span>Proyector de Aula • Código de Sesión Dinámico</span>
          </div>
          <h2 className="text-lg font-black tracking-tight text-white">
            Generar Código QR de Aula para Proyección
          </h2>
          <p className="text-xs text-blue-200/90 max-w-xl">
            Proyecta este código en la pantalla del aula para que los estudiantes o el inspector escaneen con la app móvil y registren su ingreso con validez temporal.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={generateQRCode}
            className="px-4 py-2.5 bg-amber-400 hover:bg-amber-500 text-slate-900 font-bold text-xs rounded-xl transition-all shadow-sm flex items-center gap-2"
          >
            <QrCode className="w-4 h-4 text-slate-900" />
            <span>{qrActive ? "Regenerar Código" : "Proyectar QR de Aula"}</span>
          </button>
        </div>
      </div>

      {/* Modal / Despliegue de Código QR Activo */}
      {qrActive && (
        <div className="p-6 bg-white rounded-2xl border-2 border-blue-600 shadow-xl flex flex-col items-center text-center animate-fade-in max-w-md mx-auto">
          <span className="text-[11px] font-bold text-blue-800 uppercase tracking-wider">
            Código QR Institucional Dinámico
          </span>
          <div className="p-3 bg-white rounded-xl shadow-md border my-3">
            {qrDataUrl && <img src={qrDataUrl} alt="QR Sesion" className="w-56 h-56 object-contain" />}
          </div>
          <div className="text-xs font-mono font-bold text-slate-700 mb-1">
            Sesión: {sessionToken}
          </div>
          <div className="flex items-center gap-1.5 text-xs font-bold text-amber-600">
            <Clock className="w-4 h-4" />
            <span>Expira en {timeLeft} segundos</span>
          </div>
        </div>
      )}

      {/* Tabla de Asistencia en Vivo */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-sm font-bold text-slate-900">
              Nómina Diaria de Asistencia
            </h3>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
              {studentsState.length} alumnos
            </span>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 font-semibold bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1">
              <Calendar className="w-3.5 h-3.5 text-[#103B8C]" />
              <span>Fecha activa:</span>
              <input
                type="date"
                aria-label="Seleccionar fecha de asistencia"
                value={selectedDate}
                max={todayIso}
                onChange={(e) => setSelectedDate(e.target.value || todayIso)}
                className="bg-transparent text-xs font-bold text-slate-900 focus:outline-none cursor-pointer"
              />
            </label>
            {selectedDate !== todayIso && (
              <button
                type="button"
                onClick={() => setSelectedDate(todayIso)}
                className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition-colors"
              >
                Editando fecha anterior • Volver a hoy
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEditMode((prev) => !prev)}
              disabled={total === 0}
              className={`min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold shadow-sm transition-colors disabled:opacity-50 ${
                editMode
                  ? "bg-amber-500 hover:bg-amber-600 text-white border-amber-600"
                  : "bg-white hover:bg-amber-50 text-amber-800 border-amber-300"
              }`}
            >
              <Edit3 className="w-4 h-4" />
              <span>{editMode ? "Salir de Edición" : "Editar Lista"}</span>
            </button>

            <button
              type="button"
              onClick={handleSaveDailyAttendance}
              disabled={isSaving || total === 0}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>Guardar Asistencia Diaria</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadMonthlyReport}
              disabled={exportingMonthly || total === 0}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>{exportingMonthly ? "Generando..." : "Reporte Mensual (Excel)"}</span>
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-12 text-center text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin mx-auto text-blue-700 mb-2" />
            <p className="text-xs">Sincronizando nómina desde Supabase...</p>
          </div>
        ) : studentsState.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <Users className="w-10 h-10 mx-auto text-slate-300 mb-2" />
            <p className="text-xs font-bold text-slate-700">No hay estudiantes en este curso</p>
          </div>
        ) : (
          <>
            {editMode && (
              <div className="px-6 py-3 bg-amber-50 border-b border-amber-200 text-xs font-bold text-amber-900 flex items-center justify-between gap-2">
                <span>
                  Modo edición activo: selecciona el nuevo estado del estudiante (P, A, F, FI, FJ) y guarda los cambios.
                </span>
                <button
                  type="button"
                  onClick={handleSaveDailyAttendance}
                  disabled={isSaving}
                  className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold shrink-0"
                >
                  {isSaving ? "Guardando..." : "Guardar Cambios"}
                </button>
              </div>
            )}
            {recordedCount === 0 && (
              <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                Sin registros de asistencia para esta fecha. Escanea un QR o marca la asistencia manual para comenzar.
              </div>
            )}
            <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 font-bold uppercase text-[10px] tracking-wider">
                  <th className="py-3 px-4">#</th>
                  <th className="py-3 px-4">Estudiante</th>
                  <th className="py-3 px-4">Cédula</th>
                  <th className="py-3 px-4">Código QR (Android)</th>
                  <th className="py-3 px-4">Asignatura</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-4">Método</th>
                  <th className="py-3 px-4">Hora</th>
                  <th className="py-3 px-4">Dispositivo</th>
                  <th className="py-3 px-4 text-right">Acción Manual</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                {studentsState.map((st, idx) => (
                  <tr
                    key={st.id}
                    className={`transition-all ${
                      st.recienActualizado
                        ? "bg-emerald-50 ring-2 ring-emerald-400 font-bold"
                        : "hover:bg-slate-50/80"
                    }`}
                  >
                    <td className="py-3 px-4 text-slate-400 font-mono text-[11px]">{idx + 1}</td>
                    <td className="py-3 px-4 font-bold text-slate-900 uppercase">
                      {st.apellidos} {st.nombres}
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-800">{st.cedula}</td>
                    <td className="py-3 px-4 font-mono text-[10px] text-blue-800 font-bold">
                      {st.codigo_qr}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-block px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 text-[10px] font-bold">
                        {st.asignatura || selectedSubject}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {!st.asistencia_id ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold uppercase bg-slate-100 text-slate-500">
                          Sin registro
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-black uppercase ${
                            st.estado === "PRESENTE"
                              ? "bg-emerald-100 text-emerald-800"
                              : st.estado === "ATRASO"
                              ? "bg-amber-100 text-amber-800"
                              : st.estado === "FALTA_JUSTIFICADA" || st.estado === "JUSTIFICADO"
                              ? "bg-blue-100 text-blue-800"
                              : st.estado === "FALTA_INJUSTIFICADA"
                              ? "bg-red-100 text-red-900"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              st.estado === "PRESENTE"
                                ? "bg-emerald-600"
                                : st.estado === "ATRASO"
                                ? "bg-amber-600"
                                : st.estado === "FALTA_JUSTIFICADA" || st.estado === "JUSTIFICADO"
                                ? "bg-blue-600"
                                : st.estado === "FALTA_INJUSTIFICADA"
                                ? "bg-red-700"
                                : "bg-rose-600"
                            }`}
                          />
                          {st.estado === "PRESENTE"
                            ? "PRESENTE (P)"
                            : st.estado === "ATRASO"
                            ? "ATRASO (A)"
                            : st.estado === "FALTA" || st.estado === "AUSENTE"
                            ? "FALTA (F)"
                            : st.estado === "FALTA_INJUSTIFICADA"
                            ? "FALTA INJUSTIFICADA (FI)"
                            : st.estado === "FALTA_JUSTIFICADA" || st.estado === "JUSTIFICADO"
                            ? "FALTA JUSTIFICADA (FJ)"
                            : st.estado}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className="text-[10px] font-semibold text-slate-600">
                        {!st.asistencia_id ? (
                          "—"
                        ) : st.metodo === "QR" ? (
                          <span className="text-blue-700 font-bold flex items-center gap-1">
                            <QrCode className="w-3 h-3" /> QR Móvil
                          </span>
                        ) : (
                          "Manual"
                        )}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                      {st.hora || "—"}
                    </td>
                    <td className="py-3 px-4 text-[10px] text-slate-500 font-medium">
                      {st.dispositivo}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex flex-nowrap items-center justify-end gap-1">
                        {[
                          { code: "PRESENTE" as EstadoAsistencia, short: "P", label: "Asistencia (P)", activeCls: "bg-emerald-700 text-white", hoverCls: "hover:bg-emerald-100 hover:text-emerald-800" },
                          { code: "ATRASO" as EstadoAsistencia, short: "A", label: "Atraso (A)", activeCls: "bg-amber-600 text-white", hoverCls: "hover:bg-amber-100 hover:text-amber-800" },
                          { code: "FALTA" as EstadoAsistencia, short: "F", label: "Falta (F)", activeCls: "bg-rose-700 text-white", hoverCls: "hover:bg-rose-100 hover:text-rose-800" },
                          { code: "FALTA_INJUSTIFICADA" as EstadoAsistencia, short: "FI", label: "Falta Injustificada (FI)", activeCls: "bg-red-800 text-white", hoverCls: "hover:bg-red-100 hover:text-red-900" },
                          { code: "FALTA_JUSTIFICADA" as EstadoAsistencia, short: "FJ", label: "Falta Justificada (FJ)", activeCls: "bg-blue-700 text-white", hoverCls: "hover:bg-blue-100 hover:text-blue-800" },
                        ].map((opt) => (
                          <button
                            key={opt.code}
                            type="button"
                            title={opt.label}
                            onClick={() => handleUpdateStudentStatus(st.id, opt.code)}
                            className={`min-h-[34px] min-w-[28px] sm:min-h-0 px-2 py-1 rounded text-[10px] font-bold transition-colors shrink-0 ${
                              st.asistencia_id && st.estado === opt.code
                                ? opt.activeCls
                                : `bg-slate-100 text-slate-700 ${opt.hoverCls}`
                            }`}
                          >
                            {opt.short}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      <div className="print:hidden sticky bottom-0 z-20 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl px-5 py-3 shadow-[0_-4px_18px_rgba(15,23,42,0.08)] flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="text-xs text-slate-600 font-medium flex flex-wrap items-center gap-2">
          <span className="font-black text-slate-900">Fecha activa: {selectedDate}</span>
          <span>•</span>
          <span className="font-bold text-[#15803D]">
            {recordedCount} / {total} registrados
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
          <button
            type="button"
            onClick={handleDownloadMonthlyReport}
            disabled={exportingMonthly || total === 0}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-bold transition-all flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#15803D]" />
            <span>Reporte Mensual (Excel)</span>
          </button>
          <button
            type="button"
            onClick={handleSaveDailyAttendance}
            disabled={isSaving || total === 0}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-colors flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? "Guardando..." : "Guardar Asistencia Diaria"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
