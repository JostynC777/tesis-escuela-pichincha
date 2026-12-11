"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { findPerfilUsuario } from "@/lib/roleScope";
import {
  Curso,
  Asignatura,
  PerfilUsuario,
  Planificacion,
} from "@/types/database.types";
import {
  BookOpen,
  Calendar,
  Upload,
  Download,
  Eye,
  FileText,
  Filter,
  Search,
  CheckCircle2,
  AlertTriangle,
  Clock,
  RotateCcw,
  ExternalLink,
  Plus,
  X,
  FileCheck,
  ChevronRight,
  Maximize2,
  Minimize2,
  Copy,
  Check,
  Loader2,
  School,
  Sparkles,
  ArrowRight,
  Send,
  Layers,
  FolderOpen,
  Link2,
  LayoutGrid,
  List,
  RefreshCw,
  Trash2,
} from "lucide-react";

interface PlanificacionSemana {
  id: string;
  docente_id: string;
  curso_id?: string | null;
  asignatura_id?: string | null;
  curso_nombre?: string | null;
  asignatura_nombre?: string | null;
  numero_semana: number;
  titulo: string;
  resumen?: string | null;
  contenido?: string | null;
  archivo_url: string;
  archivo_nombre?: string | null;
  archivo_tipo?: string | null;
  tema_visto: boolean;
  visto_en?: string | null;
  created_at?: string;
}

const INSTITUTIONAL_DRIVE_URL =
  "https://drive.google.com/drive/folders/1HkaucPe1FhnyhaZbLqoZJF7Qp-s5yYq8";

function extractDriveFolderId(url: string | null | undefined): string | null {
  const raw = (url || "").trim();
  if (!raw) return null;

  const folderMatch = raw.match(/\/folders\/([a-zA-Z0-9_-]+)/i);
  if (folderMatch?.[1]) return folderMatch[1];

  const idParamMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
  if (idParamMatch?.[1]) return idParamMatch[1];

  return null;
}

function parsePlanResource(url: string | null | undefined): {
  type: "pdf" | "drive_file" | "drive_folder" | "none";
  embedUrl: string;
  originalUrl: string;
} {
  const raw = (url || "").trim();
  if (!raw) return { type: "none", embedUrl: "", originalUrl: "" };

  const folderMatch = raw.match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([a-zA-Z0-9_-]+)/i);
  if (folderMatch) {
    return { type: "drive_folder", embedUrl: "", originalUrl: raw };
  }

  const fileMatch = raw.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (fileMatch) {
    return {
      type: "drive_file",
      embedUrl: `https://drive.google.com/file/d/${fileMatch[1]}/preview`,
      originalUrl: raw,
    };
  }

  const openIdMatch = raw.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/i);
  if (openIdMatch) {
    return {
      type: "drive_file",
      embedUrl: `https://drive.google.com/file/d/${openIdMatch[1]}/preview`,
      originalUrl: raw,
    };
  }

  if (/docs\.google\.com\//i.test(raw)) {
    const previewUrl = raw.replace(/\/(edit|view)(\?.*)?$/i, "/preview");
    return { type: "drive_file", embedUrl: previewUrl, originalUrl: raw };
  }

  return { type: "pdf", embedUrl: raw, originalUrl: raw };
}

// Helper para calcular fechas sugeridas de una semana escolar (Ciclo Sierra 2026-2027 inicia 21 Sep 2026)
function getSuggestedWeekDates(weekNumber: number): { start: string; end: string; label: string } {
  const baseDate = new Date(2026, 8, 21); // 21 Septiembre 2026
  const daysOffset = (weekNumber - 1) * 7;
  const startDate = new Date(baseDate);
  startDate.setDate(baseDate.getDate() + daysOffset);

  const endDate = new Date(startDate);
  endDate.setDate(startDate.getDate() + 4); // Viernes

  const format = (d: Date) => d.toISOString().split("T")[0];
  const formatHuman = (d: Date) =>
    d.toLocaleDateString("es-EC", { day: "numeric", month: "short" });

  return {
    start: format(startDate),
    end: format(endDate),
    label: `${formatHuman(startDate)} al ${formatHuman(endDate)}`,
  };
}

