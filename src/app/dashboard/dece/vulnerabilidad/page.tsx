"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { getUserCourseScope } from "@/lib/roleScope";
import { translateSupabaseError } from "@/lib/errorMessages";
import { validateUploadFile } from "@/lib/formValidation";
import { Estudiante } from "@/types/database.types";
import {
  ShieldAlert,
  Lock,
  Upload,
  Download,
  Eye,
  Edit2,
  Trash2,
  ExternalLink,
  Search,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  FileText,
  FileSpreadsheet,
  Image as ImageIcon,
  FolderOpen,
  Save,
  X,
} from "lucide-react";

const DEFAULT_CLOUD_FOLDER_URL =
  "https://drive.google.com/drive/folders/10QMixus-VHEczlkEpbmvJyjFkJtbX5E8?usp=sharing";

const CATEGORIAS_VULNERABILIDAD = [
  "Violencia",
  "Vulnerabilidad Económica",
  "Salud / Discapacidad",
  "Riesgo Psicosocial",
  "Deserción / Asistencia",
  "Otro",
];

interface CasoArchivoRow {
  id: string;
  titulo: string;
  categoria: string;
  estudiante_id: string | null;
  estudiante_nombre: string | null;
  observaciones: string | null;
  archivo_nombre: string;
  archivo_tipo: string;
  tamano_bytes: number | null;
  storage_path: string;
  subido_por: string | null;
  created_at: string;
  updated_at: string | null;
}

function extractDriveFolderId(url: string | null | undefined): string | null {
  const raw = (url || "").trim();
  if (!raw) return null;
  const folderMatch = raw.match(/\/folders\/([a-zA-Z0-9_-]+)/i);
  if (folderMatch?.[1]) return folderMatch[1];
  const idMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
  if (idMatch?.[1]) return idMatch[1];
  return null;
}

