"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { getUserCourseScope } from "@/lib/roleScope";
import {
  PerfilUsuario,
  Curso,
  Asignatura,
  Estudiante,
  CalendarioEvento,
  TipoAudienciaEvento,
} from "@/types/database.types";
import {
  CALENDAR_MONTHS,
  CALENDAR_WEEKDAYS,
  buildEventDescriptionWithImage,
  buildMonthGrid,
  formatEventDateLabel,
  formatEventTimeLabel,
  from24HourTime,
  getTodayLocalIso,
  isCalendarManagerRole,
  parseEventDescription,
  sortCalendarEvents,
  to24HourTime,
} from "@/lib/calendarUtils";
import { StudentIdCardModal } from "@/components/dashboard/StudentIdCard";
import {
  SeasonalThemeKey,
  SeasonalThemeMode,
  resolveAutomaticEcuadorTheme,
} from "@/components/SeasonalThemeOverlay";
import {
  Settings,
  Users,
  Calendar,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Save,
  RotateCcw,
  School,
  BookOpen,
  Plus,
  Search,
  Filter,
  Clock,
  Check,
  X,
  Layers,
  GraduationCap,
  Info,
  Loader2,
  Phone,
  Mail,
  Edit2,
  Trash2,
  ExternalLink,
  MessageSquare,
  Video,
  KeyRound,
  UserPlus,
  Sparkles,
  RefreshCw,
  FolderOpen,
  QrCode,
  ShieldAlert,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Globe,
  Copy,
  History,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Upload,
} from "lucide-react";

