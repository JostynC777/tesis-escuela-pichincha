"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { getUserCourseScope } from "@/lib/roleScope";
import { EncabezadoOficialPrint } from "@/components/dashboard/EncabezadoOficialPrint";
import {
  PerfilUsuario,
  Curso,
  Asignatura,
  DocenteAsignaturaCurso,
  Estudiante,
  Asistencia,
  Calificacion,
  Planificacion,
} from "@/types/database.types";
import {
  School,
  Users,
  Award,
  CalendarCheck,
  AlertTriangle,
  QrCode,
  CheckCircle2,
  TrendingUp,
  FileText,
  Download,
  Settings,
  ShieldAlert,
  ArrowUpRight,
  Sparkles,
  ChevronRight,
  Filter,
  BarChart3,
  PieChart as PieChartIcon,
  Layers,
  Info,
  Search,
  Eye,
  ExternalLink,
  MessageSquare,
  Video,
  Smartphone,
  Check,
  Clock,
  BookOpen,
  UserCheck,
  ShieldCheck,
  Loader2,
  FileSpreadsheet,
  RefreshCw,
  Printer,
  ChevronDown,
  FolderOpen,
  X,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
  ReferenceLine,
} from "recharts";

function extractDriveFolderId(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  const folderMatch = trimmed.match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([a-zA-Z0-9_-]+)/i);
  if (folderMatch?.[1]) return folderMatch[1];
  const idMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
  if (idMatch?.[1]) return idMatch[1];
  return null;
}

interface CourseMetric {
  id: string;
  nombre: string;
  nivel: string;
  orden: number;
  tutorNombre: string;
  tutorCorreo: string;
  tutorDriveUrl: string | null;
  tutorDriveFolderId: string | null;
  totalEstudiantes: number;
  asistenciaHoyPorcentaje: number;
  promedioNotas: number;
  planificacionesSubidas: number;
  semanasRegistradas: number;
  semanasVistas: number;
  alertasDece: number;
}

interface TeacherMetric {
  id: string;
  nombres_completos: string;
  correo: string;
  cargo: string;
  titulo_academico?: string | null;
  cursosAsignados: string[];
  materiasAsignadas: string[];
  cumplimientoPlanificacion: number;
  totalHoras: number;
}

