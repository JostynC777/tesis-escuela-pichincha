"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { getUserCourseScope } from "@/lib/roleScope";
import { translateSupabaseError } from "@/lib/errorMessages";
import { validateUploadFile } from "@/lib/formValidation";
import {
  CalendarClock,
  Upload,
  Download,
  FileText,
  FileSpreadsheet,
  Trash2,
  RotateCcw,
  Eye,
  Users,
  GraduationCap,
  X,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ExternalLink,
} from "lucide-react";

type HorarioFormato = "pdf" | "excel" | "word";

interface HorarioRow {
  id: string;
  titulo: string;
  tipo: "estudiantes" | "docente";
  curso_id?: string | null;
  docente_id: string | null;
  formato: HorarioFormato;
  archivo_url: string;
  archivo_nombre?: string;
  created_at: string;
  docente?: { id: string; nombres_completos: string } | null;
}

interface CourseOption {
  id: string;
  nombre: string;
  orden?: number;
}

interface HorarioClaseBlock {
  id: string;
  curso_id: string | null;
  curso_nombre: string;
  docente_id: string | null;
  docente_nombre: string | null;
  asignatura: string;
  dia_semana: number;
  hora_inicio: string;
  hora_fin: string;
  activo: boolean;
}

const DIAS_SEMANA = [
  { num: 1, label: "Lunes" },
  { num: 2, label: "Martes" },
  { num: 3, label: "Miércoles" },
  { num: 4, label: "Jueves" },
  { num: 5, label: "Viernes" },
];

function detectFormat(fileName: string, mimeType?: string): HorarioFormato {
  const lower = fileName.toLowerCase();
  if (mimeType === "application/pdf" || lower.endsWith(".pdf")) {
    return "pdf";
  }
  if (
    lower.endsWith(".doc") ||
    lower.endsWith(".docx") ||
    mimeType === "application/msword" ||
    mimeType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "word";
  }
  return "excel";
}

function formatBadgeMeta(formato: HorarioFormato) {
  if (formato === "pdf") {
    return {
      label: "PDF",
      fullLabel: "Documento PDF (.pdf)",
      iconBg: "bg-rose-50 text-rose-700 border border-rose-200",
      badgeCls: "bg-rose-100 text-rose-800",
      btnCls: "bg-rose-700 hover:bg-rose-800",
    };
  }
  if (formato === "word") {
    return {
      label: "Word",
      fullLabel: "Documento Word (.doc / .docx)",
      iconBg: "bg-blue-50 text-blue-700 border border-blue-200",
      badgeCls: "bg-blue-100 text-blue-800",
      btnCls: "bg-blue-700 hover:bg-blue-800",
    };
  }
  return {
    label: "Excel",
    fullLabel: "Hoja de Cálculo Excel (.xls / .xlsx)",
    iconBg: "bg-emerald-50 text-emerald-700 border border-emerald-200",
    badgeCls: "bg-emerald-100 text-emerald-800",
    btnCls: "bg-emerald-700 hover:bg-emerald-800",
  };
}

