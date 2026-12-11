"use client";

import React, { useEffect, useState, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Plus,
  Printer,
  Save,
  Trash2,
  XCircle,
} from "lucide-react";

export interface ActaDestrezaRow {
  objetivo: string;
  destreza: string;
  modalidad: "Presencial" | "Virtual" | "Autónomo";
  duracion: string;
  tipo_actividad: string;
  actividad: string;
  evidencia: string;
}

export interface ActaBajoDesempenoData {
  numero_alerta: string;
  mes: string;
  fecha_generacion: string;
  fecha_inicio: string;
  fecha_termino: string;
  // 1. Datos Informativos
  institucion: string;
  ciudad_provincia: string;
  distrito_circuito: string;
  anio_lectivo: string;
  docente_id: string;
  docente_nombre: string;
  asignatura_id: string;
  asignatura_nombre: string;
  curso_id: string;
  curso_nombre: string;
  trimestre: number;
  docente_tutor: string;
  miembro_dece: string;
  director_area: string;
  aprobado_por: string;
  // 2. Programación
  estudiante_id: string;
  estudiante_nombre: string;
  estudiante_cedula: string;
  promedio: number;
  alerta_establecida: string;
  responsables: string;
  notificacion_estudiante: boolean;
  notificacion_ppff: boolean;
  notificacion_dece: boolean;
  estudiante_nee: "SI" | "NO";
  representante_nombre_cedula: string;
  // 3. Planificación de Destrezas Priorizadas
  destrezas: ActaDestrezaRow[];
  // 3B. Registro de Asistencia al Refuerzo (Días 1-5)
  asistencia_dias: [boolean, boolean, boolean, boolean, boolean];
  asistencia_observaciones: string;
  // 4. Resultado e Informe Final
  logros: string;
  dificultades: string;
  sugerencias: string;
  nota_anterior: number;
  nota_refuerzo: string;
  nota_consignar: string;
  decision_final: string;
}

export interface ActaPrefillContext {
  estudiante_id: string;
  estudiante_nombre: string;
  estudiante_cedula: string;
  curso_id: string;
  curso_nombre: string;
  asignatura_id: string;
  asignatura_nombre: string;
  trimestre: number;
  promedio: number;
  docente_id: string;
  docente_nombre: string;
}

interface BajoDesempenoActaPanelProps {
  prefill: ActaPrefillContext | null;
  onSaved?: () => void;
}

const MESES_ES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

const TIPOS_ACTIVIDAD = [
  "Actividades de práctica guiada",
  "Actividades de estudio autodirigido",
  "Aprendizaje Basado en Problemas",
  "Aprendizaje Basado en Proyectos (ABProyectos)",
  "Aprendizaje Basado en Experiencias (ABExperiencias)",
  "Metacognición y hábitos de estudio",
];

const DECISIONES_FINALES = [
  "Pendiente / En proceso de refuerzo",
  "Continuar con el refuerzo",
  "Cerrar el plan (mejora significativa)",
  "Derivar a DECE / activar rutas",
];

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function createEmptyDestreza(): ActaDestrezaRow {
  return {
    objetivo: "",
    destreza: "",
    modalidad: "Presencial",
    duracion: "2 días",
    tipo_actividad: "Actividades de práctica guiada",
    actividad: "",
    evidencia: "Entregable con solución y breve justificación (doc/PDF) o foto del producto.",
  };
}