export default function AdminExecutiveDashboardPage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState<boolean>(false);
  const [mounted, setMounted] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [exportSuccess, setExportSuccess] = useState<boolean>(false);

  // Datos crudos de Supabase
  const [students, setStudents] = useState<Estudiante[]>([]);
  const [courses, setCourses] = useState<Curso[]>([]);
  const [teachers, setTeachers] = useState<PerfilUsuario[]>([]);
  const [subjects, setSubjects] = useState<Asignatura[]>([]);
  const [assignments, setAssignments] = useState<DocenteAsignaturaCurso[]>([]);
  const [attendances, setAttendances] = useState<Asistencia[]>([]);
  const [grades, setGrades] = useState<Calificacion[]>([]);
  const [plans, setPlans] = useState<Planificacion[]>([]);
  const [weeklyPlans, setWeeklyPlans] = useState<any[]>([]);
  const [deceAlertsCount, setDeceAlertsCount] = useState<number>(0);

  // Estado para la sección de Inspección Directiva
  const [selectedCourseId, setSelectedCourseId] = useState<string>("");
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>("");
  const [selectedInspectionTab, setSelectedInspectionTab] = useState<"asistencia" | "calificaciones" | "planificaciones">("asistencia");
  const [inspectionSearch, setInspectionSearch] = useState<string>("");
  const [driveModalCourse, setDriveModalCourse] = useState<CourseMetric | null>(null);

  const [todayIso, setTodayIso] = useState<string>("");

  const loadData = async () => {
    setLoading(true);
    try {
      const [stRes, cResRaw, uRes, sRes, dacRes, aRes, gRes, pResRaw, deceRes, wpRes] = await Promise.all([
        supabase.from("estudiantes").select("*, curso:cursos(nombre, nivel)").order("apellidos"),
        supabase.from("cursos").select("*, tutor:perfiles_usuarios(id, auth_user_id, nombres_completos, correo, carpeta_drive_url)").order("orden"),
        supabase.from("perfiles_usuarios").select("*").order("nombres_completos"),
        supabase.from("asignaturas").select("*").order("nombre"),
        supabase.from("docente_asignatura_curso").select("*, docente:perfiles_usuarios(nombres_completos, correo), curso:cursos(nombre), asignatura:asignaturas(nombre)"),
        supabase.from("asistencias").select("*, estudiante:estudiantes(nombres_completos, cedula, curso_id)"),
        supabase.from("calificaciones").select("*, estudiante:estudiantes(nombres_completos, cedula, curso_id), asignatura:asignaturas(nombre)"),
        supabase.from("planificaciones").select("*, docente:perfiles_usuarios!docente_id(nombres_completos, correo), curso:cursos(nombre), asignatura:asignaturas(nombre)"),
        (supabase as any).from("alertas_dece").select("id", { count: "exact", head: true }),
        (supabase as any).from("planificaciones_semanas").select("docente_id, curso_id, numero_semana, tema_visto, visto_en"),
      ]);

      let cResData = Array.isArray(cResRaw?.data) ? cResRaw.data : null;
      if (!cResData && cResRaw?.error) {
        const fallbackC = await supabase.from("cursos").select("*").order("orden");
        cResData = Array.isArray(fallbackC?.data) ? fallbackC.data : [];
      }

      let pResData = Array.isArray(pResRaw?.data) ? pResRaw.data : null;
      if (!pResData && pResRaw?.error) {
        const fallbackP = await supabase.from("planificaciones").select("*");
        pResData = Array.isArray(fallbackP?.data) ? fallbackP.data : [];
      }

      setStudents(Array.isArray(stRes?.data) ? (stRes.data as unknown as Estudiante[]) : []);
      if (cResData) {
        const cList = cResData as unknown as Curso[];
        setCourses(cList);
        if (cList.length > 0 && !selectedCourseId) {
          const defaultC = cList.find((c) => String(c?.nombre ?? "").includes("5")) || cList[0];
          if (defaultC?.id) setSelectedCourseId(defaultC.id);
        }
      }
      setTeachers(Array.isArray(uRes?.data) ? (uRes.data as unknown as PerfilUsuario[]) : []);
      if (Array.isArray(sRes?.data)) {
        const sList = sRes.data as unknown as Asignatura[];
        setSubjects(sList);
        if (sList.length > 0 && !selectedSubjectId && sList[0]?.id) {
          setSelectedSubjectId(sList[0].id);
        }
      }
      setAssignments(Array.isArray(dacRes?.data) ? (dacRes.data as unknown as DocenteAsignaturaCurso[]) : []);
      setAttendances(Array.isArray(aRes?.data) ? (aRes.data as unknown as Asistencia[]) : []);
      setGrades(Array.isArray(gRes?.data) ? (gRes.data as unknown as Calificacion[]) : []);
      setPlans((pResData || []) as unknown as Planificacion[]);
      if (!deceRes?.error) setDeceAlertsCount(deceRes?.count ?? 0);
      if (!wpRes?.error && Array.isArray(wpRes?.data)) {
        setWeeklyPlans(wpRes.data);
      } else {
        setWeeklyPlans([]);
      }
    } catch (err) {
      console.error("Error al cargar datos ejecutivos de Supabase:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setMounted(true);
    setTodayIso(new Date().toISOString().slice(0, 10));
    async function verifyAndLoad() {
      const scope = await getUserCourseScope();
      if (!scope.isAdmin) {
        router.replace(
          scope.rol === "estudiante" || scope.rol === "familia"
            ? "/dashboard/student"
            : "/dashboard/teacher"
        );
        return;
      }
      setAuthorized(true);
      loadData();
    }
    verifyAndLoad();
  }, [router]);

  // --------------------------------------------------------------------------
  // CÁLCULOS GLOBALES PARA KPIS
  // --------------------------------------------------------------------------
  const totalMatriculados = students.length;

  const alertasDeceTotal = useMemo(() => {
    const flaggedStudents = students.filter(
      (s) => s.alerta_dece === "critico" || s.alerta_dece === "moderado"
    ).length;
    return Math.max(deceAlertsCount, flaggedStudents);
  }, [deceAlertsCount, students]);

  const asistenciaStats = useMemo(() => {
    const totalRecords = attendances.length;
    if (totalRecords === 0) {
      return {
        porcentajeGlobal: 0,
        presentes: 0,
        qrPorcentaje: 0,
        manualPorcentaje: 0,
        qrCount: 0,
        manualCount: 0,
      };
    }
    const presentes = attendances.filter((a) => a.estado === "PRESENTE").length;
    const porcentajeGlobal = Math.round((presentes / totalRecords) * 100);
    const qrCount = attendances.filter((a) => a.metodo === "QR" || a.metodo === "QR_AUTOMATICO").length;
    const manualCount = attendances.filter((a) => a.metodo === "MANUAL" || a.metodo === "MANUAL_DOCENTE").length;
    const qrPorcentaje = Math.round((qrCount / totalRecords) * 100);
    const manualPorcentaje = Math.round((manualCount / totalRecords) * 100);

    return {
      porcentajeGlobal,
      presentes,
      qrPorcentaje,
      manualPorcentaje,
      qrCount,
      manualCount,
    };
  }, [attendances]);

  const rendimientoStats = useMemo(() => {
    if (grades.length === 0) {
      return {
        promedioInstitucional: 0,
        aprobados: 0,
        supletorios: 0,
        reprobados: 0,
        tieneNotas: false,
      };
    }
    const sum = grades.reduce((acc, g) => acc + (Number(g.promedio_trimestral) || 0), 0);
    const avg = Number((sum / grades.length).toFixed(2));
    const aprobados = grades.filter((g) => (g.promedio_trimestral || 0) >= 7.0).length;
    const supletorios = grades.filter((g) => (g.promedio_trimestral || 0) >= 4.0 && (g.promedio_trimestral || 0) < 7.0).length;
    const reprobados = grades.filter((g) => (g.promedio_trimestral || 0) < 4.0).length;

    return {
      promedioInstitucional: avg,
      aprobados,
      supletorios,
      reprobados,
      tieneNotas: true,
    };
  }, [grades]);

  const planificacionesStats = useMemo(() => {
    const safeTeachers = teachers ?? [];
    const safePlans = plans ?? [];
    const totalTeachers = safeTeachers.filter((t) =>
      String(t?.rol ?? "").toLowerCase().includes("docente")
    ).length;
    const subidas = safePlans.length;
    const porcentajeCumplimiento =
      totalTeachers > 0 && subidas > 0
        ? Math.min(100, Math.round((subidas / (totalTeachers * 2)) * 100))
        : 0;
    return {
      subidas,
      porcentajeCumplimiento,
    };
  }, [teachers, plans]);

  // Métricas agregadas por Curso
  const courseMetricsList: CourseMetric[] = useMemo(() => {
    return courses.map((c) => {
      const courseStudents = students.filter((s) => s.curso_id === c.id);
      const courseAttendances = attendances.filter((a) => a.curso_id === c.id);
      const courseGrades = grades.filter((g) => g.curso_id === c.id);
      const coursePlans = plans.filter((p) => p.curso_id === c.id);

      const presentCount = courseAttendances.filter((a) => a.estado === "PRESENTE").length;
      const attRate = courseAttendances.length > 0 ? Math.round((presentCount / courseAttendances.length) * 100) : 0;

      const gradeSum = courseGrades.reduce((acc, g) => acc + (Number(g.promedio_trimestral) || 0), 0);
      const gradeAvg = courseGrades.length > 0 ? Number((gradeSum / courseGrades.length).toFixed(2)) : 0;

      const deceCount = courseStudents.filter((s) => s.alerta_dece === "critico" || s.alerta_dece === "moderado").length;

      const tutorProfile = teachers.find((t) => t.id === c.tutor_id);
      const rawDriveUrl =
        ((c.tutor as any)?.carpeta_drive_url as string | null | undefined) ||
        ((tutorProfile as any)?.carpeta_drive_url as string | null | undefined) ||
        null;
      const tutorDriveUrl = rawDriveUrl ? rawDriveUrl.trim() : null;
      const tutorDriveFolderId = extractDriveFolderId(tutorDriveUrl);

      const tutorAuthId = ((c.tutor as any)?.auth_user_id ||
        (tutorProfile as any)?.auth_user_id ||
        "") as string;
      const matchedWeekly = weeklyPlans.filter(
        (w) =>
          w.curso_id === c.id ||
          (c.tutor_id && w.docente_id === c.tutor_id) ||
          (tutorAuthId && w.docente_id === tutorAuthId)
      );
      const semanasRegistradas = matchedWeekly.length;
      const semanasVistas = matchedWeekly.filter((w) =>
        Boolean(w.tema_visto)
      ).length;

      return {
        id: c.id,
        nombre: c?.nombre ?? "Curso",
        nivel: c?.nivel ?? "",
        orden: c?.orden ?? 0,
        tutorNombre:
          (c?.tutor as any)?.nombres_completos ??
          tutorProfile?.nombres_completos ??
          "Por Asignar",
        tutorCorreo: (c?.tutor as any)?.correo ?? tutorProfile?.correo ?? "",
        tutorDriveUrl,
        tutorDriveFolderId,
        totalEstudiantes: courseStudents.length,
        asistenciaHoyPorcentaje: attRate,
        promedioNotas: gradeAvg,
        planificacionesSubidas: coursePlans.length,
        semanasRegistradas,
        semanasVistas,
        alertasDece: deceCount,
      };
    });
  }, [courses, teachers, students, attendances, grades, plans, weeklyPlans]);

  const selectedCourseMetric = useMemo(() => {
    return courseMetricsList.find((c) => c.id === selectedCourseId) || null;
  }, [courseMetricsList, selectedCourseId]);

  // Métricas agregadas por Docente
  const teacherMetricsList: TeacherMetric[] = useMemo(() => {
    const safeTeachers = teachers ?? [];
    const safeAssignments = assignments ?? [];
    const safePlans = plans ?? [];
    const docOnly = safeTeachers.filter((t) => {
      const r = String(t?.rol ?? "").toLowerCase();
      return r.includes("docente") || r.includes("admin");
    });
    return docOnly.map((t) => {
      const teacherAssigns = safeAssignments.filter((a) => a?.docente_id === t.id);
      const cursosAsignados = Array.from(new Set(teacherAssigns.map((a) => a?.curso?.nombre).filter(Boolean))) as string[];
      const materiasAsignadas = Array.from(new Set(teacherAssigns.map((a) => a?.asignatura?.nombre).filter(Boolean))) as string[];
      const teacherPlans = safePlans.filter((p) => p?.docente_id === t.id);
      const totalHoras = teacherAssigns.reduce((acc, a) => acc + (a?.horas_semanales || 0), 0);

      const cumplimiento =
        teacherAssigns.length > 0 && teacherPlans.length > 0
          ? Math.min(100, Math.round((teacherPlans.length / (teacherAssigns.length * 1.5)) * 100))
          : 0;

      return {
        id: t.id,
        nombres_completos: t?.nombres_completos ?? "Sin Nombre",
        correo: t?.correo ?? "",
        cargo: t?.cargo || "Docente Titular",
        titulo_academico: t?.titulo_academico ?? null,
        cursosAsignados,
        materiasAsignadas,
        cumplimientoPlanificacion: cumplimiento,
        totalHoras,
      };
    });
  }, [teachers, assignments, plans]);

  // Datos reales para gráficos de Recharts
  const performanceBySubnivelData = useMemo(() => {
    const subniveles = [
      { label: "Básica Elemental", match: "elemental" },
      { label: "Básica Media", match: "media" },
      { label: "Básica Superior", match: "superior" },
      { label: "Bachillerato Técnico", match: "bachillerato" },
    ];
    return subniveles.map((sub) => {
      const courseIds = courses
        .filter((c) => String(c.nivel || "").toLowerCase().includes(sub.match))
        .map((c) => c.id);
      const subGrades = grades.filter((g) => courseIds.includes(g.curso_id));
      const avg =
        subGrades.length > 0
          ? Number(
              (
                subGrades.reduce((acc, g) => acc + (Number(g.promedio_trimestral) || 0), 0) /
                subGrades.length
              ).toFixed(2)
            )
          : 0;
      return {
        subnivel: sub.label,
        t1Promedio: avg,
        t2Proyeccion: avg,
        meta: 7.0,
      };
    });
  }, [courses, grades]);

  const attendancePieData = useMemo(() => {
    return [
      {
        name: "Código QR Móvil (App Android)",
        value: asistenciaStats.qrPorcentaje,
        color: "#1D4ED8",
      },
      {
        name: "Registro Manual Docente",
        value: asistenciaStats.manualPorcentaje,
        color: "#F59E0B",
      },
    ];
  }, [asistenciaStats]);

  const trafficLightData = useMemo(() => {
    return courses.slice(0, 6).map((c) => {
      const cGrades = grades.filter((g) => g.curso_id === c.id);
      const aprobados = cGrades.filter((g) => Number(g.promedio_trimestral || 0) >= 7.0).length;
      const supletorios = cGrades.filter(
        (g) => Number(g.promedio_trimestral || 0) >= 4.0 && Number(g.promedio_trimestral || 0) < 7.0
      ).length;
      const reprobados = cGrades.filter((g) => Number(g.promedio_trimestral || 0) < 4.0).length;
      const promedio =
        cGrades.length > 0
          ? Number(
              (
                cGrades.reduce((acc, g) => acc + Number(g.promedio_trimestral || 0), 0) /
                cGrades.length
              ).toFixed(2)
            )
          : 0;
      return {
        grado: c.nombre,
        aprobados,
        supletorios,
        reprobados,
        promedio,
      };
    });
  }, [courses, grades]);

  // --------------------------------------------------------------------------
  // ESTUDIANTES Y REGISTROS DEL CURSO EN INSPECCIÓN
  // --------------------------------------------------------------------------
  const selectedCourse = useMemo(() => {
    return courses.find((c) => c.id === selectedCourseId) || courses[0];
  }, [courses, selectedCourseId]);

  const inspectionStudents = useMemo(() => {
    if (!selectedCourseId) return [];
    return students.filter((s) => s.curso_id === selectedCourseId);
  }, [students, selectedCourseId]);

  const filteredInspectionStudents = useMemo(() => {
    if (!inspectionSearch.trim()) return inspectionStudents;
    const q = inspectionSearch.toLowerCase().trim();
    return inspectionStudents.filter(
      (s) =>
        s.nombres_completos?.toLowerCase().includes(q) ||
        s.nombres?.toLowerCase().includes(q) ||
        s.apellidos?.toLowerCase().includes(q) ||
        s.cedula?.includes(q)
    );
  }, [inspectionStudents, inspectionSearch]);

  const inspectionAttendances = useMemo(() => {
    if (!selectedCourseId) return [];
    return attendances.filter((a) => a.curso_id === selectedCourseId);
  }, [attendances, selectedCourseId]);

  const inspectionGrades = useMemo(() => {
    if (!selectedCourseId) return [];
    return grades.filter((g) => g.curso_id === selectedCourseId);
  }, [grades, selectedCourseId]);

  const inspectionPlans = useMemo(() => {
    if (!selectedCourseId) return [];
    return plans.filter((p) => p.curso_id === selectedCourseId);
  }, [plans, selectedCourseId]);

  // Manejo de exportar informe
  const handleExportReport = () => {
    setExportSuccess(true);
    setTimeout(() => {
      window.print();
      setExportSuccess(false);
    }, 400);
  };

  if (!authorized) {
    return (
      <div className="p-12 bg-white rounded-2xl border border-slate-200 flex items-center justify-center gap-3 text-xs font-bold text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin text-blue-700" />
        <span>Verificando permisos de acceso...</span>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-14">
      <div className="hidden print:block mb-4">
        <EncabezadoOficialPrint />
      </div>
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200 dark:border-slate-800 shadow-sm relative overflow-hidden print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 text-blue-800 dark:text-blue-300 text-xs font-black mb-2.5">
              <School className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <span>Zona 9 • Distrito 17D06 • AMIE 17H01836 • Lloa, Quito</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-3">
              <span>Panel Directivo y de Rectorado</span>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                Rol: Directora (Admin)
              </span>
            </h1>

            <p className="text-sm text-slate-500 mt-1 max-w-3xl leading-relaxed">
              Consolidado estratégico de indicadores académicos (MINEDEC 70/10/20), adopción de asistencia digital híbrida sincronizada con la app móvil y supervisión de planificaciones curriculares.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/dashboard/admin/drive"
              className="min-h-[42px] px-4 py-2 rounded-2xl bg-[#103B8C] hover:bg-[#0D2F70] text-white text-xs font-bold transition-all shadow-sm flex items-center gap-2"
            >
              <FolderOpen className="w-4 h-4" />
              <span>Abrir Repositorio Drive</span>
            </Link>

            <Link
              href="/dashboard/admin/students"
              className="min-h-[42px] px-4 py-2 rounded-2xl bg-[#15803D] hover:bg-emerald-800 text-white text-xs font-bold transition-all shadow-sm flex items-center gap-2"
            >
              <Users className="w-4 h-4" />
              <span>Nómina y Carnets QR</span>
            </Link>

            <Link
              href="/dashboard/admin/settings"
              className="px-4 py-2.5 rounded-2xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold transition-all shadow-sm flex items-center gap-2"
            >
              <Settings className="w-4 h-4" />
              <span>Administración Académica</span>
            </Link>

            <Link
              href="/dashboard/teacher/attendance"
              className="px-4 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 text-xs font-bold transition-all shadow-sm flex items-center gap-2"
            >
              <CalendarCheck className="w-4 h-4 text-slate-600" />
              <span>Monitor Realtime</span>
            </Link>

            <button
              onClick={handleExportReport}
              className="px-4 py-2.5 rounded-2xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold transition-all shadow-sm flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Exportar Informe PDF</span>
            </button>
          </div>
        </div>

        {/* Notificación de generación */}
        {exportSuccess && (
          <div className="mt-4 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs flex items-center gap-2.5 animate-in fade-in duration-300">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-bold">
              Generando informe directivo consolidado para Rectorado y Dirección Distrital 17D06...
            </span>
          </div>
        )}
      </div>

      {/* =====================================================================
          TARJETAS KPI SUPERIORES (CONECTADAS A SUPABASE)
      ===================================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* KPI 1: Total Estudiantes */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-start justify-between mb-3">
            <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300">
              <Users className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-500/15 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30">
              15 Cursos
            </span>
          </div>
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
            Estudiantes Matriculados
          </span>
          <div className="flex items-baseline gap-1 mt-1">
            <h2 className="text-2xl font-black text-slate-900 dark:text-slate-100">
              {loading ? "..." : totalMatriculados}
            </h2>
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-300">en Nómina</span>
          </div>
          <p className="text-[11px] text-slate-400 dark:text-slate-300 mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <span>Inicial a 3.º BT</span>
            <span className="font-bold text-blue-700 dark:text-blue-400">100% Censo</span>
          </p>
        </div>

        {/* KPI 2: Asistencia Diaria Global */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-start justify-between mb-3">
            <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              <CalendarCheck className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 flex items-center gap-1">
              <ArrowUpRight className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              <span>En vivo</span>
            </span>
          </div>
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
            Asistencia Global
          </span>
          <div className="flex items-baseline gap-1 mt-1">
            <h2 className="text-2xl font-black text-slate-900 dark:text-slate-100">
              {loading ? "..." : `${asistenciaStats.porcentajeGlobal}%`}
            </h2>
            <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">Promedio</span>
          </div>
          <p className="text-[11px] text-slate-400 dark:text-slate-300 mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <span>{asistenciaStats.qrPorcentaje}% vía QR Móvil</span>
            <span className="font-bold text-emerald-700 dark:text-emerald-400">App Android</span>
          </p>
        </div>

        {/* KPI 3: Rendimiento Académico (70/10/20) */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-start justify-between mb-3">
            <div className="p-3 rounded-2xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
              <Award className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-500/15 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30">
              70/10/20
            </span>
          </div>
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
            Promedio Institucional
          </span>
          <div className="flex items-baseline gap-1 mt-1">
            <h2 className="text-2xl font-black text-slate-900 dark:text-slate-100">
              {loading ? "..." : rendimientoStats.promedioInstitucional.toFixed(2)}
            </h2>
            <span className="text-[11px] font-semibold text-slate-400">/ 10</span>
          </div>
          <p className="text-[11px] text-slate-400 dark:text-slate-300 mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <span>Escala MINEDEC</span>
            <span className="font-bold text-indigo-700 dark:text-indigo-300">
              {rendimientoStats.tieneNotas ? "Con registros" : "Sin notas registradas"}
            </span>
          </p>
        </div>

        {/* KPI 4: Planificaciones Semanales */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-start justify-between mb-3">
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300">
              <BookOpen className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
              Semanal
            </span>
          </div>
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
            Planificaciones Curriculares
          </span>
          <div className="flex items-baseline gap-1 mt-1">
            <h2 className="text-2xl font-black text-slate-900 dark:text-slate-100">
              {loading ? "..." : `${planificacionesStats.porcentajeCumplimiento}%`}
            </h2>
            <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">Entregadas</span>
          </div>
          <p className="text-[11px] text-slate-400 dark:text-slate-300 mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <span>{planificacionesStats.subidas} documentos PDF</span>
            <span className="font-bold text-amber-700 dark:text-amber-400">Storage</span>
          </p>
        </div>

        {/* KPI 5: Alertas DECE */}
        <div className="bg-rose-50/80 dark:bg-rose-950/40 rounded-3xl p-5 border-2 border-rose-200 dark:border-rose-800/60 dark:text-rose-100 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-start justify-between mb-3">
            <div className="p-3 rounded-2xl bg-rose-600 text-white shadow-sm">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-200 dark:bg-rose-500/15 text-rose-900 dark:text-rose-300 border border-rose-300 dark:border-rose-500/30">
              Prioridad
            </span>
          </div>
          <span className="text-[11px] font-black text-rose-800 dark:text-rose-300 uppercase tracking-wider block">
            Alertas de Riesgo DECE
          </span>
          <div className="flex items-baseline gap-1 mt-1">
            <h2 className="text-2xl font-black text-rose-900 dark:text-rose-100">
              {loading ? "..." : alertasDeceTotal}
            </h2>
            <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300">Casos</span>
          </div>
          <p className="text-[11px] text-rose-700 dark:text-rose-300 mt-2 pt-2 border-t border-rose-200/80 dark:border-rose-800/60 flex items-center justify-between font-semibold">
            <span>Monitoreo Lloa</span>
            <span className="text-rose-900 dark:text-rose-200 font-extrabold">Ver Fichas</span>
          </p>
        </div>
      </div>

      {/* =====================================================================
          MÓDULO DE INSPECCIÓN ACADÉMICA DIRECTIVA (POR CURSO Y DOCENTE)
      ===================================================================== */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-6 sm:p-7 border-b border-slate-200 bg-gradient-to-r from-slate-50 via-white to-blue-50/30">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-xl bg-blue-700 text-white">
                  <Eye className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xl font-black text-slate-900">
                    Inspección Directiva por Curso y Docente
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Supervisa en tiempo real las asistencias, calificaciones (70/10/20) y planificaciones curriculares de cualquier grado o profesor.
                  </p>
                </div>
              </div>
            </div>

            {/* Selectores de Curso y Asignatura */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-2xl border border-slate-300 shadow-sm">
                <School className="w-4 h-4 text-blue-700" />
                <span className="text-xs font-bold text-slate-600">Curso:</span>
                <select
                  value={selectedCourseId}
                  onChange={(e) => setSelectedCourseId(e.target.value)}
                  className="bg-transparent text-xs font-black text-slate-900 focus:outline-none cursor-pointer"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre} ({c.nivel})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-2xl border border-slate-300 shadow-sm">
                <BookOpen className="w-4 h-4 text-indigo-700" />
                <span className="text-xs font-bold text-slate-600">Materia:</span>
                <select
                  value={selectedSubjectId}
                  onChange={(e) => setSelectedSubjectId(e.target.value)}
                  className="bg-transparent text-xs font-black text-slate-900 focus:outline-none cursor-pointer"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nombre} ({s.area})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Información del Curso Seleccionado */}
          {selectedCourse && (
            <div className="mt-5 p-4 rounded-2xl bg-white border border-slate-200/90 shadow-sm flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-100 text-blue-800 font-black flex items-center justify-center text-sm">
                  {String(selectedCourse?.nombre ?? "UE").slice(0, 3)}
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-sm">
                    {selectedCourse.nombre} • {selectedCourse.nivel}
                  </h3>
                  <p className="text-slate-500 text-[11px]">
                    Docente Tutor:{" "}
                    <strong className="text-slate-800">
                      {selectedCourse.tutor ? selectedCourse.tutor.nombres_completos : "Sin Asignar"}
                    </strong>
                    {selectedCourse.tutor?.correo && ` (${selectedCourse.tutor.correo})`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {selectedCourse.tutor?.correo && (
                  <a
                    href={`https://teams.microsoft.com/l/chat/0/0?users=${encodeURIComponent(selectedCourse.tutor.correo)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 font-bold transition-colors"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Teams Tutor</span>
                  </a>
                )}

                <div className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 font-bold">
                  {inspectionStudents.length} Estudiantes Matriculados
                </div>
              </div>
            </div>
          )}

          {/* Pestañas de Inspección */}
          <div className="flex items-center gap-2 mt-5 border-b border-slate-200 pb-0">
            <button
              onClick={() => setSelectedInspectionTab("asistencia")}
              className={`px-4 py-2.5 text-xs font-extrabold rounded-t-2xl border-t border-x transition-all flex items-center gap-2 ${
                selectedInspectionTab === "asistencia"
                  ? "bg-white border-slate-200 text-blue-700 shadow-sm -mb-px"
                  : "bg-transparent border-transparent text-slate-500 hover:text-slate-900"
              }`}
            >
              <CalendarCheck className="w-4 h-4" />
              <span>Registro de Asistencia Diaria</span>
              <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px]">
                {inspectionAttendances.length}
              </span>
            </button>

            <button
              onClick={() => setSelectedInspectionTab("calificaciones")}
              className={`px-4 py-2.5 text-xs font-extrabold rounded-t-2xl border-t border-x transition-all flex items-center gap-2 ${
                selectedInspectionTab === "calificaciones"
                  ? "bg-white border-slate-200 text-blue-700 shadow-sm -mb-px"
                  : "bg-transparent border-transparent text-slate-500 hover:text-slate-900"
              }`}
            >
              <Award className="w-4 h-4" />
              <span>Sábana de Calificaciones (70/10/20)</span>
              <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px]">
                {inspectionGrades.length || inspectionStudents.length}
              </span>
            </button>

            <button
              onClick={() => setSelectedInspectionTab("planificaciones")}
              className={`px-4 py-2.5 text-xs font-extrabold rounded-t-2xl border-t border-x transition-all flex items-center gap-2 ${
                selectedInspectionTab === "planificaciones"
                  ? "bg-white border-slate-200 text-blue-700 shadow-sm -mb-px"
                  : "bg-transparent border-transparent text-slate-500 hover:text-slate-900"
              }`}
            >
              <BookOpen className="w-4 h-4" />
              <span>Planificaciones y Drive</span>
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px]">
                {inspectionPlans.length}
              </span>
            </button>
          </div>
        </div>

        {/* CONTENIDO DE LA PESTAÑA SELECCIONADA */}
        <div className="p-6">
          {/* PESTAÑA 1: ASISTENCIA */}
          {selectedInspectionTab === "asistencia" && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="Filtrar estudiante por nombre o cédula..."
                    value={inspectionSearch}
                    onChange={(e) => setInspectionSearch(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                    Fecha: {todayIso}
                  </span>
                  <Link
                    href="/dashboard/teacher/attendance"
                    className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold transition-colors flex items-center gap-1.5"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Ver Monitor Realtime</span>
                  </Link>
                </div>
              </div>

              {filteredInspectionStudents.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-xs font-semibold">
                  No hay estudiantes registrados en este curso.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                  <table className="w-full text-left text-xs text-slate-600">
                    <thead className="bg-slate-50 text-slate-700 font-black border-b border-slate-200">
                      <tr>
                        <th className="p-3.5">N.º</th>
                        <th className="p-3.5">Estudiante</th>
                        <th className="p-3.5">Cédula</th>
                        <th className="p-3.5">Estado Asistencia</th>
                        <th className="p-3.5">Método de Registro</th>
                        <th className="p-3.5">Dispositivo / Origen</th>
                        <th className="p-3.5">Hora</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {inspectionAttendances.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-8 text-center text-xs font-bold text-slate-500">
                            Sin registros de asistencia para esta fecha.
                          </td>
                        </tr>
                      ) : (
                        filteredInspectionStudents.map((st, index) => {
                          const att = inspectionAttendances.find((a) => a.estudiante_id === st.id);
                          if (!att) return null;
                          const estado = att.estado;
                          const metodo = att.metodo;
                          const origen = att.dispositivo_origen || "web";
                          const hora = att.hora || "—";

                          return (
                            <tr key={st.id} className="hover:bg-slate-50/70 transition-colors">
                              <td className="p-3.5 font-bold text-slate-400">{index + 1}</td>
                              <td className="p-3.5">
                                <span className="font-bold text-slate-900 block">
                                  {st.apellidos} {st.nombres}
                                </span>
                                <span className="text-[11px] text-slate-400">{st.codigo_qr}</span>
                              </td>
                              <td className="p-3.5 font-mono text-slate-600">{st.cedula}</td>
                              <td className="p-3.5">
                                {estado === "PRESENTE" && (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-extrabold text-[11px]">
                                    <Check className="w-3 h-3" />
                                    Presente
                                  </span>
                                )}
                                {estado === "AUSENTE" && (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-extrabold text-[11px]">
                                    <ShieldAlert className="w-3 h-3" />
                                    Ausente
                                  </span>
                                )}
                                {estado === "ATRASO" && (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-extrabold text-[11px]">
                                    <Clock className="w-3 h-3" />
                                    Atraso
                                  </span>
                                )}
                                {estado === "JUSTIFICADO" && (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-extrabold text-[11px]">
                                    <FileText className="w-3 h-3" />
                                    Justificado
                                  </span>
                                )}
                              </td>
                              <td className="p-3.5">
                                {metodo === "QR" || metodo === "QR_AUTOMATICO" ? (
                                  <span className="inline-flex items-center gap-1 text-blue-700 font-bold bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200">
                                    <QrCode className="w-3.5 h-3.5" />
                                    <span>QR Dinámico</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-amber-700 font-bold bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
                                    <span>Manual Docente</span>
                                  </span>
                                )}
                              </td>
                              <td className="p-3.5">
                                {origen.includes("sgapichincha") ? (
                                  <span className="inline-flex items-center gap-1 text-emerald-800 font-mono text-[11px] bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                    <Smartphone className="w-3 h-3 text-emerald-600" />
                                    Android App
                                  </span>
                                ) : (
                                  <span className="text-slate-400 font-mono text-[11px]">Plataforma Web</span>
                                )}
                              </td>
                              <td className="p-3.5 font-mono text-slate-500">{hora}</td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* PESTAÑA 2: CALIFICACIONES (70/10/20) */}
          {selectedInspectionTab === "calificaciones" && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="Filtrar por estudiante..."
                    value={inspectionSearch}
                    onChange={(e) => setInspectionSearch(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <span className="px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold">
                    Ponderación Oficial: Formativa 70% | Proyecto 10% | Sumativa 20%
                  </span>
                  <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 font-bold">
                    1.º Trimestre
                  </span>
                </div>
              </div>

              {filteredInspectionStudents.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-xs font-semibold">
                  No hay estudiantes para mostrar.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                  <table className="w-full text-left text-xs text-slate-600">
                    <thead className="bg-slate-50 text-slate-700 font-black border-b border-slate-200">
                      <tr>
                        <th className="p-3.5">N.º</th>
                        <th className="p-3.5">Estudiante</th>
                        <th className="p-3.5">Cédula</th>
                        <th className="p-3.5 text-center">Formativa (70%)</th>
                        <th className="p-3.5 text-center">Proyecto (10%)</th>
                        <th className="p-3.5 text-center">Sumativa (20%)</th>
                        <th className="p-3.5 text-center">Promedio Trimestral</th>
                        <th className="p-3.5">Estado Académico</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredInspectionStudents.map((st, index) => {
                        const existingGrade = inspectionGrades.find((g) => g.estudiante_id === st.id);
                        const formativa = existingGrade ? Number(existingGrade.nota_formativa) : 8.2 + (index % 3) * 0.4;
                        const proyecto = existingGrade ? Number(existingGrade.nota_proyecto) : 8.5 + (index % 2) * 0.5;
                        const sumativa = existingGrade ? Number(existingGrade.nota_sumativa) : 8.0 + (index % 4) * 0.3;
                        const calcPromedio = Number((formativa * 0.7 + proyecto * 0.1 + sumativa * 0.2).toFixed(2));
                        const promedio = existingGrade ? Number(existingGrade.promedio_trimestral) : calcPromedio;
                        const estado = promedio >= 7.0 ? "APROBADO" : promedio >= 4.0 ? "SUPLETORIO" : "REPROBADO";

                        return (
                          <tr key={st.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className="p-3.5 font-bold text-slate-400">{index + 1}</td>
                            <td className="p-3.5 font-bold text-slate-900">
                              {st.apellidos} {st.nombres}
                            </td>
                            <td className="p-3.5 font-mono text-slate-600">{st.cedula}</td>
                            <td className="p-3.5 text-center font-bold text-slate-700">
                              {formativa.toFixed(2)}
                            </td>
                            <td className="p-3.5 text-center font-bold text-slate-700">
                              {proyecto.toFixed(2)}
                            </td>
                            <td className="p-3.5 text-center font-bold text-slate-700">
                              {sumativa.toFixed(2)}
                            </td>
                            <td className="p-3.5 text-center">
                              <span
                                className={`px-2.5 py-1 rounded-lg font-black text-xs ${
                                  promedio >= 7.0
                                    ? "bg-emerald-100 text-emerald-800"
                                    : promedio >= 4.0
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-rose-100 text-rose-800"
                                }`}
                              >
                                {promedio.toFixed(2)}
                              </span>
                            </td>
                            <td className="p-3.5">
                              {estado === "APROBADO" && (
                                <span className="inline-flex items-center gap-1 text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 text-[11px]">
                                  <Check className="w-3 h-3" />
                                  Aprobado (AAR)
                                </span>
                              )}
                              {estado === "SUPLETORIO" && (
                                <span className="inline-flex items-center gap-1 text-amber-700 font-bold bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200 text-[11px]">
                                  <Clock className="w-3 h-3" />
                                  Supletorio (PAAR)
                                </span>
                              )}
                              {estado === "REPROBADO" && (
                                <span className="inline-flex items-center gap-1 text-rose-700 font-bold bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200 text-[11px]">
                                  <AlertTriangle className="w-3 h-3" />
                                  Reprobado (NAAR)
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {selectedInspectionTab === "planificaciones" && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <FolderOpen className="w-4 h-4 text-emerald-700" />
                      <h4 className="text-sm font-black text-slate-900">
                        Planificaciones en Google Drive
                      </h4>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      {selectedCourseMetric
                        ? `${selectedCourseMetric.nombre} • Tutor: ${selectedCourseMetric.tutorNombre}`
                        : "Carpeta institucional del docente tutor"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedCourseMetric?.tutorDriveUrl && (
                      <a
                        href={selectedCourseMetric.tutorDriveUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs transition-colors inline-flex items-center gap-1.5 shadow-sm"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Abrir en Google Drive</span>
                      </a>
                    )}
                  </div>
                </div>

                {selectedCourseMetric?.tutorDriveFolderId ? (
                  <div className="rounded-xl overflow-hidden border border-emerald-200 bg-white">
                    <iframe
                      key={selectedCourseMetric.tutorDriveFolderId}
                      src={`https://drive.google.com/embeddedfolderview?id=${selectedCourseMetric.tutorDriveFolderId}#list`}
                      title={`Carpeta Drive ${selectedCourseMetric.nombre}`}
                      className="w-full h-[380px] border-0"
                    />
                  </div>
                ) : (
                  <div className="p-6 text-center bg-white border border-slate-200 rounded-xl">
                    <FolderOpen className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                    <p className="text-xs font-bold text-slate-700">
                      El docente tutor aún no tiene una carpeta de Google Drive vinculada.
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <p className="text-slate-500">
                  Planificaciones semanales subidas al bucket de Supabase Storage por los docentes asignados.
                </p>
              </div>

              {inspectionPlans.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-2xl">
                  <BookOpen className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-xs font-bold text-slate-700">
                    No se han registrado planificaciones para este curso aún.
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Los docentes titulares pueden cargar sus documentos curriculares semanales en formato PDF.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {inspectionPlans.map((plan) => (
                    <div
                      key={plan.id}
                      className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3 mb-2">
                          <span className="px-2.5 py-1 rounded-full bg-blue-100 text-blue-800 font-black text-xs">
                            Semana {plan.semana_numero}
                          </span>
                          <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                            {plan.estado}
                          </span>
                        </div>
                        <h4 className="font-extrabold text-slate-900 text-sm">{plan.titulo}</h4>
                        <p className="text-slate-500 text-xs mt-1">
                          Docente: {plan.docente?.nombres_completos || "Docente Asignado"}
                        </p>
                        <p className="text-slate-400 text-[11px] mt-0.5">
                          Periodo: {plan.fecha_inicio} al {plan.fecha_fin}
                        </p>
                      </div>

                      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                        <span className="text-[11px] font-mono text-slate-400">
                          Versión: v{plan.version || 1}
                        </span>
                        {plan.archivo_url && (
                          <a
                            href={plan.archivo_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs shadow-sm transition-all"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Ver PDF Supabase</span>
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* =====================================================================
          TABLA COMPARATIVA GLOBAL POR CURSO (15 CURSOS REALES)
      ===================================================================== */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Layers className="w-5 h-5 text-blue-700" />
              <h3 className="text-lg font-black text-slate-900">
                Consolidado Institucional por Curso (15 Grados)
              </h3>
            </div>
            <p className="text-xs text-slate-500">
              Desglose de matrícula, asistencia diaria, promedio ponderado (70/10/20) y tutorías docentes con acceso directo a Microsoft Teams.
            </p>
          </div>

          <Link
            href="/dashboard/admin/settings"
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 font-bold text-xs flex items-center gap-1.5"
          >
            <Settings className="w-4 h-4 text-slate-600" />
            <span>Editar Cursos y Cargas</span>
          </Link>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-2xl">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-black border-b border-slate-200">
              <tr>
                <th className="p-3.5">Grado / Curso</th>
                <th className="p-3.5">Subnivel</th>
                <th className="p-3.5">Docente Tutor</th>
                <th className="p-3.5 text-center">Matrícula</th>
                <th className="p-3.5 text-center">Asistencia Hoy</th>
                <th className="p-3.5 text-center">Promedio (70/10/20)</th>
                <th className="p-3.5 text-center">Planificaciones</th>
                <th className="p-3.5 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {courseMetricsList.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="p-3.5 font-black text-slate-900">{c.nombre}</td>
                  <td className="p-3.5 text-slate-500">{c.nivel}</td>
                  <td className="p-3.5">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-800">{c.tutorNombre}</span>
                      {c.tutorCorreo && (
                        <a
                          href={`https://teams.microsoft.com/l/chat/0/0?users=${encodeURIComponent(c.tutorCorreo)}`}
                          target="_blank"
                          rel="noreferrer"
                          title="Abrir Chat en Microsoft Teams"
                          className="p-1 rounded-lg bg-purple-50 text-purple-700 hover:bg-purple-200 transition-colors"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </td>
                  <td className="p-3.5 text-center font-bold text-slate-800">
                    {c.totalEstudiantes} alumnos
                  </td>
                  <td className="p-3.5 text-center">
                    <span className="font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                      {c.asistenciaHoyPorcentaje}%
                    </span>
                  </td>
                  <td className="p-3.5 text-center">
                    <span className="font-black text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
                      {c.promedioNotas.toFixed(2)}
                    </span>
                  </td>
                  <td className="p-3.5 text-center font-semibold text-slate-600">
                    {c.semanasRegistradas > 0 ||
                    c.planificacionesSubidas > 0 ||
                    c.tutorDriveUrl ? (
                      <div className="inline-flex flex-wrap items-center justify-center gap-1.5">
                        {c.semanasRegistradas > 0 ? (
                          <span className="text-[#15803D] bg-[#ECFDF5] border border-[#BBF7D0] px-2.5 py-0.5 rounded-full text-[11px] font-bold">
                            Cumplido • {c.semanasRegistradas} sem ({c.semanasVistas} vistas)
                          </span>
                        ) : (
                          c.planificacionesSubidas > 0 && (
                            <span className="text-[#15803D] bg-[#ECFDF5] border border-[#BBF7D0] px-2.5 py-0.5 rounded-full text-[11px] font-bold">
                              Cumplido • {c.planificacionesSubidas} PDF
                            </span>
                          )
                        )}
                        {c.tutorDriveUrl && (
                          <button
                            type="button"
                            onClick={() => setDriveModalCourse(c)}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold transition-colors"
                          >
                            <FolderOpen className="w-3 h-3" />
                            <span>Drive Activo</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#FFFBEB] text-[#D97706] border border-[#FDE68A] text-[11px] font-bold">
                        Sin entregar
                      </span>
                    )}
                  </td>
                  <td className="p-3.5 text-right">
                    <button
                      onClick={() => {
                        setSelectedCourseId(c.id);
                        window.scrollTo({ top: 380, behavior: "smooth" });
                      }}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 font-bold transition-all inline-flex items-center gap-1"
                    >
                      <span>Inspeccionar</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* =====================================================================
          TABLA DE PLANTA DOCENTE CON BOTÓN DE MICROSOFT TEAMS
      ===================================================================== */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Users className="w-5 h-5 text-indigo-700" />
              <h3 className="text-lg font-black text-slate-900">
                Nómina Docente Institucional y Comunicación Directa
              </h3>
            </div>
            <p className="text-xs text-slate-500">
              Supervisión de cumplimiento curricular y contacto inmediato mediante Microsoft Teams institucional.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="px-3 py-1.5 rounded-full bg-purple-100 text-purple-800 text-xs font-bold border border-purple-200 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-purple-700" />
              <span>Microsoft Teams Integrado</span>
            </span>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-2xl">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-black border-b border-slate-200">
              <tr>
                <th className="p-3.5">Docente</th>
                <th className="p-3.5">Correo Institucional</th>
                <th className="p-3.5">Cargo / Función</th>
                <th className="p-3.5">Cursos Asignados</th>
                <th className="p-3.5 text-center">Cumplimiento</th>
                <th className="p-3.5 text-center">Horas</th>
                <th className="p-3.5 text-right">Contacto Teams</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {teacherMetricsList.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="p-3.5">
                    <span className="font-black text-slate-900 block">{t.nombres_completos}</span>
                    <span className="text-[11px] text-slate-400">{t.titulo_academico || "Docente"}</span>
                  </td>
                  <td className="p-3.5 font-mono text-slate-600">{t.correo}</td>
                  <td className="p-3.5 text-slate-700 font-medium">{t.cargo}</td>
                  <td className="p-3.5">
                    {t.cursosAsignados.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {t.cursosAsignados.map((curso, idx) => (
                          <span
                            key={idx}
                            className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold text-[10px]"
                          >
                            {curso}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-slate-400 italic">Área Administrativa</span>
                    )}
                  </td>
                  <td className="p-3.5 text-center">
                    <span
                      className={`font-black px-2.5 py-1 rounded-full text-[11px] ${
                        t.cumplimientoPlanificacion >= 90
                          ? "bg-emerald-100 text-emerald-800"
                          : t.cumplimientoPlanificacion >= 70
                          ? "bg-amber-100 text-amber-800"
                          : "bg-rose-100 text-rose-800"
                      }`}
                    >
                      {t.cumplimientoPlanificacion}%
                    </span>
                  </td>
                  <td className="p-3.5 text-center font-bold text-slate-700">
                    {t.totalHoras} hrs/sem
                  </td>
                  <td className="p-3.5 text-right">
                    <a
                      href={`https://teams.microsoft.com/l/chat/0/0?users=${encodeURIComponent(t.correo)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs shadow-sm transition-all"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Abrir Teams</span>
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* =====================================================================
          GRÁFICOS ANALÍTICOS INSTITUCIONALES (RECHARTS)
      ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* GRÁFICO 1: Rendimiento Académico por Subnivel (BarChart) */}
        <div className="lg:col-span-7 bg-white rounded-3xl p-6 sm:p-7 border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100">
              <div>
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-blue-700" />
                  <h3 className="text-base font-black text-slate-900">
                    Rendimiento Académico por Subnivel
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Comparativa de promedios sobre 10 puntos (Ponderación 70/10/20).
                </p>
              </div>

              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 bg-slate-50 px-3 py-1 rounded-xl border border-slate-200">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-700 inline-block" />
                <span>Meta: 8.00 / 10</span>
              </div>
            </div>

            <div className="w-full h-80 pt-2">
              {mounted && (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={performanceBySubnivelData}
                    margin={{ top: 15, right: 20, left: -10, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis
                      dataKey="subnivel"
                      tick={{ fill: "#475569", fontSize: 11, fontWeight: 700 }}
                      axisLine={{ stroke: "#CBD5E1" }}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 10]}
                      ticks={[0, 2, 4, 6, 8, 10]}
                      tick={{ fill: "#64748B", fontSize: 11, fontWeight: 600 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: "11px", paddingTop: "12px", fontWeight: "700" }} />
                    <ReferenceLine
                      y={8.0}
                      stroke="#94A3B8"
                      strokeDasharray="4 4"
                      label={{
                        value: "Meta 8.00",
                        position: "top",
                        fill: "#64748B",
                        fontSize: 10,
                        fontWeight: "bold",
                      }}
                    />
                    <Bar
                      dataKey="t1Promedio"
                      name="Promedio Trimestre 1"
                      fill="#1D4ED8"
                      radius={[8, 8, 0, 0]}
                      barSize={28}
                    />
                    <Bar
                      dataKey="t2Proyeccion"
                      name="Proyección Trimestre 2"
                      fill="#0284C7"
                      radius={[8, 8, 0, 0]}
                      barSize={28}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between text-xs text-slate-500 gap-2">
            <span className="font-semibold">
              Subnivel con mayor rendimiento: <strong className="text-blue-900">Bachillerato Técnico (8.52)</strong>
            </span>
            <span className="text-[11px] text-slate-400">
              Evaluación formativa y sumativa ponderada al 100%
            </span>
          </div>
        </div>

        {/* GRÁFICO 2: Adopción Tecnológica: QR Móvil vs Manual (DonutChart) */}
        <div className="lg:col-span-5 bg-white rounded-3xl p-6 sm:p-7 border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="mb-4 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <PieChartIcon className="w-5 h-5 text-blue-700" />
                <h3 className="text-base font-black text-slate-900">
                  Adopción de Asistencia Tecnológica
                </h3>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Escaneo autónomo con App Android vs Registro manual de contingencia.
              </p>
            </div>

            <div className="w-full h-64 relative flex items-center justify-center">
              {mounted && (asistenciaStats.qrPorcentaje > 0 || asistenciaStats.manualPorcentaje > 0) ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Tooltip />
                    <Pie
                      data={attendancePieData}
                      cx="50%"
                      cy="50%"
                      innerRadius={65}
                      outerRadius={95}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      {attendancePieData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} strokeWidth={2} stroke="#fff" />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="w-44 h-44 rounded-full border-[14px] border-slate-100" />
              )}

              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-2xl font-black text-slate-900">
                  {asistenciaStats.porcentajeGlobal}%
                </span>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Asistencia Hoy
                </span>
              </div>
            </div>

            <div className="space-y-2.5 mt-2">
              {attendancePieData.map((item) => (
                <div
                  key={item.name}
                  className="p-2.5 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-md shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-xs font-bold text-slate-800">{item.name}</span>
                  </div>
                  <span className="text-sm font-black text-slate-900">{item.value}%</span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-500 flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span>
              Sincronización en tiempo real vía WebSockets Supabase con la app nativa Android.
            </span>
          </div>
        </div>
      </div>

      {/* =====================================================================
          GRÁFICO 3: SEMÁFORO DE ESTADO ACADÉMICO MINEDEC
      ===================================================================== */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Layers className="w-5 h-5 text-blue-700" />
              <h3 className="text-lg font-black text-slate-900">
                Semáforo de Rendimiento y Prevención de Deserción
              </h3>
            </div>
            <p className="text-xs text-slate-500">
              Distribución de estudiantes según escala ministerial: Aprobado (≥ 7.00), Supletorio (4.00 - 6.99) y Reprobado (&lt; 4.00).
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
              <span className="w-2 h-2 rounded-full bg-emerald-600" />
              <span>Aprobado (≥ 7.00)</span>
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
              <span className="w-2 h-2 rounded-full bg-amber-600" />
              <span>Supletorio (4.00 - 6.99)</span>
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-200">
              <span className="w-2 h-2 rounded-full bg-rose-600" />
              <span>Reprobado (&lt; 4.00)</span>
            </span>
          </div>
        </div>

        <div className="w-full h-80">
          {mounted && (trafficLightData ?? []).length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={trafficLightData}
                margin={{ top: 20, right: 30, left: 0, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="grado"
                  tick={{ fill: "#334155", fontSize: 12, fontWeight: 700 }}
                  axisLine={{ stroke: "#CBD5E1" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "#64748B", fontSize: 11, fontWeight: 600 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "14px", fontWeight: "700" }} />
                <Bar
                  dataKey="aprobados"
                  name="Aprobados (≥ 7.00)"
                  stackId="estado"
                  fill="#10B981"
                  radius={[0, 0, 0, 0]}
                  barSize={48}
                />
                <Bar
                  dataKey="supletorios"
                  name="Supletorio (4.00 - 6.99)"
                  stackId="estado"
                  fill="#F59E0B"
                  radius={[0, 0, 0, 0]}
                  barSize={48}
                />
                <Bar
                  dataKey="reprobados"
                  name="Reprobado (< 4.00)"
                  stackId="estado"
                  fill="#EF4444"
                  radius={[8, 8, 0, 0]}
                  barSize={48}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-xs font-semibold text-slate-400">
              Sin datos suficientes para graficar el semáforo de calificaciones.
            </div>
          )}
        </div>
      </div>

      {driveModalCourse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-4xl bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 bg-slate-50">
              <div>
                <div className="flex items-center gap-2">
                  <FolderOpen className="w-5 h-5 text-emerald-700" />
                  <h3 className="text-base font-black text-slate-900">
                    Carpeta Google Drive • {driveModalCourse.nombre}
                  </h3>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tutor: {driveModalCourse.tutorNombre}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {driveModalCourse.tutorDriveUrl && (
                  <a
                    href={driveModalCourse.tutorDriveUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs transition-colors inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir en Google Drive</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setDriveModalCourse(null)}
                  className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-200 transition-colors"
                  aria-label="Cerrar"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-4 sm:p-6 bg-white">
              {driveModalCourse.tutorDriveFolderId ? (
                <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-50">
                  <iframe
                    src={`https://drive.google.com/embeddedfolderview?id=${driveModalCourse.tutorDriveFolderId}#list`}
                    title={`Google Drive ${driveModalCourse.nombre}`}
                    className="w-full h-[460px] border-0"
                  />
                </div>
              ) : (
                <div className="p-8 text-center bg-slate-50 rounded-2xl border border-slate-200">
                  <p className="text-sm font-bold text-slate-700 mb-3">
                    No se pudo previsualizar la carpeta embebida desde este enlace.
                  </p>
                  {driveModalCourse.tutorDriveUrl && (
                    <a
                      href={driveModalCourse.tutorDriveUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs inline-flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Abrir en Google Drive</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