export default function PlanificacionesSemanalesPage() {
  const router = useRouter();
  const [weeklyPlans, setWeeklyPlans] = useState<PlanificacionSemana[]>([]);
  const [courses, setCourses] = useState<Curso[]>([]);
  const [subjects, setSubjects] = useState<Asignatura[]>([]);
  const [teachers, setTeachers] = useState<PerfilUsuario[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const [authUid, setAuthUid] = useState<string>("");
  const [currentUserId, setCurrentUserId] = useState<string>("");
  const [currentUserRole, setCurrentUserRole] = useState<string>("docente");
  const [currentUserName, setCurrentUserName] = useState<string>("Docente");
  const [carpetaDriveUrl, setCarpetaDriveUrl] = useState<string | null>(null);
  const [roleLoaded, setRoleLoaded] = useState<boolean>(false);

  const [selectedWeekFilter, setSelectedWeekFilter] = useState<string>("ALL");
  const [selectedCourseFilter, setSelectedCourseFilter] = useState<string>("ALL");
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState<string>("ALL");
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState<string>("");

  const [showUploadModal, setShowUploadModal] = useState<boolean>(false);
  const [fullDocumentModal, setFullDocumentModal] = useState<PlanificacionSemana | null>(null);
  const [togglingTopicId, setTogglingTopicId] = useState<string | null>(null);
  const [deletingWeekId, setDeletingWeekId] = useState<string | null>(null);

  const [uploadSourceMode, setUploadSourceMode] = useState<"storage" | "drive">("storage");
  const [driveUrlInput, setDriveUrlInput] = useState<string>("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Pestañas y Visor Google Drive embebido
  const [activeTab, setActiveTab] = useState<"drive" | "platform">("drive");
  const [driveViewMode, setDriveViewMode] = useState<"list" | "grid">("list");
  const [driveReloadKey, setDriveReloadKey] = useState<number>(0);
  const [selectedDirectiveTeacherId, setSelectedDirectiveTeacherId] = useState<string>("ROOT");

  // Toast
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);

  const showToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadInitialData = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      let authUserId = "";
      let email = "";
      try {
        const { data: authData } = await supabase.auth.getUser();
        if (authData?.user?.id) authUserId = authData.user.id;
        if (authData?.user?.email) email = authData.user.email;
      } catch {}

      if (!email && typeof window !== "undefined") {
        email =
          sessionStorage.getItem("escuela_user_email") ||
          localStorage.getItem("escuela_user_email") ||
          "";
      }

      setAuthUid(authUserId);
      let activeTeacherId = "";
      let activeRole = "docente";

      if (authUserId || email) {
        const profile = await findPerfilUsuario(authUserId, email);

        if (profile) {
          activeTeacherId = profile.id;
          activeRole = String(profile.rol || "docente").trim().toLowerCase();
          setCurrentUserId(profile.id);
          setCurrentUserRole(activeRole);
          setCurrentUserName(profile.nombres_completos || "Docente");
          const cleanDrive = profile.carpeta_drive_url?.trim() || null;
          setCarpetaDriveUrl(cleanDrive);
        }
      }
      setRoleLoaded(true);

      const isDirective =
        activeRole === "directora" ||
        activeRole === "admin" ||
        activeRole === "rectorado";

      if (isDirective) {
        router.replace("/dashboard/admin");
        return;
      }

      const ownerIds = Array.from(
        new Set([authUserId, activeTeacherId].filter(Boolean))
      );

      if (ownerIds.length === 0) {
        const [coursesRes, subjectsRes] = await Promise.all([
          supabase.from("cursos").select("*").order("orden"),
          supabase.from("asignaturas").select("*").order("nombre"),
        ]);
        if (coursesRes.data) setCourses(coursesRes.data as unknown as Curso[]);
        if (subjectsRes.data) setSubjects(subjectsRes.data as unknown as Asignatura[]);
        setTeachers([]);
        setWeeklyPlans([]);
        setLoading(false);
        return;
      }

      const [coursesRes, subjectsRes, weeklyRes] = await Promise.all([
        supabase.from("cursos").select("*").order("orden"),
        supabase.from("asignaturas").select("*").order("nombre"),
        (supabase as any)
          .from("planificaciones_semanas")
          .select("*")
          .in("docente_id", ownerIds)
          .order("numero_semana", { ascending: true })
          .order("created_at", { ascending: true }),
      ]);

      if (coursesRes.data) setCourses(coursesRes.data as unknown as Curso[]);
      if (subjectsRes.data) setSubjects(subjectsRes.data as unknown as Asignatura[]);

      if (weeklyRes.error) throw weeklyRes.error;
      setWeeklyPlans((weeklyRes.data || []) as PlanificacionSemana[]);
    } catch (err: any) {
      setLoadError(
        err?.message ||
          "No se pudieron cargar las semanas planificadas desde Supabase."
      );
      showToast(
        "Error al conectar con Supabase: " + (err?.message || "Error de red"),
        "error"
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInitialData();
  }, []);

  const filteredWeeklyPlans = useMemo(() => {
    return weeklyPlans
      .filter((w) => {
        const courseLabel =
          w.curso_nombre ||
          courses.find((c) => c.id === w.curso_id)?.nombre ||
          "";
        const subjectLabel =
          w.asignatura_nombre ||
          subjects.find((s) => s.id === w.asignatura_id)?.nombre ||
          "";
        const summaryText = w.resumen || w.contenido || "";
        const q = searchTerm.trim().toLowerCase();

        const matchesSearch =
          q === "" ||
          w.titulo.toLowerCase().includes(q) ||
          summaryText.toLowerCase().includes(q) ||
          courseLabel.toLowerCase().includes(q) ||
          subjectLabel.toLowerCase().includes(q) ||
          `semana ${w.numero_semana}`.includes(q);

        const matchesWeek =
          selectedWeekFilter === "ALL" ||
          String(w.numero_semana) === selectedWeekFilter;

        const matchesCourse =
          selectedCourseFilter === "ALL" || w.curso_id === selectedCourseFilter;

        const matchesSubject =
          selectedSubjectFilter === "ALL" ||
          w.asignatura_id === selectedSubjectFilter;

        const matchesStatus =
          selectedStatusFilter === "ALL" ||
          (selectedStatusFilter === "VISTO" && Boolean(w.tema_visto)) ||
          (selectedStatusFilter === "NO_VISTO" && !w.tema_visto);

        return (
          matchesSearch &&
          matchesWeek &&
          matchesCourse &&
          matchesSubject &&
          matchesStatus
        );
      })
      .sort((a, b) => a.numero_semana - b.numero_semana);
  }, [
    weeklyPlans,
    courses,
    subjects,
    searchTerm,
    selectedWeekFilter,
    selectedCourseFilter,
    selectedSubjectFilter,
    selectedStatusFilter,
  ]);

  const progressStats = useMemo(() => {
    const total = filteredWeeklyPlans.length;
    const seen = filteredWeeklyPlans.filter((w) => Boolean(w.tema_visto)).length;
    const pct = total > 0 ? Math.round((seen / total) * 100) : 0;
    return { total, seen, pct };
  }, [filteredWeeklyPlans]);

  const groupedByWeek = useMemo(() => {
    const groups = new Map<number, PlanificacionSemana[]>();
    for (const item of filteredWeeklyPlans) {
      const list = groups.get(item.numero_semana) || [];
      list.push(item);
      groups.set(item.numero_semana, list);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => a - b);
  }, [filteredWeeklyPlans]);

  const handleToggleTemaVisto = async (item: PlanificacionSemana) => {
    const nextValue = !item.tema_visto;
    const nextTimestamp = nextValue ? new Date().toISOString() : null;
    setTogglingTopicId(item.id);
    setWeeklyPlans((prev) =>
      prev.map((w) =>
        w.id === item.id
          ? { ...w, tema_visto: nextValue, visto_en: nextTimestamp }
          : w
      )
    );
    try {
      const { error } = await (supabase as any)
        .from("planificaciones_semanas")
        .update({ tema_visto: nextValue, visto_en: nextTimestamp })
        .eq("id", item.id);
      if (error) throw error;
      showToast(
        nextValue
          ? `Semana ${item.numero_semana} marcada como Tema Visto`
          : `Semana ${item.numero_semana} marcada como No Visto`,
        "success"
      );
    } catch (err: any) {
      setWeeklyPlans((prev) =>
        prev.map((w) => (w.id === item.id ? item : w))
      );
      showToast(
        "No se pudo actualizar el estado del tema: " + (err?.message || ""),
        "error"
      );
    } finally {
      setTogglingTopicId(null);
    }
  };

  const handleDeleteWeeklyPlan = async (item: PlanificacionSemana) => {
    setDeletingWeekId(item.id);
    try {
      const { error } = await (supabase as any)
        .from("planificaciones_semanas")
        .delete()
        .eq("id", item.id);
      if (error) throw error;
      setWeeklyPlans((prev) => prev.filter((w) => w.id !== item.id));
      showToast(`Semana ${item.numero_semana} eliminada.`, "info");
    } catch (err: any) {
      showToast("Error al eliminar: " + (err?.message || ""), "error");
    } finally {
      setDeletingWeekId(null);
    }
  };

  const handleUploadNewPlan = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setUploadError(null);
    setIsUploading(true);

    const formEl = e.currentTarget;
    const formData = new FormData(formEl);
    const semana_numero = String(formData.get("semana_numero") || "").trim();
    const curso_id = String(formData.get("curso_id") || "");
    const asignatura_id = String(formData.get("asignatura_id") || "");
    const titulo = String(formData.get("titulo") || "").trim();

    try {
      const courseObj = courses.find((c) => c.id === curso_id);
      const subjectObj = subjects.find((s) => s.id === asignatura_id);

      if (uploadSourceMode === "drive") {
        const rawDriveUrl = driveUrlInput.trim();
        if (
          !rawDriveUrl ||
          !/^https?:\/\/(drive|docs)\.google\.com\//i.test(rawDriveUrl)
        ) {
          setUploadError(
            "Ingresa un enlace válido de Google Drive o Google Docs."
          );
          setIsUploading(false);
          return;
        }
        const weekNum = parseInt(semana_numero || "1", 10) || 1;
        const ownerId = authUid || currentUserId;
        if (!ownerId) {
          setUploadError("No se pudo identificar tu sesión docente.");
          setIsUploading(false);
          return;
        }

        const { error } = await (supabase as any)
          .from("planificaciones_semanas")
          .insert([
            {
              docente_id: ownerId,
              curso_id: curso_id || null,
              asignatura_id: asignatura_id || null,
              curso_nombre: courseObj?.nombre || null,
              asignatura_nombre: subjectObj?.nombre || null,
              numero_semana: weekNum,
              titulo:
                titulo ||
                `Semana ${weekNum} - ${subjectObj?.nombre || "Planificación"}`,
              resumen: "Documento vinculado desde Google Drive.",
              archivo_url: rawDriveUrl,
              archivo_nombre: "Enlace Google Drive",
              archivo_tipo: "drive",
              tema_visto: false,
              visto_en: null,
            },
          ]);

        if (error) throw error;

        showToast(
          `Enlace de Google Drive vinculado a Semana ${weekNum}`,
          "success"
        );
        setShowUploadModal(false);
        setDriveUrlInput("");
        setActiveTab("platform");
        await loadInitialData();
        return;
      }

      const file = formData.get("pdf_file") as File | null;
      if (!file || file.size === 0) {
        setUploadError("Debes seleccionar un archivo PDF o Word (.docx).");
        setIsUploading(false);
        return;
      }

      const lower = file.name.toLowerCase();
      if (!lower.endsWith(".pdf") && !lower.endsWith(".docx")) {
        setUploadError("Solo se permiten archivos .pdf o .docx.");
        setIsUploading(false);
        return;
      }

      if (file.size > 15 * 1024 * 1024) {
        setUploadError("El archivo no debe exceder los 15 MB.");
        setIsUploading(false);
        return;
      }

      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      if (!accessToken) {
        setUploadError("Tu sesión expiró. Inicia sesión nuevamente.");
        setIsUploading(false);
        return;
      }

      const apiForm = new FormData();
      apiForm.append("file", file);
      apiForm.append("curso_id", curso_id);
      apiForm.append("curso_nombre", courseObj?.nombre || "");
      apiForm.append("asignatura_id", asignatura_id);
      apiForm.append("asignatura_nombre", subjectObj?.nombre || "");
      apiForm.append("titulo", titulo);
      apiForm.append("semana_numero", semana_numero);

      const response = await fetch("/api/planificaciones/analizar", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        body: apiForm,
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          result?.error || "No se pudo analizar ni guardar la planificación."
        );
      }

      showToast(
        `Archivo analizado: ${result.semanas_detectadas || 1} semana(s) clasificada(s) en plataforma.`,
        "success"
      );
      setShowUploadModal(false);
      setDriveUrlInput("");
      setActiveTab("platform");
      await loadInitialData();
    } catch (err: any) {
      setUploadError(err?.message || "Error al procesar la planificación.");
    } finally {
      setIsUploading(false);
    }
  };

  const weekNumbers = Array.from({ length: 40 }, (_, i) => i + 1);

  const normalizedRole = currentUserRole.trim().toLowerCase();
  const isDirectiveRole =
    roleLoaded &&
    (normalizedRole === "directora" ||
      normalizedRole === "admin" ||
      normalizedRole === "rectorado");

  const activeDriveContext = useMemo(() => {
    if (!roleLoaded) {
      return {
        folderId: null as string | null,
        folderUrl: null as string | null,
        label: "Cargando carpeta...",
        emptyMessage: "Cargando información de tu carpeta de Google Drive...",
      };
    }

    if (isDirectiveRole) {
      if (selectedDirectiveTeacherId === "ROOT") {
        return {
          folderId: extractDriveFolderId(INSTITUTIONAL_DRIVE_URL),
          folderUrl: INSTITUTIONAL_DRIVE_URL,
          label: "Carpeta Raíz Institucional (PLANIFICACIONES)",
          emptyMessage: "No se pudo resolver la carpeta raíz institucional de Google Drive.",
        };
      }
      const chosenTeacher = teachers.find((t) => t.id === selectedDirectiveTeacherId);
      const teacherUrl = chosenTeacher?.carpeta_drive_url?.trim() || null;
      return {
        folderId: extractDriveFolderId(teacherUrl),
        folderUrl: teacherUrl,
        label: chosenTeacher
          ? `Carpeta de ${chosenTeacher.nombres_completos}`
          : "Carpeta del docente",
        emptyMessage: chosenTeacher
          ? `La carpeta de Drive de ${chosenTeacher.nombres_completos} aún no ha sido vinculada.`
          : "No se encontró el docente seleccionado.",
      };
    }

    // Fail-closed para docente: únicamente su propia carpeta_drive_url
    const ownId = extractDriveFolderId(carpetaDriveUrl);
    return {
      folderId: ownId,
      folderUrl: ownId ? carpetaDriveUrl : null,
      label: "Mi Carpeta de Google Drive",
      emptyMessage: "Tu carpeta de Drive aún no ha sido vinculada por Dirección.",
    };
  }, [roleLoaded, isDirectiveRole, selectedDirectiveTeacherId, teachers, carpetaDriveUrl]);

  return (
    <div className="space-y-6">
      {/* Notificación Toast */}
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
          {toast.type === "error" && <AlertTriangle className="w-4 h-4 text-rose-400" />}
          {toast.type === "info" && <Check className="w-4 h-4 text-blue-400" />}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Cabecera Principal */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <div className="flex items-center gap-2 text-blue-700 text-xs font-bold uppercase tracking-wider mb-1">
            <School className="w-4 h-4" />
            <span>Gestión Curricular • Ciclo 2026-2027</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Planificaciones Curriculares por Semana
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Carga y actualización semanal de microplanificaciones curriculares en formato PDF o Google Drive.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {(() => {
            const normalizedRole = currentUserRole.trim().toLowerCase();
            const isDirective =
              roleLoaded &&
              (normalizedRole === "directora" ||
                normalizedRole === "admin" ||
                normalizedRole === "rectorado");
            const hasValidTeacherDrive =
              roleLoaded &&
              normalizedRole === "docente" &&
              Boolean(carpetaDriveUrl && /^https?:\/\//i.test(carpetaDriveUrl));

            if (isDirective) {
              return (
                <a
                  href={INSTITUTIONAL_DRIVE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl transition-colors shadow-sm"
                >
                  <FolderOpen className="w-4 h-4 text-[#D97706]" />
                  <span>Repositorio Drive Institucional</span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                </a>
              );
            }

            if (hasValidTeacherDrive && carpetaDriveUrl) {
              return (
                <a
                  href={carpetaDriveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl transition-colors shadow-sm"
                >
                  <FolderOpen className="w-4 h-4 text-[#D97706]" />
                  <span>Mi Carpeta de Drive</span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                </a>
              );
            }

            return null;
          })()}

          <button
            onClick={() => {
              setUploadError(null);
              setUploadSourceMode("storage");
              setDriveUrlInput("");
              setShowUploadModal(true);
            }}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-[#103B8C] rounded-xl hover:bg-[#0D2F70] transition-colors shadow-sm"
          >
            <Upload className="w-4 h-4" />
            <span>Subir Planificación (PDF / Word)</span>
          </button>
        </div>
      </div>

      {/* Selector de Pestañas */}
      <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-sm w-fit">
        <button
          type="button"
          onClick={() => setActiveTab("drive")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all active:scale-[0.98] ${
            activeTab === "drive"
              ? "bg-blue-700 text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <FolderOpen className="w-4 h-4" />
          <span>
            {isDirectiveRole
              ? "Repositorio Drive Institucional"
              : "Mis Planificaciones (Google Drive)"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("platform")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all active:scale-[0.98] ${
            activeTab === "platform"
              ? "bg-blue-700 text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Entregas PDF en Plataforma</span>
        </button>
      </div>

      {/* ===================================================================== */}
      {/* PESTAÑA 1: VISOR INTEGRADO DE GOOGLE DRIVE                            */}
      {/* ===================================================================== */}
      {activeTab === "drive" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <FolderOpen className="w-4 h-4 text-amber-600" />
                  <span>{activeDriveContext.label}</span>
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Visualización en tiempo real de tus archivos y subcarpetas en Google Drive.
                </p>
              </div>

              {isDirectiveRole && teachers.length > 0 && (
                <select
                  value={selectedDirectiveTeacherId}
                  onChange={(e) => setSelectedDirectiveTeacherId(e.target.value)}
                  aria-label="Seleccionar carpeta de docente"
                  className="text-xs font-semibold px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="ROOT">Raíz Institucional (PLANIFICACIONES)</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nombres_completos}
                      {!t.carpeta_drive_url ? " (Sin carpeta)" : ""}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1">
                <button
                  type="button"
                  onClick={() => setDriveViewMode("list")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    driveViewMode === "list"
                      ? "bg-white text-blue-700 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span>Lista</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDriveViewMode("grid")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    driveViewMode === "grid"
                      ? "bg-white text-blue-700 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Cuadrícula</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setDriveReloadKey((prev) => prev + 1)}
                disabled={!activeDriveContext.folderId}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-bold text-slate-700 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Recargar vista</span>
              </button>

              {activeDriveContext.folderUrl && (
                <a
                  href={activeDriveContext.folderUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow-sm transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir / Subir en Google Drive</span>
                </a>
              )}

              <a
                href="https://drive.google.com/drive/folders/1r9sBbvlDxGosC6foWmGYxtGHWNrJvIbk"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-sm transition-colors"
              >
                <FolderOpen className="w-4 h-4" />
                <span>Drive Formatos Institucionales</span>
              </a>
            </div>
          </div>

          {!roleLoaded ? (
            <div className="min-h-[360px] flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-blue-700" />
              <span className="text-xs font-semibold">Cargando carpeta de Google Drive...</span>
            </div>
          ) : activeDriveContext.folderId ? (
            <iframe
              key={`${activeDriveContext.folderId}-${driveViewMode}-${driveReloadKey}`}
              src={`https://drive.google.com/embeddedfolderview?id=${activeDriveContext.folderId}#${driveViewMode}`}
              title={activeDriveContext.label}
              className="w-full min-h-[560px] rounded-xl border border-slate-200 bg-white"
            />
          ) : (
            <div className="min-h-[340px] rounded-2xl border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center text-center p-8">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mb-3">
                <FolderOpen className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-slate-800">
                {activeDriveContext.emptyMessage}
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-md">
                {isDirectiveRole
                  ? "Puedes vincular la carpeta de Drive de este docente desde Gestión Institucional."
                  : "Solicita a Dirección que registre el enlace de tu carpeta institucional de Google Drive en tu perfil."}
              </p>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* PESTAÑA 2: ENTREGAS PDF EN PLATAFORMA                                 */}
      {/* ===================================================================== */}
      {activeTab === "platform" && (
        <div className="space-y-5">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  Avance Curricular por Semanas
                </h3>
                <p className="text-xs text-slate-500">
                  {progressStats.seen} de {progressStats.total} temas vistos
                </p>
              </div>
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0] text-xs font-black w-fit">
                {progressStats.seen} de {progressStats.total} temas vistos ({progressStats.pct}%)
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-[#15803D] transition-all duration-300"
                style={{ width: `${progressStats.pct}%` }}
              />
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Semana Académica:
              </label>
              <select
                value={selectedWeekFilter}
                onChange={(e) => setSelectedWeekFilter(e.target.value)}
                className="w-full text-xs font-semibold px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#103B8C] text-slate-800"
              >
                <option value="ALL">Todas las Semanas</option>
                {weekNumbers.map((w) => (
                  <option key={w} value={String(w)}>
                    Semana {w}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Grado / Curso:
              </label>
              <select
                value={selectedCourseFilter}
                onChange={(e) => setSelectedCourseFilter(e.target.value)}
                className="w-full text-xs font-semibold px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#103B8C] text-slate-800"
              >
                <option value="ALL">Todos los Cursos</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Materia / Asignatura:
              </label>
              <select
                value={selectedSubjectFilter}
                onChange={(e) => setSelectedSubjectFilter(e.target.value)}
                className="w-full text-xs font-semibold px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#103B8C] text-slate-800"
              >
                <option value="ALL">Todas las Materias</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Estado del Tema:
              </label>
              <select
                value={selectedStatusFilter}
                onChange={(e) => setSelectedStatusFilter(e.target.value)}
                className="w-full text-xs font-semibold px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#103B8C] text-slate-800"
              >
                <option value="ALL">Todos</option>
                <option value="VISTO">Tema Visto</option>
                <option value="NO_VISTO">No Visto</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Buscar Tema o Contenido:
              </label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Ej. Fracciones, Semana 2..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#103B8C]"
                />
              </div>
            </div>
          </div>

          {loading ? (
            <div className="p-10 bg-white rounded-2xl border border-slate-200 text-center text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#103B8C] mb-2" />
              <p className="text-xs font-semibold">Cargando semanas planificadas desde Supabase...</p>
            </div>
          ) : loadError ? (
            <div className="p-6 bg-rose-50 rounded-2xl border border-rose-200 text-center">
              <AlertTriangle className="w-8 h-8 mx-auto text-[#B91C1C] mb-2" />
              <p className="text-xs font-bold text-rose-900">{loadError}</p>
              <button
                onClick={loadInitialData}
                className="mt-3 px-4 py-1.5 rounded-xl bg-[#B91C1C] text-white text-xs font-bold hover:bg-red-800"
              >
                Reintentar
              </button>
            </div>
          ) : groupedByWeek.length === 0 ? (
            <div className="p-10 bg-white rounded-2xl border border-dashed border-slate-300 text-center text-slate-500">
              <FileText className="w-10 h-10 mx-auto text-slate-300 mb-2" />
              <p className="text-sm font-bold text-slate-800">
                Aún no tienes semanas registradas en plataforma
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Sube tu planificación curricular en PDF o Word (.docx) con el botón &ldquo;Subir Planificación (PDF / Word)&rdquo; para clasificar automáticamente las semanas.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {groupedByWeek.map(([weekNum, items]) => (
                <div key={weekNum} className="space-y-3">
                  <div className="flex items-center gap-2.5">
                    <span className="px-3 py-1 rounded-xl bg-[#103B8C] text-white text-xs font-black tracking-wide shadow-sm">
                      Semana {weekNum}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">
                      {items.length} {items.length === 1 ? "registro" : "registros"}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {items.map((item) => {
                      const courseLabel =
                        item.curso_nombre ||
                        courses.find((c) => c.id === item.curso_id)?.nombre ||
                        "Curso asignado";
                      const subjectLabel =
                        item.asignatura_nombre ||
                        subjects.find((s) => s.id === item.asignatura_id)?.nombre ||
                        "Asignatura";
                      const summaryText =
                        item.resumen ||
                        item.contenido ||
                        "Planificación microcurricular registrada.";
                      const isPdfFile =
                        (item.archivo_tipo || "").toLowerCase() === "pdf" ||
                        (item.archivo_url || "").toLowerCase().includes(".pdf");

                      return (
                        <div
                          key={item.id}
                          className={`bg-white rounded-2xl border shadow-sm p-5 flex flex-col justify-between gap-4 transition-all ${
                            item.tema_visto
                              ? "border-[#BBF7D0]"
                              : "border-slate-200"
                          }`}
                        >
                          <div className="space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#103B8C] border border-blue-200 text-[11px] font-bold">
                                  Semana {item.numero_semana}
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
                                  {courseLabel} • {subjectLabel}
                                </span>
                              </div>

                              <button
                                type="button"
                                disabled={togglingTopicId === item.id}
                                onClick={() => handleToggleTemaVisto(item)}
                                className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-colors disabled:opacity-50 ${
                                  item.tema_visto
                                    ? "bg-[#ECFDF5] hover:bg-emerald-100 text-[#15803D] border-[#BBF7D0]"
                                    : "bg-[#FFFBEB] hover:bg-amber-100 text-[#D97706] border-[#FDE68A]"
                                }`}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{item.tema_visto ? "Tema Visto" : "No Visto"}</span>
                              </button>
                            </div>

                            <h4 className="text-sm sm:text-base font-black text-slate-900 leading-snug">
                              {item.titulo}
                            </h4>

                            <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                              {summaryText}
                            </p>

                            {item.tema_visto && item.visto_en && (
                              <p className="text-[11px] font-semibold text-[#15803D]">
                                Marcado como visto el{" "}
                                {new Date(item.visto_en).toLocaleDateString("es-EC")}
                              </p>
                            )}
                          </div>

                          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              {isPdfFile ? (
                                <button
                                  type="button"
                                  onClick={() => setFullDocumentModal(item)}
                                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow-sm transition-colors"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Ver documento completo</span>
                                </button>
                              ) : (
                                <a
                                  href={item.archivo_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow-sm transition-colors"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  <span>Ver documento completo</span>
                                </a>
                              )}

                              <a
                                href={item.archivo_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                download={item.archivo_nombre || undefined}
                                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-bold transition-colors"
                              >
                                <Download className="w-3.5 h-3.5 text-[#15803D]" />
                                <span>Descargar</span>
                              </a>
                            </div>

                            <button
                              type="button"
                              disabled={deletingWeekId === item.id}
                              onClick={() => handleDeleteWeeklyPlan(item)}
                              title="Eliminar registro semanal"
                              className="min-h-[38px] p-2 rounded-xl text-slate-400 hover:text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors disabled:opacity-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2">
                <Upload className="w-5 h-5 text-[#103B8C]" />
                <h3 className="text-sm font-bold text-slate-900">
                  Subir Planificación (PDF / Word)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUploadNewPlan} className="p-6 space-y-4">
              {uploadError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{uploadError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Grado / Curso: *
                  </label>
                  <select
                    name="curso_id"
                    required
                    defaultValue={courses[0]?.id || ""}
                    className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#103B8C]"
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
                    defaultValue={subjects[0]?.id || ""}
                    className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#103B8C]"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nombre}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Semana sugerida (si es 1 sola):
                  </label>
                  <select
                    name="semana_numero"
                    defaultValue=""
                    className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#103B8C]"
                  >
                    <option value="">Detectar automáticamente</option>
                    {weekNumbers.map((w) => (
                      <option key={w} value={w}>
                        Semana {w}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Docente Responsable:
                  </label>
                  <div className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-slate-100 text-slate-700 truncate">
                    {currentUserName}
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Título o Eje Temático (opcional):
                  </label>
                  <input
                    name="titulo"
                    type="text"
                    placeholder="Si el documento tiene varias semanas, se extraerá cada título automáticamente"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#103B8C] font-medium"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Origen del Documento: *
                  </label>
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 border border-slate-200">
                    <button
                      type="button"
                      onClick={() => {
                        setUploadSourceMode("storage");
                        setUploadError(null);
                      }}
                      className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                        uploadSourceMode === "storage"
                          ? "bg-white text-[#103B8C] shadow-sm border border-slate-200"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Subir PDF o Word (.docx)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUploadSourceMode("drive");
                        setUploadError(null);
                      }}
                      className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                        uploadSourceMode === "drive"
                          ? "bg-white text-[#103B8C] shadow-sm border border-slate-200"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>Vincular Google Drive</span>
                    </button>
                  </div>
                </div>

                {uploadSourceMode === "storage" ? (
                  <div className="sm:col-span-2 bg-slate-50 p-4 rounded-xl border border-dashed border-slate-300">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Seleccionar Documento (.pdf o .docx, Máx. 15 MB): *
                    </label>
                    <input
                      name="pdf_file"
                      type="file"
                      accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      required={uploadSourceMode === "storage"}
                      className="text-xs file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#103B8C] file:text-white hover:file:bg-[#0D2F70] text-slate-600 w-full"
                    />
                    <p className="text-[10px] text-slate-500 mt-1.5">
                      El servidor extraerá automáticamente las semanas, temas y resúmenes del archivo y los organizará por semana.
                    </p>
                  </div>
                ) : (
                  <div className="sm:col-span-2 bg-blue-50/60 p-4 rounded-xl border border-blue-200 space-y-2">
                    <label className="block text-xs font-bold text-slate-700">
                      Enlace de Archivo o Carpeta de Google Drive: *
                    </label>
                    <input
                      name="drive_url"
                      type="url"
                      value={driveUrlInput}
                      onChange={(e) => setDriveUrlInput(e.target.value)}
                      required={uploadSourceMode === "drive"}
                      placeholder="https://drive.google.com/file/d/.../view"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#103B8C] font-mono"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowUploadModal(false)}
                  disabled={isUploading}
                  className="min-h-[42px] px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isUploading}
                  className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 text-xs font-bold text-white bg-[#103B8C] hover:bg-[#0D2F70] disabled:opacity-50 rounded-xl shadow-sm"
                >
                  {isUploading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        {uploadSourceMode === "drive"
                          ? "Vinculando..."
                          : "Analizando y clasificando semanas..."}
                      </span>
                    </>
                  ) : (
                    <>
                      {uploadSourceMode === "drive" ? (
                        <Link2 className="w-4 h-4" />
                      ) : (
                        <Upload className="w-4 h-4" />
                      )}
                      <span>
                        {uploadSourceMode === "drive"
                          ? "Vincular y Guardar"
                          : "Analizar y Guardar"}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {fullDocumentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/75 backdrop-blur-sm">
          <div className="w-full max-w-6xl h-[92vh] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 bg-slate-50 shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#103B8C] text-white text-[11px] font-black">
                    Semana {fullDocumentModal.numero_semana}
                  </span>
                  <h3 className="text-sm font-black text-slate-900 truncate">
                    {fullDocumentModal.titulo}
                  </h3>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                  {fullDocumentModal.archivo_nombre || "Documento completo"}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={fullDocumentModal.archivo_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir en nueva pestaña</span>
                </a>
                <a
                  href={fullDocumentModal.archivo_url}
                  download={fullDocumentModal.archivo_nombre || undefined}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-[#15803D]" />
                  <span>Descargar</span>
                </a>
                <button
                  type="button"
                  onClick={() => setFullDocumentModal(null)}
                  className="min-h-[38px] p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-200 transition-colors"
                  aria-label="Cerrar visor"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-slate-100">
              <iframe
                src={`${fullDocumentModal.archivo_url}#zoom=page-width`}
                title={fullDocumentModal.titulo}
                className="w-full h-full border-0 bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
