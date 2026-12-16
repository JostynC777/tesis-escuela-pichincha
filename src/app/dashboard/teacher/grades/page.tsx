"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { getUserCourseScope } from "@/lib/roleScope";
import { isInicialOrPreparatoriaCourse } from "@/lib/inicialUtils";
import { InicialDestrezasModule } from "@/components/teacher/InicialDestrezasModule";
import { Curso, Asignatura } from "@/types/database.types";
import {
  ActaPrefillContext,
  BajoDesempenoActaPanel,
} from "@/components/dashboard/BajoDesempenoActaPanel";
import { EncabezadoOficialPrint } from "@/components/dashboard/EncabezadoOficialPrint";
import { translateSupabaseError } from "@/lib/errorMessages";
import {
  calculateSafeWeightedAverage,
  normalizeGradeInput,
  parseValidatedGrade,
  safeFiniteNumber,
} from "@/lib/formValidation";
import {
  ClipboardList,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  X,
  Search,
  Filter,
  Save,
  RefreshCw,
  BookOpen,
  ChevronRight,
  Lock,
  Award,
  ArrowLeft,
  FileSpreadsheet,
  Info,
  Users,
  Loader2,
} from "lucide-react";

interface StudentGradeRow {
  id: string;
  studentCode: string;
  studentName: string;
  cedula: string;
  formativa: number | null;
  proyecto: number | null;
  sumativa: number | null;
  formativaRaw: string;
  proyectoRaw: string;
  sumativaRaw: string;
  formativaError: boolean;
  proyectoError: boolean;
  sumativaError: boolean;
  promedio: number;
  estado: "APROBADO" | "SUPLETORIO" | "REPROBADO";
  hasSavedGrade: boolean;
}

function calculatePromedio(
  formativa: number | null,
  proyecto: number | null,
  sumativa: number | null
): number {
  const res = calculateSafeWeightedAverage(formativa, proyecto, sumativa);
  return res === null ? 0 : res;
}

function getEstadoGrade(promedio: number): "APROBADO" | "SUPLETORIO" | "REPROBADO" {
  if (promedio >= 7.0) return "APROBADO";
  if (promedio >= 4.0) return "SUPLETORIO";
  return "REPROBADO";
}

const TRIMESTRES_DISPONIBLES = [
  { value: 1, label: "Primer Trimestre" },
  { value: 2, label: "Segundo Trimestre" },
  { value: 3, label: "Tercer Trimestre" },
];

