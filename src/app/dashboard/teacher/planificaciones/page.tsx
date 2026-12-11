"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { findPerfilUsuario, getUserCourseScope } from "@/lib/roleScope";
import { INSTITUTIONAL_INFO } from "@/lib/institutionalConfig";
import { translateSupabaseError } from "@/lib/errorMessages";
import { validateUploadFile } from "@/lib/formValidation";
import { Curso, Asignatura } from "@/types/database.types";
import {
  BookOpen,
  Upload,
  Download,
  Eye,
  FileText,
  Search,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  X,
  Loader2,
  School,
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
  drive_file_id?: string | null;
  curso_id?: string | null;
  asignatura_id?: string | null;
  curso_nombre?: string | null;
  asignatura_nombre?: string | null;
  trimestre?: string | null;
  numero_semana: number;
  etiqueta_semana?: string | null;
  titulo: string;
  titulo_tema?: string | null;
  contenido_resumen?: string | null;
  resumen?: string | null;
  contenido?: string | null;
  archivo_url: string;
  archivo_nombre?: string | null;
  archivo_tipo?: string | null;
  tema_visto: boolean;
  visto_en?: string | null;
  created_at?: string;
}

function extractDriveFolderId(url: string | null | undefined): string | null {
  const raw = (url || "").trim();
  if (!raw) return null;
  const folderMatch = raw.match(/\/folders\/([a-zA-Z0-9_-]+)/i);
  if (folderMatch?.[1]) return folderMatch[1];
  const idParamMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
  if (idParamMatch?.[1]) return idParamMatch[1];
  return null;
}

function getPreviewIframeUrl(item: PlanificacionSemana): string {
  if (item.drive_file_id) {
    return `https://drive.google.com/file/d/${item.drive_file_id}/preview`;
  }
  const url = (item.archivo_url || "").trim();
  const match = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (match?.[1]) {
    return `https://drive.google.com/file/d/${match[1]}/preview`;
  }
  if (/\.pdf(\?.*)?$/i.test(url)) {
    return `${url}#zoom=page-width`;
  }
  return url;
}

function getOpenDocUrl(item: PlanificacionSemana): string {
  if (item.drive_file_id) {
    return `https://drive.google.com/file/d/${item.drive_file_id}/view`;
  }
  return item.archivo_url || "#";
}

function getDownloadDocUrl(item: PlanificacionSemana): string {
  if (item.drive_file_id) {
    return `https://drive.google.com/uc?export=download&id=${item.drive_file_id}`;
  }
  return item.archivo_url || "#";
}