function buildInitialForm(prefill: ActaPrefillContext | null): ActaBajoDesempenoData {
  const now = new Date();
  const todayIso = getTodayIso();
  const mesActual = MESES_ES[now.getMonth()] || "Diciembre";

  return {
    numero_alerta: `RAT-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`,
    mes: mesActual,
    fecha_generacion: todayIso,
    fecha_inicio: todayIso,
    fecha_termino: "",
    institucion: 'Unidad Educativa "Pichincha"',
    ciudad_provincia: "Lloa, Quito - Pichincha",
    distrito_circuito: "Zona 9 • Distrito 17D06 • AMIE 17H01836",
    anio_lectivo: "2026 - 2027",
    docente_id: prefill?.docente_id || "",
    docente_nombre: prefill?.docente_nombre || "",
    asignatura_id: prefill?.asignatura_id || "",
    asignatura_nombre: prefill?.asignatura_nombre || "",
    curso_id: prefill?.curso_id || "",
    curso_nombre: prefill?.curso_nombre || "",
    trimestre: prefill?.trimestre || 1,
    docente_tutor: "",
    miembro_dece: "Departamento de Consejería Estudiantil (DECE)",
    director_area: "",
    aprobado_por: "MSc. Maribel Herrera — Rectorado",
    estudiante_id: prefill?.estudiante_id || "",
    estudiante_nombre: prefill?.estudiante_nombre || "",
    estudiante_cedula: prefill?.estudiante_cedula || "",
    promedio: prefill?.promedio ?? 0,
    alerta_establecida: "Ruta Bajo Desempeño (< 7.00)",
    responsables: "Estudiante, representante y docente",
    notificacion_estudiante: true,
    notificacion_ppff: true,
    notificacion_dece: true,
    estudiante_nee: "NO",
    representante_nombre_cedula: "",
    destrezas: [createEmptyDestreza()],
    asistencia_dias: [false, false, false, false, false],
    asistencia_observaciones: "",
    logros: "",
    dificultades: "",
    sugerencias: "",
    nota_anterior: prefill?.promedio ?? 0,
    nota_refuerzo: "",
    nota_consignar: "",
    decision_final: "Pendiente / En proceso de refuerzo",
  };
}