export default function AdminSettingsPage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState<boolean>(false);
  const [userRole, setUserRole] = useState<string>("docente");
  const [currentProfileId, setCurrentProfileId] = useState<string>("");
  const [activeTab, setActiveTab] = useState<
    "docentes" | "estudiantes" | "dece" | "cursos" | "asignaturas" | "evaluacion" | "auditoria" | "papelera"
  >("docentes");

  // Datos principales
  const [teachers, setTeachers] = useState<PerfilUsuario[]>([]);
  const [courses, setCourses] = useState<Curso[]>([]);
  const [subjects, setSubjects] = useState<Asignatura[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [students, setStudents] = useState<Estudiante[]>([]);
  const [deceAlerts, setDeceAlerts] = useState<any[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarioEvento[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditLoading, setAuditLoading] = useState<boolean>(false);
  const [auditTableFilter, setAuditTableFilter] = useState<string>("ALL");
  const [auditActionFilter, setAuditActionFilter] = useState<string>("ALL");
  const [themeMode, setThemeMode] = useState<SeasonalThemeMode>("automatico");
  const [themeSelected, setThemeSelected] = useState<SeasonalThemeKey>("ninguno");
  const [savingTheme, setSavingTheme] = useState<boolean>(false);
  const [auditTeacherFilter, setAuditTeacherFilter] = useState<string>("ALL");
  const [trashItems, setTrashItems] = useState<
    { id: string; tabla: string; titulo: string; detalle: string; eliminado_en: string }[]
  >([]);
  const [trashLoading, setTrashLoading] = useState<boolean>(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  // Calendario Institucional por mes
  const initialNow = new Date();
  const [calendarYear, setCalendarYear] = useState<number>(initialNow.getFullYear());
  const [calendarMonth, setCalendarMonth] = useState<number>(initialNow.getMonth());
  const [selectedCalendarDay, setSelectedCalendarDay] = useState<string | null>(null);
  const [showEventModal, setShowEventModal] = useState<boolean>(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [eventTitle, setEventTitle] = useState<string>("");
  const [eventDate, setEventDate] = useState<string>(getTodayLocalIso());
  const [eventHour12, setEventHour12] = useState<string>("");
  const [eventMinute, setEventMinute] = useState<string>("00");
  const [eventPeriod, setEventPeriod] = useState<"AM" | "PM">("AM");
  const [eventDescription, setEventDescription] = useState<string>("");
  const [eventImageFile, setEventImageFile] = useState<File | null>(null);
  const [eventImagePreview, setEventImagePreview] = useState<string | null>(null);
  const [eventExistingImageUrl, setEventExistingImageUrl] = useState<string | null>(null);
  const [eventAudience, setEventAudience] = useState<TipoAudienciaEvento>("todos");
  const [eventRecipientIds, setEventRecipientIds] = useState<string[]>([]);
  const [eventTeacherSearch, setEventTeacherSearch] = useState<string>("");
  const [savingEvent, setSavingEvent] = useState<boolean>(false);
  const [eventFormError, setEventFormError] = useState<string | null>(null);

  // Generación de cuentas de estudiantes
  const [generatingStudentAccounts, setGeneratingStudentAccounts] = useState<boolean>(false);
  const [resettingStudentId, setResettingStudentId] = useState<string | null>(null);
  const [studentAccountsSummary, setStudentAccountsSummary] = useState<{
    createdCount: number;
    linkedCount: number;
    alreadyActiveCount: number;
    skippedCount: number;
  } | null>(null);

  // Modales
  const [showTeacherModal, setShowTeacherModal] = useState<boolean>(false);
  const [editingTeacher, setEditingTeacher] = useState<PerfilUsuario | null>(null);
  const [teacherPassword, setTeacherPassword] = useState<string>("");
  const [showTeacherPassword, setShowTeacherPassword] = useState<boolean>(false);
  const [savingTeacher, setSavingTeacher] = useState<boolean>(false);

  const [driveModalTeacher, setDriveModalTeacher] = useState<PerfilUsuario | null>(null);
  const [driveUrlDraft, setDriveUrlDraft] = useState<string>("");
  const [savingDrive, setSavingDrive] = useState<boolean>(false);

  const [activeStudentForCard, setActiveStudentForCard] = useState<any | null>(null);

  const [showCourseModal, setShowCourseModal] = useState<boolean>(false);
  const [editingCourse, setEditingCourse] = useState<Curso | null>(null);

  const [showSubjectModal, setShowSubjectModal] = useState<boolean>(false);
  const [editingSubject, setEditingSubject] = useState<Asignatura | null>(null);
  const [subjectName, setSubjectName] = useState<string>("");
  const [subjectArea, setSubjectArea] = useState<string>("Tronco Común");
  const [savingSubject, setSavingSubject] = useState<boolean>(false);
  const [subjectFormError, setSubjectFormError] = useState<string | null>(null);

  const [showAssignmentModal, setShowAssignmentModal] = useState<boolean>(false);
  const [activeTeacherForAssign, setActiveTeacherForAssign] = useState<PerfilUsuario | null>(null);

  const [deleteConfirm, setDeleteConfirm] = useState<{ type: "docente" | "curso" | "asignatura" | "evento"; id: string; name: string } | null>(null);

  // Filtros
  const [teacherSearch, setTeacherSearch] = useState<string>("");
  const [studentSearch, setStudentSearch] = useState<string>("");
  const [studentCourseFilter, setStudentCourseFilter] = useState<string>("ALL");
  const [deceStatusFilter, setDeceStatusFilter] = useState<string>("TODOS");
  const [deceRiskFilter, setDeceRiskFilter] = useState<string>("TODOS");
  const [courseSearch, setCourseSearch] = useState<string>("");
  const [subjectSearch, setSubjectSearch] = useState<string>("");

  // Toast
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);

  const showToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchAuditLogs = async () => {
    setAuditLoading(true);
    try {
      const { data, error } = await (supabase as any)
        .from("historial_auditoria")
        .select("*")
        .order("creado_en", { ascending: false })
        .limit(200);

      if (!error && Array.isArray(data)) {
        setAuditLogs(data);
      } else {
        setAuditLogs([]);
      }
    } catch {
      setAuditLogs([]);
    } finally {
      setAuditLoading(false);
    }
  };

  const fetchTrashItems = async () => {
    setTrashLoading(true);
    try {
      const tables = [
        { name: "estudiantes", label: "estudiantes", select: "id, nombres, apellidos, cedula, eliminado_en" },
        { name: "calificaciones", label: "calificaciones", select: "id, trimestre, promedio_trimestral, eliminado_en" },
        { name: "asistencias", label: "asistencias", select: "id, fecha, estado, eliminado_en" },
        { name: "alertas_dece", label: "alertas_dece", select: "id, asunto, tipo_alerta, eliminado_en" },
        { name: "planificaciones", label: "planificaciones", select: "id, titulo, semana_numero, eliminado_en" },
      ];

      const results = await Promise.all(
        tables.map((t) =>
          (supabase.from(t.name) as any)
            .select(t.select)
            .not("eliminado_en", "is", null)
            .order("eliminado_en", { ascending: false })
            .limit(50)
        )
      );

      const collected: { id: string; tabla: string; titulo: string; detalle: string; eliminado_en: string }[] = [];
      results.forEach((res, idx) => {
        if (res.error || !Array.isArray(res.data)) return;
        const tbl = tables[idx].label;
        res.data.forEach((row: any) => {
          let titulo = row.id;
          let detalle = "";
          if (tbl === "estudiantes") {
            titulo = `${row.apellidos || ""} ${row.nombres || ""}`.trim() || row.cedula;
            detalle = `CI: ${row.cedula || "—"}`;
          } else if (tbl === "calificaciones") {
            titulo = `Calificación Trimestre ${row.trimestre || "—"}`;
            detalle = `Promedio: ${row.promedio_trimestral ?? "—"}`;
          } else if (tbl === "asistencias") {
            titulo = `Asistencia ${row.fecha || ""}`;
            detalle = `Estado: ${row.estado || "—"}`;
          } else if (tbl === "alertas_dece") {
            titulo = row.asunto || "Alerta DECE";
            detalle = row.tipo_alerta || "";
          } else if (tbl === "planificaciones") {
            titulo = row.titulo || "Planificación";
            detalle = `Semana ${row.semana_numero || "—"}`;
          }
          collected.push({
            id: row.id,
            tabla: tbl,
            titulo,
            detalle,
            eliminado_en: row.eliminado_en,
          });
        });
      });

      collected.sort((a, b) =>
        String(b.eliminado_en || "").localeCompare(String(a.eliminado_en || ""))
      );
      setTrashItems(collected);
    } catch {
      setTrashItems([]);
    } finally {
      setTrashLoading(false);
    }
  };

  const handleRestoreTrashItem = async (item: { id: string; tabla: string; titulo: string }) => {
    setRestoringId(item.id);
    try {
      const updatePayload: Record<string, any> = {
        eliminado_en: null,
        eliminado_por: null,
      };
      if (item.tabla === "estudiantes") {
        updatePayload.activo = true;
      }
      const { error } = await (supabase.from(item.tabla) as any)
        .update(updatePayload)
        .eq("id", item.id);
      if (error) throw error;
      setTrashItems((prev) => prev.filter((x) => x.id !== item.id));
      showToast(`Registro "${item.titulo}" restaurado correctamente`, "success");
      await fetchData();
    } catch (err: any) {
      showToast("No se pudo restaurar: " + (err?.message || ""), "error");
    } finally {
      setRestoringId(null);
    }
  };

  useEffect(() => {
    if (
      activeTab === "auditoria" &&
      (userRole === "admin" || userRole === "directora")
    ) {
      fetchAuditLogs();
    }
    if (
      activeTab === "papelera" &&
      (userRole === "admin" || userRole === "directora")
    ) {
      fetchTrashItems();
    }
  }, [activeTab, userRole]);

  // Cargar datos desde Supabase
  const fetchData = async () => {
    setLoading(true);
    try {
      const [tRes, cRes, sRes, dacRes, stRes, deceRes, calRes] = await Promise.all([
        supabase.from("perfiles_usuarios").select("*").order("nombres_completos"),
        supabase.from("cursos").select("*, tutor:perfiles_usuarios(id, nombres_completos)").order("orden"),
        supabase.from("asignaturas").select("*").order("nombre"),
        supabase.from("docente_asignatura_curso").select("*, docente:perfiles_usuarios(nombres_completos, correo), asignatura:asignaturas(nombre), curso:cursos(nombre)"),
        supabase.from("estudiantes").select("*, curso:cursos(id, nombre), tutor:perfiles_usuarios(id, nombres_completos)").eq("activo", true).order("apellidos"),
        (supabase as any).from("alertas_dece").select("*, estudiante:estudiantes(nombres, apellidos, cedula), curso:cursos(nombre)").order("created_at", { ascending: false }),
        (supabase.from("calendario_eventos") as any).select("*").order("fecha", { ascending: true }).order("hora_inicio", { ascending: true }),
      ]);

      if (tRes.data) setTeachers(tRes.data as unknown as PerfilUsuario[]);
      if (cRes.data) setCourses(cRes.data as unknown as Curso[]);
      if (sRes.data) setSubjects(sRes.data as unknown as Asignatura[]);
      if (dacRes.data) setAssignments(dacRes.data as any[]);
      if (stRes.data) {
        setStudents(
          (stRes.data as any[]).filter((r) => !r.eliminado_en) as unknown as Estudiante[]
        );
      }
      if (!deceRes.error && deceRes.data) {
        setDeceAlerts((deceRes.data as any[]).filter((r) => !r.eliminado_en));
      }
      if (!calRes.error && calRes.data) {
        setCalendarEvents(sortCalendarEvents(calRes.data as CalendarioEvento[]));
      }

      const { data: themeData } = await (supabase as any)
        .from("configuracion_temas")
        .select("modo, tema_activo")
        .eq("id", 1)
        .maybeSingle();

      if (themeData) {
        setThemeMode(
          String(themeData.modo || "automatico").toLowerCase() === "manual"
            ? "manual"
            : "automatico"
        );
        setThemeSelected(
          (String(themeData.tema_activo || "ninguno").toLowerCase() as SeasonalThemeKey) ||
            "ninguno"
        );
      }
    } catch (err: any) {
      console.error("Error al cargar datos de administracion:", err);
      showToast("Error de conexion al cargar datos", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveThemeConfig = async (
    nextMode: SeasonalThemeMode,
    nextTheme: SeasonalThemeKey
  ) => {
    setThemeMode(nextMode);
    setThemeSelected(nextTheme);
    setSavingTheme(true);
    try {
      const { error } = await (supabase as any)
        .from("configuracion_temas")
        .upsert(
          [
            {
              id: 1,
              modo: nextMode,
              tema_activo: nextTheme,
              actualizado_en: new Date().toISOString(),
            },
          ],
          { onConflict: "id" }
        );
      if (error) throw error;
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("seasonal-theme-updated"));
      }
      showToast("Tema estacional actualizado correctamente.", "success");
    } catch (err: any) {
      showToast(
        err?.message || "No se pudo guardar el tema estacional.",
        "error"
      );
    } finally {
      setSavingTheme(false);
    }
  };

  useEffect(() => {
    async function verifyAndLoad() {
      const scope = await getUserCourseScope();
      if (!scope.isAdmin) {
        router.replace(
          scope.rol === "estudiante" || scope.rol === "familia"
            ? "/dashboard/student"
            : "/dashboard/teacher"
        );
        return;
      }
      setUserRole(scope.rol);
      setCurrentProfileId(scope.profileId);

      if (typeof window !== "undefined") {
        const tabParam = new URLSearchParams(window.location.search).get("tab");
        if (
          tabParam === "docentes" ||
          tabParam === "estudiantes" ||
          tabParam === "dece" ||
          tabParam === "cursos" ||
          tabParam === "asignaturas" ||
          tabParam === "evaluacion"
        ) {
          setActiveTab(tabParam);
        }
      }

      setAuthorized(true);
      fetchData();
    }
    verifyAndLoad();
  }, [router]);

  const handleSaveDriveUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!driveModalTeacher) return;
    const clean = driveUrlDraft.trim();
    if (clean && !/^https?:\/\//i.test(clean)) {
      showToast("Ingresa una URL válida que comience con http:// o https://", "error");
      return;
    }
    setSavingDrive(true);
    try {
      const { error } = await (supabase.from("perfiles_usuarios") as any)
        .update({ carpeta_drive_url: clean || null, updated_at: new Date().toISOString() })
        .eq("id", driveModalTeacher.id);
      if (error) throw error;
      showToast("Carpeta de Google Drive actualizada", "success");
      setDriveModalTeacher(null);
      await fetchData();
    } catch (err: any) {
      showToast("Error al guardar carpeta Drive: " + (err?.message || ""), "error");
    } finally {
      setSavingDrive(false);
    }
  };

  const handleUpdateDeceStatus = async (alertId: string, newStatus: "EN_SEGUIMIENTO" | "RESUELTA") => {
    try {
      const { error } = await (supabase as any)
        .from("alertas_dece")
        .update({ estado: newStatus })
        .eq("id", alertId);
      if (error) throw error;
      setDeceAlerts((prev) =>
        prev.map((a) => (a.id === alertId ? { ...a, estado: newStatus } : a))
      );
      showToast(`Alerta DECE actualizada a ${newStatus}`, "success");
    } catch (err: any) {
      showToast("Error al actualizar alerta: " + (err?.message || ""), "error");
    }
  };

  // --------------------------------------------------------------------------
  // DOCENTES: GUARDAR / CREAR / EDITAR
  // --------------------------------------------------------------------------
  const handleSaveTeacher = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (savingTeacher) return;

    const formData = new FormData(e.currentTarget);
    const cedula = String(formData.get("cedula") || "").trim();
    const nombres_completos = String(formData.get("nombres_completos") || "").trim();
    const correo = String(formData.get("correo") || "").trim().toLowerCase();
    const telefono = String(formData.get("telefono") || "").trim() || null;
    const cargo = String(formData.get("cargo") || "Docente Titular").trim();
    const titulo_academico = String(formData.get("titulo_academico") || "").trim() || null;
    const rol = String(formData.get("rol") || "docente") as "admin" | "docente";
    const cleanPassword = teacherPassword.trim();

    if (!nombres_completos || !correo) {
      showToast("Nombres completos y correo son requeridos", "error");
      return;
    }

    if (!editingTeacher && cleanPassword.length < 6) {
      showToast("Ingresa una contraseña inicial de al menos 6 caracteres", "error");
      return;
    }

    if (editingTeacher && cleanPassword && cleanPassword.length < 6) {
      showToast("La nueva contraseña debe tener al menos 6 caracteres", "error");
      return;
    }

    setSavingTeacher(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      let accessToken = sessionData?.session?.access_token || "";
      if (!accessToken) {
        const { data: refreshed } = await supabase.auth.refreshSession();
        accessToken = refreshed?.session?.access_token || "";
      }
      if (!accessToken) {
        throw new Error("Tu sesión ha expirado. Inicia sesión nuevamente.");
      }

      const res = await fetch("/api/admin/docentes/actualizar", {
        method: "POST",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          id: editingTeacher?.id || null,
          cedula: cedula || null,
          nombres_completos,
          correo,
          telefono,
          cargo,
          titulo_academico,
          rol,
          password: cleanPassword || undefined,
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || "No se pudo guardar el perfil del docente.");
      }

      showToast(
        editingTeacher
          ? "Docente y credenciales de acceso actualizados exitosamente"
          : `Credenciales y perfil creados para ${nombres_completos}`,
        "success"
      );

      setShowTeacherModal(false);
      setEditingTeacher(null);
      setTeacherPassword("");
      setShowTeacherPassword(false);
      await fetchData();
    } catch (err: any) {
      console.error("Error al guardar docente:", err);
      showToast("Error: " + (err?.message || "No se pudo actualizar"), "error");
    } finally {
      setSavingTeacher(false);
    }
  };

  // --------------------------------------------------------------------------
  // CURSOS: GUARDAR / CREAR / EDITAR
  // --------------------------------------------------------------------------
  const handleSaveCourse = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const nombre = String(formData.get("nombre") || "").trim();
    const nivel = String(formData.get("nivel") || "").trim();
    const especialidad = String(formData.get("especialidad") || "").trim() || null;
    const orden = parseInt(String(formData.get("orden") || "1"), 10);
    const tutor_id = String(formData.get("tutor_id") || "") || null;

    if (!nombre || !nivel) {
      showToast("Nombre y nivel son requeridos", "error");
      return;
    }

    try {
      if (editingCourse) {
        const { error } = await (supabase.from("cursos") as any)
          .update({
            nombre,
            nivel,
            especialidad,
            orden,
            tutor_id,
            updated_at: new Date().toISOString(),
          })
          .eq("id", editingCourse.id);

        if (error) throw error;
        showToast("Curso actualizado correctamente", "success");
      } else {
        const { error } = await (supabase.from("cursos") as any).insert([
          {
            nombre,
            nivel,
            especialidad,
            orden,
            tutor_id,
          },
        ]);

        if (error) throw error;
        showToast(`Curso ${nombre} creado con exito`, "success");
      }

      setShowCourseModal(false);
      setEditingCourse(null);
      await fetchData();
    } catch (err: any) {
      console.error("Error al guardar curso:", err);
      showToast("Error: " + err.message, "error");
    }
  };

  // --------------------------------------------------------------------------
  // ASIGNATURAS: GUARDAR / CREAR / EDITAR
  // --------------------------------------------------------------------------
  const openSubjectModal = (subject: Asignatura | null) => {
    setEditingSubject(subject);
    setSubjectName(subject?.nombre || "");
    setSubjectArea(subject?.area || "Tronco Común");
    setSubjectFormError(null);
    setShowSubjectModal(true);
  };

  const closeSubjectModal = () => {
    if (savingSubject) return;
    setShowSubjectModal(false);
    setEditingSubject(null);
    setSubjectFormError(null);
  };

  const formatSubjectError = (err: any): string => {
    const code = String(err?.code || "");
    const message = String(err?.message || "");
    const lower = message.toLowerCase();

    if (code === "23505" || lower.includes("duplicate") || lower.includes("unique")) {
      return "Ya existe una asignatura registrada con ese nombre.";
    }
    if (
      code === "42501" ||
      lower.includes("row-level security") ||
      lower.includes("permission denied") ||
      lower.includes("rls")
    ) {
      return "No tienes permisos (RLS) para crear o editar asignaturas. Verifica tu sesión de admin, directora o rectorado.";
    }
    return message || "No se pudo guardar la asignatura.";
  };

  const handleSaveSubject = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const nombre = subjectName.trim();
    const area = subjectArea.trim() || "Tronco Común";

    if (!nombre) {
      const msg = "El nombre de la materia es obligatorio.";
      setSubjectFormError(msg);
      showToast(msg, "error");
      return;
    }

    setSavingSubject(true);
    setSubjectFormError(null);

    try {
      if (editingSubject) {
        const { data, error } = await (supabase.from("asignaturas") as any)
          .update({ nombre, area })
          .eq("id", editingSubject.id)
          .select()
          .maybeSingle();

        if (error) throw error;
        if (!data) {
          throw new Error(
            "No se pudo actualizar la asignatura. Verifica los permisos (RLS) o que el registro exista."
          );
        }

        setSubjects((prev) =>
          prev
            .map((item) =>
              item.id === editingSubject.id ? (data as Asignatura) : item
            )
            .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
        );
        showToast("Asignatura actualizada con éxito", "success");
      } else {
        const { data, error } = await (supabase.from("asignaturas") as any)
          .insert([{ nombre, area }])
          .select()
          .single();

        if (error) throw error;
        if (data) {
          setSubjects((prev) =>
            [...prev, data as Asignatura].sort((a, b) =>
              a.nombre.localeCompare(b.nombre, "es")
            )
          );
        } else {
          await fetchData();
        }
        showToast(`Materia ${nombre} agregada con éxito`, "success");
      }

      setShowSubjectModal(false);
      setEditingSubject(null);
      setSubjectFormError(null);
    } catch (err: any) {
      console.error("Error al guardar asignatura:", err);
      const friendlyMsg = formatSubjectError(err);
      setSubjectFormError(friendlyMsg);
      showToast("Error: " + friendlyMsg, "error");
    } finally {
      setSavingSubject(false);
    }
  };

  // --------------------------------------------------------------------------
  // ASIGNACION DOCENTE: CARGA HORARIA
  // --------------------------------------------------------------------------
  const handleSaveAssignment = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!activeTeacherForAssign) return;

    const formData = new FormData(e.currentTarget);
    const curso_id = String(formData.get("curso_id"));
    const asignatura_id = String(formData.get("asignatura_id"));
    const horas_semanales = parseInt(String(formData.get("horas_semanales") || "4"), 10);

    try {
      const { error } = await (supabase.from("docente_asignatura_curso") as any).upsert(
        [
          {
            docente_id: activeTeacherForAssign.id,
            curso_id,
            asignatura_id,
            horas_semanales,
            periodo_lectivo: "2026-2027",
            activo: true,
          },
        ],
        { onConflict: "docente_id,asignatura_id,curso_id" }
      );

      if (error) throw error;
      showToast("Carga académica asignada exitosamente", "success");
      setShowAssignmentModal(false);
      setActiveTeacherForAssign(null);
      await fetchData();
    } catch (err: any) {
      console.error("Error al asignar materia:", err);
      showToast("Error en asignación: " + err.message, "error");
    }
  };

  // --------------------------------------------------------------------------
  // CALENDARIO INSTITUCIONAL: CREAR / ELIMINAR EVENTOS
  // --------------------------------------------------------------------------
  const canManageCalendar = isCalendarManagerRole(userRole);

  const openEventModal = (prefillDate?: string) => {
    const todayIso = getTodayLocalIso();
    const viewingCurrentMonth =
      todayIso.startsWith(
        `${calendarYear}-${String(calendarMonth + 1).padStart(2, "0")}`
      );
    const defaultDate =
      prefillDate ||
      selectedCalendarDay ||
      (viewingCurrentMonth
        ? todayIso
        : `${calendarYear}-${String(calendarMonth + 1).padStart(2, "0")}-01`);

    setEditingEventId(null);
    setEventTitle("");
    setEventDate(defaultDate);
    setEventHour12("");
    setEventMinute("00");
    setEventPeriod("AM");
    setEventDescription("");
    setEventImageFile(null);
    setEventImagePreview(null);
    setEventExistingImageUrl(null);
    setEventAudience("todos");
    setEventRecipientIds([]);
    setEventTeacherSearch("");
    setEventFormError(null);
    setShowEventModal(true);
  };

  const openEditEventModal = (ev: CalendarioEvento) => {
    if (!canManageCalendar) return;
    const parsedTime = from24HourTime(ev.hora_inicio);
    const parsedDesc = parseEventDescription(ev.descripcion);
    setEditingEventId(ev.id);
    setEventTitle(ev.titulo || "");
    setEventDate(ev.fecha || getTodayLocalIso());
    setEventHour12(parsedTime.hour12);
    setEventMinute(parsedTime.minute);
    setEventPeriod(parsedTime.period);
    setEventDescription(parsedDesc.text);
    setEventImageFile(null);
    setEventImagePreview(parsedDesc.imageUrl);
    setEventExistingImageUrl(parsedDesc.imageUrl);
    setEventAudience(ev.tipo_audiencia === "grupo" ? "grupo" : "todos");
    setEventRecipientIds(Array.isArray(ev.destinatarios_ids) ? ev.destinatarios_ids : []);
    setEventTeacherSearch("");
    setEventFormError(null);
    setShowEventModal(true);
  };

  const uploadEventImageWithFallback = async (file: File): Promise<string> => {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const objectPath = `eventos/${Date.now()}_${safeName}`;
    const candidateBuckets = ["eventos", "avatars", "horarios"];
    let lastError: any = null;

    for (const bucket of candidateBuckets) {
      const { error: uploadErr } = await supabase.storage
        .from(bucket)
        .upload(objectPath, file, {
          contentType: file.type || undefined,
          upsert: true,
        });

      if (!uploadErr) {
        const { data: pubData } = supabase.storage
          .from(bucket)
          .getPublicUrl(objectPath);
        if (pubData?.publicUrl) {
          return pubData.publicUrl;
        }
      } else {
        lastError = uploadErr;
      }
    }

    throw lastError || new Error("No se pudo subir la imagen del evento.");
  };

  const closeEventModal = () => {
    if (savingEvent) return;
    setShowEventModal(false);
    setEventFormError(null);
  };

  const toggleEventRecipient = (teacherId: string) => {
    setEventRecipientIds((prev) =>
      prev.includes(teacherId)
        ? prev.filter((id) => id !== teacherId)
        : [...prev, teacherId]
    );
  };

  const handleSaveEvent = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const titulo = eventTitle.trim();
    const fecha = eventDate.trim();
    const hora_inicio = to24HourTime(eventHour12, eventMinute, eventPeriod) || null;

    if (!titulo) {
      const msg = "El título del evento es obligatorio.";
      setEventFormError(msg);
      showToast(msg, "error");
      return;
    }

    if (!fecha) {
      const msg = "La fecha del evento es obligatoria.";
      setEventFormError(msg);
      showToast(msg, "error");
      return;
    }

    if (eventAudience === "grupo" && eventRecipientIds.length === 0) {
      const msg = "Selecciona al menos un docente para el grupo específico.";
      setEventFormError(msg);
      showToast(msg, "error");
      return;
    }

    setSavingEvent(true);
    setEventFormError(null);

    try {
      let finalImageUrl = eventExistingImageUrl;
      if (eventImageFile) {
        finalImageUrl = await uploadEventImageWithFallback(eventImageFile);
      }
      const descripcion = buildEventDescriptionWithImage(
        eventDescription,
        finalImageUrl
      );

      const payload = {
        titulo,
        descripcion,
        fecha,
        hora_inicio,
        tipo_audiencia: eventAudience,
        destinatarios_ids: eventAudience === "todos" ? [] : eventRecipientIds,
        creado_por: currentProfileId || null,
      };

      if (editingEventId) {
        const { data, error } = await (supabase.from("calendario_eventos") as any)
          .update(payload)
          .eq("id", editingEventId)
          .select()
          .single();
        if (error) throw error;
        if (data) {
          setCalendarEvents((prev) =>
            sortCalendarEvents(
              prev.map((item) =>
                item.id === editingEventId ? (data as CalendarioEvento) : item
              )
            )
          );
        } else {
          await fetchData();
        }
      } else {
        const { data, error } = await (supabase.from("calendario_eventos") as any)
          .insert([payload])
          .select()
          .single();

        if (error) throw error;

        if (data) {
          setCalendarEvents((prev) =>
            sortCalendarEvents([...prev, data as CalendarioEvento])
          );
        } else {
          await fetchData();
        }
      }

      // Sincronizar la vista del mes con la fecha del evento recién creado
      const [evYear, evMonth] = fecha.split("-").map(Number);
      if (evYear && evMonth) {
        setCalendarYear(evYear);
        setCalendarMonth(evMonth - 1);
      }
      setSelectedCalendarDay(null);
      setShowEventModal(false);
      showToast(`Evento "${titulo}" agregado al calendario`, "success");
    } catch (err: any) {
      console.error("Error al guardar evento:", err);
      const message = String(err?.message || "");
      const code = String(err?.code || "");
      const friendly =
        code === "42501" || message.toLowerCase().includes("row-level security")
          ? "No tienes permisos (RLS) para crear eventos en el calendario."
          : message || "No se pudo guardar el evento.";
      setEventFormError(friendly);
      showToast("Error: " + friendly, "error");
    } finally {
      setSavingEvent(false);
    }
  };

  const handleCopyStudentAccess = async (cedula: string) => {
    const cleanCedula = String(cedula || "").trim();
    const text = `Usuario: ${cleanCedula} | Contraseña inicial: ${cleanCedula}`;
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Acceso copiado: ${text}`, "success");
    } catch {
      showToast("No se pudo copiar al portapapeles.", "error");
    }
  };

  // --------------------------------------------------------------------------
  // CUENTAS DE ESTUDIANTES: GENERACION MASIVA Y RESTABLECIMIENTO
  // --------------------------------------------------------------------------
  const canManageStudentAccounts =
    userRole === "admin" || userRole === "directora";

  const handleGenerateStudentAccounts = async () => {
    setGeneratingStudentAccounts(true);
    setStudentAccountsSummary(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) {
        showToast("No hay sesión activa para autorizar la operación.", "error");
        return;
      }

      const res = await fetch("/api/admin/generar-cuentas-estudiantes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ mode: "bulk" }),
      });

      const json = await res.json();
      if (!res.ok) {
        showToast(json?.error || "Error al generar cuentas de estudiantes.", "error");
        return;
      }

      setStudentAccountsSummary({
        createdCount: json.createdCount || 0,
        linkedCount: json.linkedCount || 0,
        alreadyActiveCount: json.alreadyActiveCount || 0,
        skippedCount: json.skippedCount || 0,
      });

      showToast(
        `Cuentas generadas: ${json.createdCount || 0} nuevas, ${json.linkedCount || 0} enlazadas, ${json.alreadyActiveCount || 0} ya activas.`,
        "success"
      );
      await fetchData();
    } catch (err: any) {
      showToast(err?.message || "Error de red al generar cuentas.", "error");
    } finally {
      setGeneratingStudentAccounts(false);
    }
  };

  const handleResetStudentPassword = async (st: Estudiante) => {
    setResettingStudentId(st.id);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) {
        showToast("No hay sesión activa para autorizar la operación.", "error");
        return;
      }

      const res = await fetch("/api/admin/generar-cuentas-estudiantes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ mode: "reset_password", estudianteId: st.id }),
      });

      const json = await res.json();
      if (!res.ok) {
        showToast(json?.error || "No se pudo restablecer la contraseña.", "error");
        return;
      }

      showToast(
        `Contraseña de ${st.apellidos} ${st.nombres} restablecida a su cédula (${json.cedula}).`,
        "success"
      );
      await fetchData();
    } catch (err: any) {
      showToast(err?.message || "Error al restablecer contraseña.", "error");
    } finally {
      setResettingStudentId(null);
    }
  };

  // --------------------------------------------------------------------------
  // ELIMINACION GENERICA
  // --------------------------------------------------------------------------
  const executeDelete = async () => {
    if (!deleteConfirm) return;

    try {
      let table = "";
      if (deleteConfirm.type === "docente") table = "perfiles_usuarios";
      else if (deleteConfirm.type === "curso") table = "cursos";
      else if (deleteConfirm.type === "asignatura") table = "asignaturas";
      else if (deleteConfirm.type === "evento") table = "calendario_eventos";

      const { error } = await (supabase.from(table) as any)
        .delete()
        .eq("id", deleteConfirm.id);
      if (error) throw error;

      if (deleteConfirm.type === "evento") {
        const removedId = deleteConfirm.id;
        setCalendarEvents((prev) => prev.filter((ev) => ev.id !== removedId));
      } else {
        await fetchData();
      }

      showToast(`${deleteConfirm.name} eliminado correctamente`, "info");
      setDeleteConfirm(null);
    } catch (err: any) {
      console.error("Error al eliminar:", err);
      showToast("No se pudo eliminar: " + err.message, "error");
    }
  };

  // Filtrado de docentes
  const filteredTeachers = useMemo(() => {
    return teachers.filter((t) => {
      const q = teacherSearch.toLowerCase();
      return (
        t.nombres_completos.toLowerCase().includes(q) ||
        (t.correo && t.correo.toLowerCase().includes(q)) ||
        (t.cargo && t.cargo.toLowerCase().includes(q)) ||
        (t.cedula && t.cedula.includes(q))
      );
    });
  }, [teachers, teacherSearch]);

  // Agrupación de docentes únicos y sus cursos por asignatura_id
  const teachersBySubject = useMemo(() => {
    const grouped = new Map<
      string,
      Map<string, { id: string; nombre: string; cursos: Set<string> }>
    >();

    for (const a of assignments) {
      if (!a.asignatura_id) continue;
      const teacherName =
        a.docente?.nombres_completos ||
        teachers.find((t) => t.id === a.docente_id)?.nombres_completos ||
        "";
      if (!teacherName) continue;

      const teacherKey = a.docente_id || teacherName.toLowerCase();
      const courseName =
        a.curso?.nombre ||
        courses.find((c) => c.id === a.curso_id)?.nombre ||
        "";

      if (!grouped.has(a.asignatura_id)) {
        grouped.set(a.asignatura_id, new Map());
      }
      const subjectMap = grouped.get(a.asignatura_id)!;
      if (!subjectMap.has(teacherKey)) {
        subjectMap.set(teacherKey, {
          id: teacherKey,
          nombre: teacherName,
          cursos: new Set<string>(),
        });
      }
      if (courseName) {
        subjectMap.get(teacherKey)!.cursos.add(courseName);
      }
    }

    const result: Record<string, { id: string; nombre: string; cursos: string[] }[]> = {};
    grouped.forEach((teacherMap, subjectId) => {
      result[subjectId] = Array.from(teacherMap.values())
        .map((entry) => ({
          id: entry.id,
          nombre: entry.nombre,
          cursos: Array.from(entry.cursos),
        }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    });

    return result;
  }, [assignments, teachers, courses]);

  // Filtrado en tiempo real de materias por nombre, área o docente asignado
  const filteredSubjects = useMemo(() => {
    const q = subjectSearch.trim().toLowerCase();
    if (!q) return subjects;
    return subjects.filter((s) => {
      const matchesName = s.nombre.toLowerCase().includes(q);
      const matchesArea = (s.area || "").toLowerCase().includes(q);
      const assigned = teachersBySubject[s.id] || [];
      const matchesTeacher = assigned.some((t) =>
        t.nombre.toLowerCase().includes(q)
      );
      return matchesName || matchesArea || matchesTeacher;
    });
  }, [subjects, subjectSearch, teachersBySubject]);

  // Datos computados del Calendario Institucional por mes
  const todayIso = useMemo(() => getTodayLocalIso(), []);

  const calendarGridCells = useMemo(
    () => buildMonthGrid(calendarYear, calendarMonth),
    [calendarYear, calendarMonth]
  );

  const monthPrefix = `${calendarYear}-${String(calendarMonth + 1).padStart(2, "0")}`;

  const monthCalendarEvents = useMemo(
    () =>
      calendarEvents.filter((ev) =>
        String(ev.fecha || "").startsWith(monthPrefix)
      ),
    [calendarEvents, monthPrefix]
  );

  const eventsByDayMap = useMemo(() => {
    const map = new Map<string, CalendarioEvento[]>();
    for (const ev of monthCalendarEvents) {
      const list = map.get(ev.fecha) || [];
      list.push(ev);
      map.set(ev.fecha, list);
    }
    return map;
  }, [monthCalendarEvents]);

  const displayedCalendarEvents = useMemo(() => {
    if (selectedCalendarDay) {
      return monthCalendarEvents.filter((ev) => ev.fecha === selectedCalendarDay);
    }
    return monthCalendarEvents;
  }, [monthCalendarEvents, selectedCalendarDay]);

  const filteredEventTeachers = useMemo(() => {
    const q = eventTeacherSearch.trim().toLowerCase();
    const list = teachers.filter((t) => {
      if (!q) return true;
      return (
        t.nombres_completos.toLowerCase().includes(q) ||
        (t.correo || "").toLowerCase().includes(q) ||
        (t.cargo || "").toLowerCase().includes(q)
      );
    });
    return list;
  }, [teachers, eventTeacherSearch]);

  if (!authorized) {
    return (
      <div className="p-12 bg-white rounded-2xl border border-slate-200 flex items-center justify-center gap-3 text-xs font-bold text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin text-blue-700" />
        <span>Verificando permisos institucionales...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-xs font-bold transition-all animate-slide-up ${
            toast.type === "success"
              ? "bg-emerald-900 text-white border-emerald-700"
              : toast.type === "error"
              ? "bg-rose-900 text-white border-rose-700"
              : "bg-blue-900 text-white border-blue-700"
          }`}
        >
          {toast.type === "success" && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
          {toast.type === "error" && <AlertCircle className="w-4 h-4 text-rose-400" />}
          {toast.type === "info" && <Check className="w-4 h-4 text-blue-400" />}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Cabecera Principal */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <div className="flex items-center gap-2 text-blue-700 text-xs font-bold uppercase tracking-wider mb-1">
            <ShieldCheck className="w-4 h-4" />
            <span>Rectorado y Dirección • Gestión Integral</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Gestión Institucional Unificada
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Panel integral para Dirección: Docentes, Carpetas Drive, Nómina de Estudiantes, Alertas DECE, Cursos y Materias.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchData}
            className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors"
            title="Refrescar catálogo"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Navegación por Pestañas */}
      <div className="flex flex-wrap border-b border-slate-200 bg-white rounded-xl p-1 gap-1 shadow-xs">
        <button
          onClick={() => setActiveTab("docentes")}
          className={`flex-1 min-w-[140px] py-2.5 px-3 rounded-lg font-bold text-xs transition-all flex items-center justify-center gap-1.5 ${
            activeTab === "docentes"
              ? "bg-blue-700 text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Docentes y Asignaciones ({teachers.length})</span>
        </button>

        <button
          onClick={() => setActiveTab("estudiantes")}
          className={`flex-1 min-w-[140px] py-2.5 px-3 rounded-lg font-bold text-xs transition-all flex items-center justify-center gap-1.5 ${
            activeTab === "estudiantes"
              ? "bg-blue-700 text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
          }`}
        >
          <GraduationCap className="w-4 h-4" />
          <span>Nómina de Estudiantes ({students.length})</span>
        </button>

        <button
          onClick={() => setActiveTab("dece")}
          className={`flex-1 min-w-[120px] py-2.5 px-3 rounded-lg font-bold text-xs transition-all flex items-center justify-center gap-1.5 ${
            activeTab === "dece"
              ? "bg-blue-700 text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
          }`}
        >
          <ShieldAlert className="w-4 h-4" />
          <span>Alertas DECE ({deceAlerts.length})</span>
        </button>

        <button
          onClick={() => setActiveTab("cursos")}
          className={`flex-1 min-w-[120px] py-2.5 px-3 rounded-lg font-bold text-xs transition-all flex items-center justify-center gap-1.5 ${
            activeTab === "cursos"
              ? "bg-blue-700 text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
          }`}
        >
          <School className="w-4 h-4" />
          <span>Cursos ({courses.length})</span>
        </button>

        <button
          onClick={() => setActiveTab("asignaturas")}
          className={`flex-1 min-w-[120px] py-2.5 px-3 rounded-lg font-bold text-xs transition-all flex items-center justify-center gap-1.5 ${
            activeTab === "asignaturas"
              ? "bg-blue-700 text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Materias ({subjects.length})</span>
        </button>

        <button
          onClick={() => setActiveTab("evaluacion")}
          className={`flex-1 min-w-[130px] py-2.5 px-3 rounded-lg font-bold text-xs transition-all flex items-center justify-center gap-1.5 ${
            activeTab === "evaluacion"
              ? "bg-blue-700 text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
          }`}
        >
          <CalendarDays className="w-4 h-4" />
          <span>Cronograma</span>
        </button>

        {(userRole === "admin" || userRole === "directora") && (
          <>
            <button
              onClick={() => setActiveTab("auditoria")}
              className={`flex-1 min-w-[150px] py-2.5 px-3 rounded-lg font-bold text-xs transition-all flex items-center justify-center gap-1.5 ${
                activeTab === "auditoria"
                  ? "bg-blue-700 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              <History className="w-4 h-4" />
              <span>Historial de Auditoría</span>
            </button>
            <button
              onClick={() => setActiveTab("papelera")}
              className={`flex-1 min-w-[120px] py-2.5 px-3 rounded-lg font-bold text-xs transition-all flex items-center justify-center gap-1.5 ${
                activeTab === "papelera"
                  ? "bg-blue-700 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              <Trash2 className="w-4 h-4" />
              <span>Papelera</span>
            </button>
          </>
        )}
      </div>

      {/* ========================================================================= */}
      {/* PESTAÑA 1: DOCENTES Y ENLACE A MICROSOFT TEAMS                           */}
      {/* ========================================================================= */}
      {activeTab === "docentes" && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3">
            <div className="relative w-full md:w-80">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Buscar docente por nombre o correo..."
                value={teacherSearch}
                onChange={(e) => setTeacherSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600 font-medium"
              />
            </div>

            <button
              onClick={() => {
                setEditingTeacher(null);
                setTeacherPassword("");
                setShowTeacherPassword(false);
                setShowTeacherModal(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-xl shadow-sm transition-colors"
            >
              <UserPlus className="w-4 h-4" />
              <span>Nuevo Docente / Credenciales</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredTeachers.map((doc) => {
              // Microsoft Teams deep link oficial
              const teamsChatUrl = `https://teams.microsoft.com/l/chat/0/0?users=${encodeURIComponent(doc.correo)}`;

              return (
                <div
                  key={doc.id}
                  className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <span
                        className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-md ${
                          doc.rol === "admin"
                            ? "bg-purple-100 text-purple-800"
                            : "bg-blue-50 text-blue-800"
                        }`}
                      >
                        {doc.rol === "admin" ? "Directora / Admin" : "Docente Titular"}
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => {
                            setEditingTeacher(doc);
                            setTeacherPassword(doc.password_visible || "");
                            setShowTeacherPassword(false);
                            setShowTeacherModal(true);
                          }}
                          className="p-1 rounded text-slate-400 hover:text-amber-600 hover:bg-amber-50"
                          title="Editar perfil"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        {doc.rol !== "admin" && (
                          <button
                            onClick={() =>
                              setDeleteConfirm({
                                type: "docente",
                                id: doc.id,
                                name: doc.nombres_completos,
                              })
                            }
                            className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                            title="Eliminar docente"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <h3 className="text-sm font-extrabold text-slate-900 leading-tight">
                      {doc.nombres_completos}
                    </h3>
                    <p className="text-xs text-slate-500 font-medium mt-0.5">
                      {doc.cargo || "Docente"}
                    </p>

                    <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                      <div className="flex items-center gap-2 text-[11px] truncate">
                        <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="font-mono text-slate-700 truncate">{doc.correo}</span>
                      </div>
                      {doc.telefono && (
                        <div className="flex items-center gap-2 text-[11px]">
                          <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="font-mono text-slate-700">{doc.telefono}</span>
                        </div>
                      )}
                      {doc.titulo_academico && (
                        <div className="text-[10px] text-slate-400 italic">
                          {doc.titulo_academico}
                        </div>
                      )}

                      {/* Cursos y Asignaturas asignadas */}
                      {(() => {
                        const docAssigns = assignments.filter((a) => a.docente_id === doc.id);
                        return (
                          <div className="pt-2 border-t border-slate-100">
                            <span className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                              Carga asignada ({docAssigns.length}):
                            </span>
                            {docAssigns.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {docAssigns.slice(0, 4).map((a) => (
                                  <span
                                    key={a.id}
                                    className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-semibold"
                                  >
                                    {a.curso?.nombre || "Curso"} • {a.asignatura?.nombre || "Materia"}
                                  </span>
                                ))}
                                {docAssigns.length > 4 && (
                                  <span className="text-[10px] text-blue-700 font-bold">
                                    +{docAssigns.length - 4} más
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-[10px] text-slate-400 italic">
                                Sin asignaturas registradas
                              </span>
                            )}
                          </div>
                        );
                      })()}

                      {/* Estado de Carpeta Drive */}
                      <div className="pt-2 flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            doc.carpeta_drive_url
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          <FolderOpen className="w-3 h-3" />
                          <span>
                            {doc.carpeta_drive_url ? "Drive vinculado" : "Sin carpeta Drive"}
                          </span>
                        </span>

                        <button
                          type="button"
                          onClick={() => {
                            setDriveModalTeacher(doc);
                            setDriveUrlDraft(doc.carpeta_drive_url || "");
                          }}
                          className="text-[11px] font-bold text-blue-700 hover:underline"
                        >
                          Editar Carpeta Drive
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Acciones: Teams y Carga Horaria */}
                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <a
                      href={teamsChatUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#464EB8] hover:bg-[#3b429f] text-white text-[11px] font-bold transition-all shadow-xs"
                      title="Abrir chat directo o llamada en Microsoft Teams"
                    >
                      <Video className="w-3.5 h-3.5 text-white" />
                      <span>Microsoft Teams</span>
                    </a>

                    <button
                      onClick={() => {
                        setActiveTeacherForAssign(doc);
                        setShowAssignmentModal(true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-700"
                    >
                      <Plus className="w-3 h-3 text-blue-700" />
                      <span>Asignar Carga</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* PESTAÑA: NÓMINA DE ESTUDIANTES                                            */}
      {/* ========================================================================= */}
      {activeTab === "estudiantes" && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3">
            <div className="relative w-full md:w-80">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Buscar estudiante por nombre o cédula..."
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600 font-medium"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              <select
                value={studentCourseFilter}
                onChange={(e) => setStudentCourseFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
              >
                <option value="ALL">Todos los Cursos ({courses.length})</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
              {canManageStudentAccounts && (
                <button
                  type="button"
                  onClick={handleGenerateStudentAccounts}
                  disabled={generatingStudentAccounts}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold whitespace-nowrap shadow-sm disabled:opacity-50"
                >
                  {generatingStudentAccounts ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <KeyRound className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {generatingStudentAccounts
                      ? "Generando cuentas..."
                      : "Generar Cuentas de Estudiantes"}
                  </span>
                </button>
              )}
              <Link
                href="/dashboard/admin/students"
                className="px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold whitespace-nowrap"
              >
                Importar / CRUD Completo
              </Link>
            </div>
          </div>

          {studentAccountsSummary && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  Proceso completado: {studentAccountsSummary.createdCount} cuenta(s) nueva(s) creada(s),{" "}
                  {studentAccountsSummary.linkedCount} enlazada(s) y{" "}
                  {studentAccountsSummary.alreadyActiveCount} ya activa(s).
                </span>
              </div>
              <button
                type="button"
                onClick={() => setStudentAccountsSummary(null)}
                className="text-emerald-700 hover:underline text-[11px]"
              >
                Cerrar
              </button>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                    <th className="py-3 px-4">Estudiante</th>
                    <th className="py-3 px-4">Cédula</th>
                    <th className="py-3 px-4">Clave Inicial</th>
                    <th className="py-3 px-4">Curso</th>
                    <th className="py-3 px-4">Acceso Portal</th>
                    <th className="py-3 px-4">Código QR</th>
                    <th className="py-3 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {students
                    .filter((st) => {
                      const matchesSearch =
                        `${st.apellidos} ${st.nombres} ${st.cedula}`
                          .toLowerCase()
                          .includes(studentSearch.toLowerCase());
                      const matchesCourse =
                        studentCourseFilter === "ALL" || st.curso_id === studentCourseFilter;
                      return matchesSearch && matchesCourse;
                    })
                    .map((st) => {
                      const hasAuth = Boolean((st as any).auth_user_id);
                      return (
                        <tr key={st.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-bold text-slate-900">
                            {st.apellidos} {st.nombres}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-700">{st.cedula}</td>
                          <td className="py-3 px-4">
                            {hasAuth ? (
                              <div className="inline-flex items-center gap-2">
                                <span className="font-mono font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                                  {st.cedula}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyStudentAccess(st.cedula)}
                                  title="Copiar usuario y contraseña inicial"
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-bold"
                                >
                                  <Copy className="w-3 h-3" />
                                  <span>Copiar acceso</span>
                                </button>
                              </div>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                                Pendiente
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 font-bold text-[11px]">
                              {st.curso?.nombre || "Sin curso"}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            {hasAuth ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                <CheckCircle2 className="w-3 h-3" />
                                Cuenta Activa
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                                Pendiente
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                            {st.codigo_qr}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {canManageStudentAccounts && (
                                <button
                                  type="button"
                                  disabled={resettingStudentId === st.id}
                                  onClick={() => handleResetStudentPassword(st)}
                                  title="Restablecer contraseña a su cédula"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold text-[11px] disabled:opacity-50"
                                >
                                  {resettingStudentId === st.id ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <KeyRound className="w-3 h-3" />
                                  )}
                                  <span>Restablecer clave</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveStudentForCard({
                                    id: st.id,
                                    cedula: st.cedula,
                                    nombres: st.nombres,
                                    apellidos: st.apellidos,
                                    codigo_qr: st.codigo_qr,
                                    curso_nombre: st.curso?.nombre,
                                    tutor_nombre: st.tutor?.nombres_completos,
                                  })
                                }
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 font-bold text-[11px]"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                                <span>Ver Carnet</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* PESTAÑA: ALERTAS DECE                                                     */}
      {/* ========================================================================= */}
      {activeTab === "dece" && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={deceStatusFilter}
                onChange={(e) => setDeceStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700"
              >
                <option value="TODOS">Todos los Estados</option>
                <option value="ABIERTA">Abierta</option>
                <option value="EN_SEGUIMIENTO">En Seguimiento</option>
                <option value="RESUELTA">Resuelta</option>
              </select>

              <select
                value={deceRiskFilter}
                onChange={(e) => setDeceRiskFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700"
              >
                <option value="TODOS">Todos los Riesgos</option>
                <option value="CRITICO">Crítico</option>
                <option value="MODERADO">Moderado</option>
                <option value="LEVE">Leve</option>
              </select>
            </div>

            <Link
              href="/dashboard/analytics"
              className="px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold"
            >
              Abrir Analítica Completa
            </Link>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                    <th className="py-3 px-4">Estudiante & Curso</th>
                    <th className="py-3 px-4">Tipo / Riesgo</th>
                    <th className="py-3 px-4">Asunto / Comunicado</th>
                    <th className="py-3 px-4 text-center">Estado</th>
                    <th className="py-3 px-4 text-right">Seguimiento</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {deceAlerts
                    .filter((a) => {
                      const okStatus = deceStatusFilter === "TODOS" || a.estado === deceStatusFilter;
                      const okRisk = deceRiskFilter === "TODOS" || a.nivel_riesgo === deceRiskFilter;
                      return okStatus && okRisk;
                    })
                    .map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <span className="font-bold text-slate-900 block">
                            {a.estudiante
                              ? `${a.estudiante.apellidos} ${a.estudiante.nombres}`
                              : "Estudiante"}
                          </span>
                          <span className="text-[11px] text-blue-700">
                            {a.curso?.nombre || "Curso"}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-bold block text-[11px]">{a.tipo_alerta}</span>
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold mt-0.5 ${
                              a.nivel_riesgo === "CRITICO"
                                ? "bg-rose-100 text-rose-800"
                                : a.nivel_riesgo === "MODERADO"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {a.nivel_riesgo}
                          </span>
                        </td>
                        <td className="py-3 px-4 max-w-md">
                          <span className="font-bold text-slate-900 block">{a.asunto}</span>
                          <span className="text-[11px] text-slate-600 line-clamp-2">
                            {a.comunicado}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              a.estado === "RESUELTA"
                                ? "bg-emerald-100 text-emerald-800"
                                : a.estado === "EN_SEGUIMIENTO"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-rose-100 text-rose-800"
                            }`}
                          >
                            {String(a.estado).replace("_", " ")}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                          {a.estado === "ABIERTA" && (
                            <button
                              type="button"
                              onClick={() => handleUpdateDeceStatus(a.id, "EN_SEGUIMIENTO")}
                              className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold"
                            >
                              Seguimiento
                            </button>
                          )}
                          {a.estado !== "RESUELTA" && (
                            <button
                              type="button"
                              onClick={() => handleUpdateDeceStatus(a.id, "RESUELTA")}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold"
                            >
                              Resolver
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* PESTAÑA 2: GRADOS Y CURSOS (CRUD)                                         */}
      {/* ========================================================================= */}
      {activeTab === "cursos" && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700">
              Total Cursos Institucionales: {courses.length}
            </span>
            <button
              onClick={() => {
                setEditingCourse(null);
                setShowCourseModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-xl shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Crear Nuevo Grado / Curso</span>
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] font-bold tracking-wider border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Orden</th>
                  <th className="py-3 px-4">Grado / Curso</th>
                  <th className="py-3 px-4">Nivel Educativo</th>
                  <th className="py-3 px-4">Especialidad</th>
                  <th className="py-3 px-4">Docente Tutor Titular</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                {courses.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono font-bold text-slate-400">{c.orden}</td>
                    <td className="py-3 px-4 font-extrabold text-blue-800 text-sm">{c.nombre}</td>
                    <td className="py-3 px-4 font-semibold text-slate-600">{c.nivel}</td>
                    <td className="py-3 px-4 text-slate-500">{c.especialidad || "General"}</td>
                    <td className="py-3 px-4 font-bold text-slate-800">
                      {c.tutor?.nombres_completos || (
                        <span className="text-slate-400 italic font-normal">Sin Tutor Asignado</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => {
                            setEditingCourse(c);
                            setShowCourseModal(true);
                          }}
                          className="p-1.5 rounded-lg text-slate-600 hover:text-amber-700 hover:bg-amber-50"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() =>
                            setDeleteConfirm({
                              type: "curso",
                              id: c.id,
                              name: c.nombre,
                            })
                          }
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* PESTAÑA 3: ASIGNATURAS / MATERIAS (CRUD)                                  */}
      {/* ========================================================================= */}
      {activeTab === "asignaturas" && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs font-bold text-slate-700">
              Malla Curricular: {filteredSubjects.length} de {subjects.length} Asignaturas
            </span>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 sm:max-w-lg sm:justify-end">
              <div className="relative flex-1 sm:max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={subjectSearch}
                  onChange={(e) => setSubjectSearch(e.target.value)}
                  placeholder="Buscar materia, área o docente..."
                  className="w-full pl-8 pr-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 text-slate-800"
                />
              </div>
              <button
                type="button"
                onClick={() => openSubjectModal(null)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-xl shadow-sm shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Nueva Materia / Asignatura</span>
              </button>
            </div>
          </div>

          {filteredSubjects.length === 0 ? (
            <div className="bg-white p-10 rounded-xl border border-dashed border-slate-300 text-center">
              <BookOpen className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-xs font-bold text-slate-700">
                No se encontraron asignaturas que coincidan con &quot;{subjectSearch}&quot;.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredSubjects.map((s) => {
                const assignedTeachers = teachersBySubject[s.id] || [];
                return (
                  <div
                    key={s.id}
                    className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold text-slate-900 truncate" title={s.nombre}>
                          {s.nombre}
                        </h4>
                        <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block mt-0.5">
                          Área: {s.area}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openSubjectModal(s)}
                          title="Editar asignatura"
                          className="p-1.5 rounded text-slate-400 hover:text-amber-600 hover:bg-amber-50"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() =>
                            setDeleteConfirm({
                              type: "asignatura",
                              id: s.id,
                              name: s.nombre,
                            })
                          }
                          title="Eliminar asignatura"
                          className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100">
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                        Docentes asignados
                      </span>
                      {assignedTeachers.length === 0 ? (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200/70 text-[11px] font-semibold">
                          Sin docente asignado
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {assignedTeachers.map((t) => {
                            const fullCourses = t.cursos.join(", ");
                            const coursesSummary =
                              t.cursos.length === 0
                                ? ""
                                : t.cursos.length <= 3
                                ? ` (${fullCourses})`
                                : ` (${t.cursos.slice(0, 2).join(", ")} +${t.cursos.length - 2})`;
                            return (
                              <span
                                key={t.id}
                                title={fullCourses ? `${t.nombre} — ${fullCourses}` : t.nombre}
                                className="inline-flex items-center px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 border border-blue-200/70 text-[11px] font-semibold leading-tight"
                              >
                                {t.nombre}
                                {coursesSummary}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* PESTAÑA 4: CRONOGRAMA                                                     */}
      {/* ========================================================================= */}
      {activeTab === "evaluacion" && (
        <div className="space-y-6">
          {/* CALENDARIO INSTITUCIONAL POR MES */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-blue-50 text-blue-700 border border-blue-100">
                  <CalendarDays className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Calendario Institucional por Mes
                  </h3>
                  <p className="text-xs text-slate-500">
                    Eventos académicos, juntas y convocatorias sincronizadas en tiempo real con el panel docente.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-xl px-2 py-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCalendarDay(null);
                      if (calendarMonth === 0) {
                        setCalendarMonth(11);
                        setCalendarYear((y) => y - 1);
                      } else {
                        setCalendarMonth((m) => m - 1);
                      }
                    }}
                    title="Mes anterior"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <select
                    aria-label="Seleccionar mes"
                    value={calendarMonth}
                    onChange={(e) => {
                      setCalendarMonth(Number(e.target.value));
                      setSelectedCalendarDay(null);
                    }}
                    className="bg-transparent text-xs font-bold text-slate-800 px-1.5 py-1 focus:outline-none cursor-pointer"
                  >
                    {CALENDAR_MONTHS.map((mName, idx) => (
                      <option key={mName} value={idx}>
                        {mName}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Seleccionar año"
                    value={calendarYear}
                    onChange={(e) => {
                      setCalendarYear(Number(e.target.value));
                      setSelectedCalendarDay(null);
                    }}
                    className="bg-transparent text-xs font-mono font-bold text-slate-700 px-1 py-1 focus:outline-none cursor-pointer"
                  >
                    {[calendarYear - 1, calendarYear, calendarYear + 1].map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCalendarDay(null);
                      if (calendarMonth === 11) {
                        setCalendarMonth(0);
                        setCalendarYear((y) => y + 1);
                      } else {
                        setCalendarMonth((m) => m + 1);
                      }
                    }}
                    title="Mes siguiente"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setCalendarYear(now.getFullYear());
                    setCalendarMonth(now.getMonth());
                    setSelectedCalendarDay(null);
                  }}
                  className="px-3 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl"
                >
                  Hoy
                </button>

                {canManageCalendar && (
                  <button
                    type="button"
                    onClick={() => openEventModal()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-xl shadow-sm"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Agregar Evento</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Cuadrícula mensual */}
              <div className="lg:col-span-7 space-y-2">
                <div className="grid grid-cols-7 gap-1.5 text-center">
                  {CALENDAR_WEEKDAYS.map((dayName) => (
                    <div
                      key={dayName}
                      className="py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400"
                    >
                      {dayName}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-1.5">
                  {calendarGridCells.map((cell, idx) => {
                    if (!cell) {
                      return (
                        <div
                          key={`empty-${idx}`}
                          className="h-16 sm:h-20 rounded-xl bg-slate-50/50 border border-transparent"
                        />
                      );
                    }

                    const dayEvents = eventsByDayMap.get(cell.iso) || [];
                    const isToday = cell.iso === todayIso;
                    const isSelected = selectedCalendarDay === cell.iso;

                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        onClick={() =>
                          setSelectedCalendarDay((prev) =>
                            prev === cell.iso ? null : cell.iso
                          )
                        }
                        className={`h-16 sm:h-20 p-1.5 rounded-xl border text-left flex flex-col justify-between transition-all ${
                          isSelected
                            ? "border-blue-600 bg-blue-50/80 ring-2 ring-blue-500/20"
                            : dayEvents.length > 0
                            ? "border-blue-200 bg-blue-50/30 hover:border-blue-400"
                            : isToday
                            ? "border-emerald-300 bg-emerald-50/40"
                            : "border-slate-200 bg-white hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center justify-between w-full">
                          <span
                            className={`text-xs font-bold leading-none ${
                              isToday
                                ? "px-1.5 py-0.5 rounded-md bg-emerald-600 text-white"
                                : isSelected
                                ? "text-blue-800"
                                : "text-slate-700"
                            }`}
                          >
                            {cell.day}
                          </span>
                          {dayEvents.length > 0 && (
                            <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-blue-700 text-white leading-none">
                              {dayEvents.length}
                            </span>
                          )}
                        </div>

                        {dayEvents.length > 0 && (
                          <div className="space-y-0.5 w-full overflow-hidden">
                            <p className="text-[10px] font-semibold text-blue-900 truncate">
                              {dayEvents[0].titulo}
                            </p>
                            {dayEvents.length > 1 && (
                              <span className="text-[9px] font-bold text-blue-600 block">
                                +{dayEvents.length - 1} más
                              </span>
                            )}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Lista detallada de eventos del mes */}
              <div className="lg:col-span-5 flex flex-col bg-slate-50/70 rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
                  <div>
                    <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
                      {selectedCalendarDay
                        ? `Eventos del ${formatEventDateLabel(selectedCalendarDay)}`
                        : `Eventos de ${CALENDAR_MONTHS[calendarMonth]} ${calendarYear}`}
                    </h4>
                    <span className="text-[11px] text-slate-500">
                      {displayedCalendarEvents.length}{" "}
                      {displayedCalendarEvents.length === 1
                        ? "evento programado"
                        : "eventos programados"}
                    </span>
                  </div>
                  {selectedCalendarDay && (
                    <button
                      type="button"
                      onClick={() => setSelectedCalendarDay(null)}
                      className="text-[11px] font-bold text-blue-700 hover:underline"
                    >
                      Ver todo el mes
                    </button>
                  )}
                </div>

                {displayedCalendarEvents.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center py-10 text-center">
                    <Calendar className="w-8 h-8 text-slate-300 mb-2" />
                    <p className="text-xs font-bold text-slate-600">
                      No hay eventos registrados en este período.
                    </p>
                    {canManageCalendar && (
                      <button
                        type="button"
                        onClick={() =>
                          openEventModal(selectedCalendarDay || undefined)
                        }
                        className="mt-3 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Programar evento</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                    {displayedCalendarEvents.map((ev) => {
                      const timeLabel = formatEventTimeLabel(ev.hora_inicio);
                      const recipientsCount = Array.isArray(ev.destinatarios_ids)
                        ? ev.destinatarios_ids.length
                        : 0;
                      const recipientNames =
                        ev.tipo_audiencia === "grupo" && recipientsCount > 0
                          ? teachers
                              .filter((t) => ev.destinatarios_ids.includes(t.id))
                              .map((t) => t.nombres_completos)
                              .join(", ")
                          : "";

                      return (
                        <div
                          key={ev.id}
                          className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-bold">
                                  <Calendar className="w-3 h-3" />
                                  {formatEventDateLabel(ev.fecha)}
                                </span>
                                {timeLabel && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold">
                                    <Clock className="w-3 h-3" />
                                    {timeLabel}
                                  </span>
                                )}
                              </div>
                              <h5 className="text-xs font-extrabold text-slate-900">
                                {ev.titulo}
                              </h5>
                            </div>

                            {canManageCalendar && (
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openEditEventModal(ev)}
                                  title="Editar evento"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-blue-700 hover:bg-blue-50"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteConfirm({
                                      type: "evento",
                                      id: ev.id,
                                      name: ev.titulo,
                                    })
                                  }
                                  title="Eliminar evento"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>

                          {(() => {
                            const parsedDesc = parseEventDescription(ev.descripcion);
                            return (
                              <>
                                {parsedDesc.text && (
                                  <p className="text-[11px] text-slate-600 leading-relaxed">
                                    {parsedDesc.text}
                                  </p>
                                )}
                                {parsedDesc.imageUrl && (
                                  <img
                                    src={parsedDesc.imageUrl}
                                    alt={ev.titulo}
                                    className="w-full max-h-44 object-cover rounded-lg border border-slate-200 mt-1"
                                  />
                                )}
                              </>
                            );
                          })()}

                          <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between gap-2">
                            {ev.tipo_audiencia === "todos" ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-full">
                                <Globe className="w-3 h-3" />
                                Todos los docentes
                              </span>
                            ) : (
                              <span
                                title={recipientNames || undefined}
                                className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200/70 px-2 py-0.5 rounded-full"
                              >
                                <Users className="w-3 h-3" />
                                Grupo específico ({recipientsCount}{" "}
                                {recipientsCount === 1 ? "docente" : "docentes"})
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {(userRole === "directora" ||
            userRole === "admin" ||
            userRole === "rectorado") && (
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Tema Estacional y Fechas de Ecuador
                    </h3>
                    <p className="text-xs text-slate-500">
                      Configura las decoraciones festivas institucionales de forma automática según el calendario ecuatoriano o manualmente.
                    </p>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold">
                  Activo ahora:{" "}
                  {themeMode === "automatico"
                    ? resolveAutomaticEcuadorTheme()
                    : themeSelected}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-700">
                    Modo de activación
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={savingTheme}
                      onClick={() =>
                        handleSaveThemeConfig("automatico", themeSelected)
                      }
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
                        themeMode === "automatico"
                          ? "bg-blue-700 text-white border-blue-700"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      Modo Automático (Calendario Ecuador)
                    </button>
                    <button
                      type="button"
                      disabled={savingTheme}
                      onClick={() =>
                        handleSaveThemeConfig("manual", themeSelected)
                      }
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
                        themeMode === "manual"
                          ? "bg-blue-700 text-white border-blue-700"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      Modo Manual
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-700">
                    Festividad seleccionada (Modo Manual)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={themeSelected}
                      disabled={savingTheme}
                      onChange={(e) =>
                        handleSaveThemeConfig(
                          "manual",
                          e.target.value as SeasonalThemeKey
                        )
                      }
                      className="min-h-[44px] flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800"
                    >
                      <option value="ninguno">Normal (Sin decoración)</option>
                      <option value="navidad">Navidad (7 dic - 6 ene)</option>
                      <option value="fiestas_quito">
                        Fiestas de Quito (1 - 6 dic)
                      </option>
                      <option value="dia_maestro">
                        Día del Maestro Ecuatoriano (13 abr)
                      </option>
                      <option value="batalla_pichincha">
                        Batalla de Pichincha (22 - 25 may)
                      </option>
                      <option value="independencia">
                        10 de Agosto • Primer Grito de Independencia
                      </option>
                      <option value="dia_bandera">
                        Día de la Bandera (26 sep)
                      </option>
                    </select>
                    <button
                      type="button"
                      disabled={savingTheme}
                      onClick={() => handleSaveThemeConfig("manual", "ninguno")}
                      className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors"
                    >
                      Apagar
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* PESTAÑA 5: HISTORIAL DE AUDITORÍA (SOLO ADMIN Y DIRECTORA)                */}
      {/* ========================================================================= */}
      {activeTab === "auditoria" &&
        (userRole === "admin" || userRole === "directora") && (
          <div className="space-y-4">
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-blue-50 text-blue-700">
                  <History className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Historial de Auditoría (Últimos 200 registros)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Trazabilidad de cambios en calificaciones, asistencias y alertas DECE.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={auditTableFilter}
                  onChange={(e) => setAuditTableFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                >
                  <option value="ALL">Todas las tablas</option>
                  <option value="calificaciones">calificaciones</option>
                  <option value="asistencias">asistencias</option>
                  <option value="alertas_dece">alertas_dece</option>
                </select>

                <select
                  value={auditActionFilter}
                  onChange={(e) => setAuditActionFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                >
                  <option value="ALL">Todas las acciones</option>
                  <option value="INSERT">INSERT</option>
                  <option value="UPDATE">UPDATE</option>
                  <option value="DELETE">DELETE</option>
                </select>

                <select
                  value={auditTeacherFilter}
                  onChange={(e) => setAuditTeacherFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 max-w-[240px]"
                >
                  <option value="ALL">Todos los docentes / usuarios</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nombres_completos}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={fetchAuditLogs}
                  disabled={auditLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${auditLoading ? "animate-spin" : ""}`} />
                  <span>Actualizar</span>
                </button>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {auditLoading ? (
                <div className="p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
                  <span>Consultando historial_auditoria...</span>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                        <th className="py-3 px-4">Fecha y Hora</th>
                        <th className="py-3 px-4">Docente / Usuario</th>
                        <th className="py-3 px-4 text-center">Acción</th>
                        <th className="py-3 px-4">Tabla Afectada</th>
                        <th className="py-3 px-4">Comparación (Anterior vs Nuevo)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(() => {
                        const filtered = auditLogs.filter((row) => {
                          const tableName = String(
                            row.tabla_afectada || row.tabla || ""
                          ).toLowerCase();
                          const okTable =
                            auditTableFilter === "ALL" ||
                            tableName === auditTableFilter;

                          const actionVal = String(row.accion || "").toUpperCase();
                          const okAction =
                            auditActionFilter === "ALL" ||
                            actionVal === auditActionFilter;

                          const actorId = String(
                            row.usuario_id || row.docente_id || ""
                          );
                          const okTeacher =
                            auditTeacherFilter === "ALL" ||
                            actorId === auditTeacherFilter;

                          return okTable && okAction && okTeacher;
                        });

                        if (filtered.length === 0) {
                          return (
                            <tr>
                              <td
                                colSpan={5}
                                className="py-10 px-4 text-center text-xs text-slate-500"
                              >
                                Sin registros de auditoría para los filtros seleccionados.
                              </td>
                            </tr>
                          );
                        }

                        const formatSnapshot = (obj: any) => {
                          if (!obj || typeof obj !== "object") return "—";
                          const entries = Object.entries(obj).filter(
                            ([k]) =>
                              ![
                                "id",
                                "created_at",
                                "updated_at",
                                "acta_datos",
                              ].includes(k)
                          );
                          if (entries.length === 0) return "—";
                          return entries
                            .slice(0, 6)
                            .map(([k, v]) => `${k}: ${v === null ? "null" : String(v)}`)
                            .join(" • ");
                        };

                        return filtered.map((row) => {
                          const timestamp = row.creado_en || row.created_at;
                          const actorId = row.usuario_id || row.docente_id;
                          const matchedTeacher = teachers.find((t) => t.id === actorId);
                          const actorLabel =
                            row.usuario_nombre ||
                            row.usuario_correo ||
                            matchedTeacher?.nombres_completos ||
                            actorId ||
                            "Sistema";
                          const action = String(row.accion || "UPDATE").toUpperCase();
                          const tableName = row.tabla_afectada || row.tabla || "—";

                          return (
                            <tr key={row.id} className="hover:bg-slate-50 align-top">
                              <td className="py-3 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                                {timestamp
                                  ? new Date(timestamp).toLocaleString("es-EC")
                                  : "—"}
                              </td>
                              <td className="py-3 px-4 font-bold text-slate-900">
                                {actorLabel}
                              </td>
                              <td className="py-3 px-4 text-center">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                    action === "INSERT"
                                      ? "bg-emerald-100 text-emerald-800"
                                      : action === "DELETE"
                                      ? "bg-rose-100 text-rose-800"
                                      : "bg-amber-100 text-amber-800"
                                  }`}
                                >
                                  {action}
                                </span>
                              </td>
                              <td className="py-3 px-4 font-mono text-[11px] text-blue-800 font-bold">
                                {tableName}
                              </td>
                              <td className="py-3 px-4 text-[11px] space-y-1 max-w-md">
                                {row.datos_anteriores && (
                                  <div className="px-2 py-1 rounded bg-rose-50/70 border border-rose-200/70 text-rose-900">
                                    <span className="font-bold">Anterior: </span>
                                    <span className="font-mono">
                                      {formatSnapshot(row.datos_anteriores)}
                                    </span>
                                  </div>
                                )}
                                {row.datos_nuevos && (
                                  <div className="px-2 py-1 rounded bg-emerald-50/70 border border-emerald-200/70 text-emerald-900">
                                    <span className="font-bold">Nuevo: </span>
                                    <span className="font-mono">
                                      {formatSnapshot(row.datos_nuevos)}
                                    </span>
                                  </div>
                                )}
                                {!row.datos_anteriores && !row.datos_nuevos && (
                                  <span className="text-slate-400">Sin detalle</span>
                                )}
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

      {/* ========================================================================= */}
      {/* PESTAÑA 6: PAPELERA DE RECICLAJE (SOLO ADMIN Y DIRECTORA)                 */}
      {/* ========================================================================= */}
      {activeTab === "papelera" &&
        (userRole === "admin" || userRole === "directora") && (
          <div className="space-y-4">
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-50 text-amber-700">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Papelera de Reciclaje ({trashItems.length})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Registros con borrado lógico en notas, asistencias, alertas DECE, planificaciones y estudiantes.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={fetchTrashItems}
                disabled={trashLoading}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${trashLoading ? "animate-spin" : ""}`} />
                <span>Actualizar</span>
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {trashLoading ? (
                <div className="p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
                  <span>Consultando registros en papelera...</span>
                </div>
              ) : trashItems.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  La papelera está vacía. No existen registros eliminados lógicamente.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                        <th className="py-3 px-4">Tabla</th>
                        <th className="py-3 px-4">Registro</th>
                        <th className="py-3 px-4">Detalle</th>
                        <th className="py-3 px-4">Fecha de Eliminación</th>
                        <th className="py-3 px-4 text-right">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {trashItems.map((item) => (
                        <tr key={`${item.tabla}-${item.id}`} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-mono text-[11px] font-bold text-blue-800">
                            {item.tabla}
                          </td>
                          <td className="py-3 px-4 font-bold text-slate-900">
                            {item.titulo}
                          </td>
                          <td className="py-3 px-4 text-slate-600">
                            {item.detalle || "—"}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                            {item.eliminado_en
                              ? new Date(item.eliminado_en).toLocaleString("es-EC")
                              : "—"}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              disabled={restoringId === item.id}
                              onClick={() => handleRestoreTrashItem(item)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold disabled:opacity-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>
                                {restoringId === item.id ? "Restaurando..." : "Restaurar"}
                              </span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

      {/* ========================================================================= */}
      {/* MODAL: CREAR / EDITAR DOCENTE Y CREDENCIALES                              */}
      {/* ========================================================================= */}
      {showTeacherModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
              <h3 className="text-sm font-bold text-slate-900">
                {editingTeacher ? "Editar Perfil Docente" : "Crear Docente y Generar Credenciales"}
              </h3>
              <button
                onClick={() => {
                  setShowTeacherModal(false);
                  setEditingTeacher(null);
                }}
                className="p-1 rounded text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTeacher} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Nombres y Apellidos Completos: *
                  </label>
                  <input
                    name="nombres_completos"
                    type="text"
                    required
                    defaultValue={editingTeacher?.nombres_completos || ""}
                    placeholder="Ej. MSc. Ivone Jaqueline Pilco Fernandez"
                    className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Cédula de Identidad:
                  </label>
                  <input
                    name="cedula"
                    type="text"
                    defaultValue={editingTeacher?.cedula || ""}
                    placeholder="Ej. 0201862000"
                    className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Teléfono Celular:
                  </label>
                  <input
                    name="telefono"
                    type="text"
                    defaultValue={editingTeacher?.telefono || ""}
                    placeholder="Ej. 0992191552"
                    className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Correo Institucional (Acceso al Sistema y Teams): *
                  </label>
                  <input
                    id="input_correo"
                    name="correo"
                    type="email"
                    required
                    defaultValue={editingTeacher?.correo || ""}
                    placeholder="Ej. ivone.pilco@uepichincha.edu.ec o @docentes.educacion.edu.ec"
                    className="w-full px-3 py-2 text-xs font-mono font-semibold rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <div className="mt-1 flex items-center justify-between text-[10px]">
                    <span className="text-slate-400">Para docentes sin correo MINEDEC, usar dominio interno.</span>
                    <button
                      type="button"
                      onClick={() => {
                        const nameEl = document.querySelector('input[name="nombres_completos"]') as HTMLInputElement;
                        const emailEl = document.getElementById("input_correo") as HTMLInputElement;
                        if (nameEl && emailEl && nameEl.value) {
                          const parts = nameEl.value.toLowerCase().replace(/^(msc|lic|ing|dr)\.?\s+/i, "").trim().split(/\s+/);
                          const user = `${parts[0]}.${parts[parts.length - 1]}`;
                          emailEl.value = `${user}@uepichincha.edu.ec`;
                        }
                      }}
                      className="text-blue-700 font-bold hover:underline"
                    >
                      Autogenerar @uepichincha.edu.ec
                    </button>
                  </div>
                </div>

                <div className="col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Contraseña de Acceso: {editingTeacher ? "" : "*"}
                  </label>
                  <div className="relative">
                    <input
                      name="password"
                      type={showTeacherPassword ? "text" : "password"}
                      value={teacherPassword}
                      onChange={(e) => setTeacherPassword(e.target.value)}
                      required={!editingTeacher}
                      minLength={6}
                      placeholder={
                        editingTeacher
                          ? "Escribir nueva contraseña (mín. 6 caracteres)"
                          : "Mínimo 6 caracteres"
                      }
                      className="w-full pl-3 pr-10 py-2 text-xs font-mono font-semibold rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTeacherPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                      title={showTeacherPassword ? "Ocultar contraseña" : "Ver contraseña"}
                    >
                      {showTeacherPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  {editingTeacher && !editingTeacher.password_visible ? (
                    <p className="text-[10px] text-amber-700 font-medium mt-1">
                      No registrada aún — escribe una nueva para asignarla y visualizarla.
                    </p>
                  ) : (
                    <p className="text-[10px] text-slate-400 mt-1">
                      Se sincroniza directamente con la cuenta de inicio de sesión (Supabase Auth).
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Cargo Institucional:
                  </label>
                  <input
                    name="cargo"
                    type="text"
                    defaultValue={editingTeacher?.cargo || "Docente Titular"}
                    placeholder="Ej. Docente 6.º EGB"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Rol en Plataforma:
                  </label>
                  <select
                    name="rol"
                    defaultValue={editingTeacher?.rol || "docente"}
                    className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="docente">Docente Titular</option>
                    <option value="admin">Directora / Administrador</option>
                  </select>
                </div>

                <div className="col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Título Académico:
                  </label>
                  <input
                    name="titulo_academico"
                    type="text"
                    defaultValue={editingTeacher?.titulo_academico || ""}
                    placeholder="Ej. Licenciada en Ciencias de la Educación"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowTeacherModal(false);
                    setEditingTeacher(null);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingTeacher}
                  className="px-5 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-xl shadow-sm disabled:opacity-50"
                >
                  {savingTeacher
                    ? "Guardando..."
                    : editingTeacher
                    ? "Guardar Cambios"
                    : "Crear Credenciales"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: CREAR / EDITAR CURSO                                               */}
      {/* ========================================================================= */}
      {showCourseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
              <h3 className="text-sm font-bold text-slate-900">
                {editingCourse ? "Editar Curso" : "Nuevo Grado / Curso"}
              </h3>
              <button onClick={() => setShowCourseModal(false)} className="p-1 rounded text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCourse} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nombre del Curso: *
                </label>
                <input
                  name="nombre"
                  type="text"
                  required
                  defaultValue={editingCourse?.nombre || ""}
                  placeholder="Ej. 5.º EGB o 1.º BT"
                  className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nivel Educativo: *
                </label>
                <select
                  name="nivel"
                  defaultValue={editingCourse?.nivel || "Basica Media"}
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white"
                >
                  <option value="Educacion Inicial">Educación Inicial</option>
                  <option value="Basica Preparatoria">Básica Preparatoria</option>
                  <option value="Basica Elemental">Básica Elemental</option>
                  <option value="Basica Media">Básica Media</option>
                  <option value="Basica Superior">Básica Superior</option>
                  <option value="Bachillerato Tecnico">Bachillerato Técnico</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Especialidad (opcional):
                </label>
                <input
                  name="especialidad"
                  type="text"
                  defaultValue={editingCourse?.especialidad || ""}
                  placeholder="Ej. Produccion Agropecuaria Sostenible"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Orden de Grado (1 a 15): *
                </label>
                <input
                  name="orden"
                  type="number"
                  required
                  defaultValue={editingCourse?.orden || courses.length + 1}
                  className="w-full px-3 py-2 text-xs font-mono font-bold rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Docente Tutor Titular:
                </label>
                <select
                  name="tutor_id"
                  defaultValue={editingCourse?.tutor_id || ""}
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white"
                >
                  <option value="">Sin Asignar</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nombres_completos}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCourseModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-xl shadow-sm"
                >
                  Guardar Curso
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: CREAR / EDITAR ASIGNATURA                                          */}
      {/* ========================================================================= */}
      {showSubjectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-blue-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  {editingSubject ? "Editar Asignatura" : "Nueva Materia / Asignatura"}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeSubjectModal}
                disabled={savingSubject}
                className="p-1 rounded text-slate-400 hover:text-slate-600 disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSubject} className="p-6 space-y-4">
              {subjectFormError && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{subjectFormError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nombre de la Materia / Asignatura: *
                </label>
                <input
                  name="nombre"
                  type="text"
                  required
                  value={subjectName}
                  onChange={(e) => {
                    setSubjectName(e.target.value);
                    if (subjectFormError) setSubjectFormError(null);
                  }}
                  placeholder="Ej. Matemática, Biología, Lengua y Literatura"
                  className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Área Académica: *
                </label>
                <input
                  name="area"
                  type="text"
                  list="subject-areas-list"
                  value={subjectArea}
                  onChange={(e) => setSubjectArea(e.target.value)}
                  placeholder="Ej. Ciencias Naturales, Matemática, Interdisciplinar"
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <datalist id="subject-areas-list">
                  <option value="Ciencias Naturales" />
                  <option value="Lengua y Literatura" />
                  <option value="Matemática" />
                  <option value="Estudios Sociales" />
                  <option value="Educación Cultural y Artística" />
                  <option value="Educación Física" />
                  <option value="Lengua Extranjera (Inglés)" />
                  <option value="Interdisciplinar" />
                  <option value="Técnica Agropecuaria" />
                  <option value="Tronco Común" />
                </datalist>
                <p className="text-[10px] text-slate-400 mt-1">
                  Selecciona una sugerencia o escribe el área correspondiente (por defecto: Tronco Común).
                </p>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={closeSubjectModal}
                  disabled={savingSubject}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingSubject}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-xl shadow-sm disabled:opacity-50"
                >
                  {savingSubject && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {savingSubject
                      ? "Guardando..."
                      : editingSubject
                      ? "Guardar Cambios"
                      : "Crear Asignatura"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ASIGNAR CARGA DOCENTE                                              */}
      {/* ========================================================================= */}
      {showAssignmentModal && activeTeacherForAssign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
              <h3 className="text-sm font-bold text-slate-900">
                Asignar Carga Horaria: {activeTeacherForAssign.nombres_completos.split(" ")[0]}
              </h3>
              <button onClick={() => setShowAssignmentModal(false)} className="p-1 rounded text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAssignment} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Grado / Curso: *
                </label>
                <select
                  name="curso_id"
                  required
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Materia / Asignatura: *
                </label>
                <select
                  name="asignatura_id"
                  required
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nombre} ({s.area})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Horas Pedagógicas Semanales:
                </label>
                <input
                  name="horas_semanales"
                  type="number"
                  defaultValue={4}
                  min={1}
                  max={30}
                  className="w-full px-3 py-2 text-xs font-mono font-bold rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAssignmentModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-xl shadow-sm"
                >
                  Asignar Carga
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: EDITAR CARPETA DRIVE DEL DOCENTE                                   */}
      {/* ========================================================================= */}
      {driveModalTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2">
                <FolderOpen className="w-5 h-5 text-amber-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Carpeta Google Drive • {driveModalTeacher.nombres_completos}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDriveModalTeacher(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDriveUrl} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Enlace de Carpeta Google Drive (`carpeta_drive_url`):
                </label>
                <input
                  type="url"
                  value={driveUrlDraft}
                  onChange={(e) => setDriveUrlDraft(e.target.value)}
                  placeholder="https://drive.google.com/drive/folders/..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Deja vacío para desvincular la carpeta. Solo este docente verá este enlace en su módulo de Planificaciones.
                </p>
              </div>

              {driveUrlDraft.trim() && /^https?:\/\//i.test(driveUrlDraft.trim()) && (
                <a
                  href={driveUrlDraft.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Probar enlace en nueva pestaña</span>
                </a>
              )}

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDriveModalTeacher(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingDrive}
                  className="px-5 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-xl shadow-sm disabled:opacity-50"
                >
                  {savingDrive ? "Guardando..." : "Guardar Carpeta"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Carnet QR */}
      {activeStudentForCard && (
        <StudentIdCardModal
          student={activeStudentForCard}
          onClose={() => setActiveStudentForCard(null)}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL: AGREGAR EVENTO AL CALENDARIO INSTITUCIONAL                         */}
      {/* ========================================================================= */}
      {showEventModal && canManageCalendar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50 shrink-0">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-5 h-5 text-blue-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  Agregar Evento al Calendario
                </h3>
              </div>
              <button
                type="button"
                onClick={closeEventModal}
                disabled={savingEvent}
                className="p-1 rounded text-slate-400 hover:text-slate-600 disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEvent} className="p-6 space-y-4 overflow-y-auto">
              {eventFormError && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{eventFormError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Título del Evento: *
                </label>
                <input
                  type="text"
                  required
                  value={eventTitle}
                  onChange={(e) => {
                    setEventTitle(e.target.value);
                    if (eventFormError) setEventFormError(null);
                  }}
                  placeholder="Ej. Junta de Área Técnica o Entrega de Notas Trimestre 1"
                  className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Fecha: *
                  </label>
                  <input
                    type="date"
                    required
                    value={eventDate}
                    onChange={(e) => {
                      setEventDate(e.target.value);
                      if (eventFormError) setEventFormError(null);
                    }}
                    className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Hora de Inicio (opcional):
                  </label>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={eventHour12}
                      onChange={(e) => setEventHour12(e.target.value)}
                      className="w-full px-2 py-2 text-xs font-bold rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="">--</option>
                      {Array.from({ length: 12 }, (_, idx) => {
                        const val = String(idx + 1).padStart(2, "0");
                        return (
                          <option key={val} value={val}>
                            {val}
                          </option>
                        );
                      })}
                    </select>
                    <span className="text-xs font-black text-slate-500">:</span>
                    <select
                      value={eventMinute}
                      onChange={(e) => setEventMinute(e.target.value)}
                      disabled={!eventHour12}
                      className="w-full px-2 py-2 text-xs font-bold rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:opacity-50"
                    >
                      {Array.from({ length: 60 }, (_, idx) => {
                        const val = String(idx).padStart(2, "0");
                        return (
                          <option key={val} value={val}>
                            {val}
                          </option>
                        );
                      })}
                    </select>
                    <select
                      value={eventPeriod}
                      onChange={(e) =>
                        setEventPeriod(e.target.value === "PM" ? "PM" : "AM")
                      }
                      disabled={!eventHour12}
                      className="px-2.5 py-2 text-xs font-black rounded-xl border border-slate-300 bg-slate-50 text-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:opacity-50"
                    >
                      <option value="AM">AM</option>
                      <option value="PM">PM</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  Descripción (opcional):
                </label>
                <textarea
                  rows={2}
                  value={eventDescription}
                  onChange={(e) => setEventDescription(e.target.value)}
                  placeholder="Detalles, lugar o indicaciones para los asistentes..."
                  className="w-full px-3 py-2 text-xs font-medium rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />

                <div className="p-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
                      <ImageIcon className="w-3.5 h-3.5 text-blue-700" />
                      <span>Imagen adjunta (opcional • JPG, PNG, WEBP)</span>
                    </span>
                    <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer">
                      <Upload className="w-3 h-3" />
                      <span>{eventImagePreview ? "Cambiar" : "Subir imagen"}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          if (f.size > 3 * 1024 * 1024) {
                            showToast("La imagen no debe superar 3 MB.", "error");
                            return;
                          }
                          setEventImageFile(f);
                          setEventImagePreview(URL.createObjectURL(f));
                        }}
                      />
                    </label>
                  </div>

                  {eventImagePreview && (
                    <div className="relative">
                      <img
                        src={eventImagePreview}
                        alt="Vista previa"
                        className="w-full max-h-40 object-cover rounded-lg border border-slate-200"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setEventImageFile(null);
                          setEventImagePreview(null);
                          setEventExistingImageUrl(null);
                        }}
                        className="mt-1.5 text-[11px] font-bold text-rose-700 hover:underline"
                      >
                        Quitar imagen
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2.5">
                <label className="block text-xs font-bold text-slate-700">
                  Destinatarios del Evento: *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEventAudience("todos");
                      if (eventFormError) setEventFormError(null);
                    }}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      eventAudience === "todos"
                        ? "border-blue-600 bg-blue-50 ring-2 ring-blue-500/20"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      <Globe className="w-4 h-4 text-emerald-600" />
                      <span>Todos los docentes</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Visible de forma general para todo el personal docente.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEventAudience("grupo");
                      if (eventFormError) setEventFormError(null);
                    }}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      eventAudience === "grupo"
                        ? "border-blue-600 bg-blue-50 ring-2 ring-blue-500/20"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      <Users className="w-4 h-4 text-indigo-600" />
                      <span>Grupo específico</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Solo los docentes seleccionados verán este evento.
                    </p>
                  </button>
                </div>

                {eventAudience === "grupo" && (
                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-700">
                        Seleccionar docentes ({eventRecipientIds.length} seleccionados)
                      </span>
                      {eventRecipientIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setEventRecipientIds([])}
                          className="text-[11px] font-bold text-rose-600 hover:underline"
                        >
                          Limpiar selección
                        </button>
                      )}
                    </div>

                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={eventTeacherSearch}
                        onChange={(e) => setEventTeacherSearch(e.target.value)}
                        placeholder="Buscar docente por nombre, correo o cargo..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                      {filteredEventTeachers.length === 0 ? (
                        <p className="text-[11px] text-slate-500 text-center py-3">
                          No se encontraron docentes con ese criterio.
                        </p>
                      ) : (
                        filteredEventTeachers.map((t) => {
                          const checked = eventRecipientIds.includes(t.id);
                          return (
                            <label
                              key={t.id}
                              className={`flex items-center gap-2.5 p-2 rounded-lg border cursor-pointer transition-colors ${
                                checked
                                  ? "bg-blue-50 border-blue-300"
                                  : "bg-white border-slate-200 hover:bg-slate-50"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleEventRecipient(t.id)}
                                className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold text-slate-800 truncate">
                                  {t.nombres_completos}
                                </p>
                                <p className="text-[10px] text-slate-500 truncate">
                                  {t.cargo || "Docente"} {t.correo ? `• ${t.correo}` : ""}
                                </p>
                              </div>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={closeEventModal}
                  disabled={savingEvent}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingEvent}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-xl shadow-sm disabled:opacity-50"
                >
                  {savingEvent && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{savingEvent ? "Guardando..." : "Guardar Evento"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: CONFIRMACION DE ELIMINACION                                        */}
      {/* ========================================================================= */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl p-6 border border-slate-200 text-center">
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center mx-auto mb-3">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-slate-900">
              ¿Eliminar {deleteConfirm.type}?
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Se eliminará <strong className="text-slate-800">{deleteConfirm.name}</strong> de la base de datos institucional.
            </p>
            <div className="flex items-center justify-center gap-3 mt-5">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Cancelar
              </button>
              <button
                onClick={executeDelete}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-xl shadow-sm"
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
