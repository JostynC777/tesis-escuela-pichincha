"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { getUserCourseScope } from "@/lib/roleScope";
import { PerfilUsuario } from "@/types/database.types";
import {
  FolderOpen,
  Search,
  ExternalLink,
  LayoutGrid,
  List,
  RefreshCw,
  Loader2,
  Users,
  FileSpreadsheet,
  CheckCircle2,
  Clock,
  School,
} from "lucide-react";

const FORMATOS_FOLDER_ID = "1r9sBbvlDxGosC6foWmGYxtGHWNrJvIbk";
const FORMATOS_DRIVE_URL =
  "https://drive.google.com/drive/folders/1r9sBbvlDxGosC6foWmGYxtGHWNrJvIbk";

function extractDriveFolderId(url: string | null | undefined): string | null {
  const raw = (url || "").trim();
  if (!raw) return null;
  const folderMatch = raw.match(/\/folders\/([a-zA-Z0-9_-]+)/i);
  if (folderMatch?.[1]) return folderMatch[1];
  const idMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
  if (idMatch?.[1]) return idMatch[1];
  if (/^[a-zA-Z0-9_-]{15,}$/.test(raw)) return raw;
  return null;
}

export default function AdminDriveRepositoryPage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [teachers, setTeachers] = useState<PerfilUsuario[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>("");
  const [activeTab, setActiveTab] = useState<"docentes" | "formatos">("docentes");
  const [teacherViewMode, setTeacherViewMode] = useState<"list" | "grid">("list");
  const [formatosViewMode, setFormatosViewMode] = useState<"list" | "grid">("list");
  const [reloadCounter, setReloadCounter] = useState(0);

  useEffect(() => {
    async function init() {
      setLoading(true);
      try {
        const scope = await getUserCourseScope();
        const role = scope.rol.trim().toLowerCase();
        const isAllowed =
          role === "directora" || role === "admin" || role === "rectorado";

        if (!isAllowed) {
          router.replace(
            role === "estudiante" || role === "familia"
              ? "/dashboard/student"
              : "/dashboard/teacher"
          );
          return;
        }

        setAuthorized(true);

        const { data, error } = await supabase
          .from("perfiles_usuarios")
          .select("*")
          .eq("rol", "docente")
          .order("nombres_completos");

        if (!error && Array.isArray(data)) {
          const list = data as unknown as PerfilUsuario[];
          setTeachers(list);
          const firstWithDrive =
            list.find((t) => Boolean(extractDriveFolderId(t.carpeta_drive_url))) ||
            list[0];
          if (firstWithDrive) {
            setSelectedTeacherId(firstWithDrive.id);
          }
        }
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [router]);

  const filteredTeachers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return teachers;
    return teachers.filter(
      (t) =>
        (t.nombres_completos || "").toLowerCase().includes(q) ||
        (t.correo || "").toLowerCase().includes(q) ||
        (t.cargo || "").toLowerCase().includes(q)
    );
  }, [teachers, searchTerm]);

  const selectedTeacher = useMemo(
    () => teachers.find((t) => t.id === selectedTeacherId) || null,
    [teachers, selectedTeacherId]
  );

  const selectedFolderId = extractDriveFolderId(
    selectedTeacher?.carpeta_drive_url
  );
  const linkedCount = useMemo(
    () =>
      teachers.filter((t) => Boolean(extractDriveFolderId(t.carpeta_drive_url)))
        .length,
    [teachers]
  );

  if (!authorized && loading) {
    return (
      <div className="p-12 bg-white rounded-2xl border border-slate-200 flex items-center justify-center gap-3 text-xs font-bold text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin text-[#103B8C]" />
        <span>Verificando permisos de Rectorado...</span>
      </div>
    );
  }

  if (!authorized) return null;

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[#103B8C] text-xs font-bold uppercase tracking-wider">
            <School className="w-4 h-4" />
            <span>Dirección y Rectorado • Unidad Educativa &quot;Pichincha&quot;</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Repositorio Drive Institucional
          </h1>
          <p className="text-xs text-slate-500">
            Supervisa directamente las carpetas de Google Drive de los docentes ({linkedCount} de {teachers.length} vinculadas) y accede a los formatos institucionales oficiales.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/dashboard/admin"
            className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-bold transition-colors"
          >
            <span>Volver a Analítica Directiva</span>
          </Link>
          <a
            href={FORMATOS_DRIVE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow-sm transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
            <span>Abrir Formatos en Drive</span>
          </a>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-sm w-fit">
        <button
          type="button"
          onClick={() => setActiveTab("docentes")}
          className={`min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeTab === "docentes"
              ? "bg-[#103B8C] text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Carpetas de Docentes ({teachers.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("formatos")}
          className={`min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeTab === "formatos"
              ? "bg-[#103B8C] text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Formatos Institucionales</span>
        </button>
      </div>

      {activeTab === "docentes" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 bg-slate-50/70 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-black uppercase tracking-wider text-slate-700">
                  Planta Docente
                </h2>
                <span className="text-[11px] font-bold text-[#15803D] bg-[#ECFDF5] border border-[#BBF7D0] px-2 py-0.5 rounded-full">
                  {linkedCount} vinculadas
                </span>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar docente por nombre..."
                  className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#103B8C]"
                />
              </div>
            </div>

            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[#103B8C]" />
                <span>Cargando docentes...</span>
              </div>
            ) : filteredTeachers.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No se encontraron docentes con ese nombre.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
                {filteredTeachers.map((teacher) => {
                  const hasDrive = Boolean(
                    extractDriveFolderId(teacher.carpeta_drive_url)
                  );
                  const isSelected = selectedTeacherId === teacher.id;

                  return (
                    <button
                      key={teacher.id}
                      type="button"
                      onClick={() => setSelectedTeacherId(teacher.id)}
                      className={`w-full text-left p-4 transition-colors flex items-start justify-between gap-2 ${
                        isSelected
                          ? "bg-blue-50/80 border-l-4 border-l-[#103B8C]"
                          : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="text-xs font-black text-slate-900 block truncate">
                          {teacher.nombres_completos}
                        </span>
                        <span className="text-[11px] text-slate-500 block truncate mt-0.5">
                          {teacher.cargo || teacher.correo}
                        </span>
                      </div>
                      {hasDrive ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0] text-[10px] font-bold shrink-0">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Drive</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFFBEB] text-[#D97706] border border-[#FDE68A] text-[10px] font-bold shrink-0">
                          <Clock className="w-3 h-3" />
                          <span>Pendiente</span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm font-black text-slate-900 truncate flex items-center gap-2">
                  <FolderOpen className="w-4 h-4 text-[#D97706] shrink-0" />
                  <span>
                    {selectedTeacher
                      ? `Carpeta de ${selectedTeacher.nombres_completos}`
                      : "Selecciona un docente"}
                  </span>
                </h2>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                  {selectedTeacher?.correo || "Vista directa de Google Drive"}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-1">
                  <button
                    type="button"
                    onClick={() => setTeacherViewMode("list")}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                      teacherViewMode === "list"
                        ? "bg-[#103B8C] text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>Lista</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTeacherViewMode("grid")}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                      teacherViewMode === "grid"
                        ? "bg-[#103B8C] text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Cuadrícula</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setReloadCounter((c) => c + 1)}
                  disabled={!selectedFolderId}
                  className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-bold text-slate-700"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Recargar</span>
                </button>

                {selectedTeacher?.carpeta_drive_url && (
                  <a
                    href={selectedTeacher.carpeta_drive_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow-sm transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir en Google Drive</span>
                  </a>
                )}
              </div>
            </div>

            {selectedFolderId ? (
              <iframe
                key={`${selectedFolderId}-${teacherViewMode}-${reloadCounter}`}
                src={`https://drive.google.com/embeddedfolderview?id=${selectedFolderId}#${teacherViewMode}`}
                title={`Google Drive de ${selectedTeacher?.nombres_completos || "Docente"}`}
                className="w-full h-[680px] border-0 bg-white"
              />
            ) : (
              <div className="h-[460px] flex flex-col items-center justify-center p-8 text-center space-y-3 bg-slate-50/50">
                <FolderOpen className="w-12 h-12 text-slate-300" />
                <p className="text-sm font-black text-slate-800">
                  {selectedTeacher
                    ? `${selectedTeacher.nombres_completos} aún no tiene carpeta de Drive vinculada`
                    : "Selecciona un docente de la lista izquierda"}
                </p>
                <p className="text-xs text-slate-500 max-w-md">
                  Puedes registrar el enlace de su carpeta desde Gestión Institucional en la pestaña de Docentes.
                </p>
                <Link
                  href="/dashboard/admin/settings"
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold"
                >
                  <span>Ir a Gestión Institucional</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "formatos" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-[#15803D]" />
                <span>Carpeta Oficial de Formatos Institucionales 2026-2027</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Repositorio oficial compartido con la planta docente en Google Drive.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-1">
                <button
                  type="button"
                  onClick={() => setFormatosViewMode("list")}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                    formatosViewMode === "list"
                      ? "bg-[#103B8C] text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span>Lista</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFormatosViewMode("grid")}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                    formatosViewMode === "grid"
                      ? "bg-[#103B8C] text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Cuadrícula</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setReloadCounter((c) => c + 1)}
                className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Recargar</span>
              </button>

              <a
                href={FORMATOS_DRIVE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow-sm transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Abrir Formatos en Google Drive</span>
              </a>
            </div>
          </div>

          <iframe
            key={`formatos-${formatosViewMode}-${reloadCounter}`}
            src={`https://drive.google.com/embeddedfolderview?id=${FORMATOS_FOLDER_ID}#${formatosViewMode}`}
            title="Formatos Institucionales Google Drive"
            className="w-full h-[700px] border-0 bg-white"
          />
        </div>
      )}
    </div>
  );
}
