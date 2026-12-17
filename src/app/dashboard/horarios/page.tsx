"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { getUserCourseScope } from "@/lib/roleScope";
import { translateSupabaseError } from "@/lib/errorMessages";
import { exportarHorarioCursoExcel } from "@/lib/exportHorarioExcel";
import {
  CalendarClock,
  FileSpreadsheet,
  GraduationCap,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Printer,
} from "lucide-react";

interface CourseOption {
  id: string;
  nombre: string;
  orden?: number;
  tutor?: { nombres_completos?: string | null } | null;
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

function getSubjectColorClasses(asignatura: string): string {
  const n = String(asignatura || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (n.includes("ingles") || n.includes("extranjera")) {
    return "bg-sky-50 text-sky-900 border-sky-200 dark:bg-sky-950/50 dark:text-sky-200 dark:border-sky-800/60";
  }
  if (n.includes("fisica") && n.includes("educacion")) {
    return "bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800/60";
  }
  if (n.includes("artistica") || n.includes("cultural") || n.includes("eca")) {
    return "bg-fuchsia-50 text-fuchsia-900 border-fuchsia-200 dark:bg-fuchsia-950/50 dark:text-fuchsia-200 dark:border-fuchsia-800/60";
  }
  if (n.includes("matematica")) {
    return "bg-indigo-50 text-indigo-900 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-200 dark:border-indigo-800/60";
  }
  if (n.includes("lengua") || n.includes("literatura") || n.includes("lectura")) {
    return "bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800/60";
  }
  if (n.includes("ciencias") || n.includes("biologia") || n.includes("quimica") || n.includes("natural")) {
    return "bg-teal-50 text-teal-900 border-teal-200 dark:bg-teal-950/50 dark:text-teal-200 dark:border-teal-800/60";
  }
  if (n.includes("sociales") || n.includes("historia") || n.includes("ciudadania") || n.includes("civica")) {
    return "bg-orange-50 text-orange-900 border-orange-200 dark:bg-orange-950/50 dark:text-orange-200 dark:border-orange-800/60";
  }
  if (n.includes("acompanamiento") || n.includes("proyecto") || n.includes("tutoria")) {
    return "bg-violet-50 text-violet-900 border-violet-200 dark:bg-violet-950/50 dark:text-violet-200 dark:border-violet-800/60";
  }
  return "bg-slate-50 text-slate-900 border-slate-200 dark:bg-slate-800/80 dark:text-slate-100 dark:border-slate-700";
}

export default function HorariosClasesPage() {
  const [loading, setLoading] = useState<boolean>(true);
  const [roleLoaded, setRoleLoaded] = useState<boolean>(false);
  const [userRole, setUserRole] = useState<string>("docente");
  const [allowedCourseIds, setAllowedCourseIds] = useState<string[] | null>(null);
  const [allCourses, setAllCourses] = useState<CourseOption[]>([]);

  const [activeTab, setActiveTab] = useState<"semanal" | "estudiantes">("estudiantes");
  const [classBlocks, setClassBlocks] = useState<HorarioClaseBlock[]>([]);
  const [studentCourseBlocks, setStudentCourseBlocks] = useState<HorarioClaseBlock[]>([]);
  const [selectedStudentCurso, setSelectedStudentCurso] = useState<string>("");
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

  const isDocente = roleLoaded && userRole === "docente";
  const canSeeWeeklyBlocks = roleLoaded && (isDirective || isDocente);

  const assignedCourses = useMemo(() => {
    if (isDirective || allowedCourseIds === null) return allCourses;
    return allCourses.filter((c) => allowedCourseIds.includes(c.id));
  }, [allCourses, allowedCourseIds, isDirective]);

  const getAccessToken = async (): Promise<string> => {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || "";
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [scope, cursosResRaw, authRes] = await Promise.all([
        getUserCourseScope(),
        supabase
          .from("cursos")
          .select("id, nombre, orden, tutor:perfiles_usuarios(nombres_completos)")
          .order("orden"),
        supabase.auth.getUser(),
      ]);

      let cursosData = cursosResRaw?.data;
      if (!cursosData && cursosResRaw?.error) {
        const fbCursos = await supabase
          .from("cursos")
          .select("id, nombre, orden")
          .order("orden");
        cursosData = fbCursos?.data || [];
      }

      const normRole = scope.rol.trim().toLowerCase();
      setUserRole(normRole);
      setAllowedCourseIds(scope.allowedCourseIds);
      const parsedCourses = ((cursosData || []) as unknown as CourseOption[]) || [];
      setAllCourses(parsedCourses);
      setRoleLoaded(true);

      const isDirRole =
        normRole === "directora" ||
        normRole === "admin" ||
        normRole === "rectorado";
      const canViewWeekly = isDirRole || normRole === "docente";

      if (!canViewWeekly) {
        setActiveTab("estudiantes");
      } else {
        setActiveTab((prev) => (prev === "estudiantes" ? "semanal" : prev));
      }

      let scQuery = (supabase as any)
        .from("horarios_clases")
        .select("*")
        .eq("activo", true)
        .order("dia_semana", { ascending: true })
        .order("hora_inicio", { ascending: true });

      if (!isDirRole && scope.allowedCourseIds && scope.allowedCourseIds.length > 0) {
        scQuery = scQuery.in("curso_id", scope.allowedCourseIds);
      }
      const { data: scData, error: scErr } = await scQuery;
      if (scErr) throw scErr;

      const scList = (scData || []) as HorarioClaseBlock[];
      setStudentCourseBlocks(scList);

      if (scList.length > 0) {
        const preferredCourse =
          !isDirRole && scope.allowedCourseIds && scope.allowedCourseIds.length > 0
            ? parsedCourses.find((c) => scope.allowedCourseIds!.includes(c.id))?.nombre
            : null;
        setSelectedStudentCurso((prev) => prev || preferredCourse || scList[0].curso_nombre);
      } else if (parsedCourses.length > 0) {
        const fallbackCourse =
          !isDirRole && scope.allowedCourseIds && scope.allowedCourseIds.length > 0
            ? parsedCourses.find((c) => scope.allowedCourseIds!.includes(c.id))?.nombre
            : parsedCourses[0].nombre;
        if (fallbackCourse) {
          setSelectedStudentCurso((prev) => prev || fallbackCourse);
        }
      }

      if (canViewWeekly) {
        if (isDirRole) {
          setClassBlocks(scList);
          if (scList.length > 0) {
            setSelectedBlockCurso((prev) => prev || scList[0].curso_nombre);
            const firstDoc = scList.find((b) => b.docente_nombre)?.docente_nombre || "";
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

  const studentCourseOptions = useMemo(() => {
    return Array.from(
      new Set([
        ...assignedCourses.map((c) => c.nombre),
        ...studentCourseBlocks.map((b) => b.curso_nombre),
      ])
    ).filter(Boolean);
  }, [assignedCourses, studentCourseBlocks]);

  const selectedStudentTutor = useMemo(() => {
    const matchedCourse = allCourses.find(
      (c) => c.nombre === selectedStudentCurso
    );
    if (matchedCourse?.tutor?.nombres_completos) {
      return matchedCourse.tutor.nombres_completos;
    }
    const blockWithTutor = studentCourseBlocks.find(
      (b) => b.curso_nombre === selectedStudentCurso && b.docente_nombre
    );
    return blockWithTutor?.docente_nombre || "Docente Tutor Asignado";
  }, [allCourses, studentCourseBlocks, selectedStudentCurso]);

  const studentScheduleRows = useMemo(() => {
    const courseBlocks = studentCourseBlocks.filter(
      (b) => b.curso_nombre === selectedStudentCurso
    );
    if (courseBlocks.length === 0) return [];

    const slotMap = new Map<
      string,
      {
        hora_inicio: string;
        hora_fin: string;
        days: Record<number, string>;
      }
    >();

    for (const b of courseBlocks) {
      const key = `${b.hora_inicio}__${b.hora_fin}`;
      if (!slotMap.has(key)) {
        slotMap.set(key, {
          hora_inicio: b.hora_inicio,
          hora_fin: b.hora_fin,
          days: {},
        });
      }
      slotMap.get(key)!.days[b.dia_semana] = b.asignatura;
    }

    const sortedSlots = Array.from(slotMap.values()).sort((a, b) =>
      a.hora_inicio.localeCompare(b.hora_inicio)
    );

    const rows: Array<
      | { type: "recreo"; tiempo: string }
      | {
          type: "class";
          horaNum: number;
          tiempo: string;
          days: Record<number, string>;
        }
    > = [];

    let recreoInserted = false;
    let horaCounter = 1;
    for (const slot of sortedSlots) {
      if (!recreoInserted && slot.hora_inicio >= "09:50") {
        rows.push({ type: "recreo", tiempo: "09:35 - 10:05" });
        recreoInserted = true;
      }
      rows.push({
        type: "class",
        horaNum: horaCounter++,
        tiempo: `${slot.hora_inicio} - ${slot.hora_fin}`,
        days: slot.days,
      });
    }
    if (!recreoInserted && rows.length > 0) {
      rows.push({ type: "recreo", tiempo: "09:35 - 10:05" });
    }
    return rows;
  }, [studentCourseBlocks, selectedStudentCurso]);

  const handleExportStudentScheduleExcel = async () => {
    const courseBlocks = studentCourseBlocks.filter(
      (b) => b.curso_nombre === selectedStudentCurso
    );
    if (courseBlocks.length === 0) return;
    try {
      await exportarHorarioCursoExcel({
        cursoNombre: selectedStudentCurso,
        docenteNombre: selectedStudentTutor,
        bloques: courseBlocks,
      });
      showToast("Horario exportado a Excel con formato institucional.", "success");
    } catch (err: any) {
      showToast("Error al exportar Excel: " + (err?.message || ""), "error");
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

      <div className="print:hidden bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-blue-700 text-xs font-bold uppercase tracking-wider mb-1">
            <CalendarClock className="w-4 h-4" />
            <span>Organización Académica • Unidad Educativa &quot;Pichincha&quot;</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">
            Horarios de Clases
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {isDirective
              ? "Visualización e importación de horarios semanales por curso y docente."
              : "Consulta y descarga de tu horario semanal y horario de estudiantes."}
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

      <div className="print:hidden flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-sm w-fit">
        {canSeeWeeklyBlocks && (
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
            activeTab === "estudiantes" || !canSeeWeeklyBlocks
              ? "bg-blue-700 text-white shadow-sm"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <GraduationCap className="w-4 h-4" />
          <span>Horario General de Estudiantes</span>
        </button>
      </div>

      {activeTab === "semanal" && canSeeWeeklyBlocks ? (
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
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-4 print:bg-white">
            <div className="space-y-1">
              <p className="text-[11px] font-black uppercase tracking-wider text-[#103B8C]">
                Unidad Educativa &quot;Pichincha&quot; • Horario Oficial
              </p>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs">
                <span>
                  <strong className="text-slate-500 uppercase">GRADO:</strong>{" "}
                  <span className="font-black text-slate-900">
                    {selectedStudentCurso || "Sin curso seleccionado"}
                  </span>
                </span>
                <span>
                  <strong className="text-slate-500 uppercase">DOCENTE TUTOR:</strong>{" "}
                  <span className="font-bold text-slate-800">
                    {selectedStudentTutor}
                  </span>
                </span>
              </div>
            </div>

            <div className="print:hidden flex flex-wrap items-center gap-2">
              {studentCourseOptions.length > 1 && (
                <select
                  value={selectedStudentCurso}
                  onChange={(e) => setSelectedStudentCurso(e.target.value)}
                  className="text-xs font-bold px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800"
                >
                  {studentCourseOptions.map((cName) => (
                    <option key={cName} value={cName}>
                      {cName}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                disabled={studentScheduleRows.length === 0}
                onClick={handleExportStudentScheduleExcel}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs disabled:opacity-50"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Descargar Excel</span>
              </button>

              <button
                type="button"
                disabled={studentScheduleRows.length === 0}
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow-xs disabled:opacity-50"
              >
                <Printer className="w-4 h-4" />
                <span>Descargar / Imprimir PDF</span>
              </button>
            </div>
          </div>

          {loading ? (
            <div className="p-10 text-center text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-blue-700 mb-2" />
              <p className="text-xs">Cargando horario de estudiantes...</p>
            </div>
          ) : studentScheduleRows.length === 0 ? (
            <div className="p-10 text-center text-slate-500 text-xs">
              No hay bloques horarios cargados en{" "}
              <code className="font-mono">horarios_clases</code> para{" "}
              {selectedStudentCurso || "este curso"}.
            </div>
          ) : (
            <div className="p-4 sm:p-5 space-y-6">
              <div className="overflow-x-auto rounded-2xl border border-slate-300">
                <table className="w-full text-center border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#103B8C] text-white text-[11px] font-black uppercase tracking-wider">
                      <th className="py-2.5 px-2 border border-slate-300 w-14">HORAS</th>
                      <th className="py-2.5 px-3 border border-slate-300 w-32">TIEMPO</th>
                      <th className="py-2.5 px-3 border border-slate-300 min-w-[140px]">LUNES</th>
                      <th className="py-2.5 px-3 border border-slate-300 min-w-[140px]">MARTES</th>
                      <th className="py-2.5 px-3 border border-slate-300 min-w-[140px]">MIÉRCOLES</th>
                      <th className="py-2.5 px-3 border border-slate-300 min-w-[140px]">JUEVES</th>
                      <th className="py-2.5 px-3 border border-slate-300 min-w-[140px]">VIERNES</th>
                    </tr>
                  </thead>
                  <tbody>
                    {studentScheduleRows.map((row, idx) =>
                      row.type === "recreo" ? (
                        <tr
                          key={`recreo-${idx}`}
                          className="bg-amber-100 text-amber-950 dark:bg-amber-950/60 dark:text-amber-200 font-black uppercase tracking-widest"
                        >
                          <td className="py-2 px-2 border border-slate-300">—</td>
                          <td className="py-2 px-3 border border-slate-300 font-mono text-[11px]">
                            {row.tiempo}
                          </td>
                          <td colSpan={5} className="py-2 px-3 border border-slate-300 text-xs">
                            RECREO
                          </td>
                        </tr>
                      ) : (
                        <tr key={`slot-${idx}`} className="hover:bg-slate-50/40">
                          <td className="py-2.5 px-2 border border-slate-300 font-black text-slate-700">
                            {row.horaNum}
                          </td>
                          <td className="py-2.5 px-3 border border-slate-300 font-mono text-[11px] font-bold text-slate-700 whitespace-nowrap">
                            {row.tiempo}
                          </td>
                          {[1, 2, 3, 4, 5].map((dayNum) => {
                            const subj = row.days[dayNum] || "";
                            return (
                              <td
                                key={dayNum}
                                className="p-1.5 border border-slate-300 align-middle"
                              >
                                {subj ? (
                                  <div
                                    className={`px-2 py-1.5 rounded-lg border text-[11px] font-extrabold leading-tight ${getSubjectColorClasses(
                                      subj
                                    )}`}
                                  >
                                    {subj}
                                  </div>
                                ) : (
                                  <span className="text-slate-300 text-[11px]">—</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      )
                    )}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 pt-6 text-center text-xs text-slate-700">
                <div className="space-y-1">
                  <div className="w-56 mx-auto border-t border-slate-400 pt-1.5 font-bold">
                    {selectedStudentTutor}
                  </div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                    Elaborado por • Docente Tutor
                  </p>
                </div>
                <div className="space-y-1">
                  <div className="w-56 mx-auto border-t border-slate-400 pt-1.5 font-bold">
                    MSc. Maribel Herrera
                  </div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                    Aprobado por • Rectorado / Dirección
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