export default function TeacherGradesPage() {
  const [courses, setCourses] = useState<Curso[]>([]);
  const [subjects, setSubjects] = useState<Asignatura[]>([]);
  const [docenteId, setDocenteId] = useState<string>("");
  const [docenteNombre, setDocenteNombre] = useState<string>("");
  const [showActaModal, setShowActaModal] = useState<boolean>(false);
  const [actaPrefill, setActaPrefill] = useState<ActaPrefillContext | null>(null);

  const [selectedCourseId, setSelectedCourseId] = useState<string>("");
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>("");
  const [courseSubjectIdsMap, setCourseSubjectIdsMap] = useState<Record<string, string[]>>({});
  const [isAdminScope, setIsAdminScope] = useState<boolean>(false);
  const [selectedTerm, setSelectedTerm] = useState<number>(1);
  const [searchQuery, setSearchQuery] = useState("");

  const [students, setStudents] = useState<StudentGradeRow[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // Cargar catalogos iniciales y perfil docente activo con filtro estricto por rol
  useEffect(() => {
    async function loadInitialCatalogs() {
      try {
        const [scope, { data: coursesData }, { data: subjectsData }, authRes] =
          await Promise.all([
            getUserCourseScope(),
            supabase.from("cursos").select("*").order("orden"),
            supabase.from("asignaturas").select("*").order("nombre"),
            supabase.auth.getUser(),
          ]);

        setIsAdminScope(Boolean(scope.isAdmin));
        const allCourses = (coursesData || []) as unknown as Curso[];
        const sList = (subjectsData || []) as unknown as Asignatura[];

        const candidateIds = Array.from(
          new Set([authRes?.data?.user?.id, scope.profileId].filter(Boolean))
        ) as string[];

        const subMap: Record<string, string[]> = {};
        const dacCourseIds = new Set<string>();

        if (!scope.isAdmin && candidateIds.length > 0) {
          const { data: dacRows } = await (supabase as any)
            .from("docente_asignatura_curso")
            .select("curso_id, asignatura_id, activo")
            .in("docente_id", candidateIds);

          (dacRows || []).forEach((row: any) => {
            if (row.activo === false) return;
            const cid = String(row.curso_id || "");
            const sid = String(row.asignatura_id || "");
            if (!cid) return;
            dacCourseIds.add(cid);
            if (sid) {
              const cur = subMap[cid] || [];
              if (!cur.includes(sid)) cur.push(sid);
              subMap[cid] = cur;
            }
          });
        }

        const visibleCourses = scope.isAdmin
          ? allCourses
          : allCourses.filter(
              (c) =>
                (scope.allowedCourseIds !== null &&
                  scope.allowedCourseIds.includes(c.id)) ||
                dacCourseIds.has(c.id) ||
                Boolean(
                  (c as any).docente_tutor_id &&
                    candidateIds.includes((c as any).docente_tutor_id)
                )
            );

        setCourseSubjectIdsMap(subMap);
        setCourses(visibleCourses);
        setSubjects(sList);

        if (visibleCourses.length > 0) {
          const firstId = visibleCourses[0].id;
          setSelectedCourseId(firstId);
          const allowedSubjIds = subMap[firstId];
          if (!scope.isAdmin && allowedSubjIds && allowedSubjIds.length > 0) {
            const firstMatch = sList.find((s) => allowedSubjIds.includes(s.id));
            setSelectedSubjectId(firstMatch?.id || "");
          } else if (sList.length > 0) {
            const defaultSubject =
              sList.find((s) => s.nombre.toLowerCase().includes("ciencias")) || sList[0];
            setSelectedSubjectId(defaultSubject.id);
          }
        } else {
          setSelectedCourseId("");
          setSelectedSubjectId("");
          setLoading(false);
        }

        if (scope.profileId) {
          setDocenteId(scope.profileId);
        }
        if (scope.nombresCompletos) {
          setDocenteNombre(scope.nombresCompletos);
        }
      } catch (err) {
        console.error("Error cargando catalogos:", err);
        setLoading(false);
      }
    }
    loadInitialCatalogs();
  }, []);

  const visibleSubjects = useMemo(() => {
    if (isAdminScope) return subjects;
    const allowedIds = courseSubjectIdsMap[selectedCourseId];
    if (allowedIds && allowedIds.length > 0) {
      return subjects.filter((s) => allowedIds.includes(s.id));
    }
    return subjects;
  }, [subjects, isAdminScope, courseSubjectIdsMap, selectedCourseId]);

  useEffect(() => {
    if (
      visibleSubjects.length > 0 &&
      !visibleSubjects.some((s) => s.id === selectedSubjectId)
    ) {
      setSelectedSubjectId(visibleSubjects[0].id);
    }
  }, [visibleSubjects, selectedSubjectId]);

  // Cargar estudiantes y calificaciones desde Supabase
  const fetchGradesData = useCallback(async () => {
    if (!selectedCourseId || !selectedSubjectId) return;
    setLoading(true);
    setErrorMsg(null);

    try {
      const [{ data: studentsData, error: stErr }, { data: gradesData, error: grErr }] =
        await Promise.all([
          supabase
            .from("estudiantes")
            .select("id, cedula, nombres, apellidos, nombres_completos, codigo_qr")
            .eq("curso_id", selectedCourseId)
            .eq("activo", true)
            .order("apellidos"),
          supabase
            .from("calificaciones")
            .select("estudiante_id, nota_formativa, nota_proyecto, nota_sumativa")
            .eq("curso_id", selectedCourseId)
            .eq("asignatura_id", selectedSubjectId)
            .eq("trimestre", selectedTerm),
        ]);

      if (stErr) throw stErr;
      if (grErr) throw grErr;

      const gradeMap = new Map<string, any>();
      (gradesData || []).forEach((g: any) => {
        gradeMap.set(g.estudiante_id, g);
      });

      const rows: StudentGradeRow[] = (studentsData || []).map((st: any) => {
        const g = gradeMap.get(st.id);
        const f =
          g && g.nota_formativa !== null && g.nota_formativa !== undefined
            ? safeFiniteNumber(g.nota_formativa, 0)
            : null;
        const p =
          g && g.nota_proyecto !== null && g.nota_proyecto !== undefined
            ? safeFiniteNumber(g.nota_proyecto, 0)
            : null;
        const s =
          g && g.nota_sumativa !== null && g.nota_sumativa !== undefined
            ? safeFiniteNumber(g.nota_sumativa, 0)
            : null;
        const prom = calculatePromedio(f, p, s);
        return {
          id: st.id,
          studentCode: st.codigo_qr || `PICH-${st.cedula}`,
          studentName: st.nombres_completos || `${st.apellidos} ${st.nombres}`,
          cedula: st.cedula,
          formativa: f,
          proyecto: p,
          sumativa: s,
          formativaRaw: f !== null && f !== 0 ? String(f) : f === 0 && g ? "0" : "",
          proyectoRaw: p !== null && p !== 0 ? String(p) : p === 0 && g ? "0" : "",
          sumativaRaw: s !== null && s !== 0 ? String(s) : s === 0 && g ? "0" : "",
          formativaError: false,
          proyectoError: false,
          sumativaError: false,
          promedio: prom,
          estado: getEstadoGrade(prom),
          hasSavedGrade: Boolean(g),
        };
      });

      setStudents(rows);
      setHasUnsavedChanges(false);
    } catch (err: any) {
      setErrorMsg(
        translateSupabaseError(err, "Error al cargar calificaciones desde Supabase.")
      );
    } finally {
      setLoading(false);
    }
  }, [selectedCourseId, selectedSubjectId, selectedTerm]);

  useEffect(() => {
    fetchGradesData();
  }, [fetchGradesData]);

  const handleGradeKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (["e", "E", "+", "-", " "].includes(e.key)) {
      e.preventDefault();
    }
  };

  const handleGradeChange = (
    studentId: string,
    field: "formativa" | "proyecto" | "sumativa",
    inputVal: string
  ) => {
    const normalized = normalizeGradeInput(inputVal);
    const parsed = parseValidatedGrade(normalized);
    const errorField =
      field === "formativa"
        ? "formativaError"
        : field === "proyecto"
        ? "proyectoError"
        : "sumativaError";
    const rawField =
      field === "formativa"
        ? "formativaRaw"
        : field === "proyecto"
        ? "proyectoRaw"
        : "sumativaRaw";

    setStudents((prev) =>
      prev.map((student) => {
        if (student.id !== studentId) return student;
        const updated: StudentGradeRow = {
          ...student,
          [rawField]: normalized,
          [errorField]: !parsed.valid,
          [field]: parsed.valid ? parsed.value : student[field],
        };
        const newPromedio = calculatePromedio(
          updated.formativa,
          updated.proyecto,
          updated.sumativa
        );
        return {
          ...updated,
          promedio: newPromedio,
          estado: getEstadoGrade(newPromedio),
        };
      })
    );
    setHasUnsavedChanges(true);
  };

  const hasInvalidGrades = useMemo(
    () =>
      students.some(
        (st) => st.formativaError || st.proyectoError || st.sumativaError
      ),
    [students]
  );

  const handleSaveChanges = async () => {
    if (!selectedCourseId || !selectedSubjectId || students.length === 0) return;
    if (hasInvalidGrades) {
      setErrorMsg("La nota debe ser un número entre 0.00 y 10.00");
      return;
    }
    if (!docenteId) {
      setErrorMsg("No se identificó un docente activo para registrar la calificación.");
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const payload = students.map((st) => ({
        estudiante_id: st.id,
        curso_id: selectedCourseId,
        asignatura_id: selectedSubjectId,
        docente_id: docenteId,
        trimestre: selectedTerm,
        nota_formativa: Number(safeFiniteNumber(st.formativa, 0).toFixed(2)),
        nota_proyecto: Number(safeFiniteNumber(st.proyecto, 0).toFixed(2)),
        nota_sumativa: Number(safeFiniteNumber(st.sumativa, 0).toFixed(2)),
      }));

      const { error } = await (supabase.from("calificaciones") as any).upsert(
        payload,
        { onConflict: "estudiante_id,asignatura_id,trimestre" }
      );

      if (error) throw error;

      setStudents((prev) =>
        prev.map((st) => ({ ...st, hasSavedGrade: true }))
      );
      setSavedSuccess(true);
      setHasUnsavedChanges(false);
      setTimeout(() => setSavedSuccess(false), 3500);
    } catch (err: any) {
      setErrorMsg(
        translateSupabaseError(err, "Error al guardar calificaciones en Supabase.")
      );
    } finally {
      setIsSaving(false);
    }
  };

  const selectedCourseObj = courses.find((c) => c.id === selectedCourseId);
  const selectedCourseName = selectedCourseObj?.nombre || "Curso";
  const selectedCourseLevel = selectedCourseObj?.nivel || "";
  const selectedSubjectName =
    subjects.find((s) => s.id === selectedSubjectId)?.nombre || "Asignatura";
  const selectedTermLabel =
    TRIMESTRES_DISPONIBLES.find((t) => t.value === selectedTerm)?.label || "Trimestre";

  const handleDownloadExcel = async () => {
    if (students.length === 0) return;
    try {
      const res = await fetch("/api/export/notas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cursoNombre: selectedCourseName,
          nivel: selectedCourseLevel,
          asignaturaNombre: selectedSubjectName,
          docenteNombre: docenteNombre || "Docente",
          trimestre: selectedTerm,
          rows: students.map((s) => ({
            studentName: s.studentName,
            formativa: s.formativa,
            proyecto: s.proyecto,
            sumativa: s.sumativa,
            promedio: s.promedio,
          })),
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.error || "Error al exportar Excel oficial");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Notas_T${selectedTerm}_${selectedCourseName.replace(/\s+/g, "_")}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setErrorMsg(
        translateSupabaseError(err, "No se pudo descargar el Excel oficial.")
      );
    }
  };

  const filteredStudents = useMemo(() => {
    return students.filter(
      (s) =>
        s.studentName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.studentCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.cedula.includes(searchQuery)
    );
  }, [students, searchQuery]);

  const stats = useMemo(() => {
    const total = students.length;
    if (total === 0) return { promedio: 0, aprobados: 0, supletorios: 0, reprobados: 0 };
    const sumPromedios = students.reduce((acc, s) => acc + s.promedio, 0);
    return {
      promedio: Number((sumPromedios / total).toFixed(2)),
      aprobados: students.filter((s) => s.estado === "APROBADO").length,
      supletorios: students.filter((s) => s.estado === "SUPLETORIO").length,
      reprobados: students.filter((s) => s.estado === "REPROBADO").length,
    };
  }, [students]);

  const atRiskStudents = useMemo(
    () => students.filter((s) => s.hasSavedGrade && s.promedio < 7.0),
    [students]
  );

  const openActaForStudent = (st: StudentGradeRow | undefined) => {
    if (!st) {
      setActaPrefill(null);
      setShowActaModal(true);
      return;
    }
    setActaPrefill({
      estudiante_id: st.id,
      estudiante_nombre: st.studentName,
      estudiante_cedula: st.cedula,
      curso_id: selectedCourseId,
      curso_nombre: selectedCourseName,
      asignatura_id: selectedSubjectId,
      asignatura_nombre: selectedSubjectName,
      trimestre: selectedTerm,
      promedio: st.promedio,
      docente_id: docenteId,
      docente_nombre: docenteNombre || "Docente Responsable",
    });
    setShowActaModal(true);
  };

  const isInicialCourse = isInicialOrPreparatoriaCourse(selectedCourseName);

  return (
    <div className="space-y-6 pb-12">
      {!showActaModal && (
        <div className="hidden print:block mb-4">
          <EncabezadoOficialPrint />
        </div>
      )}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white rounded-3xl p-6 sm:p-7 border border-slate-200 shadow-sm">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <Link
              href="/dashboard/teacher"
              className="text-xs font-bold text-slate-500 hover:text-blue-700 flex items-center gap-1 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Volver a Sábana Anual</span>
            </Link>
            <span className="text-slate-300">•</span>
            <span className="text-xs font-extrabold text-blue-700 uppercase tracking-wider bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
              MINEDEC Ecuador
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-[#103B8C] text-white shadow-sm">
              <ClipboardList className="w-6 h-6" />
            </div>
            <span>Registro de Calificaciones</span>
          </h1>

          <p className="text-sm text-slate-500 mt-1 max-w-2xl">
            Ingreso y cálculo automático de calificaciones trimestrales (70/10/20) conectado a Supabase.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={fetchGradesData}
            disabled={loading}
            className="min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-bold border bg-white text-slate-700 border-slate-300 hover:bg-slate-50 shadow-sm transition-all flex items-center gap-1.5"
            title="Recargar desde Supabase"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Sincronizar</span>
          </button>

          <button
            onClick={handleDownloadExcel}
            disabled={students.length === 0}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white text-slate-700 hover:bg-slate-50 border border-slate-300 text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#15803D]" />
            <span>Descargar Acta (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={() => openActaForStudent(atRiskStudents[0] || students[0])}
            disabled={students.length === 0}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#FFFBEB] text-[#D97706] hover:bg-amber-100 border border-[#FDE68A] text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-50"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-[#D97706]" />
            <span>Alerta de Desempeño (&lt; 7)</span>
            {atRiskStudents.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#B91C1C] text-white text-[10px] font-black leading-none">
                {atRiskStudents.length}
              </span>
            )}
          </button>

          <button
            onClick={handleSaveChanges}
            disabled={isSaving || students.length === 0 || hasInvalidGrades}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-50"
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{isSaving ? "Guardando..." : "Guardar Calificaciones"}</span>
          </button>
        </div>
      </div>

      {savedSuccess && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-900 flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <p className="text-xs font-black">¡Calificaciones guardadas en Supabase!</p>
              <p className="text-[11px] text-emerald-700">
                Los promedios de {selectedCourseName} ({selectedSubjectName}) han sido sincronizados.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-lg border border-emerald-200">
            Sincronizado
          </span>
        </div>
      )}

      {hasInvalidGrades && (
        <div className="p-3.5 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] flex items-center gap-2.5 text-xs font-bold">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>La nota debe ser un número entre 0.00 y 10.00</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-300 text-rose-900 flex items-center gap-2.5 text-xs font-bold">
          <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {!loading && atRiskStudents.length > 0 && (
        <div className="no-print p-4 sm:p-5 rounded-2xl bg-amber-50/90 border border-amber-300 shadow-sm space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-black text-amber-950">
                  Alerta Temprana de Bajo Desempeño: {atRiskStudents.length} estudiante(s) con promedio menor a 7.00
                </p>
                <p className="text-[11px] text-amber-800">
                  Genera el Informe / Acta oficial (Ruta Bajo Desempeño V2.0) y registra la alerta en DECE.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {atRiskStudents.map((st) => (
              <div
                key={st.id}
                className="flex items-center justify-between gap-2 bg-white px-3.5 py-2.5 rounded-xl border border-amber-200 shadow-sm"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">
                    {st.studentName}
                  </p>
                  <p className="text-[11px] font-mono font-black text-rose-700">
                    Promedio: {st.promedio.toFixed(2)} / 10
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openActaForStudent(st)}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-rose-700 hover:bg-rose-800 text-white shrink-0 shadow-sm"
                >
                  Generar Acta y Alerta
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm">
        <div className="flex items-center gap-2 mb-4 pb-3 border-b border-slate-100">
          <Filter className="w-4 h-4 text-blue-700" />
          <h2 className="text-sm font-black text-slate-800 uppercase tracking-wide">
            Criterios de Evaluación y Asignación Docente
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Grado / Curso Asignado:
            </label>
            <div className="relative">
              <select
                value={selectedCourseId}
                onChange={(e) => setSelectedCourseId(e.target.value)}
                className="w-full appearance-none bg-slate-50 border border-slate-300 text-slate-900 text-xs font-bold rounded-xl px-3.5 py-2.5 pr-8 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition-all"
              >
                {courses.map((curso) => (
                  <option key={curso.id} value={curso.id}>
                    {curso.nombre}
                  </option>
                ))}
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-slate-500">
                <ChevronRight className="w-4 h-4 rotate-90" />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Asignatura:
            </label>
            <div className="relative">
              <select
                value={selectedSubjectId}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="w-full appearance-none bg-slate-50 border border-slate-300 text-slate-900 text-xs font-bold rounded-xl px-3.5 py-2.5 pr-8 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition-all"
              >
                {visibleSubjects.map((asig) => (
                  <option key={asig.id} value={asig.id}>
                    {asig.nombre}
                  </option>
                ))}
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-slate-500">
                <ChevronRight className="w-4 h-4 rotate-90" />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Trimestre Lectivo:
            </label>
            <div className="relative">
              <select
                value={selectedTerm}
                onChange={(e) => setSelectedTerm(Number(e.target.value))}
                className="w-full appearance-none bg-slate-50 border border-slate-300 text-slate-900 text-xs font-bold rounded-xl px-3.5 py-2.5 pr-8 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition-all"
              >
                {TRIMESTRES_DISPONIBLES.map((term) => (
                  <option key={term.value} value={term.value}>
                    {term.label}
                  </option>
                ))}
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-slate-500">
                <ChevronRight className="w-4 h-4 rotate-90" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {isInicialCourse && selectedCourseId ? (
        <InicialDestrezasModule
          courseId={selectedCourseId}
          courseName={selectedCourseName}
          docenteId={docenteId}
        />
      ) : (
      <>
      <div>
        <div className="flex items-center justify-between mb-3 px-1">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-slate-400" />
            <h2 className="text-xs font-black text-slate-700 uppercase tracking-wider">
              Ponderación Oficial Bloqueada por Sistema (Acuerdo Ministerial)
            </h2>
          </div>
          <span className="text-[11px] font-bold text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full border border-slate-200">
            Fórmula Automática 70/10/20
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-blue-50/80 rounded-2xl p-5 border-2 border-blue-200 shadow-sm">
            <div className="flex items-start justify-between mb-3">
              <div className="p-2.5 rounded-xl bg-blue-600 text-white shadow-sm">
                <BookOpen className="w-5 h-5" />
              </div>
              <div className="px-2.5 py-1 rounded-full bg-blue-700 text-white text-xs font-black">70%</div>
            </div>
            <h3 className="text-sm font-black text-blue-950 mb-1">Evaluación Formativa</h3>
            <p className="text-xs text-blue-800 leading-relaxed">
              Tareas individuales, talleres grupales, lecciones orales y escritas realizadas durante el trimestre.
            </p>
          </div>

          <div className="bg-amber-50/80 rounded-2xl p-5 border-2 border-amber-200 shadow-sm">
            <div className="flex items-start justify-between mb-3">
              <div className="p-2.5 rounded-xl bg-amber-600 text-white shadow-sm">
                <Award className="w-5 h-5" />
              </div>
              <div className="px-2.5 py-1 rounded-full bg-amber-600 text-white text-xs font-black">10%</div>
            </div>
            <h3 className="text-sm font-black text-amber-950 mb-1">Proyecto Integrador</h3>
            <p className="text-xs text-amber-800 leading-relaxed">
              Fase trimestral del proyecto interdisciplinario escolar con aplicación práctica en Lloa.
            </p>
          </div>

          <div className="bg-emerald-50/80 rounded-2xl p-5 border-2 border-emerald-200 shadow-sm">
            <div className="flex items-start justify-between mb-3">
              <div className="p-2.5 rounded-xl bg-emerald-600 text-white shadow-sm">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="px-2.5 py-1 rounded-full bg-emerald-600 text-white text-xs font-black">20%</div>
            </div>
            <h3 className="text-sm font-black text-emerald-950 mb-1">Evaluación Sumativa</h3>
            <p className="text-xs text-emerald-800 leading-relaxed">
              Prueba estructurada objetiva de base de conocimientos al concluir el período trimestral.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm text-center">
        <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
            Promedio del Aula
          </span>
          <span className="text-xl font-black text-slate-900">
            {stats.promedio.toFixed(2)} <span className="text-xs text-slate-400 font-bold">/ 10</span>
          </span>
        </div>

        <div className="p-3 bg-emerald-50/70 rounded-xl border border-emerald-100">
          <span className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider block">
            Aprobados (≥ 7.00)
          </span>
          <span className="text-xl font-black text-emerald-700">
            {stats.aprobados}{" "}
            <span className="text-xs font-semibold text-emerald-600">
              ({students.length > 0 ? Math.round((stats.aprobados / students.length) * 100) : 0}%)
            </span>
          </span>
        </div>

        <div className="p-3 bg-amber-50/70 rounded-xl border border-amber-100">
          <span className="text-[10px] font-bold text-amber-700 uppercase tracking-wider block">
            Supletorio (4.00 - 6.99)
          </span>
          <span className="text-xl font-black text-amber-700">
            {stats.supletorios}{" "}
            <span className="text-xs font-semibold text-amber-600">
              ({students.length > 0 ? Math.round((stats.supletorios / students.length) * 100) : 0}%)
            </span>
          </span>
        </div>

        <div className="p-3 bg-rose-50/70 rounded-xl border border-rose-100">
          <span className="text-[10px] font-bold text-rose-700 uppercase tracking-wider block">
            Reprobados (&lt; 4.00)
          </span>
          <span className="text-xl font-black text-rose-700">
            {stats.reprobados}{" "}
            <span className="text-xs font-semibold text-rose-600">
              ({students.length > 0 ? Math.round((stats.reprobados / students.length) * 100) : 0}%)
            </span>
          </span>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-slate-50/50">
          <div>
            <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
              <span>Nómina y Registro de Notas Calificadas</span>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                {filteredStudents.length} estudiantes
              </span>
              {hasUnsavedChanges && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                  Cambios sin guardar
                </span>
              )}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Ingrese calificaciones sobre 10.00. El promedio final se calcula instantáneamente.
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar por estudiante..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3.5 py-2 text-xs font-bold bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-all placeholder:text-slate-400"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100/80 text-slate-700 font-extrabold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                <th className="py-3.5 px-4 sm:px-6">Estudiante</th>
                <th className="py-3.5 px-3 text-center min-w-[130px]">Nota Formativa (70%)</th>
                <th className="py-3.5 px-3 text-center min-w-[130px]">Nota Proyecto (10%)</th>
                <th className="py-3.5 px-3 text-center min-w-[130px]">Nota Sumativa (20%)</th>
                <th className="py-3.5 px-3 text-center min-w-[120px]">Promedio Final</th>
                <th className="py-3.5 px-4 text-center min-w-[130px]">Estado Académico</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center">
                    <div className="flex items-center justify-center gap-2 text-xs font-bold text-slate-500">
                      <Loader2 className="w-5 h-5 animate-spin text-blue-700" />
                      <span>Cargando nómina y calificaciones desde Supabase...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredStudents.length > 0 ? (
                filteredStudents.map((student) => (
                  <tr key={student.id} className="hover:bg-slate-50/80 transition-colors group">
                    <td className="py-3.5 px-4 sm:px-6">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-800 font-black flex items-center justify-center text-xs shrink-0">
                          {student.studentName
                            .split(" ")
                            .map((n) => n[0])
                            .slice(0, 2)
                            .join("")}
                        </div>
                        <div>
                          <span className="font-extrabold text-slate-900 block text-xs">
                            {student.studentName}
                          </span>
                          <div className="flex items-center gap-2 text-[10px] text-slate-400 font-medium">
                            <span>C.I: {student.cedula}</span>
                            <span>•</span>
                            <span>{student.studentCode}</span>
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-3 text-center">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={student.formativaRaw}
                        placeholder="0.00"
                        onKeyDown={handleGradeKeyDown}
                        onChange={(e) => handleGradeChange(student.id, "formativa", e.target.value)}
                        className={`w-24 text-center font-bold text-xs py-1.5 px-2 rounded-xl focus:outline-none focus:ring-2 ${
                          student.formativaError
                            ? "border-2 border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C] focus:ring-[#B91C1C]"
                            : "bg-blue-50/50 hover:bg-white text-blue-900 border border-blue-200 focus:ring-blue-600"
                        }`}
                      />
                      {student.formativaError && (
                        <span className="block text-[10px] font-bold text-[#B91C1C] mt-1">
                          0.00 - 10.00
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-3 text-center">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={student.proyectoRaw}
                        placeholder="0.00"
                        onKeyDown={handleGradeKeyDown}
                        onChange={(e) => handleGradeChange(student.id, "proyecto", e.target.value)}
                        className={`w-24 text-center font-bold text-xs py-1.5 px-2 rounded-xl focus:outline-none focus:ring-2 ${
                          student.proyectoError
                            ? "border-2 border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C] focus:ring-[#B91C1C]"
                            : "bg-amber-50/50 hover:bg-white text-amber-900 border border-amber-200 focus:ring-amber-500"
                        }`}
                      />
                      {student.proyectoError && (
                        <span className="block text-[10px] font-bold text-[#B91C1C] mt-1">
                          0.00 - 10.00
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-3 text-center">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={student.sumativaRaw}
                        placeholder="0.00"
                        onKeyDown={handleGradeKeyDown}
                        onChange={(e) => handleGradeChange(student.id, "sumativa", e.target.value)}
                        className={`w-24 text-center font-bold text-xs py-1.5 px-2 rounded-xl focus:outline-none focus:ring-2 ${
                          student.sumativaError
                            ? "border-2 border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C] focus:ring-[#B91C1C]"
                            : "bg-emerald-50/50 hover:bg-white text-emerald-900 border border-emerald-200 focus:ring-emerald-500"
                        }`}
                      />
                      {student.sumativaError && (
                        <span className="block text-[10px] font-bold text-[#B91C1C] mt-1">
                          0.00 - 10.00
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-3 text-center">
                      <div className="inline-flex flex-col items-center">
                        <span
                          className={`text-sm font-black ${
                            student.promedio >= 7.0
                              ? "text-emerald-700"
                              : student.promedio >= 4.0
                              ? "text-amber-700"
                              : "text-rose-700"
                          }`}
                        >
                          {student.promedio.toFixed(2)}
                        </span>
                        <span className="text-[10px] text-slate-400 font-semibold">/ 10.00</span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-center">
                      {student.estado === "APROBADO" && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>APROBADO</span>
                        </span>
                      )}
                      {student.estado === "SUPLETORIO" && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-black bg-amber-100 text-amber-800 border border-amber-200">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                          <span>SUPLETORIO</span>
                        </span>
                      )}
                      {student.estado === "REPROBADO" && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-black bg-rose-100 text-rose-800 border border-rose-200">
                          <XCircle className="w-3.5 h-3.5 text-rose-600" />
                          <span>REPROBADO</span>
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="py-16 text-center">
                    <div className="max-w-md mx-auto flex flex-col items-center justify-center p-8 bg-slate-50/80 rounded-3xl border border-dashed border-slate-300">
                      <Users className="w-10 h-10 text-slate-400 mb-3" />
                      <h4 className="text-sm font-black text-slate-800 mb-1">
                        No hay estudiantes registrados en {selectedCourseName}
                      </h4>
                      <p className="text-xs text-slate-500">
                        Verifique la nómina en Gestión de Estudiantes o ejecute el script SQL de Fase 2.
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="p-4 bg-slate-50/70 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-[#103B8C] shrink-0" />
            <span>
              <strong>Escala Ministerial:</strong> Aprobado (≥ 7.00) • Supletorio (4.00 - 6.99) • Reprobado (&lt; 4.00)
            </span>
          </div>
          <div className="flex items-center gap-2 text-slate-600 font-semibold">
            <span>Fórmula: (Formativa × 0.70) + (Proyecto × 0.10) + (Sumativa × 0.20)</span>
          </div>
        </div>
      </div>

      <div className="print:hidden sticky bottom-0 z-20 bg-white/95 backdrop-blur-md border border-slate-200 rounded-2xl px-5 py-3 shadow-[0_-4px_18px_rgba(15,23,42,0.08)] flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="text-xs text-slate-600 font-medium flex flex-wrap items-center gap-2">
          <span className="font-black text-slate-900">{selectedCourseName}</span>
          <span>•</span>
          <span>{selectedSubjectName}</span>
          <span>•</span>
          <span className="font-bold text-[#103B8C]">{selectedTermLabel}</span>
          {hasUnsavedChanges && (
            <span className="px-2 py-0.5 rounded-full bg-[#FFFBEB] text-[#D97706] border border-[#FDE68A] text-[10px] font-bold">
              Cambios sin guardar
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <button
            type="button"
            onClick={handleDownloadExcel}
            disabled={students.length === 0}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-bold transition-all flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#15803D]" />
            <span>Descargar Acta (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={handleSaveChanges}
            disabled={isSaving || students.length === 0 || hasInvalidGrades}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-50"
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{isSaving ? "Guardando..." : "Guardar Calificaciones"}</span>
          </button>
        </div>
      </div>
      </>
      )}

      {/* Modal de Alerta de Desempeño (< 7) y Acta Oficial */}
      {showActaModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/65 backdrop-blur-sm">
          <div className="w-full max-w-5xl max-h-[92vh] bg-slate-50 rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
            <div className="no-print flex items-center justify-between px-6 py-4 bg-white border-b border-slate-200 shrink-0">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    Alerta de Desempeño (&lt; 7) y Acta de Refuerzo
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {selectedCourseName} • {selectedSubjectName} • {selectedTermLabel}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowActaModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto">
              <BajoDesempenoActaPanel prefill={actaPrefill} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
