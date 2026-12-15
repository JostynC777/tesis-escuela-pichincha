"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { getUserCourseScope } from "@/lib/roleScope";
import { translateSupabaseError } from "@/lib/errorMessages";
import { Curso, Estudiante } from "@/types/database.types";
import {
  Users,
  Search,
  Filter,
  MessageSquare,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Phone,
} from "lucide-react";

export default function DeceStudentsPage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [students, setStudents] = useState<Estudiante[]>([]);
  const [courses, setCourses] = useState<Curso[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCourseId, setSelectedCourseId] = useState("ALL");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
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

      const [cursosRes, studentsRes] = await Promise.all([
        supabase
          .from("cursos")
          .select("*, tutor:perfiles_usuarios(id, nombres_completos)")
          .order("orden"),
        supabase
          .from("estudiantes")
          .select(
            "*, curso:cursos(id, nombre, tutor_id), tutor:perfiles_usuarios(id, nombres_completos)"
          )
          .eq("activo", true)
          .order("apellidos"),
      ]);

      if (cursosRes.error) throw cursosRes.error;
      if (studentsRes.error) throw studentsRes.error;

      setCourses(((cursosRes.data || []) as unknown as Curso[]) || []);
      setStudents(((studentsRes.data || []) as unknown as Estudiante[]) || []);
    } catch (err: any) {
      setErrorMsg(
        translateSupabaseError(err, "No se pudo cargar la nómina de estudiantes.")
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredStudents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return students.filter((st) => {
      const matchesCourse =
        selectedCourseId === "ALL" || st.curso_id === selectedCourseId;
      if (!matchesCourse) return false;
      if (!q) return true;
      const hay = `${st.apellidos} ${st.nombres} ${st.cedula} ${
        st.nombre_representante || ""
      }`.toLowerCase();
      return hay.includes(q);
    });
  }, [students, selectedCourseId, searchTerm]);

  if (!authorized && loading) {
    return (
      <div className="p-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-center gap-3 text-xs font-bold text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin text-blue-700" />
        <span>Cargando nómina institucional DECE...</span>
      </div>
    );
  }

  if (!authorized) return null;

  return (
    <div className="space-y-6 pb-12">
      <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 text-blue-800 dark:text-blue-300 text-xs font-bold mb-2">
            <ShieldAlert className="w-4 h-4" />
            <span>Departamento de Consejería Estudiantil (DECE)</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-slate-100">
            Nómina General de Estudiantes
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Consulta completa de todos los cursos ({students.length} estudiantes) y contacto directo con docentes tutores o familias.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/dece/files"
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-bold"
          >
            <span>Archivos y Fichas DECE</span>
          </Link>
          <Link
            href="/dashboard/dece/messages"
            className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold shadow-sm"
          >
            <MessageSquare className="w-4 h-4" />
            <span>Mensajería DECE</span>
          </Link>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-800 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1 md:max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por nombre, apellido, cédula o representante..."
            className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-500" />
            <select
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="text-xs font-semibold px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700"
            >
              <option value="ALL">Todos los Cursos ({courses.length})</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={loadData}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Actualizar nómina"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Estudiantes Matriculados
            </h2>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              {filteredStudents.length}
            </span>
          </div>
        </div>

        {loading ? (
          <div className="p-12 text-center text-xs text-slate-500">
            <Loader2 className="w-7 h-7 animate-spin mx-auto text-blue-700 mb-2" />
            <span>Cargando estudiantes...</span>
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500">
            No se encontraron estudiantes con los filtros aplicados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 text-slate-500 dark:text-slate-300 font-bold uppercase text-[10px] tracking-wider">
                  <th className="py-3 px-4">#</th>
                  <th className="py-3 px-4">Estudiante</th>
                  <th className="py-3 px-4">Cédula</th>
                  <th className="py-3 px-4">Curso / Grado</th>
                  <th className="py-3 px-4">Docente Tutor(a)</th>
                  <th className="py-3 px-4">Representante</th>
                  <th className="py-3 px-4">Alerta DECE</th>
                  <th className="py-3 px-4 text-right">Contacto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-200">
                {filteredStudents.map((st, idx) => {
                  const tutorId = st.tutor_id || st.curso?.tutor_id || "";
                  return (
                    <tr
                      key={st.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 text-slate-400 font-mono text-[11px]">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-4 font-extrabold text-slate-900 dark:text-slate-100 uppercase">
                        {st.apellidos} {st.nombres}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold">
                        {st.cedula}
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-block px-2.5 py-1 rounded-md bg-blue-50 dark:bg-blue-500/15 text-blue-800 dark:text-blue-300 font-extrabold text-[11px]">
                          {st.curso?.nombre || "Sin asignar"}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {st.tutor?.nombres_completos || "Docente asignado"}
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-xs font-semibold">
                          {st.nombre_representante || "No registrado"}
                        </div>
                        {st.telefono_representante && (
                          <div className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                            <Phone className="w-3 h-3" />
                            <span>{st.telefono_representante}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            st.alerta_dece === "critico"
                              ? "bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300"
                              : st.alerta_dece === "moderado"
                              ? "bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300"
                              : "bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
                          }`}
                        >
                          {st.alerta_dece || "estable"}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <Link
                          href={`/dashboard/dece/messages?estudianteId=${st.id}&tutorId=${tutorId}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-[11px] font-bold transition-colors"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Enviar mensaje</span>
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