export function BajoDesempenoActaPanel({
  prefill,
  onSaved,
}: BajoDesempenoActaPanelProps) {
  const [form, setForm] = useState<ActaBajoDesempenoData>(() =>
    buildInitialForm(prefill)
  );
  const [editingAlertId, setEditingAlertId] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [historyLoading, setHistoryLoading] = useState<boolean>(true);
  const [generatedActas, setGeneratedActas] = useState<any[]>([]);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      let query = (supabase as any)
        .from("alertas_dece")
        .select(
          "*, estudiante:estudiantes(nombres, apellidos, cedula), curso:cursos(nombre)"
        )
        .eq("tipo_alerta", "Bajo Desempeño (< 7)")
        .order("created_at", { ascending: false })
        .limit(30);

      const { data, error } = await query;
      if (!error && data) {
        setGeneratedActas(data);
      }
    } catch (err) {
      console.error("Error cargando historial de actas:", err);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  // Cuando cambia el estudiante/asignatura/trimestre pre-cargado, verificar si ya existe un acta
  useEffect(() => {
    if (!prefill) return;
    const base = buildInitialForm(prefill);
    const match = generatedActas.find((a) => {
      const d = a.acta_datos || {};
      return (
        a.estudiante_id === prefill.estudiante_id &&
        d.asignatura_id === prefill.asignatura_id &&
        Number(d.trimestre) === Number(prefill.trimestre)
      );
    });

    if (match && match.acta_datos) {
      setEditingAlertId(match.id);
      setForm({
        ...base,
        ...(match.acta_datos as Partial<ActaBajoDesempenoData>),
        promedio: prefill.promedio,
        nota_anterior: prefill.promedio,
      });
    } else {
      setEditingAlertId(null);
      setForm(base);
    }
    setStatusMsg(null);
  }, [prefill, generatedActas]);

  const updateField = <K extends keyof ActaBajoDesempenoData>(
    key: K,
    value: ActaBajoDesempenoData[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const updateDestreza = (
    idx: number,
    key: keyof ActaDestrezaRow,
    value: string
  ) => {
    setForm((prev) => {
      const next = [...prev.destrezas];
      next[idx] = { ...next[idx], [key]: value };
      return { ...prev, destrezas: next };
    });
  };

  const addDestrezaRow = () => {
    setForm((prev) => ({
      ...prev,
      destrezas: [...prev.destrezas, createEmptyDestreza()],
    }));
  };

  const removeDestrezaRow = (idx: number) => {
    setForm((prev) => {
      if (prev.destrezas.length <= 1) return prev;
      return {
        ...prev,
        destrezas: prev.destrezas.filter((_, i) => i !== idx),
      };
    });
  };

  const handleSaveActa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.estudiante_id) {
      setStatusMsg({
        type: "error",
        text: "Selecciona un estudiante antes de guardar el acta.",
      });
      return;
    }

    setSaving(true);
    setStatusMsg(null);

    try {
      // Buscar si ya existe registro para (estudiante_id, asignatura_id, trimestre) para evitar duplicados
      let targetId = editingAlertId;
      let existingEstado = "Pendiente";

      if (!targetId) {
        const { data: existingList } = await (supabase as any)
          .from("alertas_dece")
          .select("id, estado, acta_datos")
          .eq("estudiante_id", form.estudiante_id)
          .eq("tipo_alerta", "Bajo Desempeño (< 7)");

        const duplicate = (existingList || []).find((row: any) => {
          const d = row.acta_datos || {};
          return (
            d.asignatura_id === form.asignatura_id &&
            Number(d.trimestre) === Number(form.trimestre)
          );
        });
        if (duplicate) {
          targetId = duplicate.id;
          existingEstado = duplicate.estado || "Pendiente";
        }
      }

      const payload: Record<string, any> = {
        estudiante_id: form.estudiante_id,
        curso_id: form.curso_id || null,
        tipo_alerta: "Bajo Desempeño (< 7)",
        nivel_riesgo: form.promedio < 4 ? "CRITICO" : "MODERADO",
        asunto: `Ruta Alerta Temprana: ${form.asignatura_nombre || "Asignatura"} (Trimestre ${form.trimestre}) — Promedio ${Number(form.promedio).toFixed(2)}`,
        comunicado:
          form.dificultades.trim() ||
          form.logros.trim() ||
          `Plan de refuerzo pedagógico (${form.destrezas.length} destreza/s priorizada/s). Decisión: ${form.decision_final}.`,
        estado: targetId ? existingEstado : "Pendiente",
        acta_datos: form,
      };

      if (targetId) {
        const { error } = await (supabase as any)
          .from("alertas_dece")
          .update(payload)
          .eq("id", targetId);
        if (error) throw error;
        setEditingAlertId(targetId);
        setStatusMsg({
          type: "success",
          text: "Acta de Ruta de Bajo Desempeño actualizada en Supabase sin duplicar registros.",
        });
      } else {
        const { data: inserted, error } = await (supabase as any)
          .from("alertas_dece")
          .insert([payload])
          .select("id")
          .single();
        if (error) throw error;
        if (inserted?.id) setEditingAlertId(inserted.id);
        setStatusMsg({
          type: "success",
          text: "Alerta y Acta guardadas correctamente en public.alertas_dece (Estado: Pendiente).",
        });
      }

      await loadHistory();
      if (onSaved) onSaved();
    } catch (err: any) {
      console.error("Error guardando acta en alertas_dece:", err);
      setStatusMsg({
        type: "error",
        text:
          err?.message ||
          "No se pudo guardar el acta. Verifica los permisos (RLS) o la columna acta_datos en alertas_dece.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleLoadExistingActa = (record: any) => {
    if (!record?.acta_datos) return;
    setEditingAlertId(record.id);
    setForm({
      ...buildInitialForm(null),
      ...(record.acta_datos as Partial<ActaBajoDesempenoData>),
    });
    setStatusMsg({
      type: "success",
      text: `Acta cargada para edición o impresión (${record.acta_datos?.estudiante_nombre || "Estudiante"}).`,
    });
  };

  const handlePrintActa = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Barra de Acciones (oculta al imprimir) */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-50/80 border border-amber-200 rounded-2xl p-4">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-amber-100 text-amber-800 shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-900">
              Informe / Acta Oficial: Ruta Alerta Temprana por Bajo Desempeño (&lt; 7.00)
            </h3>
            <p className="text-xs text-slate-600">
              Basado en la plantilla oficial{" "}
              <span className="font-semibold">Ruta Bajo desempeño V2.0</span>. Completa, guarda en Supabase o imprime para firmas.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="/plantillas/Ruta-Bajo-Desempeno-V2.0.xlsm"
            download="Ruta-Bajo-Desempeno-V2.0.xlsm"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white shadow-sm"
          >
            <Download className="w-4 h-4" />
            <span>Descargar Excel Oficial (.xlsm)</span>
          </a>

          <button
            type="button"
            onClick={handlePrintActa}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-900 text-white shadow-sm"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimir / Guardar PDF</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`no-print p-3.5 rounded-xl border flex items-center gap-2.5 text-xs font-bold ${
            statusMsg.type === "success"
              ? "bg-emerald-50 border-emerald-300 text-emerald-900"
              : "bg-rose-50 border-rose-300 text-rose-900"
          }`}
        >
          {statusMsg.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* FORMULARIO EDITABLE (no-print) */}
      <form onSubmit={handleSaveActa} className="no-print space-y-6">
        {/* Encabezado del Informe */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
          <h4 className="text-xs font-black uppercase tracking-wider text-blue-800 border-b border-slate-100 pb-2">
            Encabezado de Ruta Alerta Temprana
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                # Alerta Temprana
              </label>
              <input
                type="text"
                value={form.numero_alerta}
                onChange={(e) => updateField("numero_alerta", e.target.value)}
                className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Mes
              </label>
              <select
                value={form.mes}
                onChange={(e) => updateField("mes", e.target.value)}
                className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 bg-white"
              >
                {MESES_ES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Fecha Generación Informe
              </label>
              <input
                type="date"
                value={form.fecha_generacion}
                onChange={(e) => updateField("fecha_generacion", e.target.value)}
                className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Inicio Refuerzo
              </label>
              <input
                type="date"
                value={form.fecha_inicio}
                onChange={(e) => updateField("fecha_inicio", e.target.value)}
                className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Término Refuerzo
              </label>
              <input
                type="date"
                value={form.fecha_termino}
                onChange={(e) => updateField("fecha_termino", e.target.value)}
                className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300"
              />
            </div>
          </div>
        </div>

        {/* 1. DATOS INFORMATIVOS */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
          <h4 className="text-xs font-black uppercase tracking-wider text-blue-800 border-b border-slate-100 pb-2">
            1. Datos Informativos
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Institución Educativa
              </label>
              <input
                type="text"
                value={form.institucion}
                onChange={(e) => updateField("institucion", e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Ciudad / Provincia
              </label>
              <input
                type="text"
                value={form.ciudad_provincia}
                onChange={(e) => updateField("ciudad_provincia", e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Distrito / Circuito
              </label>
              <input
                type="text"
                value={form.distrito_circuito}
                onChange={(e) => updateField("distrito_circuito", e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Año Lectivo
              </label>
              <input
                type="text"
                value={form.anio_lectivo}
                onChange={(e) => updateField("anio_lectivo", e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Docente Responsable
              </label>
              <input
                type="text"
                value={form.docente_nombre}
                onChange={(e) => updateField("docente_nombre", e.target.value)}
                className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Asignatura
              </label>
              <input
                type="text"
                value={form.asignatura_nombre}
                onChange={(e) => updateField("asignatura_nombre", e.target.value)}
                className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Curso / Paralelo
              </label>
              <input
                type="text"
                value={form.curso_nombre}
                onChange={(e) => updateField("curso_nombre", e.target.value)}
                className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Trimestre
              </label>
              <input
                type="text"
                readOnly
                value={`Trimestre ${form.trimestre}`}
                className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-slate-100 text-slate-700"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Docente Tutor
              </label>
              <input
                type="text"
                value={form.docente_tutor}
                onChange={(e) => updateField("docente_tutor", e.target.value)}
                placeholder="Nombre del docente tutor"
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Miembro DECE
              </label>
              <input
                type="text"
                value={form.miembro_dece}
                onChange={(e) => updateField("miembro_dece", e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Director Área / Subnivel
              </label>
              <input
                type="text"
                value={form.director_area}
                onChange={(e) => updateField("director_area", e.target.value)}
                placeholder="Nombre director/a de área"
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Aprobado por (Rector/Directora)
              </label>
              <input
                type="text"
                value={form.aprobado_por}
                onChange={(e) => updateField("aprobado_por", e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300"
              />
            </div>
          </div>
        </div>

        {/* 2. PROGRAMACIÓN */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
          <h4 className="text-xs font-black uppercase tracking-wider text-blue-800 border-b border-slate-100 pb-2">
            2. Programación y Notificación del Estudiante en Riesgo
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Estudiante
              </label>
              <input
                type="text"
                value={form.estudiante_nombre}
                readOnly
                className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-slate-100 text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Cédula Estudiante
              </label>
              <input
                type="text"
                value={form.estudiante_cedula}
                readOnly
                className="w-full px-3 py-2 text-xs font-mono font-bold rounded-xl border border-slate-200 bg-slate-100 text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Calificación / Promedio Actual
              </label>
              <input
                type="text"
                readOnly
                value={`${Number(form.promedio).toFixed(2)} / 10`}
                className="w-full px-3 py-2 text-xs font-mono font-black rounded-xl border border-rose-300 bg-rose-50 text-rose-800"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Estudiante NEE
              </label>
              <select
                value={form.estudiante_nee}
                onChange={(e) =>
                  updateField("estudiante_nee", e.target.value as "SI" | "NO")
                }
                className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 bg-white"
              >
                <option value="NO">NO</option>
                <option value="SI">SI</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Nombre y Cédula del Representante Legal (PPFF)
              </label>
              <input
                type="text"
                value={form.representante_nombre_cedula}
                onChange={(e) =>
                  updateField("representante_nombre_cedula", e.target.value)
                }
                placeholder="Ej. María Pérez — CI: 1712345678"
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                Notificación realizada a:
              </label>
              <div className="flex flex-wrap items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.notificacion_estudiante}
                    onChange={(e) =>
                      updateField("notificacion_estudiante", e.target.checked)
                    }
                    className="rounded border-slate-300 text-blue-700"
                  />
                  <span>Estudiante</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.notificacion_ppff}
                    onChange={(e) =>
                      updateField("notificacion_ppff", e.target.checked)
                    }
                    className="rounded border-slate-300 text-blue-700"
                  />
                  <span>PPFF (Representante)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.notificacion_dece}
                    onChange={(e) =>
                      updateField("notificacion_dece", e.target.checked)
                    }
                    className="rounded border-slate-300 text-blue-700"
                  />
                  <span>DECE</span>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* 3. PLANIFICACIÓN DE DESTREZAS PRIORIZADAS */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
            <h4 className="text-xs font-black uppercase tracking-wider text-blue-800">
              3. Planificación de Destrezas Priorizadas para el Refuerzo Pedagógico
            </h4>
            <button
              type="button"
              onClick={addDestrezaRow}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Agregar Destreza</span>
            </button>
          </div>

          <div className="space-y-3">
            {form.destrezas.map((row, idx) => (
              <div
                key={idx}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black text-slate-700">
                    Destreza #{idx + 1}
                  </span>
                  {form.destrezas.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeDestrezaRow(idx)}
                      className="text-rose-600 hover:text-rose-800 p-1"
                      title="Quitar fila"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Objetivo
                    </label>
                    <input
                      type="text"
                      value={row.objetivo}
                      onChange={(e) =>
                        updateDestreza(idx, "objetivo", e.target.value)
                      }
                      placeholder="Objetivo de aprendizaje..."
                      className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Destreza con Criterio de Desempeño
                    </label>
                    <input
                      type="text"
                      value={row.destreza}
                      onChange={(e) =>
                        updateDestreza(idx, "destreza", e.target.value)
                      }
                      placeholder="Código o descripción de la destreza..."
                      className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Modalidad
                      </label>
                      <select
                        value={row.modalidad}
                        onChange={(e) =>
                          updateDestreza(idx, "modalidad", e.target.value)
                        }
                        className="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                      >
                        <option value="Presencial">Presencial</option>
                        <option value="Virtual">Virtual</option>
                        <option value="Autónomo">Autónomo</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Duración
                      </label>
                      <input
                        type="text"
                        value={row.duracion}
                        onChange={(e) =>
                          updateDestreza(idx, "duracion", e.target.value)
                        }
                        placeholder="Ej. 2 días"
                        className="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Tipo de Actividad
                    </label>
                    <select
                      value={row.tipo_actividad}
                      onChange={(e) =>
                        updateDestreza(idx, "tipo_actividad", e.target.value)
                      }
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                    >
                      {TIPOS_ACTIVIDAD.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Actividad
                    </label>
                    <input
                      type="text"
                      value={row.actividad}
                      onChange={(e) =>
                        updateDestreza(idx, "actividad", e.target.value)
                      }
                      placeholder="Descripción de la actividad..."
                      className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Evidencia
                    </label>
                    <input
                      type="text"
                      value={row.evidencia}
                      onChange={(e) =>
                        updateDestreza(idx, "evidencia", e.target.value)
                      }
                      className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 4. ASISTENCIA AL REFUERZO Y RESULTADO / INFORME FINAL */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
          <h4 className="text-xs font-black uppercase tracking-wider text-blue-800 border-b border-slate-100 pb-2">
            4. Asistencia al Refuerzo y Resultado / Informe Final
          </h4>

          <div className="flex flex-wrap items-center gap-4 pb-2">
            <span className="text-xs font-bold text-slate-700">
              Registro de Asistencia (Días 1–5):
            </span>
            {[0, 1, 2, 3, 4].map((dIdx) => (
              <label
                key={dIdx}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={form.asistencia_dias[dIdx]}
                  onChange={(e) => {
                    const next: [boolean, boolean, boolean, boolean, boolean] = [
                      ...form.asistencia_dias,
                    ] as [boolean, boolean, boolean, boolean, boolean];
                    next[dIdx] = e.target.checked;
                    updateField("asistencia_dias", next);
                  }}
                  className="rounded border-slate-300 text-blue-700"
                />
                <span>Día {dIdx + 1}</span>
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Logros Alcanzados
              </label>
              <textarea
                rows={2}
                value={form.logros}
                onChange={(e) => updateField("logros", e.target.value)}
                placeholder="Avances observados durante el refuerzo..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Dificultades Detectadas
              </label>
              <textarea
                rows={2}
                value={form.dificultades}
                onChange={(e) => updateField("dificultades", e.target.value)}
                placeholder="Brechas académicas o asistencia..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Sugerencias y Compromisos
              </label>
              <textarea
                rows={2}
                value={form.sugerencias}
                onChange={(e) => updateField("sugerencias", e.target.value)}
                placeholder="Recomendaciones para el hogar y aula..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-1">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Nota Anterior
              </label>
              <input
                type="text"
                readOnly
                value={Number(form.nota_anterior).toFixed(2)}
                className="w-full px-3 py-2 text-xs font-mono font-bold rounded-xl border border-slate-200 bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Nota Posterior al Refuerzo
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="10"
                value={form.nota_refuerzo}
                onChange={(e) => updateField("nota_refuerzo", e.target.value)}
                placeholder="Ej. 7.50"
                className="w-full px-3 py-2 text-xs font-mono font-bold rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Nota a Consignar
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="10"
                value={form.nota_consignar}
                onChange={(e) => updateField("nota_consignar", e.target.value)}
                placeholder="Promedio final"
                className="w-full px-3 py-2 text-xs font-mono font-bold rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Decisión Final del Caso
              </label>
              <select
                value={form.decision_final}
                onChange={(e) => updateField("decision_final", e.target.value)}
                className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 bg-white"
              >
                {DECISIONES_FINALES.map((dec) => (
                  <option key={dec} value={dec}>
                    {dec}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={handlePrintActa}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimir / Guardar PDF</span>
          </button>

          <button
            type="submit"
            disabled={saving || !form.estudiante_id}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 shadow-sm disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>
              {saving
                ? "Guardando..."
                : editingAlertId
                ? "Actualizar Alerta y Acta en Supabase"
                : "Guardar Alerta y Acta en Supabase"}
            </span>
          </button>
        </div>
      </form>

      <div className="hidden print:block print-only-acta text-black text-[11px] leading-snug space-y-4">
        <table className="w-full border-collapse border-2 border-black">
          <tbody>
            <tr>
              <td className="border border-black p-2 w-24 text-center align-middle">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logos/escudo-pichincha.png"
                  alt="Escudo Unidad Educativa Pichincha"
                  className="w-16 h-16 object-contain mx-auto"
                />
              </td>
              <td className="border border-black p-2 text-center align-middle">
                <p className="font-bold uppercase text-xs tracking-wide">
                  UNIDAD EDUCATIVA &ldquo;PICHINCHA&rdquo;
                </p>
                <p className="text-[10px] font-semibold mt-0.5">
                  ZONA: 9 &nbsp;&nbsp; DISTRITO 17D06 &nbsp;&nbsp; AMIE: 17H01836
                </p>
                <p className="text-[10px] mt-0.5">
                  CORREO: 17h01836@gmail.com / Pichinchalloa@yahoo.es &nbsp;&nbsp; TELÉFONO: 3816134
                </p>
                <p className="text-[10px] italic mt-0.5">
                  &ldquo;Enseñar y aprender con amor, para transformar la educación&rdquo;
                </p>
              </td>
              <td className="border border-black p-2 w-28 text-center align-middle">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logos/logo-mineduc.png"
                  alt="Ministerio de Educación, Deporte y Cultura"
                  className="w-24 h-16 object-contain mx-auto"
                />
              </td>
            </tr>
          </tbody>
        </table>

        <div className="border border-black p-2 text-center bg-gray-50">
          <p className="font-bold uppercase text-xs">
            RUTA ALERTA TEMPRANA POR BAJO DESEMPEÑO ({form.numero_alerta})
          </p>
          <p className="text-[10px] mt-0.5">
            Mes: {form.mes} • Fecha Informe: {form.fecha_generacion} • Inicio:{" "}
            {form.fecha_inicio || "—"} • Término: {form.fecha_termino || "—"}
          </p>
        </div>

        <div className="border border-black p-2.5 space-y-1">
          <p className="font-bold uppercase border-b border-black pb-1">
            1. Datos Informativos
          </p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1">
            <p><strong>Docente:</strong> {form.docente_nombre}</p>
            <p><strong>Asignatura:</strong> {form.asignatura_nombre}</p>
            <p><strong>Curso / Paralelo:</strong> {form.curso_nombre}</p>
            <p><strong>Trimestre:</strong> Trimestre {form.trimestre} ({form.anio_lectivo})</p>
            <p><strong>Ciudad / Distrito:</strong> {form.ciudad_provincia} • {form.distrito_circuito}</p>
            <p><strong>Docente Tutor:</strong> {form.docente_tutor || "—"}</p>
          </div>
        </div>

        <div className="border border-black p-2.5 space-y-1">
          <p className="font-bold uppercase border-b border-black pb-1">
            2. Programación y Notificación
          </p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1">
            <p><strong>Estudiante:</strong> {form.estudiante_nombre}</p>
            <p><strong>Cédula:</strong> {form.estudiante_cedula}</p>
            <p><strong>Promedio Obtenido:</strong> {Number(form.promedio).toFixed(2)} / 10</p>
            <p><strong>Estudiante NEE:</strong> {form.estudiante_nee}</p>
            <p className="col-span-2">
              <strong>Representante Legal (PPFF):</strong>{" "}
              {form.representante_nombre_cedula || "________________________________________"}
            </p>
            <p className="col-span-2">
              <strong>Notificación:</strong>{" "}
              {form.notificacion_estudiante ? "[X] Estudiante  " : "[ ] Estudiante  "}
              {form.notificacion_ppff ? "[X] PPFF  " : "[ ] PPFF  "}
              {form.notificacion_dece ? "[X] DECE" : "[ ] DECE"}
            </p>
          </div>
        </div>

        <div className="border border-black p-2.5 space-y-1">
          <p className="font-bold uppercase border-b border-black pb-1">
            3. Planificación de Destrezas Priorizadas para Refuerzo Pedagógico
          </p>
          <table className="w-full border-collapse border border-black text-[10px]">
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-black p-1 text-left">Objetivo / Destreza</th>
                <th className="border border-black p-1 text-left">Modalidad / Duración</th>
                <th className="border border-black p-1 text-left">Actividad / Evidencia</th>
              </tr>
            </thead>
            <tbody>
              {form.destrezas.map((d, idx) => (
                <tr key={idx}>
                  <td className="border border-black p-1">
                    <strong>Obj:</strong> {d.objetivo || "—"}
                    <br />
                    <strong>Des:</strong> {d.destreza || "—"}
                  </td>
                  <td className="border border-black p-1">
                    {d.modalidad} ({d.duracion})
                    <br />
                    {d.tipo_actividad}
                  </td>
                  <td className="border border-black p-1">
                    {d.actividad || "—"}
                    <br />
                    <strong>Ev:</strong> {d.evidencia || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="border border-black p-2.5 space-y-1">
          <p className="font-bold uppercase border-b border-black pb-1">
            4. Asistencia al Refuerzo y Resultado Final
          </p>
          <p>
            <strong>Asistencia Días 1–5:</strong>{" "}
            {form.asistencia_dias.map((v, i) => `Día ${i + 1}: ${v ? "Sí" : "No"}`).join(" | ")}
          </p>
          <p><strong>Logros:</strong> {form.logros || "—"}</p>
          <p><strong>Dificultades:</strong> {form.dificultades || "—"}</p>
          <p><strong>Sugerencias:</strong> {form.sugerencias || "—"}</p>
          <p>
            <strong>Nota Anterior:</strong> {Number(form.nota_anterior).toFixed(2)} •{" "}
            <strong>Nota Refuerzo:</strong> {form.nota_refuerzo || "—"} •{" "}
            <strong>Nota a Consignar:</strong> {form.nota_consignar || "—"} •{" "}
            <strong>Decisión:</strong> {form.decision_final}
          </p>
        </div>

        <div className="grid grid-cols-4 gap-4 pt-10 text-center text-[10px]">
          <div className="border-t border-black pt-1">
            <p className="font-bold">ELABORADO</p>
            <p>{form.docente_nombre || "Docente"}</p>
          </div>
          <div className="border-t border-black pt-1">
            <p className="font-bold">REPRESENTANTE (PPFF)</p>
            <p>Notificación y Aceptación</p>
          </div>
          <div className="border-t border-black pt-1">
            <p className="font-bold">REVISADO DECE</p>
            <p>{form.miembro_dece || "Responsable DECE"}</p>
          </div>
          <div className="border-t border-black pt-1">
            <p className="font-bold">APROBADO / SELLO</p>
            <p>{form.aprobado_por || "Directora / Rectorado"}</p>
          </div>
        </div>
      </div>

      {/* HISTORIAL DE ACTAS GENERADAS (no-print) */}
      <div className="no-print bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-blue-700" />
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-900">
              Actas de Bajo Desempeño Generadas ({generatedActas.length})
            </h4>
          </div>
        </div>

        {historyLoading ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
            <span>Cargando historial de actas...</span>
          </div>
        ) : generatedActas.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            Aún no se han registrado actas de bajo desempeño en Supabase.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                  <th className="py-2.5 px-3">Estudiante</th>
                  <th className="py-2.5 px-3">Asignatura / Trimestre</th>
                  <th className="py-2.5 px-3 text-center">Promedio</th>
                  <th className="py-2.5 px-3 text-center">Estado</th>
                  <th className="py-2.5 px-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {generatedActas.map((rec) => {
                  const d = rec.acta_datos || {};
                  const studentName = rec.estudiante
                    ? `${rec.estudiante.apellidos} ${rec.estudiante.nombres}`
                    : d.estudiante_nombre || "Estudiante";
                  const promVal = Number(d.promedio ?? 0);

                  return (
                    <tr key={rec.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3">
                        <span className="font-bold text-slate-900 block">
                          {studentName}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {rec.curso?.nombre || d.curso_nombre || "Curso"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="font-semibold text-slate-800 block">
                          {d.asignatura_nombre || rec.asunto}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          Trimestre {d.trimestre || "—"} • {d.fecha_generacion || ""}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className="font-mono font-black text-rose-700 bg-rose-50 px-2 py-0.5 rounded-lg border border-rose-200">
                          {promVal.toFixed(2)}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                          {rec.estado || "Pendiente"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => handleLoadExistingActa(rec)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200"
                        >
                          <FileText className="w-3 h-3" />
                          <span>Cargar / Imprimir</span>
                        </button>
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
