"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { getUserCourseScope } from "@/lib/roleScope";
import { translateSupabaseError } from "@/lib/errorMessages";
import {
  CalendarClock,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  Loader2,
} from "lucide-react";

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

export default function HorariosClasesPage() {
  const [loading, setLoading] = useState<boolean>(true);
  const [roleLoaded, setRoleLoaded] = useState<boolean>(false);
  const [userRole, setUserRole] = useState<string>("docente");
  const [classBlocks, setClassBlocks] = useState<HorarioClaseBlock[]>([]);
  const [blockFilterMode, setBlockFilterMode] = useState<"curso" | "docente">("curso");
  const [selectedBlockCurso, setSelectedBlockCurso] = useState<string>("");
  const [selectedBlockDocente, setSelectedBlockDocente] = useState<string>("");
  const [isImportingBlocks, setIsImportingBlocks] = useState<boolean>(false);
  const importInputRef = React.useRef<HTMLInputElement | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" } | null>(null);

  const showToast = (msg: string, type: "success" | "error" = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  const isDirective =
    roleLoaded &&
    (userRole === "directora" || userRole === "admin" || userRole === "rectorado");

  const getAccessToken = async (): Promise<string> => {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || "";
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [scope, authRes] = await Promise.all([
        getUserCourseScope(),
        supabase.auth.getUser(),
      ]);

      const normRole = scope.rol.trim().toLowerCase();
      setUserRole(normRole);
      setRoleLoaded(true);

      const isDirRole =
        normRole === "directora" ||
        normRole === "admin" ||
        normRole === "rectorado";

      if (isDirRole) {
        const { data: blocksData, error } = await (supabase as any)
          .from("horarios_clases")
          .select("*")
          .eq("activo", true)
          .order("dia_semana", { ascending: true })
          .order("hora_inicio", { ascending: true });
        if (error) throw error;
        const bList = (blocksData || []) as HorarioClaseBlock[];
        setClassBlocks(bList);
        if (bList.length > 0) {
          setSelectedBlockCurso((prev) => prev || bList[0].curso_nombre);
          const firstDoc = bList.find((b) => b.docente_nombre)?.docente_nombre || "";
          setSelectedBlockDocente((prev) => prev || firstDoc);
        }
      } else if (normRole === "docente") {
        const uid = authRes?.data?.user?.id || "";
        const pid = scope.profileId || "";
        const candidateIds = Array.from(new Set([uid, pid].filter(Boolean)));
        let teacherBlocks: HorarioClaseBlock[] = [];
        if (candidateIds.length > 0) {
          const { data: ownData, error } = await (supabase as any)
            .from("horarios_clases")
            .select("*")
            .in("docente_id", candidateIds)
            .eq("activo", true)
            .order("dia_semana", { ascending: true })
            .order("hora_inicio", { ascending: true });
          if (error) throw error;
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
      } else if (scope.allowedCourseIds && scope.allowedCourseIds.length > 0) {
        const { data: studentBlocks, error } = await (supabase as any)
          .from("horarios_clases")
          .select("*")
          .in("curso_id", scope.allowedCourseIds)
          .eq("activo", true)
          .order("dia_semana", { ascending: true })
          .order("hora_inicio", { ascending: true });
        if (error) throw error;
        setClassBlocks((studentBlocks || []) as HorarioClaseBlock[]);
      } else {
        setClassBlocks([]);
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
            Horario Semanal de Clases
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {isDirective
              ? "Visualización e importación de horarios semanales por curso y docente."
              : "Distribución semanal de clases de lunes a viernes asignadas a tu cuenta."}
          </p>
        </div>

        {isDirective && (
          <div>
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
          </div>
        )}
      </div>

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
  );
}