export default function PlanificacionesSemanalesPage() {
  const router = useRouter();
  const autoSyncedRef = useRef(false);

  const [weeklyPlans, setWeeklyPlans] = useState<PlanificacionSemana[]>([]);
  const [teacherCourses, setTeacherCourses] = useState<Curso[]>([]);
  const [teacherSubjects, setTeacherSubjects] = useState<Asignatura[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncingDrive, setSyncingDrive] = useState<boolean>(false);

  const [authUid, setAuthUid] = useState<string>("");
  const [currentUserId, setCurrentUserId] = useState<string>("");
  const [currentUserName, setCurrentUserName] = useState<string>("Docente");
  const [carpetaDriveUrl, setCarpetaDriveUrl] = useState<string | null>(null);
  const [roleLoaded, setRoleLoaded] = useState<boolean>(false);

  const [selectedCourseFilter, setSelectedCourseFilter] = useState<string>("ALL");
  const [selectedTrimestreFilter, setSelectedTrimestreFilter] = useState<string>("ALL");
  const [selectedWeekFilter, setSelectedWeekFilter] = useState<string>("ALL");
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState<string>("");

  const [selectedWeekItem, setSelectedWeekItem] = useState<PlanificacionSemana | null>(null);
  const [togglingTopicId, setTogglingTopicId] = useState<string | null>(null);
  const [deletingWeekId, setDeletingWeekId] = useState<string | null>(null);

  const [showUploadModal, setShowUploadModal] = useState<boolean>(false);
  const [uploadSourceMode, setUploadSourceMode] = useState<"storage" | "drive">("storage");
  const [driveUrlInput, setDriveUrlInput] = useState<string>("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<"weeks" | "drive">("weeks");
  const [driveViewMode, setDriveViewMode] = useState<"list" | "grid">("list");
  const [driveReloadKey, setDriveReloadKey] = useState<number>(0);

  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "error" | "info";
  } | null>(null);

  const showToast = useCallback(
    (message: string, type: "success" | "error" | "info" = "success") => {
      setToast({ message, type });
      setTimeout(() => setToast(null), 4000);
    },
    []
  );

  const syncFromDrive = useCallback(
    async (
      courseObj?: Curso | null,
      manualTrigger = false
    ) => {
      setSyncingDrive(true);
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData?.session?.access_token;
        if (!accessToken) return;

        const res = await fetch("/api/planificaciones/sync-drive", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            curso_id: courseObj?.id || null,
            curso_nombre: courseObj?.nombre || null,
          }),
        });

        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (manualTrigger) {
            showToast(
              json?.error || "No se pudo sincronizar desde Google Drive.",
              "error"
            );
          }
          return;
        }

        if (Array.isArray(json.semanas)) {
          const rows = json.semanas as PlanificacionSemana[];
          setWeeklyPlans(rows);
          if (manualTrigger) {
            showToast(
              `Sincronización completada: ${json.synced_count || rows.length} archivo(s) detectado(s) en Drive.`,
              "success"
            );
          }
        }
      } catch {
        if (manualTrigger) {
          showToast("Error de conexión al sincronizar Google Drive.", "error");
        }
      } finally {
        setSyncingDrive(false);
      }
    },
    [showToast]
  );

  const loadInitialData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const scope = await getUserCourseScope();
      let authUserId = "";
      let email = scope.email;
      try {
        const { data: authData } = await supabase.auth.getUser();
        if (authData?.user?.id) authUserId = authData.user.id;
        if (authData?.user?.email) email = authData.user.email;
      } catch {}

      setAuthUid(authUserId);
      const profile = await findPerfilUsuario(authUserId, email);

      const activeRole = String(profile?.rol || scope.rol || "docente")
        .trim()
        .toLowerCase();
      const activeTeacherId = profile?.id || scope.profileId || "";
      const cleanDrive = profile?.carpeta_drive_url?.trim() || null;

      setCurrentUserId(activeTeacherId);
      setCurrentUserName(
        profile?.nombres_completos || scope.nombresCompletos || "Docente"
      );
      setCarpetaDriveUrl(cleanDrive);
      setRoleLoaded(true);

      if (
        activeRole === "directora" ||
        activeRole === "admin" ||
        activeRole === "rectorado"
      ) {
        router.replace("/dashboard/admin");
        return;
      }

      if (activeRole === "estudiante" || activeRole === "familia") {
        router.replace("/dashboard/student");
        return;
      }

      const allowedIds = scope.allowedCourseIds || [];
      const [coursesRes, assignRes] = await Promise.all([
        allowedIds.length > 0
          ? supabase
              .from("cursos")
              .select("*")
              .in("id", allowedIds)
              .order("orden")
          : Promise.resolve({ data: [] as Curso[] }),
        activeTeacherId
          ? supabase
              .from("docente_asignatura_curso")
              .select("asignatura:asignaturas(*)")
              .eq("docente_id", activeTeacherId)
              .eq("activo", true)
          : Promise.resolve({ data: [] as any[] }),
      ]);

      const scopedCourses = (coursesRes.data || []) as unknown as Curso[];
      setTeacherCourses(scopedCourses);

      const subjMap = new Map<string, Asignatura>();
      for (const row of (assignRes.data || []) as any[]) {
        if (row?.asignatura?.id) {
          subjMap.set(row.asignatura.id, row.asignatura as Asignatura);
        }
      }
      setTeacherSubjects(Array.from(subjMap.values()));

      const ownerIds = Array.from(
        new Set([authUserId, activeTeacherId].filter(Boolean))
      );

      if (ownerIds.length > 0) {
        const { data: weeklyData, error: weeklyErr } = await (supabase as any)
          .from("planificaciones_semanas")
          .select("*")
          .in("docente_id", ownerIds)
          .order("numero_semana", { ascending: true })
          .order("created_at", { ascending: true });

        if (weeklyErr) throw weeklyErr;
        setWeeklyPlans((weeklyData || []) as PlanificacionSemana[]);
      } else {
        setWeeklyPlans([]);
      }

      if (cleanDrive && !autoSyncedRef.current) {
        autoSyncedRef.current = true;
        await syncFromDrive(scopedCourses[0] || null, false);
      }
    } catch (err: any) {
      setLoadError(
        err?.message ||
          "No se pudieron cargar tus planificaciones desde Supabase."
      );
    } finally {
      setLoading(false);
    }
  }, [router, syncFromDrive]);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  const availableTrimestres = useMemo(() => {
    const set = new Set<string>();
    for (const w of weeklyPlans) {
      const t = (w.trimestre || "").trim();
      if (t) set.add(t);
    }
    return Array.from(set);
  }, [weeklyPlans]);

  const availableWeeks = useMemo(() => {
    const set = new Set<number>();
    for (const w of weeklyPlans) {
      if (typeof w.numero_semana === "number" && w.numero_semana > 0) {
        set.add(w.numero_semana);
      }
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [weeklyPlans]);

  const filteredWeeklyPlans = useMemo(() => {
    return weeklyPlans
      .filter((w) => {
        const displayTitle = (w.titulo_tema || w.titulo || "").toLowerCase();
        const fileName = (w.archivo_nombre || "").toLowerCase();
        const trimestreVal = (w.trimestre || "").trim();
        const q = searchTerm.trim().toLowerCase();

        const matchesCourse =
          selectedCourseFilter === "ALL" ||
          !w.curso_id ||
          w.curso_id === selectedCourseFilter;

        const matchesTrimestre =
          selectedTrimestreFilter === "ALL" ||
          trimestreVal === selectedTrimestreFilter;

        const matchesWeek =
          selectedWeekFilter === "ALL" ||
          String(w.numero_semana) === selectedWeekFilter;

        const matchesStatus =
          selectedStatusFilter === "ALL" ||
          (selectedStatusFilter === "VISTO" && Boolean(w.tema_visto)) ||
          (selectedStatusFilter === "NO_VISTO" && !w.tema_visto);

        const matchesSearch =
          q === "" ||
          displayTitle.includes(q) ||
          fileName.includes(q) ||
          trimestreVal.toLowerCase().includes(q) ||
          `semana ${w.numero_semana}`.includes(q);

        return (
          matchesCourse &&
          matchesTrimestre &&
          matchesWeek &&
          matchesStatus &&
          matchesSearch
        );
      })
      .sort((a, b) => a.numero_semana - b.numero_semana);
  }, [
    weeklyPlans,
    selectedCourseFilter,
    selectedTrimestreFilter,
    selectedWeekFilter,
    selectedStatusFilter,
    searchTerm,
  ]);

  useEffect(() => {
    if (filteredWeeklyPlans.length === 0) {
      setSelectedWeekItem(null);
      return;
    }
    if (
      !selectedWeekItem ||
      !filteredWeeklyPlans.some((w) => w.id === selectedWeekItem.id)
    ) {
      setSelectedWeekItem(filteredWeeklyPlans[0]);
    } else {
      const refreshed = filteredWeeklyPlans.find(
        (w) => w.id === selectedWeekItem.id
      );
      if (refreshed) setSelectedWeekItem(refreshed);
    }
  }, [filteredWeeklyPlans, selectedWeekItem]);

  const progressStats = useMemo(() => {
    const total = filteredWeeklyPlans.length;
    const seen = filteredWeeklyPlans.filter((w) => Boolean(w.tema_visto)).length;
    const pct = total > 0 ? Math.round((seen / total) * 100) : 0;
    return { total, seen, pct };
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
          ? `${item.etiqueta_semana || `Semana ${item.numero_semana}`} marcada como Tema Visto`
          : `${item.etiqueta_semana || `Semana ${item.numero_semana}`} marcada como No Visto`,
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
      showToast(
        `${item.etiqueta_semana || `Semana ${item.numero_semana}`} eliminada.`,
        "info"
      );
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

    const formData = new FormData(e.currentTarget);
    const semana_numero = String(formData.get("semana_numero") || "").trim();
    const curso_id = String(
      formData.get("curso_id") || teacherCourses[0]?.id || ""
    );
    const asignatura_id = String(
      formData.get("asignatura_id") || teacherSubjects[0]?.id || ""
    );
    const titulo = String(formData.get("titulo") || "").trim();

    try {
      const courseObj =
        teacherCourses.find((c) => c.id === curso_id) || teacherCourses[0];
      const subjectObj = teacherSubjects.find((s) => s.id === asignatura_id);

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

        const fileIdMatch = rawDriveUrl.match(
          /drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i
        );
        const extractedFileId = fileIdMatch?.[1] || null;
        const previewUrl = extractedFileId
          ? `https://drive.google.com/file/d/${extractedFileId}/preview`
          : rawDriveUrl;

        const { error } = await (supabase as any)
          .from("planificaciones_semanas")
          .insert([
            {
              docente_id: ownerId,
              drive_file_id: extractedFileId,
              curso_id: courseObj?.id || null,
              asignatura_id: subjectObj?.id || null,
              curso_nombre: courseObj?.nombre || null,
              asignatura_nombre: subjectObj?.nombre || null,
              trimestre: "General",
              numero_semana: weekNum,
              etiqueta_semana: `Semana ${weekNum}`,
              titulo:
                titulo ||
                `Semana ${weekNum} - ${courseObj?.nombre || "Planificación"}`,
              titulo_tema:
                titulo ||
                `Semana ${weekNum} - ${courseObj?.nombre || "Planificación"}`,
              resumen: "Documento vinculado desde Google Drive.",
              archivo_url: previewUrl,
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
        setActiveTab("weeks");
        await loadInitialData();
        return;
      }

      const file = formData.get("pdf_file") as File | null;
      if (!file || file.size === 0) {
        setUploadError("Debes seleccionar un archivo PDF o Word (.docx).");
        setIsUploading(false);
        return;
      }

      const fileError = validateUploadFile(file, [".pdf", ".docx"], 15);
      if (fileError) {
        setUploadError(fileError);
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
      apiForm.append("curso_id", courseObj?.id || "");
      apiForm.append("curso_nombre", courseObj?.nombre || "");
      apiForm.append("asignatura_id", subjectObj?.id || "");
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
        `Archivo analizado: ${result.semanas_detectadas || 1} semana(s) clasificada(s).`,
        "success"
      );
      setShowUploadModal(false);
      setDriveUrlInput("");
      setActiveTab("weeks");
      await loadInitialData();
    } catch (err: any) {
      setUploadError(
        translateSupabaseError(err, "Error al procesar la planificación.")
      );
    } finally {
      setIsUploading(false);
    }
  };

  const folderId = extractDriveFolderId(carpetaDriveUrl);
  const weekNumbers = Array.from({ length: 40 }, (_, i) => i + 1);

  return (
    <div className="space-y-6 animate-fade-in">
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
          {toast.type === "success" && (
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          )}
          {toast.type === "error" && (
            <AlertTriangle className="w-4 h-4 text-rose-400" />
          )}
          {toast.type === "info" && (
            <RefreshCw className="w-4 h-4 text-blue-400" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[#103B8C] text-xs font-bold uppercase tracking-wider">
              <School className="w-4 h-4" />
              <span>Gestión Curricular • Ciclo 2026-2027</span>
            </span>

            {roleLoaded && teacherCourses.length === 1 && (
              <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-blue-50 text-[#103B8C] border border-blue-200 text-xs font-black">
                Curso asignado: {teacherCourses[0].nombre}
              </span>
            )}

            {roleLoaded && teacherCourses.length > 1 && (
              <select
                value={selectedCourseFilter}
                onChange={(e) => setSelectedCourseFilter(e.target.value)}
                aria-label="Seleccionar tu curso asignado"
                className="px-3 py-1 rounded-full bg-blue-50 text-[#103B8C] border border-blue-200 text-xs font-black focus:outline-none"
              >
                <option value="ALL">
                  Todos mis cursos ({teacherCourses.length})
                </option>
                {teacherCourses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            )}
          </div>

          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Planificaciones Curriculares por Semana
          </h1>
          <p className="text-xs text-slate-500">
            Docente: <strong className="text-slate-700">{currentUserName}</strong>
            {teacherSubjects.length > 0
              ? ` • Asignaturas: ${teacherSubjects.map((s) => s.nombre).join(", ")}`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {carpetaDriveUrl && (
            <button
              type="button"
              onClick={() => syncFromDrive(teacherCourses[0] || null, true)}
              disabled={syncingDrive}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-[#15803D] bg-[#ECFDF5] hover:bg-emerald-100 border border-[#BBF7D0] rounded-xl transition-colors shadow-sm disabled:opacity-60"
            >
              <RefreshCw
                className={`w-4 h-4 ${syncingDrive ? "animate-spin" : ""}`}
              />
              <span>
                {syncingDrive
                  ? "Sincronizando Drive..."
                  : "Sincronizar Drive"}
              </span>
            </button>
          )}

          <a
            href={INSTITUTIONAL_INFO.driveFormatosUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-[#D97706] bg-[#FFFBEB] hover:bg-amber-100 border border-[#FDE68A] rounded-xl transition-colors shadow-sm"
          >
            <FolderOpen className="w-4 h-4" />
            <span>Drive Formatos Institucionales</span>
          </a>

          <button
            type="button"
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

      {syncingDrive && (
        <div className="px-4 py-2.5 rounded-xl bg-blue-50 border border-blue-200 text-[#103B8C] flex items-center gap-2.5 text-xs font-bold">
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          <span>Sincronizando planificaciones de tu Drive...</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-sm w-fit">
        <button
          type="button"
          onClick={() => setActiveTab("weeks")}
          className={`min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeTab === "weeks"
              ? "bg-[#103B8C] text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Semanas Planificadas ({filteredWeeklyPlans.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("drive")}
          className={`min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeTab === "drive"
              ? "bg-[#103B8C] text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <FolderOpen className="w-4 h-4" />
          <span>Explorar Carpeta Drive</span>
        </button>
      </div>

      {activeTab === "weeks" && (
        <div className="space-y-5">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Trimestre:
              </label>
              <select
                value={selectedTrimestreFilter}
                onChange={(e) => setSelectedTrimestreFilter(e.target.value)}
                className="w-full text-xs font-semibold px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#103B8C] text-slate-800"
              >
                <option value="ALL">Todos los Trimestres</option>
                {availableTrimestres.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Semana:
              </label>
              <select
                value={selectedWeekFilter}
                onChange={(e) => setSelectedWeekFilter(e.target.value)}
                className="w-full text-xs font-semibold px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#103B8C] text-slate-800"
              >
                <option value="ALL">Todas las Semanas</option>
                {availableWeeks.map((w) => (
                  <option key={w} value={String(w)}>
                    Semana {w}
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
                Buscar archivo o tema:
              </label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Ej. Semana 6, Primer Trimestre..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#103B8C]"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-slate-900">
                    Avance de Planificaciones
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0] text-[11px] font-black">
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

              {loading ? (
                <div className="p-10 bg-white rounded-2xl border border-slate-200 text-center text-slate-500">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#103B8C] mb-2" />
                  <p className="text-xs font-semibold">
                    Cargando semanas planificadas...
                  </p>
                </div>
              ) : loadError ? (
                <div className="p-6 bg-rose-50 rounded-2xl border border-rose-200 text-center">
                  <AlertTriangle className="w-8 h-8 mx-auto text-[#B91C1C] mb-2" />
                  <p className="text-xs font-bold text-rose-900">{loadError}</p>
                  <button
                    type="button"
                    onClick={loadInitialData}
                    className="mt-3 px-4 py-1.5 rounded-xl bg-[#B91C1C] text-white text-xs font-bold hover:bg-red-800"
                  >
                    Reintentar
                  </button>
                </div>
              ) : filteredWeeklyPlans.length === 0 ? (
                <div className="p-8 bg-white rounded-2xl border border-dashed border-slate-300 text-center text-slate-500 space-y-2">
                  <FileText className="w-10 h-10 mx-auto text-slate-300" />
                  <p className="text-sm font-bold text-slate-800">
                    No se encontraron semanas planificadas
                  </p>
                  <p className="text-xs text-slate-500">
                    {carpetaDriveUrl
                      ? 'Pulsa "Sincronizar Drive" o sube una planificación con el botón superior.'
                      : 'Sube tu planificación curricular en PDF o Word (.docx) con el botón superior.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[760px] overflow-y-auto pr-1">
                  {filteredWeeklyPlans.map((item) => {
                    const isSelected = selectedWeekItem?.id === item.id;
                    const displayTitle =
                      item.titulo_tema ||
                      item.titulo ||
                      item.archivo_nombre ||
                      `Semana ${item.numero_semana}`;
                    const weekBadge =
                      item.etiqueta_semana || `Semana ${item.numero_semana}`;

                    return (
                      <div
                        key={item.id}
                        onClick={() => setSelectedWeekItem(item)}
                        className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                          isSelected
                            ? "bg-blue-50/70 border-[#103B8C] shadow-sm ring-1 ring-[#103B8C]"
                            : item.tema_visto
                            ? "bg-white border-[#BBF7D0] hover:border-emerald-400"
                            : "bg-white border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="px-2.5 py-0.5 rounded-lg bg-[#103B8C] text-white text-[10px] font-black uppercase">
                              {weekBadge}
                            </span>
                            {item.trimestre && (
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
                                {item.trimestre}
                              </span>
                            )}
                          </div>

                          <div
                            className="flex items-center gap-1 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              disabled={togglingTopicId === item.id}
                              onClick={() => handleToggleTemaVisto(item)}
                              className={`min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors disabled:opacity-50 ${
                                item.tema_visto
                                  ? "bg-[#ECFDF5] hover:bg-emerald-100 text-[#15803D] border-[#BBF7D0]"
                                  : "bg-slate-100 hover:bg-amber-50 text-slate-700 border-slate-300"
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>
                                {item.tema_visto ? "Tema Visto" : "No Visto"}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={deletingWeekId === item.id}
                              onClick={() => handleDeleteWeeklyPlan(item)}
                              title="Eliminar registro"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <h4 className="text-xs sm:text-sm font-black text-slate-900 mt-2 leading-snug">
                          {displayTitle}
                        </h4>

                        {item.archivo_nombre && (
                          <p className="text-[11px] font-semibold text-slate-500 mt-1 truncate">
                            Archivo: {item.archivo_nombre}
                          </p>
                        )}

                        {(item.contenido_resumen || item.resumen) && (
                          <p className="text-[11px] text-slate-600 mt-1.5 line-clamp-2 leading-relaxed">
                            {item.contenido_resumen || item.resumen}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
              {selectedWeekItem ? (
                <>
                  <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="px-2.5 py-0.5 rounded-md bg-[#103B8C] text-white text-[10px] font-black uppercase">
                          {selectedWeekItem.etiqueta_semana ||
                            `Semana ${selectedWeekItem.numero_semana}`}
                        </span>
                        {selectedWeekItem.trimestre && (
                          <span className="text-xs font-bold text-slate-700">
                            {selectedWeekItem.trimestre}
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-black text-slate-900 truncate">
                        {selectedWeekItem.titulo_tema || selectedWeekItem.titulo}
                      </h3>
                      <p className="text-[11px] text-slate-500 truncate">
                        {selectedWeekItem.archivo_nombre || "Documento"}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={togglingTopicId === selectedWeekItem.id}
                        onClick={() => handleToggleTemaVisto(selectedWeekItem)}
                        className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors disabled:opacity-50 ${
                          selectedWeekItem.tema_visto
                            ? "bg-[#ECFDF5] hover:bg-emerald-100 text-[#15803D] border-[#BBF7D0]"
                            : "bg-[#FFFBEB] hover:bg-amber-100 text-[#D97706] border-[#FDE68A]"
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {selectedWeekItem.tema_visto
                            ? "Tema Visto"
                            : "Marcar Tema Visto"}
                        </span>
                      </button>

                      <a
                        href={getOpenDocUrl(selectedWeekItem)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow-sm transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Abrir en Google Docs</span>
                      </a>

                      <a
                        href={getDownloadDocUrl(selectedWeekItem)}
                        target="_blank"
                        rel="noopener noreferrer"
                        download={selectedWeekItem.archivo_nombre || undefined}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold transition-colors"
                      >
                        <Download className="w-3.5 h-3.5 text-[#15803D]" />
                        <span>Descargar</span>
                      </a>
                    </div>
                  </div>

                  <div className="w-full bg-slate-100">
                    <iframe
                      key={selectedWeekItem.id}
                      src={getPreviewIframeUrl(selectedWeekItem)}
                      title={
                        selectedWeekItem.titulo_tema || selectedWeekItem.titulo
                      }
                      className="w-full h-[780px] border-0 bg-white"
                      allow="autoplay"
                    />
                  </div>
                </>
              ) : (
                <div className="h-[520px] flex flex-col items-center justify-center p-8 text-center text-slate-400">
                  <Eye className="w-12 h-12 text-slate-300 mb-3" />
                  <p className="text-sm font-bold text-slate-700">
                    Selecciona una semana para ver su planificación
                  </p>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm">
                    El documento completo de Word o PDF aparecerá aquí en tamaño completo para lectura directa.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === "drive" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-[#D97706]" />
                <span>Carpeta Personal en Google Drive</span>
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Explorador directo de tu carpeta y subcarpetas en Google Drive.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1">
                <button
                  type="button"
                  onClick={() => setDriveViewMode("list")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    driveViewMode === "list"
                      ? "bg-white text-[#103B8C] shadow-sm"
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
                      ? "bg-white text-[#103B8C] shadow-sm"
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
                disabled={!folderId}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-bold text-slate-700 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Recargar vista</span>
              </button>

              {carpetaDriveUrl && (
                <a
                  href={carpetaDriveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow-sm transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir / Subir en Google Drive</span>
                </a>
              )}
            </div>
          </div>

          {!roleLoaded ? (
            <div className="h-[540px] flex flex-col items-center justify-center bg-slate-50 rounded-xl border border-slate-200 text-slate-400">
              <Loader2 className="w-8 h-8 animate-spin text-[#103B8C] mb-2" />
              <span className="text-xs font-semibold">
                Cargando carpeta de Google Drive...
              </span>
            </div>
          ) : folderId ? (
            <iframe
              key={`${folderId}-${driveViewMode}-${driveReloadKey}`}
              src={`https://drive.google.com/embeddedfolderview?id=${folderId}#${driveViewMode}`}
              title="Carpeta Google Drive Docente"
              className="w-full h-[640px] rounded-xl border border-slate-200 bg-white"
            />
          ) : (
            <div className="h-[360px] flex flex-col items-center justify-center bg-slate-50 rounded-xl border border-dashed border-slate-300 p-6 text-center space-y-2">
              <FolderOpen className="w-10 h-10 text-slate-300" />
              <p className="text-sm font-bold text-slate-700">
                Tu carpeta de Google Drive aún no ha sido vinculada
              </p>
              <p className="text-xs text-slate-500 max-w-md">
                Solicita a Dirección que registre el enlace de tu carpeta institucional de Google Drive en tu perfil.
              </p>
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
                    Curso asignado:
                  </label>
                  {teacherCourses.length <= 1 ? (
                    <>
                      <input
                        type="hidden"
                        name="curso_id"
                        value={teacherCourses[0]?.id || ""}
                      />
                      <div className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-slate-100 text-slate-800 truncate">
                        {teacherCourses[0]?.nombre || "Curso asignado"}
                      </div>
                    </>
                  ) : (
                    <select
                      name="curso_id"
                      required
                      defaultValue={teacherCourses[0]?.id || ""}
                      className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#103B8C]"
                    >
                      {teacherCourses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nombre}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Materia / Asignatura:
                  </label>
                  {teacherSubjects.length === 0 ? (
                    <>
                      <input type="hidden" name="asignatura_id" value="" />
                      <div className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-slate-100 text-slate-700 truncate">
                        Planificación Curricular Integral
                      </div>
                    </>
                  ) : teacherSubjects.length === 1 ? (
                    <>
                      <input
                        type="hidden"
                        name="asignatura_id"
                        value={teacherSubjects[0].id}
                      />
                      <div className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-slate-100 text-slate-800 truncate">
                        {teacherSubjects[0].nombre}
                      </div>
                    </>
                  ) : (
                    <select
                      name="asignatura_id"
                      required
                      defaultValue={teacherSubjects[0]?.id || ""}
                      className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#103B8C]"
                    >
                      {teacherSubjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nombre}
                        </option>
                      ))}
                    </select>
                  )}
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
    </div>
  );
}