function detectFileKind(fileName: string): "pdf" | "word" | "excel" | "image" {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".doc") || lower.endsWith(".docx")) return "word";
  if (lower.endsWith(".xls") || lower.endsWith(".xlsx")) return "excel";
  return "image";
}

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function DeceVulnerabilidadPage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [profileId, setProfileId] = useState("");

  const [cloudUrl, setCloudUrl] = useState(DEFAULT_CLOUD_FOLDER_URL);
  const [savingCloudUrl, setSavingCloudUrl] = useState(false);
  const [showDrivePreview, setShowDrivePreview] = useState(false);

  const [students, setStudents] = useState<Estudiante[]>([]);
  const [cases, setCases] = useState<CasoArchivoRow[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("TODAS");

  const [selectedCase, setSelectedCase] = useState<CasoArchivoRow | null>(null);
  const [signedPreviewUrl, setSignedPreviewUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [editingCase, setEditingCase] = useState<CasoArchivoRow | null>(null);
  const [formTitulo, setFormTitulo] = useState("");
  const [formCategoria, setFormCategoria] = useState("Violencia");
  const [formStudentId, setFormStudentId] = useState("");
  const [formObservaciones, setFormObservaciones] = useState("");
  const [formFile, setFormFile] = useState<File | null>(null);
  const [savingCase, setSavingCase] = useState(false);

  const [caseToDelete, setCaseToDelete] = useState<CasoArchivoRow | null>(null);
  const [deletingCase, setDeletingCase] = useState(false);

  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" } | null>(
    null
  );

  const showToast = (msg: string, type: "success" | "error" = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadSignedPreview = useCallback(async (item: CasoArchivoRow | null) => {
    if (!item?.storage_path) {
      setSignedPreviewUrl(null);
      return;
    }
    setLoadingPreview(true);
    try {
      const { data, error } = await supabase.storage
        .from("dece-vulnerabilidad")
        .createSignedUrl(item.storage_path, 300);
      if (error) throw error;
      setSignedPreviewUrl(data?.signedUrl || null);
    } catch {
      setSignedPreviewUrl(null);
    } finally {
      setLoadingPreview(false);
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const scope = await getUserCourseScope();
      const role = scope.rol.trim().toLowerCase();
      const allowed =
        role === "dece" ||
        role === "admin" ||
        role === "directora" ||
        role === "rectorado";

      if (!allowed) {
        router.replace(
          role === "estudiante" || role === "familia"
            ? "/dashboard/student"
            : "/dashboard/teacher"
        );
        return;
      }

      setAuthorized(true);
      setProfileId(scope.profileId);

      const [cfgRes, stRes, casesRes] = await Promise.all([
        (supabase as any)
          .from("dece_config")
          .select("carpeta_vulnerabilidad_url")
          .eq("id", 1)
          .maybeSingle(),
        supabase
          .from("estudiantes")
          .select("id, cedula, nombres, apellidos, curso_id")
          .eq("activo", true)
          .order("apellidos"),
        (supabase as any)
          .from("dece_casos_archivos")
          .select("*")
          .order("created_at", { ascending: false }),
      ]);

      if (!cfgRes.error && cfgRes.data?.carpeta_vulnerabilidad_url) {
        setCloudUrl(cfgRes.data.carpeta_vulnerabilidad_url);
      }

      if (stRes.data) {
        setStudents(stRes.data as unknown as Estudiante[]);
      }

      if (casesRes.error) throw casesRes.error;
      const list = (casesRes.data || []) as CasoArchivoRow[];
      setCases(list);

      if (list.length > 0) {
        const nextSelected =
          selectedCase && list.some((c) => c.id === selectedCase.id)
            ? list.find((c) => c.id === selectedCase.id)!
            : list[0];
        setSelectedCase(nextSelected);
        loadSignedPreview(nextSelected);
      } else {
        setSelectedCase(null);
        setSignedPreviewUrl(null);
      }
    } catch (err: any) {
      showToast(
        translateSupabaseError(err, "No se pudieron cargar los expedientes confidenciales."),
        "error"
      );
    } finally {
      setLoading(false);
    }
  }, [router, loadSignedPreview]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSelectCase = (item: CasoArchivoRow) => {
    setSelectedCase(item);
    loadSignedPreview(item);
  };

  const handleSaveCloudUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = cloudUrl.trim();
    if (!clean) {
      showToast("Ingresa un enlace válido de Google Drive o OneDrive.", "error");
      return;
    }
    setSavingCloudUrl(true);
    try {
      const { error } = await (supabase as any).from("dece_config").upsert(
        [
          {
            id: 1,
            carpeta_vulnerabilidad_url: clean,
            actualizado_por: profileId || null,
            updated_at: new Date().toISOString(),
          },
        ],
        { onConflict: "id" }
      );
      if (error) throw error;
      showToast("Enlace de carpeta guardado correctamente.", "success");
    } catch (err: any) {
      showToast(
        translateSupabaseError(err, "No se pudo guardar el enlace de carpeta."),
        "error"
      );
    } finally {
      setSavingCloudUrl(false);
    }
  };

  const openModal = (existing: CasoArchivoRow | null = null) => {
    setEditingCase(existing);
    if (existing) {
      setFormTitulo(existing.titulo);
      setFormCategoria(existing.categoria);
      setFormStudentId(existing.estudiante_id || "");
      setFormObservaciones(existing.observaciones || "");
    } else {
      setFormTitulo("");
      setFormCategoria("Violencia");
      setFormStudentId("");
      setFormObservaciones("");
    }
    setFormFile(null);
    setShowModal(true);
  };

  const handleSaveCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingCase) return;

    if (!formTitulo.trim()) {
      showToast("El título del expediente es obligatorio.", "error");
      return;
    }
    if (!editingCase && !formFile) {
      showToast("Selecciona un archivo para subir al expediente.", "error");
      return;
    }

    if (formFile) {
      const fileError = validateUploadFile(
        formFile,
        [".pdf", ".doc", ".docx", ".xls", ".xlsx", ".jpg", ".jpeg", ".png", ".webp"],
        15
      );
      if (fileError) {
        showToast(fileError, "error");
        return;
      }
    }

    setSavingCase(true);
    try {
      let storagePath = editingCase?.storage_path || "";
      let archivoNombre = editingCase?.archivo_nombre || "";
      let archivoTipo = editingCase?.archivo_tipo || "docx";
      let tamanoBytes = editingCase?.tamano_bytes || null;

      if (formFile) {
        const safeName = formFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const nextPath = `expedientes/${Date.now()}_${safeName}`;
        const { error: uploadErr } = await supabase.storage
          .from("dece-vulnerabilidad")
          .upload(nextPath, formFile, {
            contentType: formFile.type || undefined,
            upsert: true,
          });
        if (uploadErr) throw uploadErr;

        if (editingCase?.storage_path && editingCase.storage_path !== nextPath) {
          await supabase.storage
            .from("dece-vulnerabilidad")
            .remove([editingCase.storage_path]);
        }

        storagePath = nextPath;
        archivoNombre = formFile.name;
        archivoTipo = detectFileKind(formFile.name);
        tamanoBytes = formFile.size;
      }

      const stObj = formStudentId
        ? students.find((s) => s.id === formStudentId)
        : null;
      const stName = stObj ? `${stObj.apellidos} ${stObj.nombres}`.trim() : null;

      if (editingCase) {
        const { error: updErr } = await (supabase as any)
          .from("dece_casos_archivos")
          .update({
            titulo: formTitulo.trim(),
            categoria: formCategoria,
            estudiante_id: stObj ? stObj.id : null,
            estudiante_nombre: stName,
            observaciones: formObservaciones.trim() || null,
            archivo_nombre: archivoNombre,
            archivo_tipo: archivoTipo,
            tamano_bytes: tamanoBytes,
            storage_path: storagePath,
            updated_at: new Date().toISOString(),
          })
          .eq("id", editingCase.id);
        if (updErr) throw updErr;
        showToast("Expediente actualizado correctamente.", "success");
      } else {
        const { error: insErr } = await (supabase as any)
          .from("dece_casos_archivos")
          .insert([
            {
              titulo: formTitulo.trim(),
              categoria: formCategoria,
              estudiante_id: stObj ? stObj.id : null,
              estudiante_nombre: stName,
              observaciones: formObservaciones.trim() || null,
              archivo_nombre: archivoNombre,
              archivo_tipo: archivoTipo,
              tamano_bytes: tamanoBytes,
              storage_path: storagePath,
              subido_por: profileId || null,
            },
          ]);
        if (insErr) throw insErr;
        showToast("Expediente confidencial guardado correctamente.", "success");
      }

      setShowModal(false);
      setEditingCase(null);
      await loadData();
    } catch (err: any) {
      showToast(
        translateSupabaseError(err, "No se pudo guardar el expediente."),
        "error"
      );
    } finally {
      setSavingCase(false);
    }
  };

  const handleDeleteCase = async () => {
    if (!caseToDelete || deletingCase) return;
    setDeletingCase(true);
    try {
      const { error: delErr } = await (supabase as any)
        .from("dece_casos_archivos")
        .delete()
        .eq("id", caseToDelete.id);
      if (delErr) throw delErr;

      if (caseToDelete.storage_path) {
        await supabase.storage
          .from("dece-vulnerabilidad")
          .remove([caseToDelete.storage_path]);
      }

      showToast("Expediente eliminado permanentemente.", "success");
      setCaseToDelete(null);
      await loadData();
    } catch (err: any) {
      showToast(
        translateSupabaseError(err, "No se pudo eliminar el expediente."),
        "error"
      );
    } finally {
      setDeletingCase(false);
    }
  };

  const handleDownloadSigned = async (item: CasoArchivoRow) => {
    try {
      const { data, error } = await supabase.storage
        .from("dece-vulnerabilidad")
        .createSignedUrl(item.storage_path, 120, { download: item.archivo_nombre });
      if (error || !data?.signedUrl) throw error || new Error("Sin enlace");
      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    } catch (err: any) {
      showToast(
        translateSupabaseError(err, "No se pudo generar el enlace seguro de descarga."),
        "error"
      );
    }
  };

  const filteredCases = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return cases.filter((c) => {
      const matchesCat = categoryFilter === "TODAS" || c.categoria === categoryFilter;
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        c.titulo.toLowerCase().includes(q) ||
        (c.estudiante_nombre || "").toLowerCase().includes(q) ||
        c.archivo_nombre.toLowerCase().includes(q) ||
        (c.observaciones || "").toLowerCase().includes(q)
      );
    });
  }, [cases, categoryFilter, searchTerm]);

  const driveFolderId = extractDriveFolderId(cloudUrl);

  if (!authorized && loading) {
    return (
      <div className="p-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-center gap-3 text-xs font-bold text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin text-rose-700" />
        <span>Verificando acceso confidencial DECE...</span>
      </div>
    );
  }

  if (!authorized) return null;

  return (
    <div className="space-y-6 pb-12">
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

      <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 text-xs font-bold mb-2">
            <Lock className="w-3.5 h-3.5" />
            <span>Acceso Confidencial • Solo DECE y Rectorado</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-slate-100">
            Casos de Vulnerabilidad
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Repositorio privado de expedientes estudiantiles con almacenamiento cifrado y enlace directo a tu carpeta en la nube.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openModal(null)}
          className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold shadow-sm transition-colors"
        >
          <Upload className="w-4 h-4" />
          <span>Subir Expediente Confidencial</span>
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300">
              <FolderOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-black text-slate-900 dark:text-slate-100">
                Carpeta OneDrive / Google Drive DECE
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Enlace persistente de tu carpeta de respaldo para editar documentos en línea o descargar tus archivos.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {driveFolderId && (
              <button
                type="button"
                onClick={() => setShowDrivePreview((prev) => !prev)}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{showDrivePreview ? "Ocultar Vista Drive" : "Ver Carpeta Aquí"}</span>
              </button>
            )}
            <a
              href={cloudUrl || DEFAULT_CLOUD_FOLDER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow-sm"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Abrir en OneDrive / Drive</span>
            </a>
          </div>
        </div>

        <form onSubmit={handleSaveCloudUrl} className="flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            value={cloudUrl}
            onChange={(e) => setCloudUrl(e.target.value)}
            placeholder="Pega aquí el enlace de tu carpeta de Google Drive o OneDrive..."
            className="flex-1 px-3 py-2 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700"
          />
          <button
            type="submit"
            disabled={savingCloudUrl}
            className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingCloudUrl ? "Guardando..." : "Guardar enlace"}</span>
          </button>
        </form>

        {showDrivePreview && driveFolderId && (
          <iframe
            src={`https://drive.google.com/embeddedfolderview?id=${driveFolderId}#list`}
            title="Carpeta DECE Casos de Vulnerabilidad"
            className="w-full h-[380px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white"
          />
        )}
      </div>

      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar expediente por título, estudiante, archivo u observaciones..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700"
        >
          <option value="TODAS">Todas las Categorías</option>
          {CATEGORIAS_VULNERABILIDAD.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-3">
          {loading ? (
            <div className="p-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-rose-700 mb-2" />
              <span>Cargando expedientes...</span>
            </div>
          ) : filteredCases.length === 0 ? (
            <div className="p-8 bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-slate-500">
              <ShieldAlert className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                No hay expedientes registrados
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                Pulsa &quot;Subir Expediente Confidencial&quot; para guardar el primer archivo en el repositorio privado.
              </p>
            </div>
          ) : (
            filteredCases.map((item) => {
              const isSelected = selectedCase?.id === item.id;
              const sizeStr = formatBytes(item.tamano_bytes);
              return (
                <div
                  key={item.id}
                  onClick={() => handleSelectCase(item)}
                  className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                    isSelected
                      ? "bg-rose-50/70 dark:bg-rose-950/30 border-rose-400 dark:border-rose-700 shadow-sm"
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 shrink-0">
                        {item.archivo_tipo === "excel" ? (
                          <FileSpreadsheet className="w-5 h-5" />
                        ) : item.archivo_tipo === "image" ? (
                          <ImageIcon className="w-5 h-5" />
                        ) : (
                          <FileText className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300">
                            {item.categoria}
                          </span>
                          {item.estudiante_nombre && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 dark:bg-blue-500/15 text-blue-800 dark:text-blue-300 truncate max-w-[180px]">
                              {item.estudiante_nombre}
                            </span>
                          )}
                        </div>
                        <h3 className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                          {item.titulo}
                        </h3>
                        {item.observaciones && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                            {item.observaciones}
                          </p>
                        )}
                        <p className="text-[10px] text-slate-400 mt-1">
                          {item.archivo_nombre}
                          {sizeStr ? ` • ${sizeStr}` : ""} •{" "}
                          {new Date(item.created_at).toLocaleDateString("es-EC")}
                        </p>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => handleDownloadSigned(item)}
                        className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-500/15"
                        title="Descargar archivo seguro"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openModal(item)}
                        className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-500/15"
                        title="Editar expediente o reemplazar archivo"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setCaseToDelete(item)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-500/15"
                        title="Eliminar expediente"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col h-[640px]">
          {selectedCase ? (
            <>
              <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400 block">
                    {selectedCase.categoria}
                    {selectedCase.estudiante_nombre
                      ? ` • ${selectedCase.estudiante_nombre}`
                      : ""}
                  </span>
                  <h3 className="text-sm font-black text-slate-900 dark:text-slate-100 truncate">
                    {selectedCase.titulo}
                  </h3>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {signedPreviewUrl && (
                    <a
                      href={signedPreviewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Abrir</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDownloadSigned(selectedCase)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 bg-slate-100 dark:bg-slate-950 p-3 flex items-center justify-center overflow-hidden">
                {loadingPreview ? (
                  <div className="text-xs text-slate-500 flex items-center gap-2">
                    <Loader2 className="w-5 h-5 animate-spin text-rose-700" />
                    <span>Generando vista previa segura...</span>
                  </div>
                ) : !signedPreviewUrl ? (
                  <div className="text-center p-6 text-xs text-slate-500">
                    No se pudo generar la vista previa. Usa el botón Descargar.
                  </div>
                ) : selectedCase.archivo_tipo === "pdf" ? (
                  <iframe
                    src={signedPreviewUrl}
                    className="w-full h-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white"
                    title={selectedCase.titulo}
                  />
                ) : selectedCase.archivo_tipo === "image" ? (
                  <img
                    src={signedPreviewUrl}
                    alt={selectedCase.titulo}
                    className="max-w-full max-h-full object-contain rounded-xl"
                  />
                ) : (
                  <div className="max-w-sm w-full bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-8 text-center shadow-sm space-y-4">
                    <div className="w-16 h-16 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 flex items-center justify-center mx-auto">
                      <FileText className="w-8 h-8" />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300">
                        Archivo Confidencial ({selectedCase.archivo_tipo.toUpperCase()})
                      </span>
                      <h4 className="text-sm font-black text-slate-900 dark:text-slate-100 mt-2">
                        {selectedCase.archivo_nombre}
                      </h4>
                      {selectedCase.observaciones && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                          {selectedCase.observaciones}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDownloadSigned(selectedCase)}
                      className="inline-flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold"
                    >
                      <Download className="w-4 h-4" />
                      <span>Descargar Archivo Seguro</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="m-auto text-center p-8 text-slate-400">
              <Lock className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-700 mb-2" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                Selecciona un expediente
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Los documentos se abren mediante enlaces temporales cifrados de Supabase Storage.
              </p>
            </div>
          )}
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
              <div className="flex items-center gap-2">
                <Lock className="w-5 h-5 text-rose-700 dark:text-rose-400" />
                <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                  {editingCase
                    ? "Editar Expediente / Reemplazar Archivo"
                    : "Nuevo Expediente Confidencial"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCase} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Título del Caso: *
                </label>
                <input
                  type="text"
                  required
                  value={formTitulo}
                  onChange={(e) => setFormTitulo(e.target.value)}
                  placeholder="Ej. Seguimiento Psicosocial - Caso 01"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Categoría / Tipo: *
                  </label>
                  <select
                    value={formCategoria}
                    onChange={(e) => setFormCategoria(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700"
                  >
                    {CATEGORIAS_VULNERABILIDAD.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Estudiante (Opcional):
                  </label>
                  <select
                    value={formStudentId}
                    onChange={(e) => setFormStudentId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700"
                  >
                    <option value="">General / Sin asignar</option>
                    {students.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.apellidos} {st.nombres}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Observaciones Confidenciales:
                </label>
                <textarea
                  rows={3}
                  value={formObservaciones}
                  onChange={(e) => setFormObservaciones(e.target.value)}
                  placeholder="Notas de seguimiento, derivaciones o acuerdos..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Archivo (.docx, .doc, .pdf, .xlsx, imágenes):{" "}
                  {editingCase ? "(opcional para reemplazar)" : "*"}
                </label>
                <input
                  type="file"
                  required={!editingCase}
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp"
                  onChange={(e) => setFormFile(e.target.files?.[0] || null)}
                  className="text-xs file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-rose-700 file:text-white hover:file:bg-rose-800 text-slate-600 dark:text-slate-300 w-full"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingCase}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold disabled:opacity-50"
                >
                  {savingCase ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>
                    {savingCase
                      ? "Guardando..."
                      : editingCase
                      ? "Guardar Cambios"
                      : "Subir Expediente"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {caseToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl shadow-2xl p-6 border border-slate-200 dark:border-slate-800 text-center">
            <div className="w-12 h-12 rounded-full bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 flex items-center justify-center mx-auto mb-3">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              ¿Eliminar expediente confidencial?
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Se eliminará permanentemente{" "}
              <strong className="text-slate-800 dark:text-slate-200">
                {caseToDelete.titulo}
              </strong>{" "}
              y su archivo almacenado.
            </p>
            <div className="flex items-center justify-center gap-3 mt-5">
              <button
                type="button"
                disabled={deletingCase}
                onClick={() => setCaseToDelete(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingCase}
                onClick={handleDeleteCase}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-xl disabled:opacity-50"
              >
                {deletingCase ? "Eliminando..." : "Sí, Eliminar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
