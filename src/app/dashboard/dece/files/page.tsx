"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { getUserCourseScope } from "@/lib/roleScope";
import { translateSupabaseError } from "@/lib/errorMessages";
import { validateUploadFile } from "@/lib/formValidation";
import {
  FileText,
  FileSpreadsheet,
  Upload,
  Download,
  Trash2,
  Eye,
  Search,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  FolderOpen,
  X,
} from "lucide-react";

interface DeceFormatoRow {
  id: string;
  titulo: string;
  categoria: string;
  descripcion: string | null;
  archivo_url: string;
  archivo_nombre: string;
  formato: "pdf" | "word" | "excel" | string;
  tamano_bytes?: number | null;
  storage_path: string | null;
  subido_por: string | null;
  created_at: string;
}

const CATEGORIAS_DECE = [
  "Alertas",
  "Violencia",
  "Citaciones",
  "Seguimiento",
  "Otro",
];

function detectFileKind(fileName: string): "pdf" | "word" | "excel" {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".doc") || lower.endsWith(".docx")) return "word";
  return "excel";
}

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function DeceFilesPage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [profileId, setProfileId] = useState("");
  const [formatos, setFormatos] = useState<DeceFormatoRow[]>([]);
  const [selectedFormato, setSelectedFormato] = useState<DeceFormatoRow | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("TODAS");

  const [showUploadModal, setShowUploadModal] = useState(false);
  const [titulo, setTitulo] = useState("");
  const [categoria, setCategoria] = useState("Alertas");
  const [descripcion, setDescripcion] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" } | null>(null);

  const showToast = (msg: string, type: "success" | "error" = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadFormatos = useCallback(async () => {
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

      const { data, error } = await (supabase as any)
        .from("dece_formatos")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;
      const list = (data || []) as DeceFormatoRow[];
      setFormatos(list);
      setSelectedFormato((prev) =>
        prev && list.some((f) => f.id === prev.id) ? prev : list[0] || null
      );
    } catch (err: any) {
      showToast(
        translateSupabaseError(err, "No se pudieron cargar los archivos DECE."),
        "error"
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadFormatos();
  }, [loadFormatos]);

  const filteredFormatos = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return formatos.filter((f) => {
      const matchesCat = categoryFilter === "TODAS" || f.categoria === categoryFilter;
      const matchesQuery =
        !q ||
        f.titulo.toLowerCase().includes(q) ||
        (f.descripcion || "").toLowerCase().includes(q) ||
        f.archivo_nombre.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [formatos, categoryFilter, searchTerm]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploading) return;
    if (!titulo.trim()) {
      showToast("Ingresa un título para el archivo.", "error");
      return;
    }
    if (!file) {
      showToast("Selecciona un archivo (.docx, .doc, .pdf, .xlsx, .xls).", "error");
      return;
    }

    const fileError = validateUploadFile(
      file,
      [".pdf", ".doc", ".docx", ".xls", ".xlsx"],
      15
    );
    if (fileError) {
      showToast(fileError, "error");
      return;
    }

    setUploading(true);
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `plantillas/${Date.now()}_${safeName}`;
      const { error: uploadErr } = await supabase.storage
        .from("dece-formatos")
        .upload(storagePath, file, {
          contentType: file.type || undefined,
          upsert: true,
        });
      if (uploadErr) throw uploadErr;

      const { data: pubData } = supabase.storage
        .from("dece-formatos")
        .getPublicUrl(storagePath);

      const payload: Record<string, any> = {
        titulo: titulo.trim(),
        categoria,
        descripcion: descripcion.trim() || null,
        archivo_url: pubData.publicUrl,
        archivo_nombre: file.name,
        formato: detectFileKind(file.name),
        tamano_bytes: file.size,
        storage_path: storagePath,
        subido_por: profileId || null,
      };

      let { error: insErr } = await (supabase as any)
        .from("dece_formatos")
        .insert([payload]);

      if (insErr && /tamano_bytes/i.test(insErr.message || "")) {
        delete payload.tamano_bytes;
        const retry = await (supabase as any)
          .from("dece_formatos")
          .insert([payload]);
        insErr = retry.error;
      }

      if (insErr) throw insErr;

      showToast("Archivo guardado correctamente en el repositorio DECE.", "success");
      setShowUploadModal(false);
      setTitulo("");
      setDescripcion("");
      setFile(null);
      await loadFormatos();
    } catch (err: any) {
      showToast(
        translateSupabaseError(err, "Error al subir el archivo DECE."),
        "error"
      );
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (item: DeceFormatoRow) => {
    if (deletingId) return;
    if (typeof window !== "undefined") {
      const ok = window.confirm(`¿Eliminar el archivo "${item.titulo}"?`);
      if (!ok) return;
    }
    setDeletingId(item.id);
    try {
      const { error: delErr } = await (supabase as any)
        .from("dece_formatos")
        .delete()
        .eq("id", item.id);
      if (delErr) throw delErr;

      if (item.storage_path) {
        await supabase.storage.from("dece-formatos").remove([item.storage_path]);
      }

      showToast("Archivo eliminado correctamente.", "success");
      await loadFormatos();
    } catch (err: any) {
      showToast(
        translateSupabaseError(err, "No se pudo eliminar el archivo."),
        "error"
      );
    } finally {
      setDeletingId(null);
    }
  };

  if (!authorized && loading) {
    return (
      <div className="p-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-center gap-3 text-xs font-bold text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin text-blue-700" />
        <span>Cargando repositorio DECE...</span>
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

      <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400 text-xs font-bold uppercase tracking-wider mb-1">
            <FolderOpen className="w-4 h-4" />
            <span>Consejería Estudiantil • DECE</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-slate-100">
            Archivos y Fichas DECE
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Sube, organiza, descarga y elimina fichas en Word (.docx, .doc), PDF y Excel (.xlsx).
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowUploadModal(true)}
          className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow-sm transition-colors"
        >
          <Upload className="w-4 h-4" />
          <span>Subir Archivo / Ficha DECE</span>
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
        <h2 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
          Fichas Oficiales DECE Precargadas
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            {
              title: "30. FICHA DE NOTIFICACIÓN DE ALERTA.docx",
              href: "/plantillas/dece/30-FICHA-NOTIFICACION-ALERTA.docx",
              desc: "Alertas • Formato oficial Word (4.0 MB)",
            },
            {
              title: "31. FICHA DE REPORTE HECHO DE VIOLENCIA.docx",
              href: "/plantillas/dece/31-FICHA-REPORTE-HECHO-VIOLENCIA.docx",
              desc: "Violencia • Formato oficial Word (3.4 MB)",
            },
          ].map((tpl) => (
            <div
              key={tpl.href}
              className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    {tpl.title}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {tpl.desc}
                  </p>
                </div>
              </div>
              <a
                href={tpl.href}
                download
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-bold shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Descargar</span>
              </a>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar archivo por título o nombre..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700"
        >
          <option value="TODAS">Todas las Categorías</option>
          {CATEGORIAS_DECE.map((cat) => (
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
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-blue-700 mb-2" />
              <span>Cargando archivos...</span>
            </div>
          ) : filteredFormatos.length === 0 ? (
            <div className="p-8 bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-slate-500">
              <FileText className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                No hay archivos guardados aún
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                Pulsa &quot;Subir Archivo / Ficha DECE&quot; para guardar tus documentos en Supabase.
              </p>
            </div>
          ) : (
            filteredFormatos.map((item) => {
              const isSelected = selectedFormato?.id === item.id;
              const isPdf = item.formato === "pdf";
              const isExcel = item.formato === "excel";
              const sizeStr = formatBytes(item.tamano_bytes);
              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedFormato(item)}
                  className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                    isSelected
                      ? "bg-blue-50/70 dark:bg-blue-500/15 border-blue-400 dark:border-blue-500/50 shadow-sm"
                      : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`p-2.5 rounded-xl shrink-0 ${
                          isPdf
                            ? "bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300"
                            : isExcel
                            ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300"
                        }`}
                      >
                        {isExcel ? (
                          <FileSpreadsheet className="w-5 h-5" />
                        ) : (
                          <FileText className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 mb-1">
                          {item.categoria}
                        </span>
                        <h3 className="text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                          {item.titulo}
                        </h3>
                        {item.descripcion && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                            {item.descripcion}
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
                      <a
                        href={item.archivo_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        download
                        className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-500/15"
                        title="Descargar"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                      <button
                        type="button"
                        disabled={deletingId === item.id}
                        onClick={() => handleDelete(item)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-500/15 disabled:opacity-50"
                        title="Eliminar archivo"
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

        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col h-[660px]">
          {selectedFormato ? (
            <>
              <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400 block">
                    {selectedFormato.categoria}
                  </span>
                  <h3 className="text-sm font-black text-slate-900 dark:text-slate-100 truncate">
                    {selectedFormato.titulo}
                  </h3>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={selectedFormato.archivo_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir</span>
                  </a>
                  <a
                    href={selectedFormato.archivo_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    download
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar</span>
                  </a>
                </div>
              </div>

              <div className="flex-1 bg-slate-100 dark:bg-slate-950 p-3">
                {selectedFormato.formato === "pdf" ? (
                  <iframe
                    src={selectedFormato.archivo_url}
                    className="w-full h-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white"
                    title={selectedFormato.titulo}
                  />
                ) : (
                  <iframe
                    src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(
                      selectedFormato.archivo_url
                    )}`}
                    className="w-full h-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white"
                    title={selectedFormato.titulo}
                  />
                )}
              </div>
            </>
          ) : (
            <div className="m-auto text-center p-8 text-slate-400">
              <Eye className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-700 mb-2" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                Selecciona un archivo
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Elige un documento del panel izquierdo para previsualizarlo o descargarlo.
              </p>
            </div>
          )}
        </div>
      </div>

      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
              <div className="flex items-center gap-2">
                <Upload className="w-5 h-5 text-blue-700 dark:text-blue-400" />
                <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                  Subir Archivo / Ficha DECE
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

            <form onSubmit={handleUpload} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Título: *
                </label>
                <input
                  type="text"
                  required
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  placeholder="Ej. 30. FICHA DE NOTIFICACIÓN DE ALERTA"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Categoría: *
                </label>
                <select
                  value={categoria}
                  onChange={(e) => setCategoria(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 dark:border-slate-700"
                >
                  {CATEGORIAS_DECE.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Descripción (Opcional):
                </label>
                <textarea
                  rows={2}
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  placeholder="Detalle o instrucciones de la ficha..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Archivo (.docx, .doc, .pdf, .xlsx): *
                </label>
                <input
                  type="file"
                  required
                  accept=".pdf,.doc,.docx,.xls,.xlsx"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  className="text-xs file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-blue-700 file:text-white hover:file:bg-blue-800 text-slate-600 dark:text-slate-300 w-full"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowUploadModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold disabled:opacity-50"
                >
                  {uploading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  <span>{uploading ? "Subiendo..." : "Guardar Archivo"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
