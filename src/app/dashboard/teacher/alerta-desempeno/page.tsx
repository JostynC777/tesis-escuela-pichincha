"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { getUserCourseScope } from "@/lib/roleScope";
import { Asignatura, Curso, Estudiante } from "@/types/database.types";
import {
  ActaPrefillContext,
  BajoDesempenoActaPanel,
} from "@/components/dashboard/BajoDesempenoActaPanel";
import { AlertTriangle, ArrowLeft, Loader2, Users } from "lucide-react";

interface RiskStudentOption {
  estudiante: Estudiante;
  promedio: number;
}

export default function AlertaDesempenoPage() {
  const [loading, setLoading] = useState<boolean>(true);
  const [courses, setCourses] = useState<Curso[]>([]);
  const [subjects, setSubjects] = useState<Asignatura[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>("");
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>("");
  const [selectedTerm, setSelectedTerm] = useState<number>(1);
  const [docenteId, setDocenteId] = useState<string>("");
  const [docenteNombre, setDocenteNombre] = useState<string>("");

  const [students, setStudents] = useState<Estudiante[]>([]);
  const [gradesMap, setGradesMap] = useState<Record<string, number>>({});
  const [selectedStudentId, setSelectedStudentId] = useState<string>("");

  useEffect(() => {
    async function init() {
      try {
        const [scope, { data: cData }, { data: sData }] = await Promise.all([
          getUserCourseScope(),
          supabase.from("cursos").select("*").order("orden"),
          supabase.from("asignaturas").select("*").order("nombre"),
        ]);

        const allCourses = (cData || []) as unknown as Curso[];
        const visibleCourses =
          scope.allowedCourseIds !== null
            ? allCourses.filter((c) => scope.allowedCourseIds!.includes(c.id))
            : allCourses;

        const allSubjects = (sData || []) as unknown as Asignatura[];
        setCourses(visibleCourses);
        setSubjects(allSubjects);
        setDocenteId(scope.profileId);
        setDocenteNombre(scope.nombresCompletos || "Docente Responsable");

        if (visibleCourses.length > 0) setSelectedCourseId(visibleCourses[0].id);
        if (allSubjects.length > 0) setSelectedSubjectId(allSubjects[0].id);
      } catch (err) {
        console.error("Error cargando catálogos de alerta:", err);
      } finally {
        setLoading(false);
      }
    }
    init();
  }, []);

  useEffect(() => {
    if (!selectedCourseId || !selectedSubjectId) return;
    let cancelled = false;

    async function loadStudentsAndGrades() {
      const [{ data: stData }, { data: grData }] = await Promise.all([
        supabase
          .from("estudiantes")
          .select("*")
          .eq("curso_id", selectedCourseId)
          .eq("activo", true)
          .order("apellidos"),
        supabase
          .from("calificaciones")
          .select("estudiante_id, nota_formativa, nota_proyecto, nota_sumativa, promedio_trimestral")
          .eq("curso_id", selectedCourseId)
          .eq("asignatura_id", selectedSubjectId)
          .eq("trimestre", selectedTerm),
      ]);

      if (cancelled) return;

      const stList = (stData || []) as unknown as Estudiante[];
      const map: Record<string, number> = {};
      for (const g of (grData || []) as any[]) {
        const prom =
          g.promedio_trimestral !== null && g.promedio_trimestral !== undefined
            ? Number(g.promedio_trimestral)
            : Number(
                (
                  Number(g.nota_formativa || 0) * 0.7 +
                  Number(g.nota_proyecto || 0) * 0.1 +
                  Number(g.nota_sumativa || 0) * 0.2
                ).toFixed(2)
              );
        map[g.estudiante_id] = prom;
      }

      setStudents(stList);
      setGradesMap(map);

      const firstRisk = stList.find((st) => (map[st.id] ?? 10) < 7.0);
      setSelectedStudentId(firstRisk?.id || stList[0]?.id || "");
    }

    loadStudentsAndGrades();
    return () => {
      cancelled = true;
    };
  }, [selectedCourseId, selectedSubjectId, selectedTerm]);

  const atRiskList: RiskStudentOption[] = useMemo(() => {
    return students
      .filter((st) => gradesMap[st.id] !== undefined && gradesMap[st.id] < 7.0)
      .map((st) => ({ estudiante: st, promedio: gradesMap[st.id] }));
  }, [students, gradesMap]);

  const prefill: ActaPrefillContext | null = useMemo(() => {
    const st = students.find((s) => s.id === selectedStudentId);
    if (!st) return null;
    const course = courses.find((c) => c.id === selectedCourseId);
    const subject = subjects.find((s) => s.id === selectedSubjectId);

    return {
      estudiante_id: st.id,
      estudiante_nombre: `${st.apellidos} ${st.nombres}`.trim(),
      estudiante_cedula: st.cedula || "",
      curso_id: selectedCourseId,
      curso_nombre: course?.nombre || "Curso",
      asignatura_id: selectedSubjectId,
      asignatura_nombre: subject?.nombre || "Asignatura",
      trimestre: selectedTerm,
      promedio: gradesMap[st.id] ?? 0,
      docente_id: docenteId,
      docente_nombre: docenteNombre,
    };
  }, [
    students,
    selectedStudentId,
    courses,
    selectedCourseId,
    subjects,
    selectedSubjectId,
    selectedTerm,
    gradesMap,
    docenteId,
    docenteNombre,
  ]);

  if (loading) {
    return (
      <div className="p-12 bg-white rounded-2xl border border-slate-200 flex items-center justify-center gap-3 text-xs font-bold text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin text-blue-700" />
        <span>Cargando módulo de Alerta de Desempeño (&lt; 7)...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      <div className="no-print bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <Link
              href="/dashboard/teacher/grades"
              className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-blue-700 mb-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Ir a Registro de Calificaciones (70/10/20)</span>
            </Link>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <span>Alerta de Desempeño (&lt; 7) y Acta Oficial</span>
            </h1>
          </div>
          <Link
            href="/dashboard/teacher/grades"
            className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow-sm transition-colors w-fit"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Ir a Registro de Notas</span>
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Curso / Grado:
            </label>
            <select
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 bg-white"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Asignatura:
            </label>
            <select
              value={selectedSubjectId}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 bg-white"
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Trimestre:
            </label>
            <select
              value={selectedTerm}
              onChange={(e) => setSelectedTerm(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 bg-white"
            >
              <option value={1}>Trimestre 1</option>
              <option value={2}>Trimestre 2</option>
              <option value={3}>Trimestre 3</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Estudiante ({atRiskList.length} con promedio &lt; 7.00):
            </label>
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 bg-white"
            >
              {students.map((st) => {
                const prom = gradesMap[st.id];
                const isRisk = prom !== undefined && prom < 7.0;
                return (
                  <option key={st.id} value={st.id}>
                    {isRisk ? "⚠ " : ""}
                    {st.apellidos} {st.nombres}{" "}
                    {prom !== undefined ? `(${prom.toFixed(2)})` : "(Sin nota)"}
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {atRiskList.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-rose-900">
              <Users className="w-4 h-4 text-rose-600 shrink-0" />
              <span>
                Detectados {atRiskList.length} estudiante(s) con promedio menor a 7.00 en este curso/asignatura:
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {atRiskList.map((item) => (
                <button
                  key={item.estudiante.id}
                  type="button"
                  onClick={() => setSelectedStudentId(item.estudiante.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                    selectedStudentId === item.estudiante.id
                      ? "bg-rose-700 text-white border-rose-800"
                      : "bg-white text-rose-800 border-rose-300 hover:bg-rose-100"
                  }`}
                >
                  {item.estudiante.apellidos} {item.estudiante.nombres.split(" ")[0]} ({item.promedio.toFixed(2)})
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <BajoDesempenoActaPanel prefill={prefill} />
    </div>
  );
}