export default function HorariosClasesPage() {
  const [loading, setLoading] = useState<boolean>(true);
  const [roleLoaded, setRoleLoaded] = useState<boolean>(false);
  const [userRole, setUserRole] = useState<string>("docente");
  const [allowedCourseIds, setAllowedCourseIds] = useState<string[] | null>(null);
  const [allCourses, setAllCourses] = useState<CourseOption[]>([]);

  const [activeTab, setActiveTab] = useState<"semanal" | "estudiantes" | "docente">("estudiantes");
  const [horarios, setHorarios] = useState<HorarioRow[]>([]);
  const [classBlocks, setClassBlocks] = useState<HorarioClaseBlock[]>([]);
  const [blockFilterMode, setBlockFilterMode] = useState<"curso" | "docente">("curso");
  const [selectedBlockCurso, setSelectedBlockCurso] = useState<string>("");
  const [selectedBlockDocente, setSelectedBlockDocente] = useState<string>("");
  const [selectedHorario, setSelectedHorario] = useState<HorarioRow | null>(null);

  const [showUploadModal, setShowUploadModal] = useState<boolean>(false);
  const [editingHorario, setEditingHorario] = useState<HorarioRow | null>(null);
  const [formTipo, setFormTipo] = useState<"estudiantes" | "docente">("estudiantes");
  const [formCursoId, setFormCursoId] = useState<string>("");
  const [formTitulo, setFormTitulo] = useState<string>("");
  const [formFile, setFormFile] = useState<File | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isImportingBlocks, setIsImportingBlocks] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const importInputRef = React.useRef<HTMLInputElement | null>(null);

  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" } | null>(null);

  const showToast = (msg: string, type: "success" | "error" = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  const isDirective =
    roleLoaded &&
    (userRole === "directora" || userRole === "admin" || userRole === "rectorado");

  const isDocente = roleLoaded && userRole === "docente";

  const canSeeTeachersSchedule =
    roleLoaded && (isDirective || isDocente);

  const assignedCourses = useMemo(() => {
    if (isDirective || allowedCourseIds === null) return allCourses;
    return allCourses.filter((c) => allowedCourseIds.includes(c.id));
  }, [allCourses, allowedCourseIds, isDirective]);

  const courseNameMap = useMemo(() => {
    const map = new Map<string, string>();
    allCourses.forEach((c) => map.set(c.id, c.nombre));
    return map;
  }, [allCourses]);

  const canUploadInActiveTab = roleLoaded && isDirective;

  const canManageItem = useCallback(
    (_item: HorarioRow) => {
      return isDirective;
    },
    [isDirective]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [scope, cursosRes, authRes] = await Promise.all([
        getUserCourseScope(),
        supabase.from("cursos").select("id, nombre, orden").order("orden"),
        supabase.auth.getUser(),
      ]);

      const normRole = scope.rol.trim().toLowerCase();
      setUserRole(normRole);
      setAllowedCourseIds(scope.allowedCourseIds);
      setAllCourses(((cursosRes.data || []) as unknown as CourseOption[]) || []);
      setRoleLoaded(true);

      const canViewDocente =
        normRole === "directora" ||
        normRole === "admin" ||
        normRole === "rectorado" ||
        normRole === "docente";

      if (!canViewDocente) {
        setActiveTab("estudiantes");
      } else {
        setActiveTab((prev) => (prev === "estudiantes" ? "semanal" : prev));
      }

      let horariosQuery = (supabase as any)
        .from("horarios")
        .select("*")
        .order("created_at", { ascending: false });

      if (!canViewDocente) {
        horariosQuery = horariosQuery.eq("tipo", "estudiantes");
      }

      const horariosRes = await horariosQuery;
      if (horariosRes?.error) throw horariosRes.error;

      const list = (horariosRes?.data || []) as HorarioRow[];
      setHorarios(list);

      if (canViewDocente) {
        const isDirRole =
          normRole === "directora" ||
          normRole === "admin" ||
          normRole === "rectorado";
        if (isDirRole) {
          const { data: blocksData } = await (supabase as any)
            .from("horarios_clases")
            .select("*")
            .eq("activo", true)
            .order("dia_semana", { ascending: true })
            .order("hora_inicio", { ascending: true });
          const bList = (blocksData || []) as HorarioClaseBlock[];
          setClassBlocks(bList);
          if (bList.length > 0) {
            setSelectedBlockCurso((prev) => prev || bList[0].curso_nombre);
            const firstDoc = bList.find((b) => b.docente_nombre)?.docente_nombre || "";
            setSelectedBlockDocente((prev) => prev || firstDoc);
          }
        } else {
          const uid = authRes?.data?.user?.id || "";
          const pid = scope.profileId || "";
          const candidateIds = Array.from(new Set([uid, pid].filter(Boolean)));
          let teacherBlocks: HorarioClaseBlock[] = [];
          if (candidateIds.length > 0) {
            const { data: ownData } = await (supabase as any)
              .from("horarios_clases")
              .select("*")
              .in("docente_id", candidateIds)
              .eq("activo", true)
              .order("dia_semana", { ascending: true })
              .order("hora_inicio", { ascending: true });
            teacherBlocks = (ownData || []) as HorarioClaseBlock[];
          }
          if (
            teacherBlocks.length === 0 &&
            scope.allowedCourseIds &&
            scope.allowedCourseIds.length === 1
          ) {
            const { data: courseFallback } = await (supabase as any)
              .from("horarios_clases")
              .select("*")
              .eq("curso_id", scope.allowedCourseIds[0])
              .is("docente_id", null)
              .eq("activo", true)
              .order("dia_semana", { ascending: true })
              .order("hora_inicio", { ascending: true });
            teacherBlocks = (courseFallback || []) as HorarioClaseBlock[];
          }
          setClassBlocks(teacherBlocks);
        }
      }
    } catch (err: any) {
      showToast("Error al cargar horarios: " + (err?.message || ""), "error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (roleLoaded && !canSeeTeachersSchedule && activeTab === "docente") {
      setActiveTab("estudiantes");
    }
  }, [roleLoaded, canSeeTeachersSchedule, activeTab]);

  const availableBlockCourses = useMemo(() => {
    return Array.from(new Set(classBlocks.map((b) => b.curso_nombre))).sort();
  }, [classBlocks]);

  const availableBlockDocentes = useMemo(() => {
    return Array.from(
      new Set(classBlocks.map((b) => b.docente_nombre || "").filter(Boolean))
    ).sort();
  }, [classBlocks]);

  const filteredClassBlocks = useMemo(() => {
    if (!isDirective) return classBlocks;
    if (blockFilterMode === "curso" && selectedBlockCurso) {
      return classBlocks.filter((b) => b.curso_nombre === selectedBlockCurso);
    }
    if (blockFilterMode === "docente" && selectedBlockDocente) {
      return classBlocks.filter(
        (b) => (b.docente_nombre || "") === selectedBlockDocente
      );
    }
    return classBlocks;
  }, [
    classBlocks,
    isDirective,
    blockFilterMode,
    selectedBlockCurso,
    selectedBlockDocente,
  ]);

  const visibleHorarios = useMemo(() => {
    const effectiveTab = canSeeTeachersSchedule ? activeTab : "estudiantes";
    if (effectiveTab === "semanal") return [];
    return horarios.filter((h) => {
      if (h.tipo !== effectiveTab) return false;
      if (effectiveTab === "estudiantes" && isDocente) {
        return Boolean(h.curso_id && allowedCourseIds?.includes(h.curso_id));
      }
      return true;
    });
  }, [horarios, activeTab, canSeeTeachersSchedule, isDocente, allowedCourseIds]);

  useEffect(() => {
    if (visibleHorarios.length > 0) {
      if (!selectedHorario || !visibleHorarios.some((h) => h.id === selectedHorario.id)) {
        setSelectedHorario(visibleHorarios[0]);
      }
    } else {
      setSelectedHorario(null);
    }
  }, [visibleHorarios, selectedHorario]);

  const openUploadModal = (existing: HorarioRow | null = null) => {
    if (existing) {
      if (!canManageItem(existing)) return;
    } else if (!canUploadInActiveTab) {
      return;
    }

    setFormError(null);
    setFormFile(null);

    if (existing) {
      setEditingHorario(existing);
      setFormTipo(existing.tipo);
      setFormCursoId(existing.curso_id || "");
      setFormTitulo(existing.titulo);
    } else {
      setEditingHorario(null);
      const nextTipo: "estudiantes" | "docente" =
        isDirective && activeTab === "docente" ? "docente" : "estudiantes";
      setFormTipo(nextTipo);
      if (nextTipo === "estudiantes" && assignedCourses.length === 1) {
        setFormCursoId(assignedCourses[0].id);
      } else {
        setFormCursoId("");
      }
      setFormTitulo("");
    }
    setShowUploadModal(true);
  };

  const getAccessToken = async (): Promise<string> => {
    const { data: sessionData } = await supabase.auth.getSession();
    let token = sessionData?.session?.access_token || "";
    if (!token) {
      const { data: refreshed } = await supabase.auth.refreshSession();
      token = refreshed?.session?.access_token || "";
    }
    return token;
  };

  const handleSaveHorario = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingHorario && !canManageItem(editingHorario)) return;
    if (!editingHorario && !canUploadInActiveTab) return;

    setFormError(null);

    if (!formTitulo.trim()) {
      setFormError("Ingresa un título para el horario.");
      return;
    }

    const effectiveTipo = isDirective ? formTipo : "estudiantes";
    if (effectiveTipo === "estudiantes" && isDocente && !formCursoId) {
      setFormError("Selecciona el curso asignado para este horario.");
      return;
    }

    if (!editingHorario && !formFile) {
      setFormError("Selecciona un archivo en formato PDF, Excel o Word.");
      return;
    }

    if (formFile) {
      const fileError = validateUploadFile(
        formFile,
        [".pdf", ".xls", ".xlsx", ".doc", ".docx"],
        15
      );
      if (fileError) {
        setFormError(fileError);
        return;
      }
    }

    setIsSaving(true);
    try {
      const accessToken = await getAccessToken();
      if (!accessToken) {
        throw new Error("Tu sesión ha expirado. Inicia sesión nuevamente.");
      }

      let archivoUrl = editingHorario?.archivo_url || "";
      let archivoNombre = editingHorario?.archivo_nombre || "";
      let formato: HorarioFormato = editingHorario?.formato || "pdf";

      if (formFile) {
        formato = detectFormat(formFile.name, formFile.type);
        archivoNombre = formFile.name;
        const safeName = formFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const folderPrefix =
          effectiveTipo === "estudiantes" && formCursoId
            ? `${effectiveTipo}/${formCursoId}`
            : effectiveTipo;
        const storagePath = `${folderPrefix}/${Date.now()}_${safeName}`;

        const { error: uploadErr } = await supabase.storage
          .from("horarios")
          .upload(storagePath, formFile, {
            contentType: formFile.type || undefined,
            upsert: true,
          });

        if (uploadErr) throw uploadErr;

        const { data: pubData } = supabase.storage
          .from("horarios")
          .getPublicUrl(storagePath);

        archivoUrl = pubData.publicUrl;
      }

      const res = await fetch("/api/horarios", {
        method: editingHorario ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          id: editingHorario?.id,
          titulo: formTitulo.trim(),
          tipo: effectiveTipo,
          curso_id: effectiveTipo === "estudiantes" ? formCursoId || null : null,
          formato,
          archivo_url: archivoUrl,
          archivo_nombre: archivoNombre || formTitulo.trim(),
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || "No se pudo guardar el horario.");
      }

      showToast(
        editingHorario
          ? "Horario actualizado correctamente."
          : "Horario publicado correctamente.",
        "success"
      );

      setShowUploadModal(false);
      setEditingHorario(null);
      await loadData();
    } catch (err: any) {
      setFormError(
        translateSupabaseError(err, "Error al guardar el horario en Supabase.")
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteHorario = async (item: HorarioRow) => {
    if (!canManageItem(item)) return;
    try {
      const accessToken = await getAccessToken();
      if (!accessToken) {
        throw new Error("Tu sesión ha expirado. Inicia sesión nuevamente.");
      }

      const res = await fetch("/api/horarios", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ id: item.id }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || "No se pudo eliminar el horario.");
      }

      showToast("Horario eliminado correctamente.", "success");
      await loadData();
    } catch (err: any) {
      showToast("Error al eliminar horario: " + (err?.message || ""), "error");
    }
  };

  const handleImportBlocksChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setIsImportingBlocks(true);
    try {
      const accessToken = await getAccessToken();
      if (!accessToken) {
        throw new Error("Tu sesión ha expirado. Inicia sesión nuevamente.");
      }

      const fd = new FormData();
      Array.from(fileList).forEach((f) => fd.append("files", f));

      const res = await fetch("/api/horarios/importar", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        body: fd,
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || "No se pudieron importar los bloques.");
      }

      showToast(
        `Importados ${json.totalInserted || 0} bloques horarios en ${(json.courses || []).length} curso(s).`,
        "success"
      );
      await loadData();
    } catch (err: any) {
      showToast(
        translateSupabaseError(err, err?.message || "Error al importar bloques."),
        "error"
      );
    } finally {
      setIsImportingBlocks(false);
      if (importInputRef.current) {
        importInputRef.current.value = "";
      }
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-50 p-4 rounded-2xl text-white shadow-xl flex items-center gap-3 ${
            toast.type === "error" ? "bg-rose-700" : "bg-emerald-700"
          }`}
        >
          {toast.type === "error" ? (
            <AlertTriangle className="w-5 h-5" />
          ) : (
            <CheckCircle2 className="w-5 h-5" />
          )}
          <span className="text-xs font-bold">{toast.msg}</span>
        </div>
      )}

      <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-blue-700 text-xs font-bold uppercase tracking-wider mb-1">
            <CalendarClock className="w-4 h-4" />
            <span>Organización Académica • Unidad Educativa &quot;Pichincha&quot;</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">
            Horarios de Clases
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Consulta y descarga de horarios oficiales en formato PDF, Excel y Word.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDirective && (
            <>
              <input
                ref={importInputRef}
                type="file"
                multiple
                accept=".xlsx,.xls,.docx"
                onChange={handleImportBlocksChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={isImportingBlocks}
                onClick={() => importInputRef.current?.click()}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow transition-colors disabled:opacity-60"
              >
                {isImportingBlocks ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4" />
                )}
                <span>
                  {isImportingBlocks
                    ? "Importando bloques..."
                    : "Importar Bloques (Excel / Word)"}
                </span>
              </button>
            </>
          )}

          {canUploadInActiveTab && (
            <button
              onClick={() => openUploadModal(null)}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow transition-colors"
            >
              <Upload className="w-4 h-4" />
              <span>Subir Horario (PDF, Excel y Word)</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-sm w-fit">
        {canSeeTeachersSchedule && (
          <button
            type="button"
            onClick={() => setActiveTab("semanal")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === "semanal"
                ? "bg-blue-700 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <CalendarClock className="w-4 h-4" />
            <span>Horario Semanal de Clases</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveTab("estudiantes")}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${
            activeTab === "estudiantes" || !canSeeTeachersSchedule
              ? "bg-blue-700 text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <GraduationCap className="w-4 h-4" />
          <span>Horario General de Estudiantes</span>
        </button>

        {canSeeTeachersSchedule && (
          <button
            type="button"
            onClick={() => setActiveTab("docente")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === "docente"
                ? "bg-blue-700 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Horario General de Docentes</span>
          </button>
        )}
      </div>

      {activeTab === "semanal" && canSeeTeachersSchedule ? (
        <div className="space-y-4">
          {isDirective && (
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBlockFilterMode("curso")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                    blockFilterMode === "curso"
                      ? "bg-[#103B8C] text-white border-[#103B8C]"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  Filtrar por Curso
                </button>
                <button
                  type="button"
                  onClick={() => setBlockFilterMode("docente")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                    blockFilterMode === "docente"
                      ? "bg-[#103B8C] text-white border-[#103B8C]"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  Filtrar por Docente
                </button>
              </div>

              <div>
                {blockFilterMode === "curso" ? (
                  <select
                    value={selectedBlockCurso}
                    onChange={(e) => setSelectedBlockCurso(e.target.value)}
                    className="text-xs font-bold px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 min-w-[220px]"
                  >
                    <option value="">Todos los cursos</option>
                    {availableBlockCourses.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={selectedBlockDocente}
                    onChange={(e) => setSelectedBlockDocente(e.target.value)}
                    className="text-xs font-bold px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 min-w-[260px]"
                  >
                    <option value="">Todos los docentes</option>
                    {availableBlockDocentes.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          )}

          {loading ? (
            <div className="p-10 bg-white rounded-2xl border border-slate-200 text-center text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-blue-700 mb-2" />
              <p className="text-xs">Cargando horario semanal...</p>
            </div>
          ) : filteredClassBlocks.length === 0 ? (
            <div className="p-10 bg-white rounded-2xl border border-dashed border-slate-300 text-center text-slate-500">
              <CalendarClock className="w-10 h-10 mx-auto text-slate-300 mb-2" />
              <p className="text-xs font-bold text-slate-700">
                No hay bloques horarios registrados
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                {isDirective
                  ? 'Usa "Importar Bloques (Excel / Word)" para cargar los horarios.'
                  : "Aún no tienes bloques horarios asignados en el sistema."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
              {DIAS_SEMANA.map((dia) => {
                const dayBlocks = filteredClassBlocks
                  .filter((b) => b.dia_semana === dia.num)
                  .sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio));

                return (
                  <div
                    key={dia.num}
                    className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col"
                  >
                    <div className="px-4 py-3 bg-[#103B8C] text-white flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider">
                        {dia.label}
                      </span>
                      <span className="text-[10px] font-bold bg-white/20 px-2 py-0.5 rounded-full">
                        {dayBlocks.length}
                      </span>
                    </div>
                    <div className="p-3 space-y-2.5 flex-1">
                      {dayBlocks.length === 0 ? (
                        <p className="text-[11px] text-slate-400 text-center py-6">
                          Sin clases
                        </p>
                      ) : (
                        dayBlocks.map((blk) => (
                          <div
                            key={blk.id}
                            className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[11px] font-black text-[#103B8C]">
                                {blk.hora_inicio} – {blk.hora_fin}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 text-[10px] font-bold truncate max-w-[110px]">
                                {blk.curso_nombre}
                              </span>
                            </div>
                            <p className="text-xs font-bold text-slate-900 leading-snug">
                              {blk.asignatura}
                            </p>
                            {isDirective && blk.docente_nombre && (
                              <p className="text-[10px] text-slate-500 truncate">
                                {blk.docente_nombre}
                              </p>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-3">
          {loading ? (
            <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-blue-700 mb-2" />
              <p className="text-xs">Cargando horarios desde Supabase...</p>
            </div>
          ) : visibleHorarios.length === 0 ? (
            <div className="p-8 bg-white rounded-2xl border border-dashed border-slate-300 text-center text-slate-500">
              <CalendarClock className="w-10 h-10 mx-auto text-slate-300 mb-2" />
              <p className="text-xs font-bold text-slate-700">
                No hay horarios publicados en esta sección
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                {canUploadInActiveTab
                  ? 'Haz clic en "Subir Horario (PDF, Excel y Word)" para cargar el primero.'
                  : activeTab === "docente"
                  ? "Dirección aún no ha publicado el Horario General de Docentes."
                  : "Aún no hay horarios registrados para tus cursos asignados."}
              </p>
            </div>
          ) : (
            visibleHorarios.map((item) => {
              const isSelected = selectedHorario?.id === item.id;
              const meta = formatBadgeMeta(item.formato);
              const courseLabel = item.curso_id ? courseNameMap.get(item.curso_id) : null;
              const allowEditDelete = canManageItem(item);

              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedHorario(item)}
                  className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                    isSelected
                      ? "bg-blue-50/70 border-blue-400 shadow-sm ring-1 ring-blue-400"
                      : "bg-white border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className={`p-2.5 rounded-xl shrink-0 ${meta.iconBg}`}>
                        {item.formato === "excel" ? (
                          <FileSpreadsheet className="w-5 h-5" />
                        ) : (
                          <FileText className="w-5 h-5" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${meta.badgeCls}`}
                          >
                            {meta.label}
                          </span>
                          {courseLabel && (
                            <span className="inline-block px-2 py-0.5 rounded-full text-[9px] font-bold bg-slate-100 text-slate-700">
                              {courseLabel}
                            </span>
                          )}
                        </div>
                        <h4 className="text-xs font-black text-slate-900 truncate">
                          {item.titulo}
                        </h4>
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          Publicado el{" "}
                          {new Date(item.created_at).toLocaleDateString("es-EC")}
                        </p>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <a
                        href={item.archivo_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        download
                        className="p-1.5 rounded-lg text-slate-600 hover:text-blue-700 hover:bg-blue-50 transition-colors"
                        title="Descargar archivo"
                      >
                        <Download className="w-4 h-4" />
                      </a>

                      {allowEditDelete && (
                        <>
                          <button
                            type="button"
                            onClick={() => openUploadModal(item)}
                            className="p-1.5 rounded-lg text-slate-600 hover:text-amber-700 hover:bg-amber-50 transition-colors"
                            title="Reemplazar / editar horario"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteHorario(item)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition-colors"
                            title="Eliminar horario"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col h-[700px]">
          {selectedHorario ? (
            <>
              <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700 block">
                    {selectedHorario.tipo === "docente"
                      ? "Horario General de Docentes"
                      : selectedHorario.curso_id &&
                        courseNameMap.get(selectedHorario.curso_id)
                      ? `Horario de Estudiantes • ${courseNameMap.get(
                          selectedHorario.curso_id
                        )}`
                      : "Horario General de Estudiantes"}
                  </span>
                  <h3 className="text-sm font-black text-slate-900 truncate">
                    {selectedHorario.titulo}
                  </h3>
                </div>

                <a
                  href={selectedHorario.archivo_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  download
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shrink-0 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar</span>
                </a>
              </div>

              <div className="flex-1 bg-slate-100 p-3 flex flex-col gap-3 overflow-hidden">
                {selectedHorario.formato === "pdf" ? (
                  <iframe
                    src={selectedHorario.archivo_url}
                    className="w-full h-full rounded-xl border border-slate-200 bg-white"
                    title={selectedHorario.titulo}
                  />
                ) : (
                  <>
                    <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`p-2 rounded-xl shrink-0 ${
                            formatBadgeMeta(selectedHorario.formato).iconBg
                          }`}
                        >
                          {selectedHorario.formato === "excel" ? (
                            <FileSpreadsheet className="w-5 h-5" />
                          ) : (
                            <FileText className="w-5 h-5" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                                formatBadgeMeta(selectedHorario.formato).badgeCls
                              }`}
                            >
                              {formatBadgeMeta(selectedHorario.formato).fullLabel}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {new Date(selectedHorario.created_at).toLocaleDateString(
                                "es-EC"
                              )}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-slate-800 truncate mt-0.5">
                            {selectedHorario.archivo_nombre || selectedHorario.titulo}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <a
                          href={selectedHorario.archivo_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Abrir</span>
                        </a>
                        <a
                          href={selectedHorario.archivo_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          download
                          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-white text-xs font-bold transition-colors ${
                            formatBadgeMeta(selectedHorario.formato).btnCls
                          }`}
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>
                            Descargar {formatBadgeMeta(selectedHorario.formato).label}
                          </span>
                        </a>
                      </div>
                    </div>

                    <iframe
                      src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(
                        selectedHorario.archivo_url
                      )}`}
                      className="w-full flex-1 rounded-xl border border-slate-200 bg-white"
                      title={selectedHorario.titulo}
                    />
                  </>
                )}
              </div>
            </>
          ) : (
            <div className="m-auto text-center p-8 text-slate-400">
              <Eye className="w-12 h-12 mx-auto text-slate-300 mb-2" />
              <p className="text-sm font-bold text-slate-700">Selecciona un horario</p>
              <p className="text-xs text-slate-500 mt-1">
                Elige un documento del panel izquierdo para previsualizarlo o descargarlo.
              </p>
            </div>
          )}
        </div>
      </div>
      )}

      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2">
                <Upload className="w-5 h-5 text-blue-700" />
                <h3 className="text-sm font-black text-slate-900">
                  {editingHorario ? "Reemplazar Horario" : "Subir Nuevo Horario"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveHorario} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tipo de Horario: *
                </label>
                {isDirective ? (
                  <select
                    value={formTipo}
                    onChange={(e) =>
                      setFormTipo(e.target.value as "estudiantes" | "docente")
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                  >
                    <option value="estudiantes">Horario General de Estudiantes</option>
                    <option value="docente">Horario General de Docentes</option>
                  </select>
                ) : (
                  <div className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700">
                    Horario General de Estudiantes
                  </div>
                )}
              </div>

              {(isDirective ? formTipo === "estudiantes" : true) && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Curso: {isDocente ? "*" : "(Opcional)"}
                  </label>
                  {isDocente && assignedCourses.length === 1 ? (
                    <div className="w-full px-3 py-2 rounded-xl border border-blue-200 bg-blue-50 text-xs font-bold text-blue-900">
                      {assignedCourses[0].nombre}
                    </div>
                  ) : (
                    <select
                      value={formCursoId}
                      onChange={(e) => setFormCursoId(e.target.value)}
                      required={isDocente}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold"
                    >
                      {isDirective ? (
                        <option value="">General (Todos los cursos)</option>
                      ) : (
                        <option value="">Selecciona un curso asignado</option>
                      )}
                      {assignedCourses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nombre}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Título del Documento: *
                </label>
                <input
                  type="text"
                  value={formTitulo}
                  onChange={(e) => setFormTitulo(e.target.value)}
                  required
                  placeholder="Ej. Horario de Clases 2026-2027"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div className="bg-slate-50 p-4 rounded-xl border border-dashed border-slate-300">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Archivo (PDF, Excel o Word):{" "}
                  {editingHorario ? "(opcional para reemplazar)" : "*"}
                </label>
                <input
                  type="file"
                  accept=".pdf,.xls,.xlsx,.doc,.docx,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={(e) => setFormFile(e.target.files?.[0] || null)}
                  required={!editingHorario}
                  className="text-xs file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-blue-700 file:text-white hover:file:bg-blue-800 text-slate-600 w-full"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Formatos aceptados: PDF, Excel (.xls, .xlsx) y Word (.doc, .docx) hasta 15 MB.
                </p>
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowUploadModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold disabled:opacity-50"
                >
                  {isSaving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  <span>
                    {isSaving
                      ? "Guardando..."
                      : editingHorario
                      ? "Guardar Cambios"
                      : "Subir Horario"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
